-- ============================================================================
-- YA'BI STORE — Rollback Seguro de Migración de Concurrencia e Idempotencia IA (H4)
-- ESTADO: NO EJECUTADO AUTOMÁTICAMENTE.
--
-- CHECKLIST MANUAL OBLIGATORIA ANTES DE EJECUTAR ESTE ROLLBACK:
--   1) Revisar acciones en curso o fallidas antes de degradarlas:
--        SELECT id, empresa_id, action_type, status, claimed_by, commercial_ref_id, execution_error
--        FROM public.ai_pending_actions
--        WHERE status IN ('en_ejecucion', 'fallida');
--   2) Revisar ejecuciones comerciales ya confirmadas en BD:
--        SELECT * FROM public.ai_commercial_executions ORDER BY created_at DESC LIMIT 50;
--   3) Confirmar que no existen clientes desplegados que dependan de las RPCs aquí eliminadas.
--
-- POLÍTICA DE SEGURIDAD EN ROLLBACK (H4):
--   * NUNCA reabre 'en_ejecucion' ni 'fallida' a 'pendiente' (evita re-ejecuciones accidentales).
--   * Normaliza filas no resueltas a 'rechazada' (estado terminal seguro del CHECK original)
--     conservando metadatos de diagnóstico dentro de execution_result y dejando traza en ai_agent_logs.
--   * NUNCA modifica registros comerciales en public.compras, public.productos o public.ventas.
--   * Verifica existencia real de columnas/funciones/tablas antes de operar (idempotente).
-- ============================================================================

-- 1. Normalizar estados nuevos no resueltos hacia 'rechazada' preservando diagnóstico en execution_result
DO $$
DECLARE
  has_op_key BOOLEAN;
  has_claimed_by BOOLEAN;
  has_comm_ref BOOLEAN;
  has_exec_err BOOLEAN;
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

  has_logs := to_regclass('public.ai_agent_logs') IS NOT NULL;

  v_sql := format(
    $q$
      WITH updated_rows AS (
        UPDATE public.ai_pending_actions
        SET status = 'rechazada',
            decided_at = COALESCE(decided_at, now()),
            decided_by = COALESCE(NULLIF(trim(decided_by), ''), 'rollback_seguro_h4'),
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
            'rollback_seguro_h4',
            'superadmin',
            'rollback_unresolved_actions_rejected',
            format(
              'Rollback seguro H4 normalizó %s acción(es) no resuelta(s) de en_ejecucion/fallida a rechazada para evitar re-ejecución accidental.',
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

-- 2. Revocar y eliminar de forma segura triggers y RPCs introducidas por la migración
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

-- 3. Restaurar privilegios y políticas RLS originales de public.ai_pending_actions
DO $$
BEGIN
  IF to_regclass('public.ai_pending_actions') IS NULL THEN
    RETURN;
  END IF;

  DROP POLICY IF EXISTS "Bloquear update directo acciones IA" ON public.ai_pending_actions;
  DROP POLICY IF EXISTS "Bloquear delete directo acciones IA" ON public.ai_pending_actions;

  GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_pending_actions TO authenticated;

  IF to_regprocedure('public.is_superadmin()') IS NOT NULL
     AND to_regprocedure('public.current_user_empresa_id()') IS NOT NULL
     AND to_regprocedure('public.is_company_admin()') IS NOT NULL
     AND to_regprocedure('public.is_company_subscription_active(text)') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Proponer acciones IA empresa" ON public.ai_pending_actions;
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
        )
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

-- 4. Restaurar CHECK original de 4 estados en public.ai_pending_actions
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
      AND pg_get_constraintdef(oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.ai_pending_actions DROP CONSTRAINT %I', c_name);
  END LOOP;

  ALTER TABLE public.ai_pending_actions
    ADD CONSTRAINT ai_pending_actions_status_check
    CHECK (status IN ('pendiente', 'aprobada', 'rechazada', 'ejecutada'));
END $$;

-- 5. Eliminar índices, ledger ai_commercial_executions y columnas aditivas (sin tocar filas comerciales)
DO $$
BEGIN
  IF to_regclass('public.ai_commercial_executions') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Lectura ejecuciones comerciales IA empresa" ON public.ai_commercial_executions;
  END IF;
END $$;

DROP INDEX IF EXISTS public.idx_ai_comm_exec_empresa_action;
DROP TABLE IF EXISTS public.ai_commercial_executions;

DROP INDEX IF EXISTS public.idx_compras_empresa_ai_opkey;
DO $$
BEGIN
  IF to_regclass('public.compras') IS NOT NULL THEN
    ALTER TABLE public.compras DROP COLUMN IF EXISTS ai_operation_key;
  END IF;
END $$;

DROP INDEX IF EXISTS public.idx_ai_actions_en_ejecucion_lease;
DROP INDEX IF EXISTS public.idx_ai_actions_empresa_opkey;

DO $$
BEGIN
  IF to_regclass('public.ai_pending_actions') IS NOT NULL THEN
    ALTER TABLE public.ai_pending_actions
      DROP COLUMN IF EXISTS operation_key,
      DROP COLUMN IF EXISTS claimed_by,
      DROP COLUMN IF EXISTS claimed_by_uid,
      DROP COLUMN IF EXISTS claimed_at,
      DROP COLUMN IF EXISTS lease_expires_at,
      DROP COLUMN IF EXISTS execution_attempts,
      DROP COLUMN IF EXISTS commercial_ref_id,
      DROP COLUMN IF EXISTS execution_error,
      DROP COLUMN IF EXISTS updated_at;
  END IF;
END $$;
