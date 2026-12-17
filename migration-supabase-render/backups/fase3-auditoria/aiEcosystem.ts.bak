import type {
  AiAgentId,
  AiAgentPolicy,
  AiAuditLog,
  AiAutomationRun,
  AiConversationMessage,
  AiConversationRecord,
  AiPendingAction,
  AiPendingActionType,
  AiPermissionLevel,
  UserProfile,
} from '../types/yabi';
import type {EcosystemBusinessSnapshot} from '../utils/analyticsEngine';
import {genId, todayISO} from '../utils/format';
import {hashAiPayload, invalidateClientAiAgentCache} from './aiAgent';
import {isSupabaseConfigured, renderApiUrl, supabase} from './supabaseClient';

export interface AgentDescriptor {
  id: AiAgentId;
  code: string;
  name: string;
  shortRole: string;
  description: string;
  defaultLevel: AiPermissionLevel;
  starterPrompts: string[];
}

export const AI_AGENTS_CATALOG: AgentDescriptor[] = [
  {
    id: 'director',
    code: 'ORQUESTADOR',
    name: "Director de IA YA'BI",
    shortRole: 'Coordinador estratégico',
    description:
      'Interpreta tus solicitudes, coordina los 6 agentes especializados, consolida alertas e informes y solicita autorización para operaciones sensibles.',
    defaultLevel: 3,
    starterPrompts: [
      '¿Cuánto vendimos hoy?',
      '¿Qué productos tienen mayor rentabilidad?',
      '¿Qué referencias debo reponer?',
      '¿Cuántos pedidos están pendientes?',
      '¿Qué productos llevan mucho tiempo sin venderse?',
      '¿Qué promoción deberíamos lanzar?',
      '¿Qué novedades importantes ocurrieron hoy?',
      'Genera un informe general del negocio',
    ],
  },
  {
    id: 'vendedor',
    code: 'AGENTE 1',
    name: 'Vendedor Virtual',
    shortRole: 'Atención 24/7 y catálogo',
    description:
      'Responde dudas en tienda online, compara referencias, informa promociones y orienta carrito y WhatsApp con precios y stock reales.',
    defaultLevel: 1,
    starterPrompts: [
      'Compara nuestros 3 productos más destacados para recomendar a clientes',
      '¿Cómo responder a un cliente que pregunta por envío gratis y cupones?',
      'Resume los argumentos clave de venta de nuestros productos con más stock',
    ],
  },
  {
    id: 'inventario',
    code: 'AGENTE 2',
    name: 'Inventario Inteligente',
    shortRole: 'Stock, reposición y rotación',
    description:
      'Detecta agotados, stock mínimo, referencias sin movimiento y calcula cantidades recomendadas de compra sin alterar existencias sin permiso.',
    defaultLevel: 2,
    starterPrompts: [
      '¿Qué productos están agotados o por debajo del mínimo?',
      'Propón un borrador de reposición para las referencias críticas',
      '¿Qué inventario tiene baja rotación en los últimos 30 días?',
    ],
  },
  {
    id: 'pedidos',
    code: 'AGENTE 3',
    name: 'Pedidos y Logística',
    shortRole: 'Despachos, guías y devoluciones',
    description:
      'Organiza pedidos por estado, alerta órdenes retrasadas (+24h) y prepara confirmaciones o devoluciones sujetas a evidencia verificable.',
    defaultLevel: 3,
    starterPrompts: [
      '¿Cuántos pedidos están pendientes y cuáles superan 24 horas?',
      'Revisa devoluciones o cancelaciones y resume riesgos logísticos',
      'Propón seguimiento para los pedidos web pendientes de pago',
    ],
  },
  {
    id: 'comercial',
    code: 'AGENTE 4',
    name: 'Analista Comercial',
    shortRole: 'Márgenes, utilidad y flujo',
    description:
      'Analiza ventas diarias/mensuales, distingue ingresos de utilidad bruta, utilidad neta y flujo de caja y detecta oportunidades comerciales.',
    defaultLevel: 1,
    starterPrompts: [
      'Presenta un corte financiero diferenciando ingresos, utilidad bruta, utilidad neta y flujo de caja',
      '¿Qué productos son los más rentables y cuáles tienen margen menor al 20%?',
      'Compara el rendimiento de Caja POS vs Tienda Online',
    ],
  },
  {
    id: 'marketing',
    code: 'AGENTE 5',
    name: 'Marketing y Fidelización',
    shortRole: 'Campañas y clientes recurrentes',
    description:
      'Diseña campañas para WhatsApp y redes sociales, impulsa referencias de baja rotación y propone fidelización sin envíos masivos sin permiso.',
    defaultLevel: 2,
    starterPrompts: [
      'Crea una campaña de WhatsApp para reactivar productos de baja rotación',
      'Prepara una estrategia de fidelización para clientes recurrentes',
      'Redacta un copy comercial para Instagram destacando nuestro top producto',
    ],
  },
  {
    id: 'seguridad',
    code: 'AGENTE 6',
    name: 'Seguridad y Control',
    shortRole: 'Anomalías, permisos y auditoría',
    description:
      'Supervisa descuentos inusuales (>25%), precios bajo costo, operaciones sensibles y verifica la integridad inmutable de la bitácora.',
    defaultLevel: 1,
    starterPrompts: [
      'Audita anomalías de descuentos, precios bajo costo o pedidos estancados',
      'Resume el estado de permisos y actividad de control del negocio',
      '¿Hay riesgos operativos detectados hoy en la operación?',
    ],
  },
];

function storageKey(kind: string, empresaId: string): string {
  return `yabi_ai_eco_v1_${empresaId || 'EMP001'}_${kind}`;
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

export function buildDefaultPolicies(empresaId: string): AiAgentPolicy[] {
  const now = new Date().toISOString();
  return AI_AGENTS_CATALOG.map((agent) => ({
    id: `${empresaId}_${agent.id}`,
    empresaId,
    agentId: agent.id,
    enabled: true,
    maxPermissionLevel: agent.defaultLevel,
    dailyQueryLimit: agent.id === 'director' ? 200 : 120,
    autoRunEnabled: true,
    updatedAt: now,
  }));
}

export async function loadAiPolicies(empresaId: string): Promise<AiAgentPolicy[]> {
  const defaults = buildDefaultPolicies(empresaId);
  const local = readLocalJson<AiAgentPolicy[]>(storageKey('policies', empresaId), defaults);
  if (!isSupabaseConfigured || !supabase) {
    return mergePolicies(defaults, local);
  }
  try {
    const {data, error} = await supabase
      .from('ai_agent_policies')
      .select('*')
      .eq('empresa_id', empresaId);
    if (error || !Array.isArray(data) || data.length === 0) {
      return mergePolicies(defaults, local);
    }
    const mapped: AiAgentPolicy[] = data.map((r) => ({
      id: String(r.id),
      empresaId: String(r.empresa_id),
      agentId: r.agent_id as AiAgentId,
      enabled: Boolean(r.enabled),
      maxPermissionLevel: ([1, 2, 3].includes(Number(r.max_permission_level))
        ? Number(r.max_permission_level)
        : 1) as AiPermissionLevel,
      dailyQueryLimit: Number(r.daily_query_limit || 120),
      autoRunEnabled: Boolean(r.auto_run_enabled),
      updatedAt: String(r.updated_at || new Date().toISOString()),
    }));
    const merged = mergePolicies(defaults, mapped);
    writeLocalJson(storageKey('policies', empresaId), merged);
    return merged;
  } catch {
    return mergePolicies(defaults, local);
  }
}

function mergePolicies(
  defaults: AiAgentPolicy[],
  existing: AiAgentPolicy[]
): AiAgentPolicy[] {
  const map = new Map<AiAgentId, AiAgentPolicy>();
  for (const d of defaults) map.set(d.agentId, d);
  for (const e of existing) map.set(e.agentId, e);
  return Array.from(map.values());
}

export async function saveAiPolicy(policy: AiAgentPolicy): Promise<AiAgentPolicy[]> {
  const updated = {...policy, updatedAt: new Date().toISOString()};
  const current = readLocalJson<AiAgentPolicy[]>(
    storageKey('policies', policy.empresaId),
    buildDefaultPolicies(policy.empresaId)
  );
  const next = current.map((p) => (p.agentId === updated.agentId ? updated : p));
  writeLocalJson(storageKey('policies', policy.empresaId), next);

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('ai_agent_policies').upsert(
        {
          id: updated.id,
          empresa_id: updated.empresaId,
          agent_id: updated.agentId,
          enabled: updated.enabled,
          max_permission_level: updated.maxPermissionLevel,
          daily_query_limit: updated.dailyQueryLimit,
          auto_run_enabled: updated.autoRunEnabled,
          updated_at: updated.updatedAt,
        },
        {onConflict: 'empresa_id,agent_id'}
      );
    } catch {
      // Table optional until SQL migration is applied; local cache stays consistent
    }
  }
  void invalidateAiEcosystemCache(policy.empresaId);
  return next;
}

export async function loadAiConversations(
  empresaId: string
): Promise<AiConversationRecord[]> {
  const local = readLocalJson<AiConversationRecord[]>(
    storageKey('conversations', empresaId),
    []
  );
  if (!isSupabaseConfigured || !supabase) return local;
  try {
    const {data, error} = await supabase
      .from('ai_conversations')
      .select('*')
      .eq('empresa_id', empresaId)
      .order('updated_at', {ascending: false})
      .limit(30);
    if (error || !Array.isArray(data)) return local;
    const mapped: AiConversationRecord[] = data.map((r) => ({
      id: String(r.id),
      empresaId: String(r.empresa_id),
      agentId: r.agent_id as AiAgentId,
      title: String(r.title || 'Conversación IA'),
      messages: Array.isArray(r.messages) ? (r.messages as AiConversationMessage[]) : [],
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
    writeLocalJson(storageKey('conversations', empresaId), mapped);
    return mapped;
  } catch {
    return local;
  }
}

export async function saveAiConversation(
  record: AiConversationRecord,
  userUid?: string
): Promise<void> {
  const local = readLocalJson<AiConversationRecord[]>(
    storageKey('conversations', record.empresaId),
    []
  );
  const next = [record, ...local.filter((c) => c.id !== record.id)].slice(0, 30);
  writeLocalJson(storageKey('conversations', record.empresaId), next);

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('ai_conversations').upsert(
        {
          id: record.id,
          empresa_id: record.empresaId,
          user_uid: userUid || null,
          agent_id: record.agentId,
          title: record.title,
          messages: record.messages,
          created_at: record.createdAt,
          updated_at: record.updatedAt,
        },
        {onConflict: 'id'}
      );
    } catch {
      // ignore if table not yet migrated
    }
  }
}

export async function loadAiPendingActions(
  empresaId: string
): Promise<AiPendingAction[]> {
  const local = readLocalJson<AiPendingAction[]>(storageKey('actions', empresaId), []);
  if (!isSupabaseConfigured || !supabase) return local;
  try {
    const {data, error} = await supabase
      .from('ai_pending_actions')
      .select('*')
      .eq('empresa_id', empresaId)
      .order('created_at', {ascending: false})
      .limit(60);
    if (error || !Array.isArray(data)) return local;
    const mapped: AiPendingAction[] = data.map((r) => ({
      id: String(r.id),
      empresaId: String(r.empresa_id),
      proposedByAgent: r.proposed_by_agent as AiAgentId,
      permissionLevel: Number(r.permission_level) === 3 ? 3 : 2,
      actionType: r.action_type as AiPendingActionType,
      title: String(r.title),
      rationale: String(r.rationale),
      targetId: r.target_id ? String(r.target_id) : undefined,
      targetLabel: r.target_label ? String(r.target_label) : undefined,
      payload: (r.payload || {}) as Record<string, unknown>,
      status: (r.status || 'pendiente') as AiPendingAction['status'],
      requestedBy: String(r.requested_by || 'IA'),
      createdAt: String(r.created_at),
      decidedBy: r.decided_by ? String(r.decided_by) : undefined,
      decidedAt: r.decided_at ? String(r.decided_at) : undefined,
      executionResult: r.execution_result ? String(r.execution_result) : undefined,
    }));
    writeLocalJson(storageKey('actions', empresaId), mapped);
    return mapped;
  } catch {
    return local;
  }
}

export async function saveAiPendingAction(
  action: AiPendingAction
): Promise<AiPendingAction[]> {
  const local = readLocalJson<AiPendingAction[]>(
    storageKey('actions', action.empresaId),
    []
  );
  const next = [action, ...local.filter((a) => a.id !== action.id)].slice(0, 80);
  writeLocalJson(storageKey('actions', action.empresaId), next);

  if (isSupabaseConfigured && supabase) {
    try {
      const isPendingProposal =
        action.status === 'pendiente' && !action.decidedBy && !action.decidedAt;
      if (isPendingProposal) {
        await supabase.from('ai_pending_actions').insert({
          id: action.id,
          empresa_id: action.empresaId,
          proposed_by_agent: action.proposedByAgent,
          permission_level: action.permissionLevel,
          action_type: action.actionType,
          title: action.title,
          rationale: action.rationale,
          target_id: action.targetId || null,
          target_label: action.targetLabel || null,
          payload: action.payload || {},
          status: 'pendiente',
          requested_by: action.requestedBy,
          created_at: action.createdAt,
          decided_by: null,
          decided_at: null,
          execution_result: null,
        });
      } else {
        await supabase
          .from('ai_pending_actions')
          .update({
            status: action.status,
            decided_by: action.decidedBy || null,
            decided_at: action.decidedAt || null,
            execution_result: action.executionResult || null,
          })
          .eq('id', action.id)
          .eq('empresa_id', action.empresaId);
      }
    } catch {
      // ignore if table not yet migrated
    }
  }
  return next;
}

export async function loadAiAuditLogs(empresaId: string): Promise<AiAuditLog[]> {
  const local = readLocalJson<AiAuditLog[]>(storageKey('logs', empresaId), []);
  if (!isSupabaseConfigured || !supabase) return local;
  try {
    const {data, error} = await supabase
      .from('ai_agent_logs')
      .select('*')
      .eq('empresa_id', empresaId)
      .order('created_at', {ascending: false})
      .limit(120);
    if (error || !Array.isArray(data)) return local;
    const mapped: AiAuditLog[] = data.map((r) => ({
      id: String(r.id),
      empresaId: String(r.empresa_id),
      agentId: r.agent_id as AiAgentId,
      permissionLevel: ([1, 2, 3].includes(Number(r.permission_level))
        ? Number(r.permission_level)
        : 1) as AiPermissionLevel,
      actorUid: String(r.actor_uid),
      actorEmail: String(r.actor_email),
      actorRole: String(r.actor_role),
      action: String(r.action),
      summary: String(r.summary),
      status: (r.status || 'ok') as AiAuditLog['status'],
      promptTokens: Number(r.prompt_tokens || 0),
      outputTokens: Number(r.output_tokens || 0),
      totalTokens: Number(r.total_tokens || 0),
      estimatedCostUsd: Number(r.estimated_cost_usd || 0),
      createdAt: String(r.created_at),
    }));
    writeLocalJson(storageKey('logs', empresaId), mapped);
    return mapped;
  } catch {
    return local;
  }
}

/**
 * Append-only audit log insertion. No update or delete methods exist intentionally.
 */
export async function appendAiAuditLog(
  log: AiAuditLog,
  options?: {skipCloudInsert?: boolean}
): Promise<AiAuditLog[]> {
  const local = readLocalJson<AiAuditLog[]>(storageKey('logs', log.empresaId), []);
  const next = [log, ...local].slice(0, 150);
  writeLocalJson(storageKey('logs', log.empresaId), next);

  if (!options?.skipCloudInsert && isSupabaseConfigured && supabase) {
    try {
      await supabase.from('ai_agent_logs').insert({
        id: log.id,
        empresa_id: log.empresaId,
        agent_id: log.agentId,
        permission_level: log.permissionLevel,
        actor_uid: log.actorUid,
        actor_email: log.actorEmail,
        actor_role: log.actorRole,
        action: log.action,
        summary: log.summary,
        status: log.status,
        prompt_tokens: log.promptTokens,
        output_tokens: log.outputTokens,
        total_tokens: log.totalTokens,
        estimated_cost_usd: log.estimatedCostUsd,
        created_at: log.createdAt,
      });
    } catch {
      // ignore if table not yet migrated
    }
  }
  return next;
}

export async function loadAutomationRuns(empresaId: string): Promise<AiAutomationRun[]> {
  const local = readLocalJson<AiAutomationRun[]>(
    storageKey('automations', empresaId),
    []
  );
  if (!isSupabaseConfigured || !supabase) return local;
  try {
    const {data, error} = await supabase
      .from('ai_automation_runs')
      .select('*')
      .eq('empresa_id', empresaId)
      .order('created_at', {ascending: false})
      .limit(40);
    if (error || !Array.isArray(data)) return local;
    const mapped: AiAutomationRun[] = data.map((r) => ({
      id: String(r.id),
      empresaId: String(r.empresa_id),
      taskKey: r.task_key as AiAutomationRun['taskKey'],
      runWindow: String(r.run_window),
      status: (r.status || 'ok') as AiAutomationRun['status'],
      alertsGenerated: Number(r.alerts_generated || 0),
      summary: String(r.summary),
      executedBy: String(r.executed_by || 'Sistema'),
      createdAt: String(r.created_at),
    }));
    writeLocalJson(storageKey('automations', empresaId), mapped);
    return mapped;
  } catch {
    return local;
  }
}

export async function runIdempotentAutomation(params: {
  taskKey: AiAutomationRun['taskKey'];
  snapshot: EcosystemBusinessSnapshot;
  actor: UserProfile | null;
  forceWindowSuffix?: string;
}): Promise<{
  run: AiAutomationRun;
  runs: AiAutomationRun[];
  skipped: boolean;
}> {
  const {taskKey, snapshot, actor, forceWindowSuffix} = params;
  const empresaId = snapshot.empresaId;
  const baseWindow = todayISO();
  const runWindow = forceWindowSuffix ? `${baseWindow}_${forceWindowSuffix}` : baseWindow;

  let existingRuns = readLocalJson<AiAutomationRun[]>(
    storageKey('automations', empresaId),
    []
  );
  let alreadyRan = existingRuns.some(
    (r) => r.taskKey === taskKey && r.runWindow === runWindow && r.status === 'ok'
  );
  if (!alreadyRan && isSupabaseConfigured && supabase) {
    try {
      const {data} = await supabase
        .from('ai_automation_runs')
        .select('*')
        .eq('empresa_id', empresaId)
        .eq('task_key', taskKey)
        .eq('run_window', runWindow)
        .eq('status', 'ok')
        .limit(1);
      if (Array.isArray(data) && data.length > 0) {
        alreadyRan = true;
        const row = data[0] as Record<string, unknown>;
        const cloudRun: AiAutomationRun = {
          id: String(row.id),
          empresaId: String(row.empresa_id || empresaId),
          taskKey: row.task_key as AiAutomationRun['taskKey'],
          runWindow: String(row.run_window),
          status: 'ok',
          alertsGenerated: Number(row.alerts_generated || 0),
          summary: String(row.summary || ''),
          executedBy: String(row.executed_by || 'Sistema'),
          createdAt: String(row.created_at || new Date().toISOString()),
        };
        existingRuns = [cloudRun, ...existingRuns.filter((r) => r.id !== cloudRun.id)].slice(0, 40);
        writeLocalJson(storageKey('automations', empresaId), existingRuns);
      }
    } catch {
      // fallback gracefully to local check
    }
  }
  if (alreadyRan) {
    const dupRun: AiAutomationRun = {
      id: genId('autorun'),
      empresaId,
      taskKey,
      runWindow,
      status: 'skipped_duplicate',
      alertsGenerated: 0,
      summary: `Tarea "${taskKey}" omitida: ya se ejecutó hoy (${baseWindow}).`,
      executedBy: actor?.email || 'operador@local',
      createdAt: new Date().toISOString(),
    };
    return {run: dupRun, runs: existingRuns, skipped: true};
  }

  let summary = '';
  let alertsCount = 0;

  if (taskKey === 'stock_alerts') {
    alertsCount = snapshot.outOfStockProducts.length + snapshot.lowStockProducts.length;
    summary =
      alertsCount > 0
        ? `Inventario: ${snapshot.outOfStockProducts.length} agotados y ${snapshot.lowStockProducts.length} en mínimo.`
        : 'Inventario saludable: sin productos agotados ni por debajo del mínimo.';
  } else if (taskKey === 'daily_sales_brief') {
    summary = `Corte del día (${snapshot.todayDate}): ${snapshot.todayOrdersCount} órdenes · $${Math.round(
      snapshot.todayRevenueCOP
    ).toLocaleString('es-CO')} COP. Mes acumulado: $${Math.round(
      snapshot.monthRevenueCOP
    ).toLocaleString('es-CO')}.`;
  } else if (taskKey === 'pending_orders_check') {
    const delayed = snapshot.pendingOrders.filter((o) => o.hoursPending >= 24).length;
    alertsCount = snapshot.pendingOrders.length;
    summary = `${snapshot.pendingOrders.length} pedidos pendientes (${delayed} superan 24h sin gestión).`;
  } else if (taskKey === 'slow_rotation_scan') {
    alertsCount = snapshot.slowMovingProducts.length;
    summary = `${snapshot.slowMovingProducts.length} referencias sin ventas en los últimos 30 días.`;
  } else {
    const secAlerts = snapshot.detectedAlerts.filter((a) => a.category === 'seguridad');
    alertsCount = secAlerts.length;
    summary =
      secAlerts.length > 0
        ? `Seguridad detectó ${secAlerts.length} anomalía(s): ${secAlerts.map((a) => a.title).join('; ')}`
        : 'Auditoría limpia: sin descuentos >25% ni inconsistencias de precios.';
  }

  const run: AiAutomationRun = {
    id: genId('autorun'),
    empresaId,
    taskKey,
    runWindow,
    status: 'ok',
    alertsGenerated: alertsCount,
    summary,
    executedBy: actor?.email || 'operador@local',
    createdAt: new Date().toISOString(),
  };

  const nextRuns = [run, ...existingRuns].slice(0, 40);
  writeLocalJson(storageKey('automations', empresaId), nextRuns);

  if (isSupabaseConfigured && supabase) {
    try {
      await supabase.from('ai_automation_runs').insert({
        id: run.id,
        empresa_id: run.empresaId,
        task_key: run.taskKey,
        run_window: run.runWindow,
        status: run.status,
        alerts_generated: run.alertsGenerated,
        summary: run.summary,
        executed_by: run.executedBy,
        created_at: run.createdAt,
      });
    } catch {
      // ignore uniqueness or migration pending
    }
  }

  await appendAiAuditLog({
    id: genId('ailog'),
    empresaId,
    agentId:
      taskKey === 'stock_alerts'
        ? 'inventario'
        : taskKey === 'pending_orders_check'
        ? 'pedidos'
        : taskKey === 'slow_rotation_scan'
        ? 'marketing'
        : taskKey === 'security_anomaly_scan'
        ? 'seguridad'
        : 'comercial',
    permissionLevel: 1,
    actorUid: actor?.uid || 'local-operator',
    actorEmail: actor?.email || 'operador@local',
    actorRole: actor?.rol || 'superadmin',
    action: `auto_task:${taskKey}`,
    summary,
    status: 'ok',
    promptTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
    createdAt: run.createdAt,
  });

  return {run, runs: nextRuns, skipped: false};
}

export interface EcosystemTelemetrySnapshot {
  empresaId: string;
  requestsTotal: number;
  cacheHits: number;
  coalescedHits: number;
  fallbackCount: number;
  errorCount: number;
  promptTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  estimatedSavedTokens: number;
  totalLatencyMs: number;
  byAgent: Record<
    string,
    {
      requests: number;
      cacheHits: number;
      promptTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      totalTokens: number;
      estimatedCostUsd: number;
    }
  >;
  byModel: Record<
    string,
    {
      requests: number;
      promptTokens: number;
      outputTokens: number;
      thinkingTokens: number;
      totalTokens: number;
      estimatedCostUsd: number;
    }
  >;
}

export interface EcosystemServerMetrics {
  ok: boolean;
  empresaId: string;
  telemetry: EcosystemTelemetrySnapshot;
  verifiedModelsCount: number;
  activeModels: {
    simple: string;
    operational: string;
    complex: string;
  };
  pricingPer1MTokensUsd: Record<
    string,
    {inputPer1M: number; outputPer1M: number; cachedPer1M: number}
  >;
}

export interface AskEcosystemResponse {
  agentId: AiAgentId;
  reply: string;
  delegatedAgents: AiAgentId[];
  copyDraft: string;
  suggestedFollowUps: string[];
  proposedActions: Array<{
    actionType: AiPendingActionType;
    permissionLevel: 2 | 3;
    title: string;
    rationale: string;
    targetId?: string;
    targetLabel?: string;
    payload: Record<string, unknown>;
  }>;
  actor: {uid: string; email: string; rol: string};
  usage: {
    promptTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  model?: string;
  cached?: boolean;
  coalesced?: boolean;
  fallbackUsed?: boolean;
  latencyMs?: number;
  thinkingTokens?: number;
  savedTokensEstimate?: number;
  orchestration?: {
    mode: 'direct' | 'routed' | 'multi_agent';
    specialistsInvoked: AiAgentId[];
    contradictionsDetected: string[];
    subCallsCount: number;
  };
}

interface EcoClientCacheEntry {
  expiresAt: number;
  response: AskEcosystemResponse;
  tokensSavedEstimate: number;
}

const CLIENT_ECOSYSTEM_CACHE = new Map<string, EcoClientCacheEntry>();
const SERVER_KNOWN_ECOSYSTEM_HASHES = new Set<string>();
const MAX_ECO_CLIENT_CACHE = 60;

function normalizeEcoQueryKey(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

async function getOptionalAuthToken(): Promise<string | undefined> {
  if (!supabase) return undefined;
  try {
    const {data} = await supabase.auth.getSession();
    return data.session?.access_token;
  } catch {
    return undefined;
  }
}

export async function invalidateAiEcosystemCache(
  empresaId: string,
  options?: {syncServer?: boolean}
): Promise<void> {
  const cleanEmp = (empresaId || '').trim();
  if (!cleanEmp) return;

  const prefix = `${cleanEmp}:`;
  for (const key of CLIENT_ECOSYSTEM_CACHE.keys()) {
    if (key.startsWith(prefix)) CLIENT_ECOSYSTEM_CACHE.delete(key);
  }
  for (const hKey of SERVER_KNOWN_ECOSYSTEM_HASHES.keys()) {
    if (hKey.startsWith(prefix)) SERVER_KNOWN_ECOSYSTEM_HASHES.delete(hKey);
  }
  invalidateClientAiAgentCache(cleanEmp);

  if (options?.syncServer === false) return;

  try {
    const bearerToken = await getOptionalAuthToken();
    const headers: Record<string, string> = {'Content-Type': 'application/json'};
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    const body = JSON.stringify({empresaId: cleanEmp});

    const localResp = await fetch('/api/ai-ecosystem/invalidate', {
      method: 'POST',
      headers,
      body,
    }).catch(() => null);

    const localCt = localResp?.headers.get('content-type') || '';
    if ((!localResp || !localCt.includes('application/json') || localResp.status === 404) && renderApiUrl) {
      await fetch(`${renderApiUrl}/api/ai-ecosystem/invalidate`, {
        method: 'POST',
        headers,
        body,
      }).catch(() => {});
    }
  } catch {
    // Non-blocking invalidation: ignore offline or anonymous visitor errors
  }
}

export async function fetchAiEcosystemMetrics(
  empresaId: string
): Promise<EcosystemServerMetrics | null> {
  try {
    const bearerToken = await getOptionalAuthToken();
    const headers: Record<string, string> = {};
    if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
    const qs = `?empresaId=${encodeURIComponent(empresaId)}`;

    let resp = await fetch(`/api/ai-ecosystem/metrics${qs}`, {headers}).catch(() => null);
    const localCt = resp?.headers.get('content-type') || '';
    if ((!resp || !localCt.includes('application/json') || resp.status === 404) && renderApiUrl) {
      resp = await fetch(`${renderApiUrl}/api/ai-ecosystem/metrics${qs}`, {headers}).catch(
        () => null
      );
    }
    if (!resp || !resp.ok) return null;
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    const parsed = (await resp.json()) as EcosystemServerMetrics;
    return parsed?.ok ? parsed : null;
  } catch {
    return null;
  }
}

async function dispatchEcosystemRequest(
  bodyObj: Record<string, unknown>,
  headers: Record<string, string>
): Promise<{resp: Response; localIsJson: boolean}> {
  const body = JSON.stringify(bodyObj);
  let localResp: Response | null = null;
  let localIsJson = false;
  let shouldFallback = false;

  try {
    localResp = await fetch('/api/ai-ecosystem', {method: 'POST', headers, body});
    const localCt = localResp.headers.get('content-type') || '';
    localIsJson = localCt.includes('application/json');
    if (
      !localIsJson ||
      localResp.status === 404 ||
      localResp.status === 405 ||
      localResp.status === 502 ||
      localResp.status === 503
    ) {
      shouldFallback = true;
    }
  } catch {
    shouldFallback = true;
  }

  let resp: Response | null = localResp;
  if (shouldFallback && renderApiUrl) {
    try {
      const remoteResp = await fetch(`${renderApiUrl}/api/ai-ecosystem`, {
        method: 'POST',
        headers,
        body,
      });
      const remoteCt = remoteResp.headers.get('content-type') || '';
      if (remoteCt.includes('application/json')) {
        resp = remoteResp;
      } else if (!localIsJson) {
        if (remoteResp.status === 404) {
          throw new Error(
            `El backend en Render (${renderApiUrl}) aún no tiene la ruta /api/ai-ecosystem (código 404). Sube y redespliega server.mjs actualizado.`
          );
        }
        throw new Error(
          `El backend en Render (${renderApiUrl}) respondió formato inesperado (código ${remoteResp.status}).`
        );
      }
    } catch (remoteErr) {
      if (!localIsJson) {
        if (remoteErr instanceof Error && remoteErr.message.includes('Render')) {
          throw remoteErr;
        }
        const originHint =
          typeof window !== 'undefined' ? window.location.origin : 'este dominio';
        throw new Error(
          `No se pudo conectar con el backend IA en Render (${renderApiUrl}). Verifica que el servicio esté activo y ALLOWED_ORIGIN incluya ${originHint}.`
        );
      }
    }
  }

  if (!resp) {
    throw new Error('No se pudo establecer conexión con el servidor IA.');
  }
  return {resp, localIsJson};
}

export async function askEcosystemAgent(params: {
  agentId: AiAgentId;
  message: string;
  history: Array<{role: 'user' | 'model'; text: string}>;
  snapshot: EcosystemBusinessSnapshot;
  policy: AiAgentPolicy;
  actor: UserProfile | null;
  forceRefresh?: boolean;
}): Promise<AskEcosystemResponse> {
  const {agentId, message, history, snapshot, policy, actor, forceRefresh} = params;

  if (!policy.enabled) {
    await appendAiAuditLog({
      id: genId('ailog'),
      empresaId: snapshot.empresaId,
      agentId,
      permissionLevel: 1,
      actorUid: actor?.uid || 'local',
      actorEmail: actor?.email || 'operador',
      actorRole: actor?.rol || 'superadmin',
      action: 'query_blocked_disabled',
      summary: `Consulta bloqueada: el agente "${agentId}" está desactivado.`,
      status: 'blocked',
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      createdAt: new Date().toISOString(),
    });
    throw new Error(`El agente "${agentId}" está deshabilitado en Configuración de Permisos.`);
  }

  // Verificar límite diario por agente/empresa (local + nube cuando está conectada)
  const todayPrefix = todayISO();
  const existingLogs = readLocalJson<AiAuditLog[]>(
    storageKey('logs', snapshot.empresaId),
    []
  );
  let todayQueries = existingLogs.filter(
    (l) =>
      l.agentId === agentId &&
      l.createdAt.startsWith(todayPrefix) &&
      l.action === 'ai_query'
  ).length;
  if (isSupabaseConfigured && supabase) {
    try {
      const {count} = await supabase
        .from('ai_agent_logs')
        .select('id', {count: 'exact', head: true})
        .eq('empresa_id', snapshot.empresaId)
        .eq('agent_id', agentId)
        .eq('action', 'ai_query')
        .gte('created_at', `${todayPrefix}T00:00:00.000Z`);
      if (typeof count === 'number') {
        todayQueries = Math.max(todayQueries, count);
      }
    } catch {
      // ignore if cloud logs table is not yet created
    }
  }
  if (todayQueries >= policy.dailyQueryLimit) {
    throw new Error(
      `Se alcanzó el límite diario (${policy.dailyQueryLimit}) de consultas para este agente.`
    );
  }

  const recentHistory = Array.isArray(history) ? history.slice(-8) : [];
  const snapshotHash = hashAiPayload(snapshot);
  const normQuery = normalizeEcoQueryKey(message);
  const canUseCache =
    Boolean(snapshot.empresaId) &&
    recentHistory.length <= 2 &&
    forceRefresh !== true;
  const cacheKey = `${snapshot.empresaId}:${agentId}:N${policy.maxPermissionLevel}:${snapshotHash}:${normQuery}:${hashAiPayload(recentHistory)}`;

  if (canUseCache) {
    const hit = CLIENT_ECOSYSTEM_CACHE.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      const cachedResp: AskEcosystemResponse = {
        ...hit.response,
        cached: true,
        model: 'cache',
        latencyMs: 1,
        savedTokensEstimate: hit.tokensSavedEstimate,
        usage: {promptTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0},
      };
      await appendAiAuditLog(
        {
          id: genId('ailog'),
          empresaId: snapshot.empresaId,
          agentId,
          permissionLevel: 1,
          actorUid: cachedResp.actor.uid,
          actorEmail: cachedResp.actor.email,
          actorRole: cachedResp.actor.rol,
          action: 'ai_query',
          summary: `[cache · 0 tokens] "${message.slice(0, 75)}" → Respuesta reutilizada (${hit.tokensSavedEstimate} tokens ahorrados)`,
          status: 'ok',
          promptTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          createdAt: new Date().toISOString(),
        },
        {skipCloudInsert: true}
      );
      return cachedResp;
    }
    if (hit) CLIENT_ECOSYSTEM_CACHE.delete(cacheKey);
  }

  const bearerToken = await getOptionalAuthToken();
  const knownSnapKey = `${snapshot.empresaId}:${snapshotHash}`;
  const canOmitSnapshot = SERVER_KNOWN_ECOSYSTEM_HASHES.has(knownSnapKey);
  const idempotencyKey = hashAiPayload({
    empresaId: snapshot.empresaId,
    agentId,
    level: policy.maxPermissionLevel,
    normQuery,
    snapshotHash,
    historyLen: recentHistory.length,
    slot: Math.floor(Date.now() / 4000),
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Idempotency-Key': idempotencyKey,
  };
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;

  const baseBody: Record<string, unknown> = {
    agentId,
    empresaId: snapshot.empresaId,
    message,
    history: recentHistory,
    policy: {
      enabled: policy.enabled,
      maxPermissionLevel: policy.maxPermissionLevel,
    },
    snapshotHash,
    idempotencyKey,
    ...(forceRefresh ? {forceRefresh: true} : {}),
    ...(canOmitSnapshot ? {snapshotOmitted: true} : {snapshot}),
  };

  let {resp} = await dispatchEcosystemRequest(baseBody, headers);

  if (resp.status === 409 && canOmitSnapshot) {
    SERVER_KNOWN_ECOSYSTEM_HASHES.delete(knownSnapKey);
    const retryResult = await dispatchEcosystemRequest(
      {
        ...baseBody,
        snapshotOmitted: false,
        snapshot,
      },
      headers
    );
    resp = retryResult.resp;
  }

  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!renderApiUrl) {
      throw new Error(
        `El frontend estático respondió HTML en lugar de JSON (código ${resp.status}). Configura VITE_RENDER_API_URL apuntando a tu servicio backend de Render.`
      );
    }
    throw new Error(`Error del servidor IA: respuesta no JSON (código ${resp.status}).`);
  }
  const data = (await resp.json()) as Partial<AskEcosystemResponse> & {
    error?: string;
    logPersisted?: boolean;
  };
  if (!resp.ok) {
    await appendAiAuditLog({
      id: genId('ailog'),
      empresaId: snapshot.empresaId,
      agentId,
      permissionLevel: policy.maxPermissionLevel,
      actorUid: actor?.uid || 'local',
      actorEmail: actor?.email || 'operador',
      actorRole: actor?.rol || 'superadmin',
      action: 'ai_query_error',
      summary: data.error || `Error HTTP ${resp.status}`,
      status: 'error',
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      createdAt: new Date().toISOString(),
    });
    throw new Error(data.error || `Error consultando Ecosistema IA (${resp.status}).`);
  }

  if (SERVER_KNOWN_ECOSYSTEM_HASHES.size >= 30) {
    const firstHash = SERVER_KNOWN_ECOSYSTEM_HASHES.values().next().value;
    if (firstHash) SERVER_KNOWN_ECOSYSTEM_HASHES.delete(firstHash);
  }
  SERVER_KNOWN_ECOSYSTEM_HASHES.add(knownSnapKey);

  const normalized: AskEcosystemResponse = {
    agentId: (data.agentId || agentId) as AiAgentId,
    reply: String(data.reply || ''),
    delegatedAgents: Array.isArray(data.delegatedAgents) ? data.delegatedAgents : [],
    copyDraft: String(data.copyDraft || ''),
    suggestedFollowUps: Array.isArray(data.suggestedFollowUps)
      ? data.suggestedFollowUps
      : [],
    proposedActions: Array.isArray(data.proposedActions) ? data.proposedActions : [],
    actor: data.actor || {
      uid: actor?.uid || 'local',
      email: actor?.email || 'operador',
      rol: actor?.rol || 'superadmin',
    },
    usage: data.usage || {
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
    },
    model: data.model,
    cached: Boolean(data.cached),
    coalesced: Boolean(data.coalesced),
    fallbackUsed: Boolean(data.fallbackUsed),
    latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
    thinkingTokens: typeof data.thinkingTokens === 'number' ? data.thinkingTokens : undefined,
    savedTokensEstimate:
      typeof data.savedTokensEstimate === 'number' ? data.savedTokensEstimate : undefined,
    orchestration: data.orchestration,
  };

  if (canUseCache && normalized.proposedActions.length === 0 && normalized.reply) {
    if (CLIENT_ECOSYSTEM_CACHE.size >= MAX_ECO_CLIENT_CACHE) {
      const oldest = CLIENT_ECOSYSTEM_CACHE.keys().next().value;
      if (oldest) CLIENT_ECOSYSTEM_CACHE.delete(oldest);
    }
    CLIENT_ECOSYSTEM_CACHE.set(cacheKey, {
      expiresAt: Date.now() + 90_000,
      response: normalized,
      tokensSavedEstimate:
        normalized.savedTokensEstimate || normalized.usage.totalTokens || 0,
    });
  }

  await appendAiAuditLog(
    {
      id: genId('ailog'),
      empresaId: snapshot.empresaId,
      agentId,
      permissionLevel: normalized.proposedActions.length > 0 ? 2 : 1,
      actorUid: normalized.actor.uid,
      actorEmail: normalized.actor.email,
      actorRole: normalized.actor.rol,
      action: 'ai_query',
      summary: `${
        normalized.model ? `[${normalized.model}] ` : ''
      }"${message.slice(0, 75)}" → ${
        normalized.delegatedAgents.length > 0
          ? `Delegado a: ${normalized.delegatedAgents.join(', ')}`
          : 'Respuesta directa'
      }${
        normalized.proposedActions.length > 0
          ? ` · ${normalized.proposedActions.length} propuesta(s) en espera`
          : ''
      }`,
      status: normalized.proposedActions.length > 0 ? 'pending_approval' : 'ok',
      promptTokens: normalized.usage.promptTokens,
      outputTokens: normalized.usage.outputTokens,
      totalTokens: normalized.usage.totalTokens,
      estimatedCostUsd: normalized.usage.estimatedCostUsd,
      createdAt: new Date().toISOString(),
    },
    {skipCloudInsert: Boolean(data.logPersisted || normalized.cached)}
  );

  return normalized;
}
