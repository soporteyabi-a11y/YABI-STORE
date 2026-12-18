-- ============================================================================
-- YA'BI STORE — Rollback Operativo NO Destructivo y Fail-Closed (Fase 3 IA)
-- ESTADO: NO EJECUTADO AUTOMÁTICAMENTE.
--
-- SEPARACIÓN EXPLÍCITA:
--   A. REVERSIÓN OPERATIVA FAIL-CLOSED (ejecutada por este script):
--      0) Activa mantenimiento preventivo en public.ai_runtime_control
--         (ai_maintenance_mode = true, enforce_client_tag_on_direct_writes = false)
--         ANTES de retirar las RPCs Fase 3 para cerrar ventana de clientes antiguos.
--      1) Normaliza filas en 'en_ejecucion' / 'fallida' hacia 'rechazada' (NUNCA 'pendiente'),
--         preservando diagnóstico y dejando traza idempotente en ai_agent_logs.
--      2) Revoca y elimina el trigger trg_productos_touch_updated_at, su función
--         touch_productos_updated_at_yabi(), las 7 RPCs Fase 3 y las funciones auxiliares
--         assert_ai_module_operational_yabi / is_compatible_yabi_client_header /
--         set_ai_maintenance_mode_yabi; restaura EXECUTE en cambiar_estado_venta_yabi
--         para órdenes manuales (OrdersView).
--      3) Retira únicamente las políticas RESTRICTIVE de cabecera x-client-info en
--         productos/compras/ventas (sin afectar POS, bodega ni ventas manuales), y
--         MANTIENE BLOQUEADAS las mutaciones directas (UPDATE/DELETE) e inserciones
--         mientras ai_maintenance_mode = true en public.ai_pending_actions (fail-closed:
--         impide que un frontend legacy ejecute cambios comerciales sin ledger y protege
--         las columnas históricas retenidas contra alteración directa).
--      4) Restaura el CHECK original de 4 estados en public.ai_pending_actions y elimina
--         únicamente el índice operativo transitorio idx_ai_actions_en_ejecucion_lease.
--
--   B. CONSERVACIÓN HISTÓRICA E IDEMPOTENCIA (NO eliminada por este script):
--      * CONSERVA intactos:
--          - public.ai_runtime_control (en modo mantenimiento ai_maintenance_mode = true)
--            y public.is_ai_module_operational().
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

-- A.0 Activar mantenimiento preventivo en ai_runtime_control (fail-closed)
CREATE TABLE IF NOT EXISTS public.ai_runtime_control (
  id TEXT PRIMARY KEY CHECK (id = 'singleton'),
  ai_maintenance_mode BOOLEAN NOT NULL DEFAULT true,
  min_client_tag TEXT NOT NULL DEFAULT 'yabi-web-f3',
  enforce_client_tag_on_direct_writes BOOLEAN NOT NULL DEFAULT false,
  maintenance_reason TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ai_runtime_control
  ADD COLUMN IF NOT EXISTS ai_maintenance_mode BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS min_client_tag TEXT NOT NULL DEFAULT 'yabi-web-f3',
  ADD COLUMN IF NOT EXISTS enforce_client_tag_on_direct_writes BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS maintenance_reason TEXT,
  ADD COLUMN IF NOT EXISTS updated_by TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
DECLARE
  v_chk RECORD;
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_runtime_control' AND column_name = 'required_client_tag'
  ) THEN
    EXECUTE $u$
      UPDATE public.ai_runtime_control
      SET min_client_tag = COALESCE(NULLIF(trim(required_client_tag), ''), NULLIF(trim(min_client_tag), ''), 'yabi-web-f3')
    $u$;
    ALTER TABLE public.ai_runtime_control ALTER COLUMN required_client_tag DROP NOT NULL;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_runtime_control' AND column_name = 'ai_execution_enabled'
  ) THEN
    ALTER TABLE public.ai_runtime_control ALTER COLUMN ai_execution_enabled DROP NOT NULL;
    EXECUTE 'UPDATE public.ai_runtime_control SET ai_execution_enabled = false';
  END IF;

  FOR v_chk IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.ai_runtime_control'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* '\mid\M'
  LOOP
    EXECUTE format('ALTER TABLE public.ai_runtime_control DROP CONSTRAINT %I', v_chk.conname);
  END LOOP;

  IF EXISTS (SELECT 1 FROM public.ai_runtime_control WHERE id = 'global')
     AND NOT EXISTS (SELECT 1 FROM public.ai_runtime_control WHERE id = 'singleton') THEN
    UPDATE public.ai_runtime_control
    SET id = 'singleton'
    WHERE id = 'global';
  ELSIF EXISTS (SELECT 1 FROM public.ai_runtime_control WHERE id = 'global')
        AND EXISTS (SELECT 1 FROM public.ai_runtime_control WHERE id = 'singleton') THEN
    DELETE FROM public.ai_runtime_control WHERE id = 'global';
  END IF;

  ALTER TABLE public.ai_runtime_control
    ADD CONSTRAINT ai_runtime_control_id_check CHECK (id = 'singleton');
END $$;

INSERT INTO public.ai_runtime_control (
  id,
  ai_maintenance_mode,
  min_client_tag,
  enforce_client_tag_on_direct_writes,
  maintenance_reason,
  updated_by,
  updated_at
) VALUES (
  'singleton',
  true,
  'yabi-web-f3',
  false,
  'Rollback operativo Fase 3 activo: acciones IA bloqueadas preventivamente.',
  'rollback_operativo_seguro',
  now()
)
ON CONFLICT (id) DO UPDATE
SET ai_maintenance_mode = true,
    enforce_client_tag_on_direct_writes = false,
    maintenance_reason = 'Rollback operativo Fase 3 activo: acciones IA bloqueadas preventivamente.',
    updated_by = 'rollback_operativo_seguro',
    updated_at = now();

ALTER TABLE public.ai_runtime_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_runtime_control FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.ai_runtime_control FROM authenticated;
GRANT SELECT ON public.ai_runtime_control TO authenticated;

DROP POLICY IF EXISTS "Lectura control runtime IA" ON public.ai_runtime_control;
DROP POLICY IF EXISTS "Lectura estado mantenimiento IA" ON public.ai_runtime_control;
CREATE POLICY "Lectura estado mantenimiento IA" ON public.ai_runtime_control
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Bloquear insert directo control IA" ON public.ai_runtime_control;
CREATE POLICY "Bloquear insert directo control IA" ON public.ai_runtime_control
  AS RESTRICTIVE FOR INSERT WITH CHECK (false);

DROP POLICY IF EXISTS "Bloquear update directo control IA" ON public.ai_runtime_control;
CREATE POLICY "Bloquear update directo control IA" ON public.ai_runtime_control
  AS RESTRICTIVE FOR UPDATE USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "Bloquear delete directo control IA" ON public.ai_runtime_control;
CREATE POLICY "Bloquear delete directo control IA" ON public.ai_runtime_control
  AS RESTRICTIVE FOR DELETE USING (false);

CREATE OR REPLACE FUNCTION public.is_ai_module_operational()
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctrl RECORD;
  v_raw_headers TEXT;
  v_headers JSONB;
  v_client_info TEXT;
BEGIN
  SELECT ai_maintenance_mode, min_client_tag
  INTO v_ctrl
  FROM public.ai_runtime_control
  WHERE id = 'singleton'
  LIMIT 1;

  IF NOT FOUND OR v_ctrl.ai_maintenance_mode IS DISTINCT FROM false THEN
    RETURN false;
  END IF;

  IF NULLIF(trim(COALESCE(v_ctrl.min_client_tag, '')), '') IS NOT NULL THEN
    v_raw_headers := NULLIF(trim(COALESCE(current_setting('request.headers', true), '')), '');
    IF v_raw_headers IS NULL THEN
      RETURN false;
    END IF;
    BEGIN
      v_headers := v_raw_headers::jsonb;
    EXCEPTION WHEN OTHERS THEN
      RETURN false;
    END;
    v_client_info := COALESCE(
      NULLIF(trim(COALESCE(v_headers->>'x-client-info', '')), ''),
      NULLIF(trim(COALESCE(v_headers->>'X-Client-Info', '')), ''),
      ''
    );
    IF v_client_info = '' THEN
      RETURN false;
    END IF;
    IF v_client_info <> v_ctrl.min_client_tag
       AND v_client_info NOT LIKE v_ctrl.min_client_tag || '/%'
       AND v_client_info NOT LIKE v_ctrl.min_client_tag || ';%'
       AND v_client_info NOT LIKE v_ctrl.min_client_tag || '-%' THEN
      RETURN false;
    END IF;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.is_ai_module_operational() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_ai_module_operational() TO authenticated, service_role;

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

-- A.2 Revocar y eliminar únicamente trigger, políticas transitorias en tablas comerciales y RPCs Fase 3
--     (NO toca productos.updated_at y restaura permiso de ejecución en cambiar_estado_venta_yabi manual)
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
    'public.assert_ai_module_operational_yabi()',
    'public.set_ai_maintenance_mode_yabi(boolean,text,text,boolean)',
    'public.touch_productos_updated_at_yabi()'
  ];
BEGIN
  IF to_regclass('public.productos') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_productos_touch_updated_at ON public.productos;
    DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 insert productos" ON public.productos;
    DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 update productos" ON public.productos;
    DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 delete productos" ON public.productos;
  END IF;

  IF to_regclass('public.compras') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 insert compras" ON public.compras;
    DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 update compras" ON public.compras;
    DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 delete compras" ON public.compras;
  END IF;

  IF to_regclass('public.ventas') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 insert ventas" ON public.ventas;
    DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 update ventas" ON public.ventas;
    DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 delete ventas" ON public.ventas;
  END IF;

  IF to_regprocedure('public.is_compatible_yabi_client_header()') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.is_compatible_yabi_client_header() FROM PUBLIC, anon, authenticated, service_role;
    DROP FUNCTION public.is_compatible_yabi_client_header();
  END IF;

  FOREACH v_sig IN ARRAY v_sigs
  LOOP
    IF to_regprocedure(v_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', v_sig);
      EXECUTE format('DROP FUNCTION %s', v_sig);
    END IF;
  END LOOP;

  -- Limpiar también cualquier sobrecarga previa de set_ai_maintenance_mode_yabi
  FOR v_sig IN
    SELECT p.oid::regprocedure::text
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'set_ai_maintenance_mode_yabi'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', v_sig);
    EXECUTE format('DROP FUNCTION %s', v_sig);
  END LOOP;

  -- Restaurar ejecución manual de cambiar_estado_venta_yabi para fallback de OrdersView tras retirar _con_resultado_yabi
  IF to_regprocedure('public.cambiar_estado_venta_yabi(text,text,text,boolean,text)') IS NOT NULL THEN
    GRANT EXECUTE ON FUNCTION public.cambiar_estado_venta_yabi(TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated;
  END IF;
END $$;

-- A.3 Mantener fail-closed public.ai_pending_actions durante rollback
--     (sin UPDATE/DELETE directos por authenticated, protegiendo columnas históricas retenidas
--      y evitando ejecuciones legacy sin ledger comercial mientras se prepara la reaplicación).
DO $$
DECLARE
  v_col TEXT;
  v_extra_insert_guard TEXT := '';
  v_pol RECORD;
BEGIN
  IF to_regclass('public.ai_pending_actions') IS NULL THEN
    RETURN;
  END IF;

  ALTER TABLE public.ai_pending_actions ENABLE ROW LEVEL SECURITY;

  FOR v_pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'ai_pending_actions'
      AND cmd IN ('UPDATE', 'DELETE', 'ALL')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.ai_pending_actions', v_pol.policyname);
  END LOOP;

  REVOKE UPDATE, DELETE ON public.ai_pending_actions FROM PUBLIC, anon, authenticated;
  GRANT SELECT, INSERT ON public.ai_pending_actions TO authenticated;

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

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_pending_actions' AND column_name = 'operation_key'
  ) THEN
    v_extra_insert_guard := v_extra_insert_guard || ' AND (operation_key IS NULL OR operation_key = ''aiop_'' || id)';
  END IF;

  IF to_regprocedure('public.is_superadmin()') IS NOT NULL
     AND to_regprocedure('public.current_user_empresa_id()') IS NOT NULL
     AND to_regprocedure('public.is_company_subscription_active(text)') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Proponer acciones IA empresa" ON public.ai_pending_actions;
    EXECUTE format(
      $p$
      CREATE POLICY "Proponer acciones IA empresa" ON public.ai_pending_actions
        FOR INSERT WITH CHECK (
          public.is_ai_module_operational()
          AND status = 'pendiente'
          AND decided_by IS NULL
          AND decided_at IS NULL
          AND execution_result IS NULL
          %s
          AND (
            public.is_superadmin()
            OR (
              empresa_id = public.current_user_empresa_id()
              AND public.is_company_subscription_active(empresa_id)
            )
          )
        )
      $p$,
      v_extra_insert_guard
    );
  END IF;

  DROP POLICY IF EXISTS "Bloquear update directo acciones IA" ON public.ai_pending_actions;
  CREATE POLICY "Bloquear update directo acciones IA" ON public.ai_pending_actions
    AS RESTRICTIVE FOR UPDATE USING (false) WITH CHECK (false);

  DROP POLICY IF EXISTS "Bloquear delete directo acciones IA" ON public.ai_pending_actions;
  CREATE POLICY "Bloquear delete directo acciones IA" ON public.ai_pending_actions
    AS RESTRICTIVE FOR DELETE USING (false);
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
--   * public.ai_runtime_control (en ai_maintenance_mode = true)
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


