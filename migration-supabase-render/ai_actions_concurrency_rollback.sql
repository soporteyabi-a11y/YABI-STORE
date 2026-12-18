-- ============================================================================
-- YA'BI STORE — Rollback Operativo NO Destructivo (Concurrencia e Idempotencia IA)
-- ESTADO: NO EJECUTADO AUTOMÁTICAMENTE.
--
-- SEPARACIÓN EXPLÍCITA:
--   A. REVERSIÓN OPERATIVA (ejecutada por este script):
--      1) Normaliza filas en 'en_ejecucion' / 'fallida' hacia 'rechazada' (NUNCA 'pendiente'),
--         preservando diagnóstico y dejando traza idempotente en ai_agent_logs.
--      2) Revoca y elimina únicamente el trigger trg_productos_touch_updated_at, su función
--         touch_productos_updated_at_yabi() y las 7 RPCs introducidas por esta migración.
--      3) Restaura los privilegios y políticas RLS originales de public.ai_pending_actions
--         y el CHECK original de 4 estados.
--      4) Elimina únicamente el índice operativo transitorio idx_ai_actions_en_ejecucion_lease.
--
--   B. CONSERVACIÓN HISTÓRICA E IDEMPOTENCIA (NO eliminada por este script):
--      * CONSERVA intactos:
--          - public.ai_commercial_executions (y su índice idx_ai_comm_exec_empresa_action),
--            reafirmando RLS estricto de solo lectura para authenticated y bloqueo total a anon.
--          - public.compras.ai_operation_key (y su índice único idx_compras_empresa_ai_opkey).
--          - Columnas históricas/operativas en public.ai_pending_actions:
--              operation_key (y idx_ai_actions_empresa_opkey), claimed_by, claimed_by_uid,
--              claimed_at, lease_expires_at, execution_attempts, commercial_ref_id,
--              execution_error, updated_at.
--          - public.productos.updated_at y todos los timestamps históricos de productos.
--          - Todos los registros comerciales de compras, productos y ventas.
--      * La PURGA HISTÓRICA definitiva es una operación administrativa separada, explícita
--        y posterior a una conciliación contable y técnica autorizada.
-- ============================================================================

-- A.1 Normalizar estados operativos activos/fallidos hacia 'rechazada' preservando diagnóstico y columnas
DO $$
DECLARE
  has_op_key BOOLEAN;
  has_claimed_by BOOLEAN;
  has_comm_ref BOOLEAN;
  has_exec_err BOOLEAN;
  has_updated_at BOOLEAN;
  has_logs BOOLEAN;
  v_affected INTEGER := 0;
  v_sql TEXT;
BEGIN
  IF to_regclass('public.ai_pending_actions') IS NULL THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_pending_actions' AND column_name = 'operation_key'
  ) INTO has_op_key;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_pending_actions' AND column_name = 'claimed_by'
  ) INTO has_claimed_by;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_pending_actions' AND column_name = 'commercial_ref_id'
  ) INTO has_comm_ref;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_pending_actions' AND column_name = 'execution_error'
  ) INTO has_exec_err;

  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_pending_actions' AND column_name = 'updated_at'
  ) INTO has_updated_at;

  has_logs := to_regclass('public.ai_agent_logs') IS NOT NULL;

  v_sql := format(
    $q$
      WITH updated_rows AS (
        UPDATE public.ai_pending_actions
        SET status = 'rechazada',
            decided_at = COALESCE(decided_at, now()),
            decided_by = COALESCE(NULLIF(trim(decided_by), ''), 'rollback_operativo_seguro')%s,
            execution_result = trim(both ' ' from concat_ws(
              ' | ',
              '[ROLLBACK_NO_RESUELTA estado_previo=' || status || ']',
              NULLIF(trim(execution_result), ''),
              %s,
              %s,
              %s,
              %s
            ))
        WHERE status IN ('en_ejecucion', 'fallida')
        RETURNING id, empresa_id, proposed_by_agent, permission_level
      )
      %s
    $q$,
    CASE WHEN has_updated_at THEN ', updated_at = now()' ELSE '' END,
    CASE WHEN has_op_key THEN $c$'op_key=' || COALESCE(operation_key, 'N/A')$c$ ELSE 'NULL::text' END,
    CASE WHEN has_claimed_by THEN $c$'claimed_by=' || COALESCE(claimed_by, 'N/A')$c$ ELSE 'NULL::text' END,
    CASE WHEN has_comm_ref THEN $c$'ref=' || COALESCE(commercial_ref_id, 'N/A')$c$ ELSE 'NULL::text' END,
    CASE WHEN has_exec_err THEN $c$'err=' || COALESCE(execution_error, 'N/A')$c$ ELSE 'NULL::text' END,
    CASE
      WHEN has_logs THEN
        $l$
        , logged AS (
          INSERT INTO public.ai_agent_logs (
            id, empresa_id, agent_id, permission_level, actor_uid, actor_email, actor_role,
            action, summary, status, prompt_tokens, output_tokens, total_tokens, estimated_cost_usd, created_at
          )
          SELECT
            gen_random_uuid()::text,
            e.empresa_id,
            'seguridad',
            3,
            'rollback-sql',
            'rollback_operativo_seguro',
            'superadmin',
            'rollback_unresolved_actions_rejected',
            format(
              'Rollback operativo no destructivo normalizó %s acción(es) de en_ejecucion/fallida a rechazada conservando ledger histórico.',
              e.cnt
            ),
            'error',
            0, 0, 0, 0,
            now()
          FROM (
            SELECT empresa_id, count(*)::integer AS cnt
            FROM updated_rows
            GROUP BY empresa_id
          ) e
          WHERE e.cnt > 0
          RETURNING 1
        )
        SELECT count(*)::integer FROM updated_rows
        $l$
      ELSE
        'SELECT count(*)::integer FROM updated_rows'
    END
  );

  EXECUTE v_sql INTO v_affected;
END $$;

-- A.2 Revocar y eliminar únicamente trigger y RPCs introducidos por esta migración (sin tocar productos.updated_at)
DO $$
DECLARE
  v_sig TEXT;
  v_sigs TEXT[] := ARRAY[
    'public.claim_ai_pending_action_yabi(text,text,text,integer)',
    'public.finalize_ai_pending_action_yabi(text,text,text,text,text,text)',
    'public.recover_ai_pending_action_yabi(text,text,text,text,text,text)',
    'public.recover_ai_pending_action_yabi(text,text,text,text,text,text,boolean)',
    'public.create_ai_purchase_draft_yabi(text,text,text,text,text,text,text,integer,numeric,numeric,date,text)',
    'public.update_ai_product_price_yabi(text,text,text,numeric)',
    'public.adjust_ai_product_stock_yabi(text,text,text,integer,integer)',
    'public.cambiar_estado_venta_con_resultado_yabi(text,text,text,boolean,text,text)',
    'public.touch_productos_updated_at_yabi()'
  ];
BEGIN
  IF to_regclass('public.productos') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_productos_touch_updated_at ON public.productos;
  END IF;

  FOREACH v_sig IN ARRAY v_sigs
  LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', v_sig);
      EXECUTE format('DROP FUNCTION %s', v_sig);
    END IF;
  END LOOP;
END $$;

-- A.3 Restaurar privilegios y políticas RLS previas en public.ai_pending_actions (protegiendo columnas retenidas)
DO $$
DECLARE
  v_col TEXT;
  v_extra_insert_guard TEXT := '';
BEGIN
  IF to_regclass('public.ai_pending_actions') IS NULL THEN
    RETURN;
  END IF;

  ALTER TABLE public.ai_pending_actions ENABLE ROW LEVEL SECURITY;

  DROP POLICY IF EXISTS "Bloquear update directo acciones IA" ON public.ai_pending_actions;
  DROP POLICY IF EXISTS "Bloquear delete directo acciones IA" ON public.ai_pending_actions;

  GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_pending_actions TO authenticated;

  FOR v_col IN
    SELECT column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'ai_pending_actions'
      AND column_name IN (
        'claimed_by',
        'claimed_by_uid',
        'claimed_at',
        'lease_expires_at',
        'execution_attempts',
        'commercial_ref_id',
        'execution_error'
      )
    ORDER BY column_name
  LOOP
    IF v_col = 'execution_attempts' THEN
      v_extra_insert_guard := v_extra_insert_guard || ' AND COALESCE(execution_attempts, 0) = 0';
    ELSE
      v_extra_insert_guard := v_extra_insert_guard || format(' AND %I IS NULL', v_col);
    END IF;
  END LOOP;

  IF to_regprocedure('public.is_superadmin()') IS NOT NULL
     AND to_regprocedure('public.current_user_empresa_id()') IS NOT NULL
     AND to_regprocedure('public.is_company_admin()') IS NOT NULL
     AND to_regprocedure('public.is_company_subscription_active(text)') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Proponer acciones IA empresa" ON public.ai_pending_actions;
    EXECUTE format(
      $p$
      CREATE POLICY "Proponer acciones IA empresa" ON public.ai_pending_actions
        FOR INSERT WITH CHECK (
          public.is_superadmin()
          OR (
            empresa_id = public.current_user_empresa_id()
            AND public.is_company_subscription_active(empresa_id)
            AND status = 'pendiente'
            AND decided_by IS NULL
            AND decided_at IS NULL
            AND execution_result IS NULL
            %s
          )
        )
      $p$,
      v_extra_insert_guard
    );

    DROP POLICY IF EXISTS "Aprobar acciones IA solo admin" ON public.ai_pending_actions;
    CREATE POLICY "Aprobar acciones IA solo admin" ON public.ai_pending_actions
      FOR UPDATE USING (
        public.is_superadmin()
        OR (
          empresa_id = public.current_user_empresa_id()
          AND public.is_company_admin()
          AND public.is_company_subscription_active(empresa_id)
          AND status = 'pendiente'
        )
      )
      WITH CHECK (
        public.is_superadmin()
        OR (
          empresa_id = public.current_user_empresa_id()
          AND public.is_company_admin()
          AND public.is_company_subscription_active(empresa_id)
          AND status IN ('aprobada', 'rechazada', 'ejecutada')
        )
      );
  END IF;
END $$;

-- A.4 Restaurar CHECK original de 4 estados en public.ai_pending_actions
DO $$
DECLARE
  c_name TEXT;
BEGIN
  IF to_regclass('public.ai_pending_actions') IS NULL THEN
    RETURN;
  END IF;

  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.ai_pending_actions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* '\mstatus\M'
  LOOP
    EXECUTE format('ALTER TABLE public.ai_pending_actions DROP CONSTRAINT %I', c_name);
  END LOOP;

  ALTER TABLE public.ai_pending_actions
    ADD CONSTRAINT ai_pending_actions_status_check
    CHECK (status IN ('pendiente', 'aprobada', 'rechazada', 'ejecutada'));
END $$;

-- A.5 Eliminar únicamente índice operativo transitorio de bloqueos activos en ejecución
DROP INDEX IF EXISTS public.idx_ai_actions_en_ejecucion_lease;

-- B. CONSERVACIÓN Y BLINDAJE DE SEGURIDAD DEL HISTORIAL CONSERVADO
-- Se conservan intactos:
--   * public.ai_commercial_executions + idx_ai_comm_exec_empresa_action
--   * public.compras.ai_operation_key + idx_compras_empresa_ai_opkey
--   * public.ai_pending_actions.operation_key (+ idx_ai_actions_empresa_opkey), claimed_by,
--     claimed_by_uid, claimed_at, lease_expires_at, execution_attempts, commercial_ref_id,
--     execution_error, updated_at
DO $$
BEGIN
  IF to_regclass('public.ai_commercial_executions') IS NOT NULL THEN
    ALTER TABLE public.ai_commercial_executions ENABLE ROW LEVEL SECURITY;

    REVOKE ALL ON public.ai_commercial_executions FROM PUBLIC, anon;
    REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.ai_commercial_executions FROM authenticated;
    GRANT SELECT ON public.ai_commercial_executions TO authenticated;

    IF to_regprocedure('public.current_user_empresa_id()') IS NOT NULL
       AND to_regprocedure('public.is_superadmin()') IS NOT NULL THEN
      DROP POLICY IF EXISTS "Lectura ejecuciones comerciales IA empresa" ON public.ai_commercial_executions;
      CREATE POLICY "Lectura ejecuciones comerciales IA empresa" ON public.ai_commercial_executions
        FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());
    END IF;

    DROP POLICY IF EXISTS "Bloquear insert directo ledger IA" ON public.ai_commercial_executions;
    CREATE POLICY "Bloquear insert directo ledger IA" ON public.ai_commercial_executions
      AS RESTRICTIVE FOR INSERT WITH CHECK (false);

    DROP POLICY IF EXISTS "Bloquear update directo ledger IA" ON public.ai_commercial_executions;
    CREATE POLICY "Bloquear update directo ledger IA" ON public.ai_commercial_executions
      AS RESTRICTIVE FOR UPDATE USING (false) WITH CHECK (false);

    DROP POLICY IF EXISTS "Bloquear delete directo ledger IA" ON public.ai_commercial_executions;
    CREATE POLICY "Bloquear delete directo ledger IA" ON public.ai_commercial_executions
      AS RESTRICTIVE FOR DELETE USING (false);
  END IF;
END $$;

