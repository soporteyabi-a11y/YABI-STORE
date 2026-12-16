-- ============================================================================
-- YA'BI STORE — Ecosistema Multi-Agente IA (Migración Aditiva Segura)
-- No duplica ni altera tablas comerciales existentes.
-- Incluye RLS por empresa/rol y auditoría estrictamente inmutable (append-only).
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Helper para verificar si el usuario autenticado es admin o superadmin de su empresa
CREATE OR REPLACE FUNCTION public.is_company_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE uid = auth.uid() AND rol IN ('superadmin', 'admin')
  );
$$;

-- 11. Políticas de Agentes IA por empresa y agente
CREATE TABLE IF NOT EXISTS public.ai_agent_policies (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL CHECK (agent_id IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad')),
  enabled BOOLEAN NOT NULL DEFAULT true,
  max_permission_level INTEGER NOT NULL DEFAULT 3 CHECK (max_permission_level BETWEEN 1 AND 3),
  daily_query_limit INTEGER NOT NULL DEFAULT 150 CHECK (daily_query_limit BETWEEN 1 AND 5000),
  auto_run_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, agent_id)
);

-- 12. Historial de conversaciones con Director y Agentes
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  user_uid UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  agent_id TEXT NOT NULL CHECK (agent_id IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad')),
  title TEXT NOT NULL,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 13. Cola de operaciones controladas / sensibles pendientes de autorización (Niveles 2 y 3)
CREATE TABLE IF NOT EXISTS public.ai_pending_actions (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  proposed_by_agent TEXT NOT NULL CHECK (proposed_by_agent IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad')),
  permission_level INTEGER NOT NULL CHECK (permission_level IN (2, 3)),
  action_type TEXT NOT NULL,
  title TEXT NOT NULL,
  rationale TEXT NOT NULL,
  target_id TEXT,
  target_label TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','aprobada','rechazada','ejecutada')),
  requested_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  execution_result TEXT
);

-- 14. Auditoría inmutable de agentes IA (Append-Only)
CREATE TABLE IF NOT EXISTS public.ai_agent_logs (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL CHECK (agent_id IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad')),
  permission_level INTEGER NOT NULL CHECK (permission_level BETWEEN 1 AND 3),
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok','blocked','pending_approval','error')),
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 15. Registro idempotente de tareas automáticas programadas
CREATE TABLE IF NOT EXISTS public.ai_automation_runs (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  task_key TEXT NOT NULL,
  run_window TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok','skipped_duplicate','error')),
  alerts_generated INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL,
  executed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, task_key, run_window)
);

CREATE INDEX IF NOT EXISTS idx_ai_logs_empresa_fecha ON public.ai_agent_logs (empresa_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_actions_empresa_estado ON public.ai_pending_actions (empresa_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_conv_empresa_fecha ON public.ai_conversations (empresa_id, updated_at DESC);

-- Bloqueo absoluto de modificación o borrado en bitácora de auditoría IA
CREATE OR REPLACE FUNCTION public.prevent_ai_audit_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Los registros de auditoría IA (ai_agent_logs) son estrictamente inmutables.';
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_logs_no_update ON public.ai_agent_logs;
CREATE TRIGGER trg_ai_logs_no_update
  BEFORE UPDATE OR DELETE ON public.ai_agent_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_ai_audit_tampering();

-- RLS estricto para ecosistema IA (solo usuarios autenticados de la empresa; gestión sensible solo admin/superadmin)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_agent_policies, public.ai_conversations, public.ai_pending_actions, public.ai_automation_runs TO authenticated;
GRANT SELECT, INSERT ON public.ai_agent_logs TO authenticated;

ALTER TABLE public.ai_agent_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_pending_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_automation_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura politicas IA empresa" ON public.ai_agent_policies;
CREATE POLICY "Lectura politicas IA empresa" ON public.ai_agent_policies
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "Gestion politicas IA admin" ON public.ai_agent_policies;
CREATE POLICY "Gestion politicas IA admin" ON public.ai_agent_policies
  FOR ALL USING (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_admin())
  )
  WITH CHECK (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS "Acceso conversaciones IA empresa" ON public.ai_conversations;
CREATE POLICY "Acceso conversaciones IA empresa" ON public.ai_conversations
  FOR ALL USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "Lectura acciones pendientes IA empresa" ON public.ai_pending_actions;
CREATE POLICY "Lectura acciones pendientes IA empresa" ON public.ai_pending_actions
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());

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

DROP POLICY IF EXISTS "Lectura auditoria IA solo admin" ON public.ai_agent_logs;
CREATE POLICY "Lectura auditoria IA solo admin" ON public.ai_agent_logs
  FOR SELECT USING (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS "Insercion auditoria IA empresa" ON public.ai_agent_logs;
CREATE POLICY "Insercion auditoria IA empresa" ON public.ai_agent_logs
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND actor_uid = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "Acceso ejecuciones automaticas IA" ON public.ai_automation_runs;
CREATE POLICY "Acceso ejecuciones automaticas IA" ON public.ai_automation_runs
  FOR ALL USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());
