-- ============================================================================
-- YA'BI STORE — Rollback de Migración de Concurrencia en Acciones IA
-- ESTADO: NO EJECUTADO AUTOMÁTICAMENTE.
-- Precaución: Si existen filas en 'en_ejecucion' o 'fallida', deben resolverse
-- o normalizarse antes de restaurar el CHECK original de 4 estados.
-- ============================================================================

-- 1. Normalizar estados nuevos si existieran para no fallar el CHECK anterior
UPDATE public.ai_pending_actions
SET status = 'pendiente',
    execution_result = CASE
      WHEN status = 'fallida' AND execution_error IS NOT NULL THEN execution_error
      ELSE execution_result
    END
WHERE status IN ('en_ejecucion', 'fallida');

-- 2. Revocar y eliminar las RPCs transaccionales nuevas
REVOKE ALL ON FUNCTION public.claim_ai_pending_action_yabi(TEXT, TEXT, TEXT, INTEGER) FROM authenticated;
DROP FUNCTION IF EXISTS public.claim_ai_pending_action_yabi(TEXT, TEXT, TEXT, INTEGER);

REVOKE ALL ON FUNCTION public.finalize_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM authenticated;
DROP FUNCTION IF EXISTS public.finalize_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);

REVOKE ALL ON FUNCTION public.recover_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM authenticated;
DROP FUNCTION IF EXISTS public.recover_ai_pending_action_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);

-- 3. Restaurar políticas RLS originales de public.ai_pending_actions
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

-- 4. Restaurar CHECK de 4 estados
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
    CHECK (status IN ('pendiente', 'aprobada', 'rechazada', 'ejecutada'));
END $$;

-- 5. Eliminar índices y columnas aditivas
DROP INDEX IF EXISTS public.idx_ai_actions_en_ejecucion_lease;
DROP INDEX IF EXISTS public.idx_ai_actions_empresa_opkey;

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
