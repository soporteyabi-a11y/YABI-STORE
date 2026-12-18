-- ============================================================================
-- YA'BI STORE — Migración Incremental Definitiva (H1–H7):
-- Concurrencia Distribuida, Bloqueo RLS, Idempotencia Comercial Real y Permisos
-- ESTADO: NO EJECUTADO AUTOMÁTICAMENTE (revisar y ejecutar manualmente en Supabase SQL Editor).
-- ORDEN DE DESPLIEGUE CONTROLADO (CON BARRERA CENTRALIZADA DE MANTENIMIENTO):
--   1) Ejecutar esta migración en Supabase SQL Editor.
--      * public.ai_runtime_control inicia en ai_maintenance_mode = true y
--        enforce_client_tag_on_direct_writes = true (fail-closed: clientes antiguos no pueden
--        ejecutar acciones IA ni escrituras directas legacy durante la ventana; POS/recibir_compra/
--        órdenes manuales siguen operando).
--   2) Desplegar frontend actualizado en Render (con cabecera X-Client-Info: yabi-web-f3).
--   3) Verificar despliegue y ejecutar en Supabase SQL Editor (o como superadmin):
--        SELECT public.set_ai_maintenance_mode_yabi(false, NULL, 'yabi-web-f3', true);
-- DEPENDENCIAS: Requiere tablas y funciones previas de supabase_schema.sql / ai_ecosystem_migration.sql:
--   public.ai_pending_actions, public.ai_agent_logs, public.usuarios, public.empresas,
--   public.compras, public.productos, public.ventas,
--   public.current_user_empresa_id(), public.is_superadmin(),
--   public.is_company_admin(), public.is_company_subscription_active(TEXT).
-- ============================================================================

-- 0. PRECONDICIONES EJECUTABLES (detiene la migración antes de realizar cambios parciales)
DO $$
DECLARE
  v_missing TEXT[];
  v_bad_count INTEGER;
  v_dup_count INTEGER;
  v_col RECORD;
  v_fn RECORD;
  v_trg RECORD;
  v_idx RECORD;
  v_chk RECORD;
BEGIN
  -- 0.1 Extensión / generador UUID requerido
  IF to_regprocedure('gen_random_uuid()') IS NULL
     AND NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto') THEN
    RAISE EXCEPTION 'PRECONDICION FALLIDA: Falta la función gen_random_uuid() / extensión pgcrypto.';
  END IF;

  -- 0.2 Tablas base obligatorias
  SELECT array_agg(req_tbl)
  INTO v_missing
  FROM unnest(ARRAY[
    'public.empresas',
    'public.usuarios',
    'public.productos',
    'public.compras',
    'public.ventas',
    'public.ai_pending_actions',
    'public.ai_agent_logs'
  ]) AS req_tbl
  WHERE to_regclass(req_tbl) IS NULL;

  IF COALESCE(array_length(v_missing, 1), 0) > 0 THEN
    RAISE EXCEPTION 'PRECONDICION FALLIDA: Faltan tabla(s) base requerida(s): %', array_to_string(v_missing, ', ');
  END IF;

  -- 0.3 Columnas mínimas requeridas en tablas base
  SELECT array_agg(t || '.' || c)
  INTO v_missing
  FROM (VALUES
    ('empresas', 'id'), ('empresas', 'activa'),
    ('usuarios', 'uid'), ('usuarios', 'empresa_id'), ('usuarios', 'rol'), ('usuarios', 'email'),
    ('productos', 'id'), ('productos', 'empresa_id'), ('productos', 'nombre'), ('productos', 'precio'), ('productos', 'stock'),
    ('compras', 'id'), ('compras', 'empresa_id'), ('compras', 'orden'), ('compras', 'proveedor'), ('compras', 'producto_id'),
    ('compras', 'producto'), ('compras', 'qty'), ('compras', 'costo'), ('compras', 'total'), ('compras', 'fecha'),
    ('compras', 'estado'), ('compras', 'notas'), ('compras', 'created_at'),
    ('ventas', 'id'), ('ventas', 'empresa_id'), ('ventas', 'orden'), ('ventas', 'items'), ('ventas', 'producto_id'),
    ('ventas', 'producto'), ('ventas', 'qty'), ('ventas', 'estado'), ('ventas', 'motivo_devolucion'), ('ventas', 'stock_reingresado'),
    ('ai_pending_actions', 'id'), ('ai_pending_actions', 'empresa_id'), ('ai_pending_actions', 'proposed_by_agent'),
    ('ai_pending_actions', 'permission_level'), ('ai_pending_actions', 'action_type'), ('ai_pending_actions', 'payload'),
    ('ai_pending_actions', 'status'), ('ai_pending_actions', 'created_at'), ('ai_pending_actions', 'decided_by'),
    ('ai_pending_actions', 'decided_at'), ('ai_pending_actions', 'execution_result'),
    ('ai_agent_logs', 'id'), ('ai_agent_logs', 'empresa_id'), ('ai_agent_logs', 'agent_id'),
    ('ai_agent_logs', 'permission_level'), ('ai_agent_logs', 'actor_uid'), ('ai_agent_logs', 'actor_email'),
    ('ai_agent_logs', 'actor_role'), ('ai_agent_logs', 'action'), ('ai_agent_logs', 'summary'),
    ('ai_agent_logs', 'status'), ('ai_agent_logs', 'prompt_tokens'), ('ai_agent_logs', 'output_tokens'),
    ('ai_agent_logs', 'total_tokens'), ('ai_agent_logs', 'estimated_cost_usd'), ('ai_agent_logs', 'created_at')
  ) AS req(t, c)
  WHERE NOT EXISTS (
    SELECT 1 FROM information_schema.columns ic
    WHERE ic.table_schema = 'public' AND ic.table_name = req.t AND ic.column_name = req.c
  );

  IF COALESCE(array_length(v_missing, 1), 0) > 0 THEN
    RAISE EXCEPTION 'PRECONDICION FALLIDA: Faltan columna(s) requerida(s): %', array_to_string(v_missing, ', ');
  END IF;

  -- 0.4 Funciones helper RLS obligatorias y verificación de tipo de retorno
  IF to_regprocedure('public.current_user_empresa_id()') IS NULL
     OR (SELECT pg_get_function_result(to_regprocedure('public.current_user_empresa_id()'))) <> 'text' THEN
    RAISE EXCEPTION 'PRECONDICION FALLIDA: Falta public.current_user_empresa_id() RETURNS text o firma incompatible.';
  END IF;

  IF to_regprocedure('public.is_superadmin()') IS NULL
     OR (SELECT pg_get_function_result(to_regprocedure('public.is_superadmin()'))) <> 'boolean' THEN
    RAISE EXCEPTION 'PRECONDICION FALLIDA: Falta public.is_superadmin() RETURNS boolean o firma incompatible.';
  END IF;

  IF to_regprocedure('public.is_company_admin()') IS NULL
     OR (SELECT pg_get_function_result(to_regprocedure('public.is_company_admin()'))) <> 'boolean' THEN
    RAISE EXCEPTION 'PRECONDICION FALLIDA: Falta public.is_company_admin() RETURNS boolean o firma incompatible.';
  END IF;

  IF to_regprocedure('public.is_company_subscription_active(text)') IS NULL
     OR (SELECT pg_get_function_result(to_regprocedure('public.is_company_subscription_active(text)'))) <> 'boolean' THEN
    RAISE EXCEPTION 'PRECONDICION FALLIDA: Falta public.is_company_subscription_active(text) RETURNS boolean o firma incompatible.';
  END IF;

  -- 0.5 Compatibilidad de estados existentes y restricciones CHECK actuales en ai_pending_actions
  SELECT count(*)::integer
  INTO v_bad_count
  FROM public.ai_pending_actions
  WHERE status IS NULL
     OR status NOT IN ('pendiente', 'aprobada', 'en_ejecucion', 'ejecutada', 'fallida', 'rechazada');

  IF v_bad_count > 0 THEN
    RAISE EXCEPTION 'PRECONDICION FALLIDA: Existen % fila(s) en ai_pending_actions con status incompatible.', v_bad_count;
  END IF;

  FOR v_chk IN
    SELECT conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE conrelid = 'public.ai_pending_actions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* '\mstatus\M'
  LOOP
    IF v_chk.def !~* 'status' OR v_chk.def ~* '(permission_level|proposed_by_agent|action_type)' THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: Restricción CHECK inesperada (%) que mezcla status con otras columnas: %', v_chk.conname, v_chk.def;
    END IF;
  END LOOP;

  -- 0.6 Compatibilidad de tipos en columnas aditivas/históricas si ya existen (reaplicación / parcial)
  FOR v_col IN
    SELECT req.tbl, req.col, req.expected_type, ic.data_type
    FROM (VALUES
      ('ai_pending_actions', 'operation_key', 'text'),
      ('ai_pending_actions', 'claimed_by', 'text'),
      ('ai_pending_actions', 'claimed_by_uid', 'uuid'),
      ('ai_pending_actions', 'claimed_at', 'timestamp with time zone'),
      ('ai_pending_actions', 'lease_expires_at', 'timestamp with time zone'),
      ('ai_pending_actions', 'execution_attempts', 'integer'),
      ('ai_pending_actions', 'commercial_ref_id', 'text'),
      ('ai_pending_actions', 'execution_error', 'text'),
      ('ai_pending_actions', 'updated_at', 'timestamp with time zone'),
      ('compras', 'ai_operation_key', 'text'),
      ('productos', 'updated_at', 'timestamp with time zone')
    ) AS req(tbl, col, expected_type)
    JOIN information_schema.columns ic
      ON ic.table_schema = 'public' AND ic.table_name = req.tbl AND ic.column_name = req.col
  LOOP
    IF v_col.data_type <> v_col.expected_type THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: La columna %.% tiene tipo "%" y se esperaba "%".',
        v_col.tbl, v_col.col, v_col.data_type, v_col.expected_type;
    END IF;
  END LOOP;

  -- 0.7 Verificación de duplicados previos si las columnas idempotentes ya existen
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'ai_pending_actions' AND column_name = 'operation_key'
  ) THEN
    SELECT count(*)::integer INTO v_dup_count
    FROM (
      SELECT empresa_id, operation_key
      FROM public.ai_pending_actions
      WHERE operation_key IS NOT NULL
      GROUP BY empresa_id, operation_key
      HAVING count(*) > 1
    ) d;
    IF v_dup_count > 0 THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: Existen % clave(s) (empresa_id, operation_key) duplicada(s) en ai_pending_actions.', v_dup_count;
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'compras' AND column_name = 'ai_operation_key'
  ) THEN
    SELECT count(*)::integer INTO v_dup_count
    FROM (
      SELECT empresa_id, ai_operation_key
      FROM public.compras
      WHERE ai_operation_key IS NOT NULL
      GROUP BY empresa_id, ai_operation_key
      HAVING count(*) > 1
    ) d;
    IF v_dup_count > 0 THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: Existen % clave(s) (empresa_id, ai_operation_key) duplicada(s) en compras.', v_dup_count;
    END IF;
  END IF;

  -- 0.8 Compatibilidad de ai_commercial_executions si fue conservada tras rollback operativo
  IF to_regclass('public.ai_commercial_executions') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'ai_commercial_executions' AND c.relkind IN ('r', 'p')
    ) THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: public.ai_commercial_executions existe pero no es una tabla.';
    END IF;

    SELECT array_agg(req_col)
    INTO v_missing
    FROM unnest(ARRAY[
      'id','empresa_id','operation_key','action_id','action_type','target_id',
      'commercial_ref_id','result_summary','result_payload','executed_by_uid','executed_by_email','created_at'
    ]) AS req_col
    WHERE NOT EXISTS (
      SELECT 1 FROM information_schema.columns ic
      WHERE ic.table_schema = 'public' AND ic.table_name = 'ai_commercial_executions' AND ic.column_name = req_col
    );
    IF COALESCE(array_length(v_missing, 1), 0) > 0 THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: public.ai_commercial_executions existente carece de columna(s): %', array_to_string(v_missing, ', ');
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conrelid = 'public.ai_commercial_executions'::regclass
        AND contype = 'u'
    ) THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: public.ai_commercial_executions existente no conserva restricción UNIQUE (empresa_id, operation_key).';
    END IF;
  END IF;

  -- 0.8b Compatibilidad de public.ai_runtime_control si fue conservada tras rollback o versión previa (p. ej. Staging id='global' / required_client_tag)
  IF to_regclass('public.ai_runtime_control') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = 'ai_runtime_control' AND c.relkind IN ('r', 'p')
    ) THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: public.ai_runtime_control existe pero no es una tabla.';
    END IF;

    SELECT array_agg(req_col)
    INTO v_missing
    FROM unnest(ARRAY['id', 'ai_maintenance_mode']) AS req_col
    WHERE NOT EXISTS (
      SELECT 1 FROM information_schema.columns ic
      WHERE ic.table_schema = 'public' AND ic.table_name = 'ai_runtime_control' AND ic.column_name = req_col
    );
    IF COALESCE(array_length(v_missing, 1), 0) > 0 THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: public.ai_runtime_control existente carece de columna(s) base: %', array_to_string(v_missing, ', ');
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns ic
      WHERE ic.table_schema = 'public'
        AND ic.table_name = 'ai_runtime_control'
        AND ic.column_name IN ('min_client_tag', 'required_client_tag')
    ) THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: public.ai_runtime_control existente no contiene min_client_tag ni required_client_tag.';
    END IF;

    FOR v_col IN
      SELECT req.col, req.expected_type, ic.data_type
      FROM (VALUES
        ('id', 'text'),
        ('ai_maintenance_mode', 'boolean'),
        ('min_client_tag', 'text'),
        ('required_client_tag', 'text'),
        ('enforce_client_tag_on_direct_writes', 'boolean'),
        ('ai_execution_enabled', 'boolean'),
        ('maintenance_reason', 'text'),
        ('updated_by', 'text'),
        ('updated_at', 'timestamp with time zone')
      ) AS req(col, expected_type)
      JOIN information_schema.columns ic
        ON ic.table_schema = 'public' AND ic.table_name = 'ai_runtime_control' AND ic.column_name = req.col
    LOOP
      IF v_col.data_type <> v_col.expected_type THEN
        RAISE EXCEPTION 'PRECONDICION FALLIDA: public.ai_runtime_control.% tiene tipo "%" y se esperaba "%".',
          v_col.col, v_col.data_type, v_col.expected_type;
      END IF;
    END LOOP;
  END IF;

  -- 0.9 Compatibilidad de índices y triggers que la migración creará o reemplazará
  FOR v_idx IN
    SELECT c.relname AS idx_name, tbl.relname AS table_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_index i ON i.indexrelid = c.oid
    JOIN pg_class tbl ON tbl.oid = i.indrelid
    WHERE n.nspname = 'public'
      AND c.relname IN (
        'idx_ai_actions_empresa_opkey',
        'idx_ai_actions_en_ejecucion_lease',
        'idx_ai_comm_exec_empresa_action',
        'idx_compras_empresa_ai_opkey'
      )
  LOOP
    IF (v_idx.idx_name IN ('idx_ai_actions_empresa_opkey','idx_ai_actions_en_ejecucion_lease') AND v_idx.table_name <> 'ai_pending_actions')
       OR (v_idx.idx_name = 'idx_ai_comm_exec_empresa_action' AND v_idx.table_name <> 'ai_commercial_executions')
       OR (v_idx.idx_name = 'idx_compras_empresa_ai_opkey' AND v_idx.table_name <> 'compras') THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: El índice % ya existe sobre la tabla inesperada %.', v_idx.idx_name, v_idx.table_name;
    END IF;
  END LOOP;

  SELECT t.tgname, p.proname
  INTO v_trg
  FROM pg_trigger t
  JOIN pg_proc p ON p.oid = t.tgfoid
  WHERE t.tgrelid = 'public.productos'::regclass
    AND t.tgname = 'trg_productos_touch_updated_at'
    AND NOT t.tgisinternal
  LIMIT 1;
  IF FOUND AND v_trg.proname <> 'touch_productos_updated_at_yabi' THEN
    RAISE EXCEPTION 'PRECONDICION FALLIDA: El trigger trg_productos_touch_updated_at ya existe apuntando a una función ajena (%).', v_trg.proname;
  END IF;

  -- 0.10 Verificar funciones preexistentes antes de CREATE OR REPLACE (evitar sobrescribir firmas ajenas)
  FOR v_fn IN
    SELECT p.proname,
           pg_get_function_identity_arguments(p.oid) AS args,
           pg_get_function_result(p.oid) AS ret
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN (
        'is_ai_module_operational',
        'assert_ai_module_operational_yabi',
        'is_compatible_yabi_client_header',
        'set_ai_maintenance_mode_yabi',
        'claim_ai_pending_action_yabi',
        'finalize_ai_pending_action_yabi',
        'recover_ai_pending_action_yabi',
        'create_ai_purchase_draft_yabi',
        'update_ai_product_price_yabi',
        'adjust_ai_product_stock_yabi',
        'cambiar_estado_venta_con_resultado_yabi',
        'touch_productos_updated_at_yabi'
      )
  LOOP
    IF v_fn.proname = 'touch_productos_updated_at_yabi' THEN
      IF v_fn.args <> '' OR v_fn.ret <> 'trigger' THEN
        RAISE EXCEPTION 'PRECONDICION FALLIDA: Función preexistente touch_productos_updated_at_yabi(%) RETURNS % incompatible.', v_fn.args, v_fn.ret;
      END IF;
    ELSIF v_fn.proname IN ('is_ai_module_operational', 'is_compatible_yabi_client_header') THEN
      IF v_fn.args <> '' OR v_fn.ret <> 'boolean' THEN
        RAISE EXCEPTION 'PRECONDICION FALLIDA: Función preexistente %(%) RETURNS % incompatible.', v_fn.proname, v_fn.args, v_fn.ret;
      END IF;
    ELSIF v_fn.proname = 'assert_ai_module_operational_yabi' THEN
      IF v_fn.args <> '' OR v_fn.ret <> 'void' THEN
        RAISE EXCEPTION 'PRECONDICION FALLIDA: Función preexistente assert_ai_module_operational_yabi(%) RETURNS % incompatible.', v_fn.args, v_fn.ret;
      END IF;
    ELSIF v_fn.ret <> 'jsonb'
       OR NOT (
         (v_fn.proname = 'set_ai_maintenance_mode_yabi' AND (
           v_fn.args = 'p_maintenance boolean, p_reason text, p_min_client_tag text, p_enforce_client_tag_on_direct_writes boolean'
           OR v_fn.args LIKE 'p_maintenance boolean, p_execution_enabled boolean%'
         ))
         OR (v_fn.proname = 'claim_ai_pending_action_yabi' AND v_fn.args = 'p_action_id text, p_empresa_id text, p_decision text, p_lease_seconds integer')
         OR (v_fn.proname = 'finalize_ai_pending_action_yabi' AND v_fn.args = 'p_action_id text, p_empresa_id text, p_final_status text, p_execution_result text, p_execution_error text, p_commercial_ref_id text')
         OR (v_fn.proname = 'recover_ai_pending_action_yabi' AND v_fn.args IN (
              'p_action_id text, p_empresa_id text, p_resolution text, p_execution_result text, p_execution_error text, p_commercial_ref_id text',
              'p_action_id text, p_empresa_id text, p_resolution text, p_execution_result text, p_execution_error text, p_commercial_ref_id text, p_superadmin_override boolean'
            ))
         OR (v_fn.proname = 'create_ai_purchase_draft_yabi' AND v_fn.args = 'p_action_id text, p_empresa_id text, p_purchase_id text, p_orden text, p_proveedor text, p_producto_id text, p_producto text, p_qty integer, p_costo numeric, p_total numeric, p_fecha date, p_notas text')
         OR (v_fn.proname = 'update_ai_product_price_yabi' AND v_fn.args = 'p_action_id text, p_empresa_id text, p_producto_id text, p_nuevo_precio numeric')
         OR (v_fn.proname = 'adjust_ai_product_stock_yabi' AND v_fn.args = 'p_action_id text, p_empresa_id text, p_producto_id text, p_target_stock integer, p_baseline_stock integer')
         OR (v_fn.proname = 'cambiar_estado_venta_con_resultado_yabi' AND v_fn.args = 'p_empresa_id text, p_venta_id text, p_nuevo_estado text, p_reingresar_stock boolean, p_motivo text, p_action_id text')
       ) THEN
      RAISE EXCEPTION 'PRECONDICION FALLIDA: Función preexistente %.%(%) RETURNS % incompatible.', 'public', v_fn.proname, v_fn.args, v_fn.ret;
    END IF;
  END LOOP;
END $$;

-- 1. Columnas aditivas para bloqueo distribuido, idempotencia y recuperación en ai_pending_actions
ALTER TABLE public.ai_pending_actions
  ADD COLUMN IF NOT EXISTS operation_key TEXT,
  ADD COLUMN IF NOT EXISTS claimed_by TEXT,
  ADD COLUMN IF NOT EXISTS claimed_by_uid UUID,
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS execution_attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS commercial_ref_id TEXT,
  ADD COLUMN IF NOT EXISTS execution_error TEXT,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Backfill seguro de operation_key para registros existentes sin clave estable
UPDATE public.ai_pending_actions
SET operation_key = 'aiop_' || id
WHERE operation_key IS NULL OR trim(operation_key) = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_ai_actions_empresa_opkey
  ON public.ai_pending_actions (empresa_id, operation_key)
  WHERE operation_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ai_actions_en_ejecucion_lease
  ON public.ai_pending_actions (empresa_id, status, lease_expires_at)
  WHERE status = 'en_ejecucion';

-- 2. Ampliar CHECK de status ANTES de migrar filas legacy 'aprobada' -> 'en_ejecucion'
DO $$
DECLARE
  c_name TEXT;
BEGIN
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
    CHECK (status IN ('pendiente', 'aprobada', 'en_ejecucion', 'ejecutada', 'fallida', 'rechazada'));
END $$;

-- H3: Normalizar filas legacy en 'aprobada' hacia 'en_ejecucion' para exigir verificación antes de finalizar/re-ejecutar
UPDATE public.ai_pending_actions
SET status = 'en_ejecucion',
    execution_attempts = GREATEST(COALESCE(execution_attempts, 0), 1),
    execution_error = COALESCE(
      NULLIF(trim(execution_error), ''),
      'Migrada desde estado aprobada previo; verificar resultado comercial antes de cerrar.'
    ),
    updated_at = now()
WHERE status = 'aprobada';

-- 3. H5: Ledger transaccional en PostgreSQL para idempotencia y trazabilidad de ejecuciones comerciales IA
CREATE TABLE IF NOT EXISTS public.ai_commercial_executions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  operation_key TEXT NOT NULL,
  action_id TEXT NOT NULL,
  action_type TEXT NOT NULL,
  target_id TEXT,
  commercial_ref_id TEXT,
  result_summary TEXT,
  result_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  executed_by_uid UUID,
  executed_by_email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, operation_key)
);

CREATE INDEX IF NOT EXISTS idx_ai_comm_exec_empresa_action
  ON public.ai_commercial_executions (empresa_id, action_id, created_at DESC);

ALTER TABLE public.ai_commercial_executions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ai_commercial_executions FROM PUBLIC, anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.ai_commercial_executions FROM authenticated;
GRANT SELECT ON public.ai_commercial_executions TO authenticated;

DROP POLICY IF EXISTS "Lectura ejecuciones comerciales IA empresa" ON public.ai_commercial_executions;
CREATE POLICY "Lectura ejecuciones comerciales IA empresa" ON public.ai_commercial_executions
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "Bloquear insert directo ledger IA" ON public.ai_commercial_executions;
CREATE POLICY "Bloquear insert directo ledger IA" ON public.ai_commercial_executions
  AS RESTRICTIVE FOR INSERT WITH CHECK (false);

DROP POLICY IF EXISTS "Bloquear update directo ledger IA" ON public.ai_commercial_executions;
CREATE POLICY "Bloquear update directo ledger IA" ON public.ai_commercial_executions
  AS RESTRICTIVE FOR UPDATE USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "Bloquear delete directo ledger IA" ON public.ai_commercial_executions;
CREATE POLICY "Bloquear delete directo ledger IA" ON public.ai_commercial_executions
  AS RESTRICTIVE FOR DELETE USING (false);

-- 4. H5: Clave de operación IA única por empresa en public.compras
ALTER TABLE public.compras
  ADD COLUMN IF NOT EXISTS ai_operation_key TEXT;

-- Backfill seguro solo cuando no genera duplicados previos en compras ya etiquetadas en notas
WITH tagged AS (
  SELECT
    c.id,
    c.empresa_id,
    substring(c.notas FROM '\[ai_op:([^\]]+)\]') AS op_key,
    ROW_NUMBER() OVER (
      PARTITION BY c.empresa_id, substring(c.notas FROM '\[ai_op:([^\]]+)\]')
      ORDER BY c.created_at ASC, c.id ASC
    ) AS rn
  FROM public.compras c
  WHERE c.ai_operation_key IS NULL
    AND c.notas ~ '\[ai_op:[^\]]+\]'
)
UPDATE public.compras comp
SET ai_operation_key = t.op_key
FROM tagged t
WHERE comp.id = t.id
  AND t.rn = 1
  AND NOT EXISTS (
    SELECT 1 FROM public.compras existing
    WHERE existing.empresa_id = comp.empresa_id
      AND existing.ai_operation_key = t.op_key
      AND existing.id <> comp.id
  );

CREATE UNIQUE INDEX IF NOT EXISTS idx_compras_empresa_ai_opkey
  ON public.compras (empresa_id, ai_operation_key)
  WHERE ai_operation_key IS NOT NULL;

-- 4b. Barrera centralizada de mantenimiento y compatibilidad de versión de cliente (fail-closed)
CREATE TABLE IF NOT EXISTS public.ai_runtime_control (
  id TEXT PRIMARY KEY CHECK (id = 'singleton'),
  ai_maintenance_mode BOOLEAN NOT NULL DEFAULT true,
  min_client_tag TEXT NOT NULL DEFAULT 'yabi-web-f3',
  enforce_client_tag_on_direct_writes BOOLEAN NOT NULL DEFAULT true,
  maintenance_reason TEXT,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Normalización idempotente si existía esquema previo (p. ej. id='global', required_client_tag, ai_execution_enabled)
ALTER TABLE public.ai_runtime_control
  ADD COLUMN IF NOT EXISTS ai_maintenance_mode BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS min_client_tag TEXT NOT NULL DEFAULT 'yabi-web-f3',
  ADD COLUMN IF NOT EXISTS enforce_client_tag_on_direct_writes BOOLEAN NOT NULL DEFAULT true,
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
  true,
  'Ventana de mantenimiento Fase 3: actualizando esquema SQL y clientes PWA antes de reabrir acciones IA.',
  'migration_fase3_init',
  now()
)
ON CONFLICT (id) DO UPDATE
SET ai_maintenance_mode = true,
    min_client_tag = COALESCE(NULLIF(trim(ai_runtime_control.min_client_tag), ''), 'yabi-web-f3'),
    enforce_client_tag_on_direct_writes = true,
    maintenance_reason = 'Ventana de mantenimiento Fase 3: actualizando esquema SQL y clientes PWA antes de reabrir acciones IA.',
    updated_by = 'migration_fase3_init',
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

CREATE OR REPLACE FUNCTION public.assert_ai_module_operational_yabi()
RETURNS VOID
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ctrl RECORD;
BEGIN
  IF public.is_ai_module_operational() THEN
    RETURN;
  END IF;

  SELECT ai_maintenance_mode, min_client_tag, maintenance_reason
  INTO v_ctrl
  FROM public.ai_runtime_control
  WHERE id = 'singleton'
  LIMIT 1;

  IF NOT FOUND OR v_ctrl.ai_maintenance_mode IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'MANTENIMIENTO_IA: %', COALESCE(
      NULLIF(trim(COALESCE(v_ctrl.maintenance_reason, '')), ''),
      'El módulo de acciones IA está en mantenimiento temporal mientras se sincroniza la base de datos y la aplicación.'
    );
  END IF;

  RAISE EXCEPTION 'CLIENTE_DESACTUALIZADO: Tu navegador tiene una versión antigua de YA''BI Store (se requiere %). Recarga la aplicación para continuar.', COALESCE(
    NULLIF(trim(COALESCE(v_ctrl.min_client_tag, '')), ''),
    'yabi-web-f3'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.assert_ai_module_operational_yabi() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_ai_module_operational_yabi() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_compatible_yabi_client_header()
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
  SELECT enforce_client_tag_on_direct_writes, min_client_tag
  INTO v_ctrl
  FROM public.ai_runtime_control
  WHERE id = 'singleton'
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_ctrl.enforce_client_tag_on_direct_writes = false THEN
    RETURN true;
  END IF;

  IF NULLIF(trim(COALESCE(v_ctrl.min_client_tag, '')), '') IS NULL THEN
    RETURN true;
  END IF;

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

  RETURN (
    v_client_info = v_ctrl.min_client_tag
    OR v_client_info LIKE v_ctrl.min_client_tag || '/%'
    OR v_client_info LIKE v_ctrl.min_client_tag || ';%'
    OR v_client_info LIKE v_ctrl.min_client_tag || '-%'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_compatible_yabi_client_header() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_compatible_yabi_client_header() TO authenticated, service_role;

-- Retirar cualquier sobrecarga previa de set_ai_maintenance_mode_yabi antes de instalar la firma canónica Fase 3
DO $$
DECLARE
  v_old RECORD;
BEGIN
  FOR v_old IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'set_ai_maintenance_mode_yabi'
      AND pg_get_function_identity_arguments(p.oid) <> 'p_maintenance boolean, p_reason text, p_min_client_tag text, p_enforce_client_tag_on_direct_writes boolean'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', v_old.sig);
    EXECUTE format('DROP FUNCTION %s', v_old.sig);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.set_ai_maintenance_mode_yabi(
  p_maintenance BOOLEAN,
  p_reason TEXT DEFAULT NULL,
  p_min_client_tag TEXT DEFAULT NULL,
  p_enforce_client_tag_on_direct_writes BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user RECORD;
  v_actor TEXT;
  v_row public.ai_runtime_control%ROWTYPE;
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT uid, rol, email INTO v_user FROM public.usuarios WHERE uid = v_uid LIMIT 1;
    IF NOT FOUND OR v_user.rol <> 'superadmin' THEN
      RAISE EXCEPTION 'No autorizado: solo superadmin puede cambiar el modo de mantenimiento IA.';
    END IF;
    v_actor := COALESCE(NULLIF(trim(v_user.email), ''), v_uid::text);
  ELSE
    IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
      RAISE EXCEPTION 'No autorizado: requiere sesión superadmin o rol administrativo de servidor.';
    END IF;
    v_actor := current_user;
  END IF;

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
    COALESCE(p_maintenance, true),
    COALESCE(NULLIF(trim(COALESCE(p_min_client_tag, '')), ''), 'yabi-web-f3'),
    COALESCE(p_enforce_client_tag_on_direct_writes, true),
    NULLIF(trim(COALESCE(p_reason, '')), ''),
    v_actor,
    now()
  )
  ON CONFLICT (id) DO UPDATE
  SET ai_maintenance_mode = COALESCE(p_maintenance, ai_runtime_control.ai_maintenance_mode),
      min_client_tag = COALESCE(NULLIF(trim(COALESCE(p_min_client_tag, '')), ''), ai_runtime_control.min_client_tag),
      enforce_client_tag_on_direct_writes = COALESCE(p_enforce_client_tag_on_direct_writes, ai_runtime_control.enforce_client_tag_on_direct_writes),
      maintenance_reason = CASE
        WHEN COALESCE(p_maintenance, ai_runtime_control.ai_maintenance_mode) = false AND p_reason IS NULL THEN NULL
        WHEN p_reason IS NOT NULL THEN NULLIF(trim(p_reason), '')
        ELSE ai_runtime_control.maintenance_reason
      END,
      updated_by = v_actor,
      updated_at = now()
  RETURNING * INTO v_row;

  RETURN jsonb_build_object(
    'ok', true,
    'control', to_jsonb(v_row)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_ai_maintenance_mode_yabi(BOOLEAN, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_ai_maintenance_mode_yabi(BOOLEAN, TEXT, TEXT, BOOLEAN) TO authenticated, service_role;

-- 5. H2 + Barrera de versión/mantenimiento: Bloquear UPDATE/DELETE directos sobre public.ai_pending_actions
--    y endurecer INSERT incluso para superadmin (sin falsificar estados ni metadatos ni evadir mantenimiento).
ALTER TABLE public.ai_pending_actions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Proponer acciones IA empresa" ON public.ai_pending_actions;
CREATE POLICY "Proponer acciones IA empresa" ON public.ai_pending_actions
  FOR INSERT WITH CHECK (
    public.is_ai_module_operational()
    AND status = 'pendiente'
    AND decided_by IS NULL
    AND decided_at IS NULL
    AND execution_result IS NULL
    AND claimed_by IS NULL
    AND claimed_by_uid IS NULL
    AND claimed_at IS NULL
    AND lease_expires_at IS NULL
    AND COALESCE(execution_attempts, 0) = 0
    AND commercial_ref_id IS NULL
    AND execution_error IS NULL
    AND (operation_key IS NULL OR operation_key = 'aiop_' || id)
    AND (
      public.is_superadmin()
      OR (
        empresa_id = public.current_user_empresa_id()
        AND public.is_company_subscription_active(empresa_id)
      )
    )
  );

DO $$
DECLARE
  v_pol RECORD;
BEGIN
  FOR v_pol IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'ai_pending_actions'
      AND cmd IN ('UPDATE', 'DELETE', 'ALL')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.ai_pending_actions', v_pol.policyname);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "Bloquear update directo acciones IA" ON public.ai_pending_actions;
CREATE POLICY "Bloquear update directo acciones IA" ON public.ai_pending_actions
  AS RESTRICTIVE FOR UPDATE USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "Bloquear delete directo acciones IA" ON public.ai_pending_actions;
CREATE POLICY "Bloquear delete directo acciones IA" ON public.ai_pending_actions
  AS RESTRICTIVE FOR DELETE USING (false);

REVOKE UPDATE, DELETE ON public.ai_pending_actions FROM authenticated, anon, PUBLIC;
GRANT SELECT, INSERT ON public.ai_pending_actions TO authenticated;

-- 5b. Bloquear RPC legacy de ventas y exigir cliente compatible en escrituras directas RLS
--     (NO afecta RPCs SECURITY DEFINER: registrar_venta_pos, recibir_compra ni cambiar_estado_venta_con_resultado_yabi)
DO $$
BEGIN
  IF to_regprocedure('public.cambiar_estado_venta_yabi(text,text,text,boolean,text)') IS NOT NULL THEN
    REVOKE ALL ON FUNCTION public.cambiar_estado_venta_yabi(TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.cambiar_estado_venta_yabi(TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO service_role;
  END IF;
END $$;

DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 insert productos" ON public.productos;
CREATE POLICY "Exigir cliente compatible Fase 3 insert productos" ON public.productos
  AS RESTRICTIVE FOR INSERT WITH CHECK (public.is_compatible_yabi_client_header());

DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 update productos" ON public.productos;
CREATE POLICY "Exigir cliente compatible Fase 3 update productos" ON public.productos
  AS RESTRICTIVE FOR UPDATE USING (public.is_compatible_yabi_client_header()) WITH CHECK (public.is_compatible_yabi_client_header());

DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 delete productos" ON public.productos;
CREATE POLICY "Exigir cliente compatible Fase 3 delete productos" ON public.productos
  AS RESTRICTIVE FOR DELETE USING (public.is_compatible_yabi_client_header());

DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 insert compras" ON public.compras;
CREATE POLICY "Exigir cliente compatible Fase 3 insert compras" ON public.compras
  AS RESTRICTIVE FOR INSERT WITH CHECK (public.is_compatible_yabi_client_header());

DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 update compras" ON public.compras;
CREATE POLICY "Exigir cliente compatible Fase 3 update compras" ON public.compras
  AS RESTRICTIVE FOR UPDATE USING (public.is_compatible_yabi_client_header()) WITH CHECK (public.is_compatible_yabi_client_header());

DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 delete compras" ON public.compras;
CREATE POLICY "Exigir cliente compatible Fase 3 delete compras" ON public.compras
  AS RESTRICTIVE FOR DELETE USING (public.is_compatible_yabi_client_header());

DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 insert ventas" ON public.ventas;
CREATE POLICY "Exigir cliente compatible Fase 3 insert ventas" ON public.ventas
  AS RESTRICTIVE FOR INSERT WITH CHECK (public.is_compatible_yabi_client_header());

DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 update ventas" ON public.ventas;
CREATE POLICY "Exigir cliente compatible Fase 3 update ventas" ON public.ventas
  AS RESTRICTIVE FOR UPDATE USING (public.is_compatible_yabi_client_header()) WITH CHECK (public.is_compatible_yabi_client_header());

DROP POLICY IF EXISTS "Exigir cliente compatible Fase 3 delete ventas" ON public.ventas;
CREATE POLICY "Exigir cliente compatible Fase 3 delete ventas" ON public.ventas
  AS RESTRICTIVE FOR DELETE USING (public.is_compatible_yabi_client_header());

-- 6. RPC transaccional de reclamo exclusivo (Exclusión mutua distribuida con FOR UPDATE)
CREATE OR REPLACE FUNCTION public.claim_ai_pending_action_yabi(
  p_action_id TEXT,
  p_empresa_id TEXT,
  p_decision TEXT DEFAULT 'approve',
  p_lease_seconds INTEGER DEFAULT 120
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user RECORD;
  v_act RECORD;
  v_clean_id TEXT := NULLIF(trim(COALESCE(p_action_id, '')), '');
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_decision TEXT := lower(trim(COALESCE(p_decision, 'approve')));
  v_lease_secs INTEGER := GREATEST(30, LEAST(COALESCE(p_lease_seconds, 120), 600));
  v_actor_email TEXT;
  v_updated public.ai_pending_actions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para autorizar acciones IA.';
  END IF;

  PERFORM public.assert_ai_module_operational_yabi();

  IF v_clean_id IS NULL OR v_clean_emp IS NULL THEN
    RAISE EXCEPTION 'Identificador de acción IA y empresa requeridos.';
  END IF;

  IF v_decision NOT IN ('approve', 'reject') THEN
    RAISE EXCEPTION 'Decisión inválida: solo se permite approve o reject.';
  END IF;

  SELECT uid, rol, empresa_id, email
  INTO v_user
  FROM public.usuarios
  WHERE uid = v_uid
  LIMIT 1;

  IF NOT FOUND OR v_user.rol NOT IN ('superadmin', 'admin') THEN
    RAISE EXCEPTION 'No autorizado: solo administradores o el propietario pueden aprobar o rechazar acciones IA.';
  END IF;

  IF v_user.rol <> 'superadmin' AND v_user.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'No autorizado para operar acciones IA de otra empresa.';
  END IF;

  IF v_user.rol <> 'superadmin' AND NOT public.is_company_subscription_active(v_clean_emp) THEN
    RAISE EXCEPTION 'Tu suscripción está pausada o vencida. Activa tu plan para autorizar acciones IA.';
  END IF;

  v_actor_email := COALESCE(NULLIF(trim(v_user.email), ''), v_uid::text);

  -- Bloqueo exclusivo de fila: serializa administradores concurrentes
  SELECT *
  INTO v_act
  FROM public.ai_pending_actions
  WHERE id = v_clean_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'claimed', false,
      'code', 'NOT_FOUND',
      'error', 'La acción IA no existe en Supabase (pudo haberse creado sin conexión o aún no está sincronizada).'
    );
  END IF;

  IF v_act.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'La acción IA pertenece a otra empresa y no puede ejecutarse desde esta tienda.';
  END IF;

  IF v_decision = 'reject' THEN
    IF v_act.status <> 'pendiente' THEN
      RETURN jsonb_build_object(
        'claimed', false,
        'code', CASE WHEN v_act.status = 'en_ejecucion' THEN 'ALREADY_IN_EXECUTION' ELSE 'ALREADY_PROCESSED' END,
        'currentStatus', v_act.status,
        'claimedBy', v_act.claimed_by,
        'leaseExpiresAt', v_act.lease_expires_at,
        'error', format('La acción IA ya se encuentra en estado "%s" y no puede rechazarse.', v_act.status),
        'action', to_jsonb(v_act)
      );
    END IF;

    UPDATE public.ai_pending_actions
    SET status = 'rechazada',
        decided_by = v_actor_email,
        decided_at = now(),
        execution_result = 'Rechazada por administrador autorizado.',
        execution_error = NULL,
        updated_at = now()
    WHERE id = v_clean_id AND empresa_id = v_clean_emp AND status = 'pendiente'
    RETURNING * INTO v_updated;

    RETURN jsonb_build_object(
      'claimed', true,
      'code', 'REJECTED',
      'actorEmail', v_actor_email,
      'actorRole', v_user.rol,
      'action', to_jsonb(v_updated)
    );
  END IF;

  -- Solo se puede reclamar estrictamente desde 'pendiente'
  IF v_act.status <> 'pendiente' THEN
    RETURN jsonb_build_object(
      'claimed', false,
      'code', CASE WHEN v_act.status = 'en_ejecucion' THEN 'ALREADY_IN_EXECUTION' ELSE 'ALREADY_PROCESSED' END,
      'currentStatus', v_act.status,
      'claimedBy', v_act.claimed_by,
      'claimedAt', v_act.claimed_at,
      'leaseExpiresAt', v_act.lease_expires_at,
      'error', CASE
        WHEN v_act.status = 'en_ejecucion' THEN
          format('Esta acción ya fue reclamada y está en ejecución por %s.', COALESCE(v_act.claimed_by, 'otro administrador'))
        ELSE
          format('Esta acción IA ya fue procesada previamente (estado actual: %s).', v_act.status)
      END,
      'action', to_jsonb(v_act)
    );
  END IF;

  UPDATE public.ai_pending_actions
  SET status = 'en_ejecucion',
      operation_key = COALESCE(NULLIF(trim(operation_key), ''), 'aiop_' || id),
      claimed_by = v_actor_email,
      claimed_by_uid = v_uid,
      claimed_at = now(),
      lease_expires_at = now() + make_interval(secs => v_lease_secs),
      execution_attempts = COALESCE(execution_attempts, 0) + 1,
      execution_error = NULL,
      updated_at = now()
  WHERE id = v_clean_id AND empresa_id = v_clean_emp AND status = 'pendiente'
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'claimed', true,
    'code', 'CLAIMED',
    'actorEmail', v_actor_email,
    'actorRole', v_user.rol,
    'operationKey', v_updated.operation_key,
    'executionAttempts', v_updated.execution_attempts,
    'action', to_jsonb(v_updated)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_ai_pending_action_yabi(TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_ai_pending_action_yabi(TEXT, TEXT, TEXT, INTEGER) TO authenticated, service_role;

-- 7. H3 + H6: RPC transaccional de cierre estricto (solo desde en_ejecucion con reclamo y lease válidos)
CREATE OR REPLACE FUNCTION public.finalize_ai_pending_action_yabi(
  p_action_id TEXT,
  p_empresa_id TEXT,
  p_final_status TEXT,
  p_execution_result TEXT DEFAULT NULL,
  p_execution_error TEXT DEFAULT NULL,
  p_commercial_ref_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user RECORD;
  v_act RECORD;
  v_exec RECORD;
  v_existing_purchase RECORD;
  v_clean_id TEXT := NULLIF(trim(COALESCE(p_action_id, '')), '');
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_status TEXT := lower(trim(COALESCE(p_final_status, '')));
  v_actor_email TEXT;
  v_op_key TEXT;
  v_has_commercial_exec BOOLEAN := false;
  v_superadmin_override BOOLEAN := false;
  v_updated public.ai_pending_actions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para finalizar acciones IA.';
  END IF;
  PERFORM public.assert_ai_module_operational_yabi();
  IF v_clean_id IS NULL OR v_clean_emp IS NULL THEN
    RAISE EXCEPTION 'Identificador de acción IA y empresa requeridos.';
  END IF;
  IF v_status NOT IN ('ejecutada', 'fallida') THEN
    RAISE EXCEPTION 'Estado final inválido para finalize_ai_pending_action_yabi: %', v_status;
  END IF;

  SELECT uid, rol, empresa_id, email
  INTO v_user
  FROM public.usuarios
  WHERE uid = v_uid
  LIMIT 1;

  IF NOT FOUND OR v_user.rol NOT IN ('superadmin', 'admin') THEN
    RAISE EXCEPTION 'No autorizado: solo administradores pueden finalizar acciones IA.';
  END IF;
  IF v_user.rol <> 'superadmin' AND v_user.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'No autorizado para finalizar acciones IA de otra empresa.';
  END IF;
  IF v_user.rol <> 'superadmin' AND NOT public.is_company_subscription_active(v_clean_emp) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida.';
  END IF;

  v_actor_email := COALESCE(NULLIF(trim(v_user.email), ''), v_uid::text);

  SELECT *
  INTO v_act
  FROM public.ai_pending_actions
  WHERE id = v_clean_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acción IA no encontrada en Supabase.';
  END IF;
  IF v_act.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'La acción IA pertenece a otra empresa.';
  END IF;

  v_op_key := COALESCE(NULLIF(trim(v_act.operation_key), ''), 'aiop_' || v_clean_id);

  SELECT * INTO v_exec
  FROM public.ai_commercial_executions
  WHERE empresa_id = v_clean_emp AND operation_key = v_op_key
  LIMIT 1;
  IF FOUND THEN
    v_has_commercial_exec := true;
  ELSIF v_act.action_type = 'create_purchase_draft' THEN
    SELECT * INTO v_existing_purchase
    FROM public.compras
    WHERE empresa_id = v_clean_emp
      AND (ai_operation_key = v_op_key OR notas ILIKE '%[ai_op:' || v_op_key || ']%')
    LIMIT 1;
    IF FOUND THEN
      v_has_commercial_exec := true;
    END IF;
  END IF;

  IF v_status = 'fallida' AND v_has_commercial_exec THEN
    RAISE EXCEPTION 'No se puede marcar como fallida: ya existe una ejecución comercial confirmada en base de datos para esta operación.';
  END IF;

  IF v_act.status = 'ejecutada' THEN
    IF v_status = 'ejecutada' THEN
      RETURN jsonb_build_object(
        'ok', true,
        'alreadyFinalized', true,
        'code', 'ALREADY_EXECUTED',
        'action', to_jsonb(v_act)
      );
    END IF;
    RAISE EXCEPTION 'La acción IA ya fue ejecutada y no puede marcarse como fallida.';
  END IF;

  IF v_act.status = 'fallida' AND v_status = 'fallida' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'alreadyFinalized', true,
      'code', 'ALREADY_FAILED',
      'action', to_jsonb(v_act)
    );
  END IF;

  IF v_act.status <> 'en_ejecucion' THEN
    RAISE EXCEPTION 'La acción debe estar en estado en_ejecucion para finalizarse (estado actual: %).', v_act.status;
  END IF;

  IF v_act.claimed_by_uid IS NULL THEN
    IF v_user.rol <> 'superadmin' THEN
      RAISE EXCEPTION 'La acción no tiene un reclamo válido asignado; usa recuperación tras verificar su resultado comercial.';
    END IF;
    v_superadmin_override := true;
  ELSIF v_act.claimed_by_uid IS DISTINCT FROM v_uid THEN
    IF v_user.rol <> 'superadmin' THEN
      RAISE EXCEPTION 'La acción está bloqueada por otro administrador (%).', COALESCE(v_act.claimed_by, 'admin');
    END IF;
    v_superadmin_override := true;
  ELSIF v_act.lease_expires_at IS NULL OR v_act.lease_expires_at <= now() THEN
    IF v_user.rol <> 'superadmin' THEN
      RAISE EXCEPTION 'El bloqueo temporal (lease) de esta acción expiró; usa "Verificar resultado y recuperar" para cerrar o reabrir sin duplicar.';
    END IF;
    v_superadmin_override := true;
  END IF;

  UPDATE public.ai_pending_actions
  SET status = v_status,
      decided_by = COALESCE(NULLIF(trim(decided_by), ''), v_actor_email),
      decided_at = now(),
      execution_result = CASE
        WHEN v_status = 'ejecutada' THEN COALESCE(NULLIF(trim(p_execution_result), ''), execution_result, 'Ejecutada')
        ELSE NULL
      END,
      execution_error = CASE
        WHEN v_status = 'fallida' THEN COALESCE(NULLIF(trim(p_execution_error), ''), 'Fallo confirmado antes de aplicar cambio comercial.')
        ELSE NULL
      END,
      commercial_ref_id = COALESCE(NULLIF(trim(p_commercial_ref_id), ''), commercial_ref_id),
      lease_expires_at = NULL,
      updated_at = now()
  WHERE id = v_clean_id AND empresa_id = v_clean_emp AND status = 'en_ejecucion'
  RETURNING * INTO v_updated;

  IF v_superadmin_override THEN
    INSERT INTO public.ai_agent_logs (
      id, empresa_id, agent_id, permission_level, actor_uid, actor_email, actor_role,
      action, summary, status, prompt_tokens, output_tokens, total_tokens, estimated_cost_usd, created_at
    ) VALUES (
      gen_random_uuid()::text,
      v_clean_emp,
      CASE WHEN v_act.proposed_by_agent IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad') THEN v_act.proposed_by_agent ELSE 'seguridad' END,
      CASE WHEN v_act.permission_level BETWEEN 1 AND 3 THEN v_act.permission_level ELSE 3 END,
      v_uid::text,
      v_actor_email,
      v_user.rol,
      'rpc_finalize_superadmin_override',
      format(
        'Override de superadmin al finalizar acción %s (%s -> %s; reclamo previo: %s, lease: %s) a las %s.',
        v_clean_id,
        v_act.status,
        v_status,
        COALESCE(v_act.claimed_by, 'sin_reclamo'),
        COALESCE(v_act.lease_expires_at::text, 'sin_lease'),
        now()::text
      ),
      'ok',
      0, 0, 0, 0,
      now()
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'alreadyFinalized', false,
    'superadminOverride', v_superadmin_override,
    'code', 'FINALIZED',
    'action', to_jsonb(v_updated)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.finalize_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated, service_role;

-- 8. H1 + H6: RPC transaccional de recuperación segura (valida ACTIVE_LEASE antes de cualquier resolución y registra auditoría)
DROP FUNCTION IF EXISTS public.recover_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.recover_ai_pending_action_yabi(
  p_action_id TEXT,
  p_empresa_id TEXT,
  p_resolution TEXT,
  p_execution_result TEXT DEFAULT NULL,
  p_execution_error TEXT DEFAULT NULL,
  p_commercial_ref_id TEXT DEFAULT NULL,
  p_superadmin_override BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user RECORD;
  v_act RECORD;
  v_exec RECORD;
  v_existing_purchase RECORD;
  v_clean_id TEXT := NULLIF(trim(COALESCE(p_action_id, '')), '');
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_res TEXT := lower(trim(COALESCE(p_resolution, '')));
  v_actor_email TEXT;
  v_op_key TEXT;
  v_has_commercial_exec BOOLEAN := false;
  v_ledger_ref TEXT;
  v_ledger_summary TEXT;
  v_is_superadmin_override BOOLEAN := false;
  v_updated public.ai_pending_actions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para recuperar acciones IA.';
  END IF;
  PERFORM public.assert_ai_module_operational_yabi();
  IF v_clean_id IS NULL OR v_clean_emp IS NULL THEN
    RAISE EXCEPTION 'Identificador de acción IA y empresa requeridos.';
  END IF;
  IF v_res NOT IN ('mark_executed', 'mark_failed', 'reopen_pending') THEN
    RAISE EXCEPTION 'Resolución inválida: usa mark_executed, mark_failed o reopen_pending.';
  END IF;

  SELECT uid, rol, empresa_id, email
  INTO v_user
  FROM public.usuarios
  WHERE uid = v_uid
  LIMIT 1;

  IF NOT FOUND OR v_user.rol NOT IN ('superadmin', 'admin') THEN
    RAISE EXCEPTION 'No autorizado: solo administradores pueden recuperar acciones IA.';
  END IF;
  IF v_user.rol <> 'superadmin' AND v_user.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'No autorizado para recuperar acciones IA de otra empresa.';
  END IF;
  IF v_user.rol <> 'superadmin' AND NOT public.is_company_subscription_active(v_clean_emp) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida.';
  END IF;

  v_actor_email := COALESCE(NULLIF(trim(v_user.email), ''), v_uid::text);

  SELECT *
  INTO v_act
  FROM public.ai_pending_actions
  WHERE id = v_clean_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Acción IA no encontrada en Supabase.';
  END IF;
  IF v_act.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'La acción IA pertenece a otra empresa.';
  END IF;

  -- H1: Verificar lease activo ANTES de cualquier resolución (incluyendo mark_executed)
  IF v_act.status = 'en_ejecucion'
     AND v_act.claimed_by_uid IS NOT NULL
     AND v_act.claimed_by_uid IS DISTINCT FROM v_uid
     AND v_act.lease_expires_at IS NOT NULL
     AND v_act.lease_expires_at > now() THEN
    IF NOT (v_user.rol = 'superadmin' AND COALESCE(p_superadmin_override, false) = true) THEN
      RETURN jsonb_build_object(
        'ok', false,
        'code', 'ACTIVE_LEASE',
        'claimedBy', v_act.claimed_by,
        'leaseExpiresAt', v_act.lease_expires_at,
        'error', format(
          'Otro administrador (%s) mantiene un bloqueo activo hasta %s.%s',
          COALESCE(v_act.claimed_by, 'admin'),
          v_act.lease_expires_at,
          CASE
            WHEN v_user.rol = 'superadmin' THEN ' Si necesitas intervenir antes del vencimiento, autoriza explícitamente el override de superadmin.'
            ELSE ''
          END
        ),
        'action', to_jsonb(v_act)
      );
    END IF;
    v_is_superadmin_override := true;
  END IF;

  v_op_key := COALESCE(NULLIF(trim(v_act.operation_key), ''), 'aiop_' || v_clean_id);

  SELECT * INTO v_exec
  FROM public.ai_commercial_executions
  WHERE empresa_id = v_clean_emp AND operation_key = v_op_key
  LIMIT 1;
  IF FOUND THEN
    v_has_commercial_exec := true;
    v_ledger_ref := v_exec.commercial_ref_id;
    v_ledger_summary := v_exec.result_summary;
  ELSIF v_act.action_type = 'create_purchase_draft' THEN
    SELECT * INTO v_existing_purchase
    FROM public.compras
    WHERE empresa_id = v_clean_emp
      AND (ai_operation_key = v_op_key OR notas ILIKE '%[ai_op:' || v_op_key || ']%')
    LIMIT 1;
    IF FOUND THEN
      v_has_commercial_exec := true;
      v_ledger_ref := v_existing_purchase.id;
      v_ledger_summary := format('Borrador de compra %s verificado en base de datos.', v_existing_purchase.orden);
    END IF;
  END IF;

  IF v_res = 'mark_executed' THEN
    IF v_act.status = 'ejecutada' THEN
      RETURN jsonb_build_object('ok', true, 'code', 'ALREADY_EXECUTED', 'action', to_jsonb(v_act));
    END IF;
    IF v_act.status NOT IN ('en_ejecucion', 'fallida') THEN
      RAISE EXCEPTION 'No se puede marcar como ejecutada desde estado "%".', v_act.status;
    END IF;

    UPDATE public.ai_pending_actions
    SET status = 'ejecutada',
        decided_by = COALESCE(NULLIF(trim(decided_by), ''), v_actor_email),
        decided_at = COALESCE(decided_at, now()),
        execution_result = COALESCE(
          NULLIF(trim(p_execution_result), ''),
          NULLIF(trim(v_ledger_summary), ''),
          'Confirmada tras verificación de resultado comercial.'
        ),
        execution_error = NULL,
        commercial_ref_id = COALESCE(
          NULLIF(trim(p_commercial_ref_id), ''),
          NULLIF(trim(v_ledger_ref), ''),
          commercial_ref_id
        ),
        lease_expires_at = NULL,
        updated_at = now()
    WHERE id = v_clean_id AND empresa_id = v_clean_emp
    RETURNING * INTO v_updated;
  ELSIF v_res = 'mark_failed' THEN
    IF v_has_commercial_exec THEN
      RAISE EXCEPTION 'No se puede marcar como fallida: ya existe una ejecución comercial confirmada en base de datos (%). Usa recuperación a ejecutada.', COALESCE(v_ledger_ref, v_op_key);
    END IF;
    IF v_act.status = 'fallida' THEN
      RETURN jsonb_build_object('ok', true, 'code', 'ALREADY_FAILED', 'action', to_jsonb(v_act));
    END IF;
    IF v_act.status <> 'en_ejecucion' THEN
      RAISE EXCEPTION 'Solo acciones interrumpidas en ejecución pueden marcarse como fallidas (estado actual: %).', v_act.status;
    END IF;

    UPDATE public.ai_pending_actions
    SET status = 'fallida',
        decided_by = COALESCE(NULLIF(trim(decided_by), ''), v_actor_email),
        decided_at = now(),
        execution_error = COALESCE(NULLIF(trim(p_execution_error), ''), 'Ejecución interrumpida; efecto comercial confirmado como no aplicado.'),
        commercial_ref_id = COALESCE(NULLIF(trim(p_commercial_ref_id), ''), commercial_ref_id),
        lease_expires_at = NULL,
        updated_at = now()
    WHERE id = v_clean_id AND empresa_id = v_clean_emp
    RETURNING * INTO v_updated;
  ELSE
    -- reopen_pending: solo tras verificar en PostgreSQL que NO existe ejecución comercial confirmada
    IF v_has_commercial_exec THEN
      RAISE EXCEPTION 'No se puede reabrir a pendiente: ya existe una ejecución comercial confirmada en base de datos (%).', COALESCE(v_ledger_ref, v_op_key);
    END IF;
    IF v_act.status = 'pendiente' AND v_act.claimed_by_uid IS NULL THEN
      RETURN jsonb_build_object('ok', true, 'code', 'ALREADY_PENDING', 'action', to_jsonb(v_act));
    END IF;
    IF v_act.status NOT IN ('en_ejecucion', 'fallida') THEN
      RAISE EXCEPTION 'No se puede reabrir a pendiente desde estado "%".', v_act.status;
    END IF;

    UPDATE public.ai_pending_actions
    SET status = 'pendiente',
        claimed_by = NULL,
        claimed_by_uid = NULL,
        claimed_at = NULL,
        lease_expires_at = NULL,
        decided_by = NULL,
        decided_at = NULL,
        execution_result = NULL,
        execution_error = COALESCE(NULLIF(trim(p_execution_error), ''), execution_error),
        updated_at = now()
    WHERE id = v_clean_id AND empresa_id = v_clean_emp
    RETURNING * INTO v_updated;
  END IF;

  INSERT INTO public.ai_agent_logs (
    id, empresa_id, agent_id, permission_level, actor_uid, actor_email, actor_role,
    action, summary, status, prompt_tokens, output_tokens, total_tokens, estimated_cost_usd, created_at
  ) VALUES (
    gen_random_uuid()::text,
    v_clean_emp,
    CASE WHEN v_act.proposed_by_agent IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad') THEN v_act.proposed_by_agent ELSE 'seguridad' END,
    CASE WHEN v_act.permission_level BETWEEN 1 AND 3 THEN v_act.permission_level ELSE 3 END,
    v_uid::text,
    v_actor_email,
    v_user.rol,
    CASE WHEN v_is_superadmin_override THEN 'rpc_action_recovered_superadmin_override' ELSE 'rpc_action_recovered:' || v_res END,
    format(
      'Recuperación RPC %s (%s -> %s)%s por %s a las %s. Ref: %s',
      v_clean_id,
      v_act.status,
      v_updated.status,
      CASE WHEN v_is_superadmin_override THEN format(' [OVERRIDE superadmin sobre lease activo de %s]', COALESCE(v_act.claimed_by, 'admin')) ELSE '' END,
      v_actor_email,
      now()::text,
      COALESCE(v_updated.commercial_ref_id, 'sin_ref')
    ),
    CASE WHEN v_res = 'mark_executed' THEN 'ok' ELSE 'error' END,
    0, 0, 0, 0,
    now()
  );

  RETURN jsonb_build_object(
    'ok', true,
    'superadminOverride', v_is_superadmin_override,
    'code', CASE
      WHEN v_res = 'mark_executed' THEN 'RECOVERED_EXECUTED'
      WHEN v_res = 'mark_failed' THEN 'MARKED_FAILED'
      ELSE 'REOPENED_PENDING'
    END,
    'action', to_jsonb(v_updated)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.recover_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recover_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO authenticated, service_role;

-- 9. H5A + H6: RPC atómica e idempotente para crear borrador de compra desde acción IA (nunca sobrescribe Recibida)
CREATE OR REPLACE FUNCTION public.create_ai_purchase_draft_yabi(
  p_action_id TEXT,
  p_empresa_id TEXT,
  p_purchase_id TEXT,
  p_orden TEXT,
  p_proveedor TEXT,
  p_producto_id TEXT,
  p_producto TEXT,
  p_qty INTEGER,
  p_costo NUMERIC,
  p_total NUMERIC,
  p_fecha DATE DEFAULT CURRENT_DATE,
  p_notas TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user RECORD;
  v_act RECORD;
  v_clean_id TEXT := NULLIF(trim(COALESCE(p_action_id, '')), '');
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_clean_pur_id TEXT := NULLIF(trim(COALESCE(p_purchase_id, '')), '');
  v_clean_orden TEXT := COALESCE(NULLIF(trim(COALESCE(p_orden, '')), ''), 'OC-201');
  v_clean_prod_id TEXT := NULLIF(trim(COALESCE(p_producto_id, '')), '');
  v_actor_email TEXT;
  v_op_key TEXT;
  v_exec RECORD;
  v_existing public.compras%ROWTYPE;
  v_created public.compras%ROWTYPE;
  v_qty INTEGER := GREATEST(1, COALESCE(p_qty, 1));
  v_costo NUMERIC := GREATEST(0, ROUND(COALESCE(p_costo, 0)::numeric, 2));
  v_total NUMERIC := GREATEST(0, ROUND(COALESCE(p_total, 0)::numeric, 2));
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para ejecutar compras IA.';
  END IF;
  PERFORM public.assert_ai_module_operational_yabi();
  IF v_clean_id IS NULL OR v_clean_emp IS NULL OR v_clean_pur_id IS NULL THEN
    RAISE EXCEPTION 'Identificador de acción IA, empresa y compra requeridos.';
  END IF;

  SELECT uid, rol, empresa_id, email
  INTO v_user
  FROM public.usuarios
  WHERE uid = v_uid
  LIMIT 1;

  IF NOT FOUND OR v_user.rol NOT IN ('superadmin', 'admin') THEN
    RAISE EXCEPTION 'No autorizado: solo administradores pueden crear órdenes de compra desde IA.';
  END IF;
  IF v_user.rol <> 'superadmin' AND v_user.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'No autorizado para operar compras de otra empresa.';
  END IF;
  IF v_user.rol <> 'superadmin' AND NOT public.is_company_subscription_active(v_clean_emp) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida.';
  END IF;

  v_actor_email := COALESCE(NULLIF(trim(v_user.email), ''), v_uid::text);

  SELECT *
  INTO v_act
  FROM public.ai_pending_actions
  WHERE id = v_clean_id
  FOR UPDATE;

  IF NOT FOUND OR v_act.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'La acción IA no existe o pertenece a otra empresa.';
  END IF;

  v_op_key := COALESCE(NULLIF(trim(v_act.operation_key), ''), 'aiop_' || v_clean_id);

  -- Si ya existe en compras por id, ai_operation_key o etiqueta legacy en notas (incluso si ya fue Recibida), devolver intacta sin sobrescribir
  SELECT *
  INTO v_existing
  FROM public.compras
  WHERE empresa_id = v_clean_emp
    AND (ai_operation_key = v_op_key OR id = v_clean_pur_id OR notas ILIKE '%[ai_op:' || v_op_key || ']%')
  ORDER BY created_at ASC
  LIMIT 1
  FOR UPDATE;

  IF FOUND THEN
    INSERT INTO public.ai_commercial_executions (
      id, empresa_id, operation_key, action_id, action_type, target_id, commercial_ref_id,
      result_summary, result_payload, executed_by_uid, executed_by_email
    ) VALUES (
      gen_random_uuid()::text, v_clean_emp, v_op_key, v_clean_id, 'create_purchase_draft',
      v_clean_prod_id, v_existing.id,
      format('Borrador de compra %s ya existía (estado actual: %s).', v_existing.orden, v_existing.estado),
      jsonb_build_object('purchaseId', v_existing.id, 'orden', v_existing.orden, 'estado', v_existing.estado),
      v_uid, v_actor_email
    ) ON CONFLICT (empresa_id, operation_key) DO NOTHING;

    RETURN jsonb_build_object(
      'ok', true,
      'alreadyExists', true,
      'code', 'ALREADY_CREATED',
      'purchase', to_jsonb(v_existing)
    );
  END IF;

  -- Consultar también el ledger histórico por si la orden fue alterada/borrada después de ejecutarse o perdió etiqueta/ai_operation_key
  SELECT * INTO v_exec
  FROM public.ai_commercial_executions
  WHERE empresa_id = v_clean_emp AND operation_key = v_op_key
  LIMIT 1;

  IF FOUND THEN
    IF NULLIF(trim(COALESCE(v_exec.commercial_ref_id, '')), '') IS NOT NULL THEN
      SELECT *
      INTO v_existing
      FROM public.compras
      WHERE empresa_id = v_clean_emp AND id = v_exec.commercial_ref_id
      LIMIT 1;
      IF FOUND THEN
        RETURN jsonb_build_object(
          'ok', true,
          'alreadyExists', true,
          'code', 'ALREADY_CREATED',
          'purchase', to_jsonb(v_existing)
        );
      END IF;
    END IF;

    RETURN jsonb_build_object(
      'ok', true,
      'alreadyExists', true,
      'code', 'ALREADY_CREATED',
      'summary', v_exec.result_summary,
      'purchase', jsonb_build_object(
        'id', COALESCE(NULLIF(trim(COALESCE(v_exec.commercial_ref_id, '')), ''), v_clean_pur_id),
        'empresa_id', v_clean_emp,
        'orden', COALESCE(v_exec.result_payload->>'orden', v_clean_orden),
        'proveedor', COALESCE(NULLIF(trim(COALESCE(p_proveedor, '')), ''), 'Proveedor General'),
        'producto_id', v_clean_prod_id,
        'producto', COALESCE(NULLIF(trim(COALESCE(p_producto, '')), ''), 'Producto'),
        'qty', v_qty,
        'costo', v_costo,
        'total', v_total,
        'fecha', COALESCE(p_fecha, CURRENT_DATE),
        'estado', COALESCE(v_exec.result_payload->>'estado', 'Pendiente'),
        'notas', NULLIF(trim(COALESCE(p_notas, '')), '')
      )
    );
  END IF;

  IF v_act.status <> 'en_ejecucion' THEN
    RAISE EXCEPTION 'La acción debe estar reclamada en estado en_ejecucion para crear la compra (estado actual: %).', v_act.status;
  END IF;
  IF v_user.rol <> 'superadmin' AND (v_act.claimed_by_uid IS DISTINCT FROM v_uid OR v_act.lease_expires_at IS NULL OR v_act.lease_expires_at <= now()) THEN
    RAISE EXCEPTION 'El bloqueo de ejecución ya no pertenece a tu sesión o expiró.';
  END IF;

  -- Serializar asignación de código visual de orden por empresa y evitar choque accidental de código secuencial
  PERFORM pg_advisory_xact_lock(hashtext('compras_orden:' || v_clean_emp));
  IF EXISTS (SELECT 1 FROM public.compras WHERE empresa_id = v_clean_emp AND orden = v_clean_orden) THEN
    v_clean_orden := 'OC-IA-' || upper(substr(md5(v_clean_emp || ':' || v_clean_id), 1, 6));
  END IF;

  INSERT INTO public.compras (
    id, empresa_id, orden, proveedor, producto_id, producto,
    qty, costo, total, fecha, estado, notas, ai_operation_key
  ) VALUES (
    v_clean_pur_id,
    v_clean_emp,
    v_clean_orden,
    COALESCE(NULLIF(trim(COALESCE(p_proveedor, '')), ''), 'Proveedor General'),
    v_clean_prod_id,
    COALESCE(NULLIF(trim(COALESCE(p_producto, '')), ''), 'Producto'),
    v_qty,
    v_costo,
    v_total,
    COALESCE(p_fecha, CURRENT_DATE),
    'Pendiente',
    NULLIF(trim(COALESCE(p_notas, '')), ''),
    v_op_key
  )
  ON CONFLICT DO NOTHING
  RETURNING * INTO v_created;

  IF NOT FOUND THEN
    SELECT *
    INTO v_existing
    FROM public.compras
    WHERE empresa_id = v_clean_emp
      AND (ai_operation_key = v_op_key OR id = v_clean_pur_id OR notas ILIKE '%[ai_op:' || v_op_key || ']%')
    LIMIT 1;

    IF NOT FOUND OR v_existing.id IS NULL THEN
      RAISE EXCEPTION 'Conflicto de identificador de orden de compra (%). Reintenta con un identificador único.', v_clean_pur_id;
    END IF;

    INSERT INTO public.ai_commercial_executions (
      id, empresa_id, operation_key, action_id, action_type, target_id, commercial_ref_id,
      result_summary, result_payload, executed_by_uid, executed_by_email
    ) VALUES (
      gen_random_uuid()::text, v_clean_emp, v_op_key, v_clean_id, 'create_purchase_draft',
      v_clean_prod_id, v_existing.id,
      format('Borrador de compra %s ya existía (estado actual: %s).', v_existing.orden, v_existing.estado),
      jsonb_build_object('purchaseId', v_existing.id, 'orden', v_existing.orden, 'estado', v_existing.estado),
      v_uid, v_actor_email
    ) ON CONFLICT (empresa_id, operation_key) DO NOTHING;

    RETURN jsonb_build_object(
      'ok', true,
      'alreadyExists', true,
      'code', 'ALREADY_CREATED',
      'purchase', to_jsonb(v_existing)
    );
  END IF;

  INSERT INTO public.ai_commercial_executions (
    id, empresa_id, operation_key, action_id, action_type, target_id, commercial_ref_id,
    result_summary, result_payload, executed_by_uid, executed_by_email
  ) VALUES (
    gen_random_uuid()::text, v_clean_emp, v_op_key, v_clean_id, 'create_purchase_draft',
    v_clean_prod_id, v_created.id,
    format('Borrador de compra %s creado (%s ud).', v_created.orden, v_created.qty),
    jsonb_build_object('purchaseId', v_created.id, 'orden', v_created.orden, 'qty', v_created.qty),
    v_uid, v_actor_email
  ) ON CONFLICT (empresa_id, operation_key) DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true,
    'alreadyExists', false,
    'code', 'CREATED',
    'purchase', to_jsonb(v_created)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_ai_purchase_draft_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, NUMERIC, NUMERIC, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_ai_purchase_draft_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, NUMERIC, NUMERIC, DATE, TEXT) TO authenticated, service_role;

-- 10. H5B + H6: RPC atómica e idempotente para actualizar SOLO precio (sin tocar stock concurrente)
CREATE OR REPLACE FUNCTION public.update_ai_product_price_yabi(
  p_action_id TEXT,
  p_empresa_id TEXT,
  p_producto_id TEXT,
  p_nuevo_precio NUMERIC
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user RECORD;
  v_act RECORD;
  v_prod RECORD;
  v_exec RECORD;
  v_clean_id TEXT := NULLIF(trim(COALESCE(p_action_id, '')), '');
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_clean_prod TEXT := NULLIF(trim(COALESCE(p_producto_id, '')), '');
  v_target_price NUMERIC := ROUND(COALESCE(p_nuevo_precio, 0)::numeric, 2);
  v_actor_email TEXT;
  v_op_key TEXT;
  v_updated public.productos%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para actualizar precios IA.';
  END IF;
  PERFORM public.assert_ai_module_operational_yabi();
  IF v_clean_id IS NULL OR v_clean_emp IS NULL OR v_clean_prod IS NULL THEN
    RAISE EXCEPTION 'Acción IA, empresa y producto requeridos.';
  END IF;
  IF v_target_price <= 0 THEN
    RAISE EXCEPTION 'El nuevo precio debe ser mayor a $0.';
  END IF;

  SELECT uid, rol, empresa_id, email
  INTO v_user
  FROM public.usuarios
  WHERE uid = v_uid
  LIMIT 1;

  IF NOT FOUND OR v_user.rol NOT IN ('superadmin', 'admin') THEN
    RAISE EXCEPTION 'No autorizado: solo administradores pueden cambiar precios desde IA.';
  END IF;
  IF v_user.rol <> 'superadmin' AND v_user.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'No autorizado para operar productos de otra empresa.';
  END IF;
  IF v_user.rol <> 'superadmin' AND NOT public.is_company_subscription_active(v_clean_emp) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida.';
  END IF;

  v_actor_email := COALESCE(NULLIF(trim(v_user.email), ''), v_uid::text);

  SELECT *
  INTO v_act
  FROM public.ai_pending_actions
  WHERE id = v_clean_id
  FOR UPDATE;

  IF NOT FOUND OR v_act.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'La acción IA no existe o pertenece a otra empresa.';
  END IF;

  v_op_key := COALESCE(NULLIF(trim(v_act.operation_key), ''), 'aiop_' || v_clean_id);

  SELECT * INTO v_exec
  FROM public.ai_commercial_executions
  WHERE empresa_id = v_clean_emp AND operation_key = v_op_key
  LIMIT 1;

  IF FOUND THEN
    SELECT * INTO v_updated FROM public.productos WHERE id = v_clean_prod AND empresa_id = v_clean_emp;
    RETURN jsonb_build_object(
      'ok', true,
      'alreadyExecuted', true,
      'code', 'ALREADY_EXECUTED',
      'summary', v_exec.result_summary,
      'product', to_jsonb(v_updated)
    );
  END IF;

  IF v_act.status <> 'en_ejecucion' THEN
    RAISE EXCEPTION 'La acción debe estar reclamada en estado en_ejecucion (estado actual: %).', v_act.status;
  END IF;
  IF v_user.rol <> 'superadmin' AND (v_act.claimed_by_uid IS DISTINCT FROM v_uid OR v_act.lease_expires_at IS NULL OR v_act.lease_expires_at <= now()) THEN
    RAISE EXCEPTION 'El bloqueo de ejecución ya no pertenece a tu sesión o expiró.';
  END IF;

  SELECT * INTO v_prod
  FROM public.productos
  WHERE id = v_clean_prod AND empresa_id = v_clean_emp
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto objetivo no encontrado en el catálogo de esta empresa.';
  END IF;

  -- Actualiza EXCLUSIVAMENTE precio (preserva stock y otros campos ante concurrencia POS)
  UPDATE public.productos
  SET precio = v_target_price,
      updated_at = now()
  WHERE id = v_clean_prod AND empresa_id = v_clean_emp
  RETURNING * INTO v_updated;

  INSERT INTO public.ai_commercial_executions (
    id, empresa_id, operation_key, action_id, action_type, target_id, commercial_ref_id,
    result_summary, result_payload, executed_by_uid, executed_by_email
  ) VALUES (
    gen_random_uuid()::text, v_clean_emp, v_op_key, v_clean_id, 'update_product_price',
    v_clean_prod, v_clean_prod,
    format('Precio de %s actualizado de %s a %s.', v_updated.nombre, v_prod.precio, v_target_price),
    jsonb_build_object('previousPrice', v_prod.precio, 'newPrice', v_target_price),
    v_uid, v_actor_email
  );

  RETURN jsonb_build_object(
    'ok', true,
    'alreadyExecuted', false,
    'code', 'UPDATED',
    'previousPrice', v_prod.precio,
    'newPrice', v_target_price,
    'product', to_jsonb(v_updated)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_ai_product_price_yabi(TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_ai_product_price_yabi(TEXT, TEXT, TEXT, NUMERIC) TO authenticated, service_role;

-- 11. H5C + H6: RPC atómica e idempotente para ajustar SOLO stock (con delta si hubo ventas POS concurrentes)
CREATE OR REPLACE FUNCTION public.adjust_ai_product_stock_yabi(
  p_action_id TEXT,
  p_empresa_id TEXT,
  p_producto_id TEXT,
  p_target_stock INTEGER,
  p_baseline_stock INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user RECORD;
  v_act RECORD;
  v_prod RECORD;
  v_exec RECORD;
  v_clean_id TEXT := NULLIF(trim(COALESCE(p_action_id, '')), '');
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_clean_prod TEXT := NULLIF(trim(COALESCE(p_producto_id, '')), '');
  v_actor_email TEXT;
  v_op_key TEXT;
  v_baseline INTEGER := p_baseline_stock;
  v_delta INTEGER := 0;
  v_new_stock INTEGER;
  v_drift BOOLEAN := false;
  v_updated public.productos%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para ajustar stock IA.';
  END IF;
  PERFORM public.assert_ai_module_operational_yabi();
  IF v_clean_id IS NULL OR v_clean_emp IS NULL OR v_clean_prod IS NULL THEN
    RAISE EXCEPTION 'Acción IA, empresa y producto requeridos.';
  END IF;
  IF p_target_stock IS NULL OR p_target_stock < 0 THEN
    RAISE EXCEPTION 'El stock objetivo debe ser mayor o igual a 0.';
  END IF;

  SELECT uid, rol, empresa_id, email
  INTO v_user
  FROM public.usuarios
  WHERE uid = v_uid
  LIMIT 1;

  IF NOT FOUND OR v_user.rol NOT IN ('superadmin', 'admin') THEN
    RAISE EXCEPTION 'No autorizado: solo administradores pueden ajustar inventario desde IA.';
  END IF;
  IF v_user.rol <> 'superadmin' AND v_user.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'No autorizado para operar inventario de otra empresa.';
  END IF;
  IF v_user.rol <> 'superadmin' AND NOT public.is_company_subscription_active(v_clean_emp) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida.';
  END IF;

  v_actor_email := COALESCE(NULLIF(trim(v_user.email), ''), v_uid::text);

  SELECT *
  INTO v_act
  FROM public.ai_pending_actions
  WHERE id = v_clean_id
  FOR UPDATE;

  IF NOT FOUND OR v_act.empresa_id IS DISTINCT FROM v_clean_emp THEN
    RAISE EXCEPTION 'La acción IA no existe o pertenece a otra empresa.';
  END IF;

  v_op_key := COALESCE(NULLIF(trim(v_act.operation_key), ''), 'aiop_' || v_clean_id);

  -- Recuperar baselineStock desde el payload de la acción si el cliente no lo envió
  IF v_baseline IS NULL
     AND v_act.payload IS NOT NULL
     AND (v_act.payload ? 'baselineStock')
     AND NULLIF(trim(COALESCE(v_act.payload->>'baselineStock', '')), '') ~ '^-?\d+$' THEN
    v_baseline := (v_act.payload->>'baselineStock')::integer;
  END IF;

  -- Evita aplicar doblemente el ajuste aunque haya cambiado el stock posteriormente por POS
  SELECT * INTO v_exec
  FROM public.ai_commercial_executions
  WHERE empresa_id = v_clean_emp AND operation_key = v_op_key
  LIMIT 1;

  IF FOUND THEN
    SELECT * INTO v_updated FROM public.productos WHERE id = v_clean_prod AND empresa_id = v_clean_emp;
    RETURN jsonb_build_object(
      'ok', true,
      'alreadyExecuted', true,
      'code', 'ALREADY_EXECUTED',
      'summary', v_exec.result_summary,
      'product', to_jsonb(v_updated)
    );
  END IF;

  IF v_act.status <> 'en_ejecucion' THEN
    RAISE EXCEPTION 'La acción debe estar reclamada en estado en_ejecucion (estado actual: %).', v_act.status;
  END IF;
  IF v_user.rol <> 'superadmin' AND (v_act.claimed_by_uid IS DISTINCT FROM v_uid OR v_act.lease_expires_at IS NULL OR v_act.lease_expires_at <= now()) THEN
    RAISE EXCEPTION 'El bloqueo de ejecución ya no pertenece a tu sesión o expiró.';
  END IF;

  SELECT * INTO v_prod
  FROM public.productos
  WHERE id = v_clean_prod AND empresa_id = v_clean_emp
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Producto objetivo no encontrado en inventario de esta empresa.';
  END IF;

  IF v_baseline IS NOT NULL AND v_prod.stock IS DISTINCT FROM v_baseline THEN
    v_drift := true;
    v_delta := p_target_stock - v_baseline;
    v_new_stock := v_prod.stock + v_delta;
    IF v_new_stock < 0 THEN
      RAISE EXCEPTION 'Ajuste de stock rechazado: ventas concurrentes redujeron el stock a % y el delta (%s) dejaría stock negativo.', v_prod.stock, v_delta;
    END IF;
  ELSIF v_baseline IS NULL
        AND v_prod.updated_at IS NOT NULL
        AND v_act.created_at IS NOT NULL
        AND v_prod.updated_at > v_act.created_at THEN
    RAISE EXCEPTION 'Ajuste de stock rechazado: el inventario del producto cambió después de crearse la acción IA y no existe stock base (baselineStock) para calcular un delta seguro.';
  ELSE
    v_new_stock := p_target_stock;
    v_delta := v_new_stock - v_prod.stock;
  END IF;

  -- Actualiza EXCLUSIVAMENTE stock (preserva precio y otros campos ante concurrencia)
  UPDATE public.productos
  SET stock = v_new_stock,
      updated_at = now()
  WHERE id = v_clean_prod AND empresa_id = v_clean_emp
  RETURNING * INTO v_updated;

  INSERT INTO public.ai_commercial_executions (
    id, empresa_id, operation_key, action_id, action_type, target_id, commercial_ref_id,
    result_summary, result_payload, executed_by_uid, executed_by_email
  ) VALUES (
    gen_random_uuid()::text, v_clean_emp, v_op_key, v_clean_id, 'adjust_product_stock',
    v_clean_prod, v_clean_prod,
    format('Stock de %s ajustado de %s a %s unidades.', v_updated.nombre, v_prod.stock, v_new_stock),
    jsonb_build_object(
      'baselineStock', v_baseline,
      'previousStock', v_prod.stock,
      'newStock', v_new_stock,
      'deltaApplied', v_delta,
      'concurrentDriftDetected', v_drift
    ),
    v_uid, v_actor_email
  );

  RETURN jsonb_build_object(
    'ok', true,
    'alreadyExecuted', false,
    'code', 'ADJUSTED',
    'previousStock', v_prod.stock,
    'newStock', v_new_stock,
    'deltaApplied', v_delta,
    'concurrentDriftDetected', v_drift,
    'product', to_jsonb(v_updated)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.adjust_ai_product_stock_yabi(TEXT, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.adjust_ai_product_stock_yabi(TEXT, TEXT, TEXT, INTEGER, INTEGER) TO authenticated, service_role;

-- 12. H5D + H6: RPC de transición de venta con resultado explícito (sin doble correo ni doble reingreso)
CREATE OR REPLACE FUNCTION public.cambiar_estado_venta_con_resultado_yabi(
  p_empresa_id TEXT,
  p_venta_id TEXT,
  p_nuevo_estado TEXT,
  p_reingresar_stock BOOLEAN DEFAULT true,
  p_motivo TEXT DEFAULT NULL,
  p_action_id TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_user RECORD;
  v_act RECORD;
  v_exec RECORD;
  v_sale RECORD;
  v_will_be_returned BOOLEAN;
  v_should_restock BOOLEAN;
  v_prev_restocked BOOLEAN;
  v_agg RECORD;
  v_prod_id TEXT;
  v_nombre TEXT;
  v_target_prod_id TEXT;
  v_qty INTEGER;
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_clean_venta_id TEXT := NULLIF(trim(COALESCE(p_venta_id, '')), '');
  v_clean_motivo TEXT := NULLIF(trim(COALESCE(p_motivo, '')), '');
  v_clean_action_id TEXT := NULLIF(trim(COALESCE(p_action_id, '')), '');
  v_op_key TEXT;
  v_actor_email TEXT;
BEGIN
  IF v_clean_emp IS NULL OR v_clean_venta_id IS NULL THEN
    RAISE EXCEPTION 'Identificador de empresa y orden requeridos.';
  END IF;

  IF v_uid IS NULL OR (NOT public.is_superadmin() AND v_clean_emp IS DISTINCT FROM public.current_user_empresa_id()) THEN
    RAISE EXCEPTION 'No autorizado para modificar ventas de esta empresa.';
  END IF;
  IF NOT public.is_superadmin() AND NOT public.is_company_subscription_active(v_clean_emp) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida. Renueva tu plan para actualizar ventas.';
  END IF;

  IF p_nuevo_estado NOT IN ('Pagada', 'Pendiente', 'Cancelada', 'Devuelta') THEN
    RAISE EXCEPTION 'Estado de venta inválido.';
  END IF;

  SELECT uid, rol, empresa_id, email INTO v_user FROM public.usuarios WHERE uid = v_uid LIMIT 1;
  v_actor_email := COALESCE(NULLIF(trim(v_user.email), ''), v_uid::text);

  IF v_clean_action_id IS NOT NULL THEN
    IF NOT FOUND OR v_user.rol NOT IN ('superadmin', 'admin') THEN
      RAISE EXCEPTION 'No autorizado: solo administradores pueden ejecutar cambios de orden desde IA.';
    END IF;
    PERFORM public.assert_ai_module_operational_yabi();
    IF v_user.rol <> 'superadmin' AND v_user.empresa_id IS DISTINCT FROM v_clean_emp THEN
      RAISE EXCEPTION 'No autorizado para operar órdenes de otra empresa.';
    END IF;

    SELECT * INTO v_act FROM public.ai_pending_actions WHERE id = v_clean_action_id FOR UPDATE;
    IF NOT FOUND OR v_act.empresa_id IS DISTINCT FROM v_clean_emp THEN
      RAISE EXCEPTION 'Acción IA no encontrada o pertenece a otra empresa.';
    END IF;

    v_op_key := COALESCE(NULLIF(trim(v_act.operation_key), ''), 'aiop_' || v_clean_action_id);

    -- H5D: Verificar primero el ledger transaccional antes de exigir reclamo activo o evaluar transición
    SELECT * INTO v_exec
    FROM public.ai_commercial_executions
    WHERE empresa_id = v_clean_emp AND operation_key = v_op_key
    LIMIT 1;

    IF FOUND THEN
      SELECT * INTO v_sale FROM public.ventas WHERE id = v_clean_venta_id AND empresa_id = v_clean_emp;
      RETURN jsonb_build_object(
        'ok', true,
        'transitioned', false,
        'alreadyInTargetState', true,
        'alreadyExecuted', true,
        'code', 'ALREADY_EXECUTED',
        'previousEstado', COALESCE((v_exec.result_payload->>'previousEstado'), v_sale.estado),
        'effectiveEstado', COALESCE((v_exec.result_payload->>'effectiveEstado'), v_sale.estado),
        'downgradedToCancel', false,
        'stockReingresado', COALESCE((v_exec.result_payload->>'stockReingresado')::boolean, v_sale.stock_reingresado, false),
        'motivo', v_sale.motivo_devolucion
      );
    END IF;

    -- Exigir reclamo y lease válidos ANTES de evaluar cualquier cortocircuito de estado
    IF v_act.status <> 'en_ejecucion' THEN
      RAISE EXCEPTION 'La acción IA debe estar en estado en_ejecucion (estado actual: %).', v_act.status;
    END IF;
    IF v_user.rol <> 'superadmin' AND (v_act.claimed_by_uid IS DISTINCT FROM v_uid OR v_act.lease_expires_at IS NULL OR v_act.lease_expires_at <= now()) THEN
      RAISE EXCEPTION 'El bloqueo de ejecución ya no pertenece a tu sesión o expiró.';
    END IF;
  END IF;

  SELECT * INTO v_sale
  FROM public.ventas
  WHERE id = v_clean_venta_id AND empresa_id = v_clean_emp
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orden no encontrada.';
  END IF;

  v_will_be_returned := p_nuevo_estado IN ('Cancelada', 'Devuelta');
  v_prev_restocked := COALESCE(v_sale.stock_reingresado, false);
  v_should_restock := CASE
    WHEN v_will_be_returned THEN COALESCE(p_reingresar_stock, true)
    ELSE false
  END;

  -- Idempotencia estricta: si la orden ya está en el estado destino (y mismo flag de restock), NO transicionar ni disparar correo
  IF v_sale.estado = p_nuevo_estado AND (NOT v_will_be_returned OR v_prev_restocked = v_should_restock) THEN
    IF v_clean_action_id IS NOT NULL THEN
      INSERT INTO public.ai_commercial_executions (
        id, empresa_id, operation_key, action_id, action_type, target_id, commercial_ref_id,
        result_summary, result_payload, executed_by_uid, executed_by_email
      ) VALUES (
        gen_random_uuid()::text, v_clean_emp, v_op_key, v_clean_action_id,
        COALESCE(v_act.action_type, 'confirm_sale_payment'), v_sale.id, v_sale.id,
        format('Orden %s ya estaba en estado %s.', v_sale.orden, v_sale.estado),
        jsonb_build_object(
          'previousEstado', v_sale.estado,
          'effectiveEstado', v_sale.estado,
          'stockReingresado', v_prev_restocked,
          'transitioned', false
        ),
        v_uid, v_actor_email
      ) ON CONFLICT (empresa_id, operation_key) DO NOTHING;
    END IF;

    RETURN jsonb_build_object(
      'ok', true,
      'transitioned', false,
      'alreadyInTargetState', true,
      'code', CASE WHEN p_nuevo_estado = 'Pagada' THEN 'ALREADY_PAID' ELSE 'ALREADY_IN_STATE' END,
      'previousEstado', v_sale.estado,
      'effectiveEstado', v_sale.estado,
      'downgradedToCancel', false,
      'stockReingresado', v_prev_restocked,
      'motivo', v_sale.motivo_devolucion
    );
  END IF;

  -- Transición inválida: confirmar pago cuando ya fue Cancelada o Devuelta
  IF p_nuevo_estado = 'Pagada' AND v_sale.estado <> 'Pendiente' THEN
    RAISE EXCEPTION 'La orden % está en estado "%" y no puede confirmarse como Pagada.', v_sale.orden, v_sale.estado;
  END IF;

  IF v_will_be_returned AND v_should_restock AND NOT v_prev_restocked THEN
    IF jsonb_typeof(COALESCE(v_sale.items, '[]'::jsonb)) = 'array' AND jsonb_array_length(COALESCE(v_sale.items, '[]'::jsonb)) > 0 THEN
      -- Agregar cantidades por producto y bloquear filas en orden determinístico (ORDER BY target_id ASC) para evitar deadlocks con POS
      FOR v_agg IN
        WITH parsed_items AS (
          SELECT
            NULLIF(trim(COALESCE(elem->>'productoId', elem->>'id', '')), '') AS raw_id,
            NULLIF(trim(COALESCE(elem->>'sku', '')), '') AS raw_sku,
            NULLIF(trim(COALESCE(elem->>'nombre', '')), '') AS raw_nombre,
            GREATEST(0, COALESCE(ROUND(NULLIF(trim(COALESCE(elem->>'qty', '')), '')::numeric)::integer, 0)) AS item_qty
          FROM jsonb_array_elements(v_sale.items) AS elem
        ),
        resolved_items AS (
          SELECT
            COALESCE(
              (SELECT p.id FROM public.productos p WHERE pi.raw_id IS NOT NULL AND p.id = pi.raw_id AND p.empresa_id = v_clean_emp LIMIT 1),
              (SELECT p.id FROM public.productos p WHERE pi.raw_sku IS NOT NULL AND p.empresa_id = v_clean_emp AND lower(trim(p.sku)) = lower(pi.raw_sku) LIMIT 1),
              (SELECT p.id FROM public.productos p WHERE pi.raw_nombre IS NOT NULL AND p.empresa_id = v_clean_emp AND lower(trim(p.nombre)) = lower(pi.raw_nombre) LIMIT 1)
            ) AS target_id,
            pi.item_qty
          FROM parsed_items pi
        )
        SELECT target_id, SUM(item_qty)::integer AS total_qty
        FROM resolved_items
        WHERE target_id IS NOT NULL AND item_qty > 0
        GROUP BY target_id
        ORDER BY target_id ASC
      LOOP
        SELECT id INTO v_target_prod_id
        FROM public.productos
        WHERE id = v_agg.target_id AND empresa_id = v_clean_emp
        FOR UPDATE;

        IF FOUND THEN
          UPDATE public.productos
          SET stock = stock + v_agg.total_qty,
              updated_at = now()
          WHERE id = v_target_prod_id AND empresa_id = v_clean_emp;
        END IF;
      END LOOP;
    ELSE
      v_qty := GREATEST(0, COALESCE(v_sale.qty, 0));
      v_prod_id := NULLIF(trim(COALESCE(v_sale.producto_id, '')), '');
      v_nombre := NULLIF(regexp_replace(trim(COALESCE(v_sale.producto, '')), '\s*\(\+\d+\)$', ''), '');
      v_target_prod_id := NULL;

      IF v_prod_id IS NOT NULL THEN
        SELECT id INTO v_target_prod_id FROM public.productos WHERE id = v_prod_id AND empresa_id = v_clean_emp FOR UPDATE;
      END IF;
      IF v_target_prod_id IS NULL AND v_nombre IS NOT NULL THEN
        SELECT id INTO v_target_prod_id FROM public.productos WHERE empresa_id = v_clean_emp AND lower(trim(nombre)) = lower(v_nombre) LIMIT 1 FOR UPDATE;
      END IF;

      IF v_target_prod_id IS NOT NULL AND v_qty > 0 THEN
        UPDATE public.productos
        SET stock = stock + v_qty,
            updated_at = now()
        WHERE id = v_target_prod_id AND empresa_id = v_clean_emp;
      END IF;
    END IF;
  ELSIF (NOT v_will_be_returned OR NOT v_should_restock) AND v_prev_restocked THEN
    IF jsonb_typeof(COALESCE(v_sale.items, '[]'::jsonb)) = 'array' AND jsonb_array_length(COALESCE(v_sale.items, '[]'::jsonb)) > 0 THEN
      FOR v_agg IN
        WITH parsed_items AS (
          SELECT
            NULLIF(trim(COALESCE(elem->>'productoId', elem->>'id', '')), '') AS raw_id,
            NULLIF(trim(COALESCE(elem->>'sku', '')), '') AS raw_sku,
            NULLIF(trim(COALESCE(elem->>'nombre', '')), '') AS raw_nombre,
            GREATEST(0, COALESCE(ROUND(NULLIF(trim(COALESCE(elem->>'qty', '')), '')::numeric)::integer, 0)) AS item_qty
          FROM jsonb_array_elements(v_sale.items) AS elem
        ),
        resolved_items AS (
          SELECT
            COALESCE(
              (SELECT p.id FROM public.productos p WHERE pi.raw_id IS NOT NULL AND p.id = pi.raw_id AND p.empresa_id = v_clean_emp LIMIT 1),
              (SELECT p.id FROM public.productos p WHERE pi.raw_sku IS NOT NULL AND p.empresa_id = v_clean_emp AND lower(trim(p.sku)) = lower(pi.raw_sku) LIMIT 1),
              (SELECT p.id FROM public.productos p WHERE pi.raw_nombre IS NOT NULL AND p.empresa_id = v_clean_emp AND lower(trim(p.nombre)) = lower(pi.raw_nombre) LIMIT 1)
            ) AS target_id,
            pi.item_qty
          FROM parsed_items pi
        )
        SELECT target_id, SUM(item_qty)::integer AS total_qty
        FROM resolved_items
        WHERE target_id IS NOT NULL AND item_qty > 0
        GROUP BY target_id
        ORDER BY target_id ASC
      LOOP
        SELECT id INTO v_target_prod_id
        FROM public.productos
        WHERE id = v_agg.target_id AND empresa_id = v_clean_emp
        FOR UPDATE;

        IF FOUND THEN
          UPDATE public.productos
          SET stock = GREATEST(0, stock - v_agg.total_qty),
              updated_at = now()
          WHERE id = v_target_prod_id AND empresa_id = v_clean_emp;
        END IF;
      END LOOP;
    ELSE
      v_qty := GREATEST(0, COALESCE(v_sale.qty, 0));
      v_prod_id := NULLIF(trim(COALESCE(v_sale.producto_id, '')), '');
      v_nombre := NULLIF(regexp_replace(trim(COALESCE(v_sale.producto, '')), '\s*\(\+\d+\)$', ''), '');
      v_target_prod_id := NULL;

      IF v_prod_id IS NOT NULL THEN
        SELECT id INTO v_target_prod_id FROM public.productos WHERE id = v_prod_id AND empresa_id = v_clean_emp FOR UPDATE;
      END IF;
      IF v_target_prod_id IS NULL AND v_nombre IS NOT NULL THEN
        SELECT id INTO v_target_prod_id FROM public.productos WHERE empresa_id = v_clean_emp AND lower(trim(nombre)) = lower(v_nombre) LIMIT 1 FOR UPDATE;
      END IF;

      IF v_target_prod_id IS NOT NULL AND v_qty > 0 THEN
        UPDATE public.productos
        SET stock = GREATEST(0, stock - v_qty),
            updated_at = now()
        WHERE id = v_target_prod_id AND empresa_id = v_clean_emp;
      END IF;
    END IF;
  END IF;

  UPDATE public.ventas
  SET estado = p_nuevo_estado,
      motivo_devolucion = CASE
        WHEN v_will_be_returned THEN COALESCE(v_clean_motivo, motivo_devolucion)
        ELSE NULL
      END,
      stock_reingresado = CASE
        WHEN v_will_be_returned THEN v_should_restock
        ELSE false
      END
  WHERE id = v_clean_venta_id AND empresa_id = v_clean_emp;

  IF v_clean_action_id IS NOT NULL THEN
    INSERT INTO public.ai_commercial_executions (
      id, empresa_id, operation_key, action_id, action_type, target_id, commercial_ref_id,
      result_summary, result_payload, executed_by_uid, executed_by_email
    ) VALUES (
      gen_random_uuid()::text, v_clean_emp, v_op_key, v_clean_action_id,
      COALESCE(v_act.action_type, 'confirm_sale_payment'), v_sale.id, v_sale.id,
      format('Orden %s actualizada de %s a %s.', v_sale.orden, v_sale.estado, p_nuevo_estado),
      jsonb_build_object(
        'previousEstado', v_sale.estado,
        'effectiveEstado', p_nuevo_estado,
        'stockReingresado', CASE WHEN v_will_be_returned THEN v_should_restock ELSE false END,
        'transitioned', true
      ),
      v_uid, v_actor_email
    ) ON CONFLICT (empresa_id, operation_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'transitioned', true,
    'alreadyInTargetState', false,
    'code', 'TRANSITIONED',
    'previousEstado', v_sale.estado,
    'effectiveEstado', p_nuevo_estado,
    'downgradedToCancel', false,
    'stockReingresado', CASE WHEN v_will_be_returned THEN v_should_restock ELSE false END,
    'motivo', CASE WHEN v_will_be_returned THEN COALESCE(v_clean_motivo, v_sale.motivo_devolucion) ELSE NULL END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cambiar_estado_venta_con_resultado_yabi(TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cambiar_estado_venta_con_resultado_yabi(TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT) TO authenticated, service_role;

-- 13. Riesgo residual 2: Garantizar updated_at en servidor ante CUALQUIER UPDATE a public.productos
-- (ediciones manuales de inventario, POS, recepción de compras, devoluciones o ajustes IA)
ALTER TABLE public.productos
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

CREATE OR REPLACE FUNCTION public.touch_productos_updated_at_yabi()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_productos_touch_updated_at ON public.productos;
CREATE TRIGGER trg_productos_touch_updated_at
  BEFORE UPDATE ON public.productos
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_productos_updated_at_yabi();
