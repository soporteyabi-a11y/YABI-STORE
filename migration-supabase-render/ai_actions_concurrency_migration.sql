-- ============================================================================
-- YA'BI STORE — Migración Incremental: Concurrencia, Exclusión Mutua e Idempotencia en Acciones IA
-- ESTADO: NO EJECUTADO AUTOMÁTICAMENTE (revisar y ejecutar manualmente en Supabase SQL Editor).
-- DEPENDENCIAS: Requiere tablas y funciones previas de supabase_schema.sql / ai_ecosystem_migration.sql:
--   public.ai_pending_actions, public.usuarios, public.empresas,
--   public.current_user_empresa_id(), public.is_superadmin(),
--   public.is_company_admin(), public.is_company_subscription_active(TEXT).
-- ============================================================================

-- 1. Columnas aditivas para bloqueo distribuido, idempotencia y recuperación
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

-- 2. Ampliar CHECK de status para soportar ciclo completo de concurrencia y recuperación
DO $$
DECLARE
  c_name TEXT;
BEGIN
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
    CHECK (status IN ('pendiente', 'aprobada', 'en_ejecucion', 'ejecutada', 'fallida', 'rechazada'));
END $$;

-- 3. Actualizar políticas RLS de public.ai_pending_actions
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
      AND claimed_by IS NULL
      AND claimed_by_uid IS NULL
      AND claimed_at IS NULL
      AND lease_expires_at IS NULL
      AND COALESCE(execution_attempts, 0) = 0
      AND commercial_ref_id IS NULL
      AND execution_error IS NULL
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
      AND status IN ('pendiente', 'aprobada', 'en_ejecucion')
      AND (
        claimed_by_uid IS NULL
        OR claimed_by_uid = auth.uid()
        OR (lease_expires_at IS NOT NULL AND lease_expires_at < now())
      )
    )
  )
  WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
      AND status IN ('pendiente', 'aprobada', 'en_ejecucion', 'rechazada', 'ejecutada', 'fallida')
    )
  );

-- 4. RPC transaccional de reclamo exclusivo (Exclusión mutua distribuida con FOR UPDATE)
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

  -- Solo se puede reclamar si está pendiente (o aprobada legacy sin reclamo previo)
  IF v_act.status NOT IN ('pendiente', 'aprobada') OR (v_act.status = 'aprobada' AND v_act.claimed_by_uid IS NOT NULL) THEN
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
  WHERE id = v_clean_id AND empresa_id = v_clean_emp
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

REVOKE ALL ON FUNCTION public.claim_ai_pending_action_yabi(TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_ai_pending_action_yabi(TEXT, TEXT, TEXT, INTEGER) TO authenticated;

-- 5. RPC transaccional de cierre después de ejecutar o fallar de forma confirmada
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
  v_clean_id TEXT := NULLIF(trim(COALESCE(p_action_id, '')), '');
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_status TEXT := lower(trim(COALESCE(p_final_status, '')));
  v_actor_email TEXT;
  v_updated public.ai_pending_actions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para finalizar acciones IA.';
  END IF;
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

  IF v_act.status = 'ejecutada' AND v_status = 'ejecutada' THEN
    RETURN jsonb_build_object(
      'ok', true,
      'alreadyFinalized', true,
      'code', 'ALREADY_EXECUTED',
      'action', to_jsonb(v_act)
    );
  END IF;

  IF v_act.status NOT IN ('en_ejecucion', 'aprobada') THEN
    RAISE EXCEPTION 'La acción no está en ejecución (estado actual: %).', v_act.status;
  END IF;

  IF v_user.rol <> 'superadmin'
     AND v_act.claimed_by_uid IS NOT NULL
     AND v_act.claimed_by_uid IS DISTINCT FROM v_uid
     AND (v_act.lease_expires_at IS NULL OR v_act.lease_expires_at > now()) THEN
    RAISE EXCEPTION 'La acción está bloqueada por otro administrador (%).', COALESCE(v_act.claimed_by, 'admin');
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
  WHERE id = v_clean_id AND empresa_id = v_clean_emp
  RETURNING * INTO v_updated;

  RETURN jsonb_build_object(
    'ok', true,
    'alreadyFinalized', false,
    'code', 'FINALIZED',
    'action', to_jsonb(v_updated)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

-- 6. RPC transaccional de recuperación segura tras interrupción/timeout/reinicio
CREATE OR REPLACE FUNCTION public.recover_ai_pending_action_yabi(
  p_action_id TEXT,
  p_empresa_id TEXT,
  p_resolution TEXT,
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
  v_clean_id TEXT := NULLIF(trim(COALESCE(p_action_id, '')), '');
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_res TEXT := lower(trim(COALESCE(p_resolution, '')));
  v_actor_email TEXT;
  v_updated public.ai_pending_actions%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para recuperar acciones IA.';
  END IF;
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

  IF v_res = 'mark_executed' THEN
    IF v_act.status = 'ejecutada' THEN
      RETURN jsonb_build_object('ok', true, 'code', 'ALREADY_EXECUTED', 'action', to_jsonb(v_act));
    END IF;
    IF v_act.status NOT IN ('en_ejecucion', 'fallida', 'aprobada') THEN
      RAISE EXCEPTION 'No se puede marcar como ejecutada desde estado "%".', v_act.status;
    END IF;
    UPDATE public.ai_pending_actions
    SET status = 'ejecutada',
        decided_by = COALESCE(NULLIF(trim(decided_by), ''), v_actor_email),
        decided_at = COALESCE(decided_at, now()),
        execution_result = COALESCE(NULLIF(trim(p_execution_result), ''), 'Confirmada tras verificación de resultado comercial.'),
        execution_error = NULL,
        commercial_ref_id = COALESCE(NULLIF(trim(p_commercial_ref_id), ''), commercial_ref_id),
        lease_expires_at = NULL,
        updated_at = now()
    WHERE id = v_clean_id AND empresa_id = v_clean_emp
    RETURNING * INTO v_updated;
    RETURN jsonb_build_object('ok', true, 'code', 'RECOVERED_EXECUTED', 'action', to_jsonb(v_updated));
  END IF;

  IF v_act.status = 'en_ejecucion'
     AND v_user.rol <> 'superadmin'
     AND v_act.claimed_by_uid IS NOT NULL
     AND v_act.claimed_by_uid IS DISTINCT FROM v_uid
     AND v_act.lease_expires_at IS NOT NULL
     AND v_act.lease_expires_at > now() THEN
    RETURN jsonb_build_object(
      'ok', false,
      'code', 'ACTIVE_LEASE',
      'error', format('Otro administrador (%s) mantiene un bloqueo activo hasta %s.', COALESCE(v_act.claimed_by, 'admin'), v_act.lease_expires_at),
      'action', to_jsonb(v_act)
    );
  END IF;

  IF v_res = 'mark_failed' THEN
    IF v_act.status NOT IN ('en_ejecucion', 'aprobada') THEN
      RAISE EXCEPTION 'Solo acciones interrumpidas pueden marcarse como fallidas (estado actual: %).', v_act.status;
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
    RETURN jsonb_build_object('ok', true, 'code', 'MARKED_FAILED', 'action', to_jsonb(v_updated));
  END IF;

  -- reopen_pending: solo desde en_ejecucion o fallida tras confirmar que NO hubo efecto comercial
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

  RETURN jsonb_build_object('ok', true, 'code', 'REOPENED_PENDING', 'action', to_jsonb(v_updated));
END;
$$;

REVOKE ALL ON FUNCTION public.recover_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recover_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
