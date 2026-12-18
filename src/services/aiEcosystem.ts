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
import {triggerImmediateUpdateCheck} from '../utils/appAutoUpdate';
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

export function buildAiActionOperationKey(actionId: string): string {
  return `aiop_${String(actionId || '').trim()}`;
}

function stableHex64(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + (i & 255);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildDeterministicAiPurchaseId(actionId: string, empresaId?: string): string {
  const cleanId = String(actionId || '').trim();
  const cleanEmp = String(empresaId || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '')
    .slice(0, 12);
  const safe = cleanId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 32);
  const digest = stableHex64(`${String(empresaId || '').trim()}:${cleanId}`);
  return cleanEmp ? `ai_oc_${cleanEmp}_${safe}_${digest}` : `ai_oc_${safe}_${digest}`;
}

function buildLegacyDeterministicAiPurchaseId(actionId: string): string {
  const safe = String(actionId || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .slice(0, 64);
  return `ai_oc_${safe}`;
}

function mapAiPendingActionRow(r: Record<string, unknown>): AiPendingAction {
  return {
    id: String(r.id),
    empresaId: String(r.empresa_id),
    proposedByAgent: r.proposed_by_agent as AiAgentId,
    permissionLevel: Number(r.permission_level) === 3 ? 3 : 2,
    actionType: r.action_type as AiPendingActionType,
    title: String(r.title),
    rationale: String(r.rationale),
    targetId: r.target_id ? String(r.target_id) : undefined,
    targetLabel: r.target_label ? String(r.target_label) : undefined,
    payload: ((r.payload && typeof r.payload === 'object' ? r.payload : {}) ||
      {}) as Record<string, unknown>,
    status: (r.status || 'pendiente') as AiPendingAction['status'],
    requestedBy: String(r.requested_by || 'IA'),
    createdAt: String(r.created_at),
    decidedBy: r.decided_by ? String(r.decided_by) : undefined,
    decidedAt: r.decided_at ? String(r.decided_at) : undefined,
    executionResult: r.execution_result ? String(r.execution_result) : undefined,
    operationKey: r.operation_key ? String(r.operation_key) : undefined,
    claimedBy: r.claimed_by ? String(r.claimed_by) : undefined,
    claimedAt: r.claimed_at ? String(r.claimed_at) : undefined,
    leaseExpiresAt: r.lease_expires_at ? String(r.lease_expires_at) : undefined,
    executionAttempts:
      typeof r.execution_attempts === 'number' ? r.execution_attempts : undefined,
    commercialRefId: r.commercial_ref_id ? String(r.commercial_ref_id) : undefined,
    executionError: r.execution_error ? String(r.execution_error) : undefined,
  };
}

function upsertLocalAiActionCache(
  empresaId: string,
  action: AiPendingAction
): AiPendingAction[] {
  const local = readLocalJson<AiPendingAction[]>(storageKey('actions', empresaId), []);
  const next = [action, ...local.filter((a) => a.id !== action.id)].slice(0, 80);
  writeLocalJson(storageKey('actions', empresaId), next);
  return next;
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
    const mapped: AiPendingAction[] = data.map((r) =>
      mapAiPendingActionRow(r as Record<string, unknown>)
    );
    writeLocalJson(storageKey('actions', empresaId), mapped);
    return mapped;
  } catch {
    return local;
  }
}

export interface AiRuntimeControlStatus {
  aiMaintenanceMode: boolean;
  minClientTag: string;
  enforceClientTagOnDirectWrites: boolean;
  maintenanceReason?: string;
}

export async function fetchAiRuntimeControlStatus(): Promise<AiRuntimeControlStatus | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  try {
    const {data, error} = await supabase
      .from('ai_runtime_control')
      .select(
        'ai_maintenance_mode, min_client_tag, enforce_client_tag_on_direct_writes, maintenance_reason'
      )
      .eq('id', 'singleton')
      .maybeSingle();
    if (error || !data) return null;
    return {
      aiMaintenanceMode: Boolean(data.ai_maintenance_mode),
      minClientTag: String(data.min_client_tag || 'yabi-web-f3'),
      enforceClientTagOnDirectWrites: Boolean(data.enforce_client_tag_on_direct_writes),
      maintenanceReason: data.maintenance_reason
        ? String(data.maintenance_reason)
        : undefined,
    };
  } catch {
    return null;
  }
}

function classifyAiActionSupabaseError(
  err: {code?: string; message?: string} | null | undefined,
  actionType: 'insert' | 'update'
): string {
  const code = String(err?.code || '').trim().toUpperCase();
  const msg = String(err?.message || '').trim();
  const lower = msg.toLowerCase();

  const maintMatch = msg.match(/MANTENIMIENTO_IA:\s*(.+)/i);
  if (maintMatch) {
    return `Módulo de acciones IA en mantenimiento temporal: ${maintMatch[1].trim()}`;
  }

  const outdatedMatch = msg.match(/CLIENTE_DESACTUALIZADO:\s*(.+)/i);
  if (outdatedMatch) {
    void triggerImmediateUpdateCheck({forceReload: true});
    return outdatedMatch[1].trim();
  }

  if (code === 'PGRST301' || lower.includes('jwt') || lower.includes('token')) {
    return 'Tu sesión expiró. Inicia sesión nuevamente para sincronizar esta acción IA.';
  }
  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    return actionType === 'insert'
      ? 'No se pudo proponer la acción IA: el módulo puede estar en mantenimiento temporal, tu versión requiere recarga o tu suscripción está pausada/vencida.'
      : 'No autorizado o suscripción pausada/vencida: solo un administrador o propietario con plan activo puede aprobar o rechazar acciones IA.';
  }
  return msg || 'Error sincronizando la acción IA con Supabase.';
}

function isMissingConcurrencyRpcError(err: {code?: string; message?: string} | null | undefined): boolean {
  const code = String(err?.code || '').trim().toUpperCase();
  const msg = String(err?.message || '');
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    /claim_ai_pending_action_yabi|finalize_ai_pending_action_yabi|recover_ai_pending_action_yabi|could not find the function|schema cache/i.test(
      msg
    )
  );
}

export async function saveAiPendingAction(
  action: AiPendingAction
): Promise<AiPendingAction[]> {
  const cleanId = String(action.id || '').trim();
  const cleanEmpresaId = String(action.empresaId || '').trim();
  if (!cleanId || !cleanEmpresaId) {
    throw new Error('Identificador de acción IA y empresa requeridos.');
  }

  const isPendingProposal =
    action.status === 'pendiente' && !action.decidedBy && !action.decidedAt;
  const allowedDecisionStatuses: Array<AiPendingAction['status']> = [
    'aprobada',
    'en_ejecucion',
    'rechazada',
    'ejecutada',
    'fallida',
  ];

  if (!isPendingProposal && !allowedDecisionStatuses.includes(action.status)) {
    throw new Error(`Estado de acción IA inválido: "${String(action.status)}".`);
  }

  const stableOpKey = action.operationKey || buildAiActionOperationKey(cleanId);

  let serverCreatedAt: string | undefined;

  if (isSupabaseConfigured && supabase) {
    const {data: sessionData, error: sessionErr} = await supabase.auth.getSession();
    const session = sessionData?.session;
    if (sessionErr || !session?.user) {
      throw new Error(
        'Debes iniciar sesión con tu cuenta autorizada para guardar o decidir acciones IA en Supabase.'
      );
    }

    if (isPendingProposal) {
      // Omitimos created_at del navegador para usar DEFAULT now() del servidor PostgreSQL y evitar desfase de reloj
      const baseInsert = {
        id: cleanId,
        empresa_id: cleanEmpresaId,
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
        decided_by: null,
        decided_at: null,
        execution_result: null,
      };
      let {data: insertedRow, error: insertErr} = await supabase
        .from('ai_pending_actions')
        .insert({...baseInsert, operation_key: stableOpKey})
        .select('id, created_at')
        .single();

      if (insertErr && /operation_key/i.test(insertErr.message || '')) {
        const retry = await supabase
          .from('ai_pending_actions')
          .insert(baseInsert)
          .select('id, created_at')
          .single();
        insertedRow = retry.data;
        insertErr = retry.error;
      }

      if (insertErr || !insertedRow?.id) {
        throw new Error(classifyAiActionSupabaseError(insertErr, 'insert'));
      }
      if (insertedRow.created_at) {
        serverCreatedAt = String(insertedRow.created_at);
      }
    } else {
      throw new Error(
        'Las transiciones de estado en ai_pending_actions (aprobación, rechazo, ejecución o recuperación) deben realizarse exclusivamente mediante las RPCs transaccionales en Supabase.'
      );
    }
  }

  const normalizedAction: AiPendingAction = {
    ...action,
    id: cleanId,
    empresaId: cleanEmpresaId,
    createdAt: serverCreatedAt || action.createdAt,
    operationKey: stableOpKey,
  };
  return upsertLocalAiActionCache(cleanEmpresaId, normalizedAction);
}

const IN_FLIGHT_AI_ACTION_DECISIONS = new Set<string>();

function isEmpresaSubscriptionRowActive(
  empRow:
    | {
        id?: string | null;
        activa?: boolean | null;
        suscripcion_estado?: string | null;
        prueba_fin?: string | null;
        pagado_hasta?: string | null;
        created_at?: string | null;
      }
    | null
    | undefined
): boolean {
  if (!empRow) return false;
  if (String(empRow.id || '').trim() === 'EMP001') {
    return empRow.activa !== false;
  }
  if (empRow.activa !== true) return false;
  const subStatus = String(empRow.suscripcion_estado || 'activa')
    .trim()
    .toLowerCase();
  if (subStatus === 'pausada') return false;
  const nowMs = Date.now();
  if (subStatus === 'activa') {
    if (!empRow.pagado_hasta) return true;
    const paidMs = Date.parse(String(empRow.pagado_hasta));
    return Number.isFinite(paidMs) ? paidMs > nowMs : false;
  }
  const trialBase = empRow.prueba_fin
    ? Date.parse(String(empRow.prueba_fin))
    : empRow.created_at
    ? Date.parse(String(empRow.created_at)) + 7 * 24 * 60 * 60 * 1000
    : NaN;
  return Number.isFinite(trialBase) ? trialBase > nowMs : false;
}

export interface VerifiedAiPendingActionContext {
  verifiedAction: AiPendingAction;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
}

export interface CommercialOutcomeInspection {
  outcome: 'confirmed_executed' | 'confirmed_not_executed' | 'unknown';
  commercialRefId?: string;
  suggestedResult?: string;
  detail: string;
}

export async function fetchFreshProductForAiAction(
  empresaId: string,
  productId: string
): Promise<Record<string, unknown> | null> {
  if (!isSupabaseConfigured || !supabase || !empresaId || !productId) return null;
  const {data, error} = await supabase
    .from('productos')
    .select('*')
    .eq('id', productId)
    .eq('empresa_id', empresaId)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo consultar el producto en Supabase: ${error.message}`);
  }
  return (data as Record<string, unknown> | null) || null;
}

export async function fetchFreshSaleForAiAction(
  empresaId: string,
  saleId: string
): Promise<Record<string, unknown> | null> {
  if (!isSupabaseConfigured || !supabase || !empresaId || !saleId) return null;
  const {data, error} = await supabase
    .from('ventas')
    .select('*')
    .eq('id', saleId)
    .eq('empresa_id', empresaId)
    .maybeSingle();
  if (error) {
    throw new Error(`No se pudo consultar la venta en Supabase: ${error.message}`);
  }
  return (data as Record<string, unknown> | null) || null;
}

export async function findExistingPurchaseForAiAction(
  empresaId: string,
  actionId: string,
  operationKey?: string
): Promise<Record<string, unknown> | null> {
  if (!isSupabaseConfigured || !supabase || !empresaId || !actionId) return null;
  const opKey = operationKey || buildAiActionOperationKey(actionId);

  const {data: byOpKey, error: opKeyErr} = await supabase
    .from('compras')
    .select('*')
    .eq('empresa_id', empresaId)
    .eq('ai_operation_key', opKey)
    .limit(1);
  if (opKeyErr) {
    const missingCol =
      opKeyErr.code === '42703' ||
      opKeyErr.code === 'PGRST204' ||
      /ai_operation_key|column .* does not exist/i.test(opKeyErr.message || '');
    if (!missingCol) {
      throw new Error(`No se pudo verificar la orden de compra en Supabase: ${opKeyErr.message}`);
    }
  } else if (Array.isArray(byOpKey) && byOpKey[0]) {
    return byOpKey[0] as Record<string, unknown>;
  }

  const detId = buildDeterministicAiPurchaseId(actionId, empresaId);
  const legacyDetId = buildLegacyDeterministicAiPurchaseId(actionId);
  const candidateIds = Array.from(new Set([detId, legacyDetId]));

  const {data: byId, error: idErr} = await supabase
    .from('compras')
    .select('*')
    .eq('empresa_id', empresaId)
    .in('id', candidateIds)
    .limit(1);
  if (idErr) {
    throw new Error(`No se pudo verificar la orden de compra en Supabase: ${idErr.message}`);
  }
  if (Array.isArray(byId) && byId[0]) return byId[0] as Record<string, unknown>;

  const {data: byNote, error: noteErr} = await supabase
    .from('compras')
    .select('*')
    .eq('empresa_id', empresaId)
    .ilike('notas', `%[ai_op:${opKey}]%`)
    .limit(1);
  if (noteErr) {
    throw new Error(`No se pudo verificar la orden de compra por clave: ${noteErr.message}`);
  }
  return Array.isArray(byNote) && byNote[0] ? (byNote[0] as Record<string, unknown>) : null;
}

export async function inspectCommercialOutcomeForAiAction(
  action: AiPendingAction
): Promise<CommercialOutcomeInspection> {
  const cleanEmpresaId = String(action.empresaId || '').trim();
  const cleanId = String(action.id || '').trim();
  const opKey = action.operationKey || buildAiActionOperationKey(cleanId);

  if (action.actionType === 'launch_promo_campaign') {
    return {
      outcome: 'confirmed_not_executed',
      detail: 'Campaña promocional no realiza mutaciones en base de datos.',
    };
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      outcome: 'unknown',
      detail: 'Sin conexión a Supabase configurada para inspeccionar el efecto comercial.',
    };
  }

  try {
    // Fuente de verdad transaccional en PostgreSQL: ledger ai_commercial_executions
    const {data: ledgerRow, error: ledgerErr} = await supabase
      .from('ai_commercial_executions')
      .select('commercial_ref_id, result_summary, created_at')
      .eq('empresa_id', cleanEmpresaId)
      .eq('operation_key', opKey)
      .maybeSingle();

    if (!ledgerErr && ledgerRow) {
      const refId = ledgerRow.commercial_ref_id
        ? String(ledgerRow.commercial_ref_id)
        : resolveCommercialRefIdHint(action);
      const summary = ledgerRow.result_summary
        ? String(ledgerRow.result_summary)
        : `Ejecución comercial confirmada en registro transaccional (${opKey}).`;
      return {
        outcome: 'confirmed_executed',
        commercialRefId: refId,
        suggestedResult: summary,
        detail: summary,
      };
    }

    const ledgerVerifiedAbsent = !ledgerErr && !ledgerRow;

    if (action.actionType === 'create_purchase_draft') {
      const existing = await findExistingPurchaseForAiAction(cleanEmpresaId, cleanId, opKey);
      if (existing) {
        const refId = String(existing.id);
        const orden = String(existing.orden || refId);
        return {
          outcome: 'confirmed_executed',
          commercialRefId: refId,
          suggestedResult: `Borrador de compra ${orden} verificado en base de datos.`,
          detail: `Orden de compra ${orden} (${refId}) ya registrada en compras.`,
        };
      }
      return {
        outcome: 'confirmed_not_executed',
        commercialRefId: buildDeterministicAiPurchaseId(cleanId, cleanEmpresaId),
        detail: `No existe orden de compra asociada a ${opKey} en Supabase.`,
      };
    }

    if (action.actionType === 'update_product_price') {
      if (!action.targetId) {
        return {outcome: 'confirmed_not_executed', detail: 'Acción sin producto objetivo.'};
      }
      const prod = await fetchFreshProductForAiAction(cleanEmpresaId, action.targetId);
      if (!prod) {
        return {
          outcome: 'confirmed_not_executed',
          detail: 'El producto objetivo no existe en Supabase.',
        };
      }
      const targetPrice = Math.round(Number(action.payload?.numericValue || 0));
      const curPrice = Math.round(Number(prod.precio || 0));
      if (targetPrice > 0 && curPrice === targetPrice) {
        return {
          outcome: 'confirmed_executed',
          commercialRefId: String(prod.id),
          suggestedResult: `Precio de ${String(prod.nombre || prod.id)} confirmado en $${curPrice}.`,
          detail: `El precio actual en Supabase (${curPrice}) coincide con el solicitado.`,
        };
      }
      if (ledgerVerifiedAbsent && Boolean(action.claimedBy)) {
        return {
          outcome: 'confirmed_not_executed',
          commercialRefId: String(prod.id),
          detail: `Sin registro en ledger transaccional (ai_commercial_executions) y el precio actual (${curPrice}) no coincide con el propuesto (${targetPrice}).`,
        };
      }
      return {
        outcome: 'unknown',
        commercialRefId: String(prod.id),
        detail: `Precio actual en Supabase: ${curPrice}; precio propuesto: ${targetPrice}. No se puede descartar modificación posterior sin revisión manual.`,
      };
    }

    if (action.actionType === 'adjust_product_stock') {
      if (!action.targetId) {
        return {outcome: 'confirmed_not_executed', detail: 'Acción sin producto objetivo.'};
      }
      const prod = await fetchFreshProductForAiAction(cleanEmpresaId, action.targetId);
      if (!prod) {
        return {
          outcome: 'confirmed_not_executed',
          detail: 'El producto objetivo no existe en Supabase.',
        };
      }
      const targetStock = Math.max(0, Math.round(Number(action.payload?.numericValue || 0)));
      const curStock = Math.round(Number(prod.stock || 0));
      if (curStock === targetStock) {
        return {
          outcome: 'confirmed_executed',
          commercialRefId: String(prod.id),
          suggestedResult: `Stock de ${String(prod.nombre || prod.id)} confirmado en ${curStock} unidades.`,
          detail: `El stock actual en Supabase (${curStock}) coincide con el solicitado.`,
        };
      }
      if (ledgerVerifiedAbsent && Boolean(action.claimedBy)) {
        return {
          outcome: 'confirmed_not_executed',
          commercialRefId: String(prod.id),
          detail: `Sin registro en ledger transaccional (ai_commercial_executions) y el stock actual (${curStock}) no coincide con el propuesto (${targetStock}).`,
        };
      }
      return {
        outcome: 'unknown',
        commercialRefId: String(prod.id),
        detail: `Stock actual en Supabase: ${curStock}; stock propuesto: ${targetStock}. Pudo haberse aplicado y modificado después por ventas POS.`,
      };
    }

    if (
      action.actionType === 'confirm_sale_payment' ||
      action.actionType === 'cancel_sale' ||
      action.actionType === 'mark_sale_returned'
    ) {
      if (!action.targetId) {
        return {outcome: 'confirmed_not_executed', detail: 'Acción sin orden objetivo.'};
      }
      const sale = await fetchFreshSaleForAiAction(cleanEmpresaId, action.targetId);
      if (!sale) {
        return {
          outcome: 'confirmed_not_executed',
          detail: 'La orden objetivo no existe en Supabase.',
        };
      }
      const expectedEstado =
        action.actionType === 'confirm_sale_payment'
          ? 'Pagada'
          : action.actionType === 'cancel_sale'
          ? 'Cancelada'
          : 'Devuelta';
      const curEstado = String(sale.estado || '');
      const orden = String(sale.orden || sale.id);
      if (curEstado === expectedEstado) {
        return {
          outcome: 'confirmed_executed',
          commercialRefId: String(sale.id),
          suggestedResult: `Orden ${orden} confirmada en estado ${expectedEstado}.`,
          detail: `La orden ${orden} ya tiene estado "${expectedEstado}" en Supabase.`,
        };
      }
      if (ledgerVerifiedAbsent && action.actionType === 'confirm_sale_payment' && curEstado === 'Pendiente') {
        return {
          outcome: 'confirmed_not_executed',
          commercialRefId: String(sale.id),
          detail: `La orden ${orden} continúa en estado "Pendiente" en Supabase y no existe registro en ai_commercial_executions.`,
        };
      }
      if (
        ledgerVerifiedAbsent &&
        (action.actionType === 'cancel_sale' || action.actionType === 'mark_sale_returned') &&
        !Boolean(sale.stock_reingresado) &&
        curEstado !== 'Cancelada' &&
        curEstado !== 'Devuelta'
      ) {
        return {
          outcome: 'confirmed_not_executed',
          commercialRefId: String(sale.id),
          detail: `La orden ${orden} sigue en estado "${curEstado}" sin stock reingresado y sin registro en ai_commercial_executions.`,
        };
      }
      if (ledgerVerifiedAbsent && Boolean(action.claimedBy)) {
        return {
          outcome: 'confirmed_not_executed',
          commercialRefId: String(sale.id),
          detail: `Sin registro en ledger transaccional (ai_commercial_executions); la orden ${orden} está en estado "${curEstado}" (esperado: "${expectedEstado}").`,
        };
      }
      return {
        outcome: 'unknown',
        commercialRefId: String(sale.id),
        detail: ledgerErr
          ? `No se pudo consultar el ledger transaccional (${ledgerErr.message}); la orden ${orden} está en estado "${curEstado}" (esperado: "${expectedEstado}").`
          : `La orden ${orden} está en estado "${curEstado}" (esperado: "${expectedEstado}").`,
      };
    }

    return {
      outcome: 'unknown',
      detail: 'Tipo de acción sin verificador automático.',
    };
  } catch (err) {
    return {
      outcome: 'unknown',
      detail:
        err instanceof Error
          ? err.message
          : 'Error consultando Supabase para verificar resultado comercial.',
    };
  }
}

export async function verifyAiPendingActionReadyForDecision(params: {
  action: AiPendingAction;
  expectedEmpresaId: string;
  actorProfile: UserProfile | null;
}): Promise<VerifiedAiPendingActionContext> {
  const {action, expectedEmpresaId, actorProfile} = params;
  const cleanId = String(action?.id || '').trim();
  const cleanEmpresaId = String(expectedEmpresaId || '').trim();
  const actionEmpresaId = String(action?.empresaId || '').trim();

  if (!cleanId || !cleanEmpresaId) {
    throw new Error('Identificador de acción IA y empresa requeridos para verificar autorización.');
  }
  if (actionEmpresaId && actionEmpresaId !== cleanEmpresaId) {
    throw new Error('La acción IA pertenece a otra empresa y no puede autorizarse desde esta tienda.');
  }
  if (action.status !== 'pendiente') {
    throw new Error(`Esta acción IA ya fue procesada (estado actual: ${String(action.status)}).`);
  }

  if (isSupabaseConfigured && supabase) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(
        'Sin conexión a internet. Conéctate para verificar en Supabase que la acción existe y sigue pendiente antes de ejecutarla.'
      );
    }

    const {data: sessionData, error: sessionErr} = await supabase.auth.getSession();
    const session = sessionData?.session;
    if (sessionErr || !session?.user) {
      throw new Error(
        'Debes iniciar sesión con tu cuenta autorizada para verificar y ejecutar acciones IA en Supabase.'
      );
    }

    const {data: actorProf, error: profErr} = await supabase
      .from('usuarios')
      .select('rol, empresa_id, email')
      .eq('uid', session.user.id)
      .maybeSingle();

    if (profErr) {
      throw new Error(
        'No se pudo verificar tu rol de administrador en Supabase antes de autorizar esta acción.'
      );
    }

    const actorRole = String(actorProf?.rol || '').trim();
    const actorEmpresaId = String(actorProf?.empresa_id || '').trim();
    if (!actorProf || !['superadmin', 'admin'].includes(actorRole)) {
      throw new Error(
        'No autorizado: solo administradores o el propietario pueden aprobar o rechazar acciones IA.'
      );
    }
    if (actorRole !== 'superadmin' && actorEmpresaId !== cleanEmpresaId) {
      throw new Error('No autorizado para aprobar o ejecutar acciones IA de otra empresa.');
    }

    if (actorRole !== 'superadmin') {
      const {data: empRow, error: empErr} = await supabase
        .from('empresas')
        .select('id, activa, suscripcion_estado, prueba_fin, pagado_hasta, created_at')
        .eq('id', cleanEmpresaId)
        .maybeSingle();
      if (empErr) {
        throw new Error(
          'No se pudo validar el estado de la suscripción en Supabase antes de autorizar la acción.'
        );
      }
      if (!empRow || !isEmpresaSubscriptionRowActive(empRow)) {
        throw new Error(
          'Tu suscripción está pausada o vencida. Activa tu plan para autorizar acciones IA.'
        );
      }
    }

    const {data: dbAction, error: actionErr} = await supabase
      .from('ai_pending_actions')
      .select('*')
      .eq('id', cleanId)
      .maybeSingle();

    if (actionErr) {
      throw new Error(classifyAiActionSupabaseError(actionErr, 'update'));
    }
    if (!dbAction) {
      throw new Error(
        'La acción IA no existe en Supabase (pudo haberse creado sin conexión o aún no está sincronizada). No se ejecutará ninguna modificación.'
      );
    }
    if (String(dbAction.empresa_id || '').trim() !== cleanEmpresaId) {
      throw new Error(
        'La acción IA pertenece a otra empresa en Supabase y no puede ejecutarse desde esta tienda.'
      );
    }
    if (dbAction.status !== 'pendiente') {
      await loadAiPendingActions(cleanEmpresaId).catch(() => []);
      throw new Error(
        `Esta acción IA ya fue procesada previamente en Supabase (estado actual: ${String(dbAction.status)}).`
      );
    }

    return {
      verifiedAction: mapAiPendingActionRow(dbAction as Record<string, unknown>),
      actorUid: session.user.id,
      actorEmail:
        String(actorProf.email || '').trim() ||
        session.user.email ||
        actorProfile?.email ||
        'admin',
      actorRole,
    };
  }

  if (actorProfile && !['superadmin', 'admin'].includes(actorProfile.rol)) {
    throw new Error(
      'Solo administradores o propietarios pueden autorizar operaciones Nivel 2/3.'
    );
  }
  const localActions = readLocalJson<AiPendingAction[]>(
    storageKey('actions', cleanEmpresaId),
    []
  );
  const localMatch = localActions.find((a) => a.id === cleanId);
  if (!localMatch) {
    throw new Error('La acción IA no existe en el registro local de esta empresa.');
  }
  if (localMatch.status !== 'pendiente') {
    throw new Error(
      `Esta acción IA ya fue procesada previamente (estado actual: ${String(localMatch.status)}).`
    );
  }

  return {
    verifiedAction: {...localMatch, empresaId: cleanEmpresaId},
    actorUid: actorProfile?.uid || 'local-operator',
    actorEmail: actorProfile?.email || 'propietario@local',
    actorRole: actorProfile?.rol || 'superadmin',
  };
}

async function claimAiPendingActionDistributed(params: {
  action: AiPendingAction;
  decision: 'approve' | 'reject';
  expectedEmpresaId: string;
  actorProfile: UserProfile | null;
}): Promise<{
  claimedAction: AiPendingAction;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
}> {
  const {action, decision, expectedEmpresaId, actorProfile} = params;
  const cleanId = String(action?.id || '').trim();
  const cleanEmpresaId = String(expectedEmpresaId || '').trim();
  const actionEmpresaId = String(action?.empresaId || '').trim();

  if (!cleanId || !cleanEmpresaId) {
    throw new Error('Identificador de acción IA y empresa requeridos.');
  }
  if (actionEmpresaId && actionEmpresaId !== cleanEmpresaId) {
    throw new Error('La acción IA pertenece a otra empresa y no puede autorizarse desde esta tienda.');
  }
  if (action.status !== 'pendiente') {
    throw new Error(`Esta acción IA ya fue procesada (estado actual: ${String(action.status)}).`);
  }

  if (isSupabaseConfigured && supabase) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(
        'Sin conexión a internet. Conéctate para reclamar y verificar en Supabase la acción antes de ejecutarla.'
      );
    }

    const {data: sessionData, error: sessionErr} = await supabase.auth.getSession();
    const session = sessionData?.session;
    if (sessionErr || !session?.user) {
      throw new Error(
        'Debes iniciar sesión con tu cuenta autorizada para reclamar y ejecutar acciones IA en Supabase.'
      );
    }

    const {data: rpcData, error: rpcErr} = await supabase.rpc('claim_ai_pending_action_yabi', {
      p_action_id: cleanId,
      p_empresa_id: cleanEmpresaId,
      p_decision: decision,
      p_lease_seconds: 120,
    });

    if (rpcErr) {
      if (isMissingConcurrencyRpcError(rpcErr)) {
        throw new Error(
          'Falta aplicar la migración SQL de concurrencia (claim_ai_pending_action_yabi) en Supabase para garantizar exclusión mutua distribuida.'
        );
      }
      throw new Error(classifyAiActionSupabaseError(rpcErr, 'update'));
    }

    const payload = (rpcData || {}) as {
      claimed?: boolean;
      code?: string;
      error?: string;
      actorEmail?: string;
      actorRole?: string;
      action?: Record<string, unknown>;
    };

    if (!payload.claimed) {
      await loadAiPendingActions(cleanEmpresaId).catch(() => []);
      throw new Error(
        payload.error ||
          'No fue posible reclamar la acción IA porque ya fue tomada o procesada por otro administrador.'
      );
    }

    const mapped = payload.action
      ? mapAiPendingActionRow(payload.action)
      : {
          ...action,
          empresaId: cleanEmpresaId,
          status: (decision === 'reject' ? 'rechazada' : 'en_ejecucion') as AiPendingAction['status'],
          operationKey: action.operationKey || buildAiActionOperationKey(cleanId),
        };
    upsertLocalAiActionCache(cleanEmpresaId, mapped);

    return {
      claimedAction: mapped,
      actorUid: session.user.id,
      actorEmail:
        String(payload.actorEmail || '').trim() ||
        session.user.email ||
        actorProfile?.email ||
        'admin',
      actorRole: String(payload.actorRole || actorProfile?.rol || 'admin'),
    };
  }

  const verified = await verifyAiPendingActionReadyForDecision({
    action,
    expectedEmpresaId: cleanEmpresaId,
    actorProfile,
  });
  const claimedAction: AiPendingAction = {
    ...verified.verifiedAction,
    status: decision === 'reject' ? 'rechazada' : 'en_ejecucion',
    operationKey: verified.verifiedAction.operationKey || buildAiActionOperationKey(cleanId),
    claimedBy: verified.actorEmail,
    claimedAt: new Date().toISOString(),
    executionAttempts: (verified.verifiedAction.executionAttempts || 0) + 1,
    ...(decision === 'reject'
      ? {
          decidedBy: verified.actorEmail,
          decidedAt: new Date().toISOString(),
          executionResult: 'Rechazada por administrador autorizado.',
        }
      : {}),
  };
  upsertLocalAiActionCache(cleanEmpresaId, claimedAction);
  return {
    claimedAction,
    actorUid: verified.actorUid,
    actorEmail: verified.actorEmail,
    actorRole: verified.actorRole,
  };
}

async function finalizeAiPendingActionDistributed(params: {
  action: AiPendingAction;
  finalStatus: 'ejecutada' | 'fallida';
  executionResult?: string;
  executionError?: string;
  commercialRefId?: string;
  actorEmail: string;
}): Promise<AiPendingAction[]> {
  const {action, finalStatus, executionResult, executionError, commercialRefId, actorEmail} =
    params;
  const cleanId = String(action.id || '').trim();
  const cleanEmpresaId = String(action.empresaId || '').trim();

  if (isSupabaseConfigured && supabase) {
    const {data: rpcData, error: rpcErr} = await supabase.rpc('finalize_ai_pending_action_yabi', {
      p_action_id: cleanId,
      p_empresa_id: cleanEmpresaId,
      p_final_status: finalStatus,
      p_execution_result: executionResult || null,
      p_execution_error: executionError || null,
      p_commercial_ref_id: commercialRefId || null,
    });
    if (rpcErr) {
      throw new Error(classifyAiActionSupabaseError(rpcErr, 'update'));
    }
    const payload = (rpcData || {}) as {action?: Record<string, unknown>};
    const updated = payload.action
      ? mapAiPendingActionRow(payload.action)
      : {
          ...action,
          status: finalStatus,
          decidedBy: actorEmail,
          decidedAt: new Date().toISOString(),
          executionResult: finalStatus === 'ejecutada' ? executionResult : undefined,
          executionError: finalStatus === 'fallida' ? executionError : undefined,
          commercialRefId: commercialRefId || action.commercialRefId,
        };
    return upsertLocalAiActionCache(cleanEmpresaId, updated);
  }

  const localUpdated: AiPendingAction = {
    ...action,
    status: finalStatus,
    decidedBy: actorEmail,
    decidedAt: new Date().toISOString(),
    executionResult: finalStatus === 'ejecutada' ? executionResult : undefined,
    executionError: finalStatus === 'fallida' ? executionError : undefined,
    commercialRefId: commercialRefId || action.commercialRefId,
  };
  return upsertLocalAiActionCache(cleanEmpresaId, localUpdated);
}

function resolveCommercialRefIdHint(action: AiPendingAction): string | undefined {
  if (action.commercialRefId) return action.commercialRefId;
  if (action.actionType === 'create_purchase_draft') {
    return buildDeterministicAiPurchaseId(action.id, action.empresaId);
  }
  return action.targetId || undefined;
}

export async function recoverInterruptedAiPendingAction(params: {
  action: AiPendingAction;
  expectedEmpresaId: string;
  actorProfile: UserProfile | null;
  manualResolution?: 'mark_executed' | 'mark_failed' | 'reopen_pending';
  superadminOverride?: boolean;
}): Promise<{
  resolution: 'mark_executed' | 'mark_failed' | 'reopen_pending';
  updatedActions: AiPendingAction[];
  auditLogs: AiAuditLog[];
  message: string;
}> {
  const {action, expectedEmpresaId, actorProfile, manualResolution, superadminOverride} = params;
  const cleanId = String(action?.id || '').trim();
  const cleanEmpresaId = String(expectedEmpresaId || '').trim();
  if (!cleanId || !cleanEmpresaId) {
    throw new Error('Identificador de acción IA y empresa requeridos para recuperar.');
  }
  if (String(action.empresaId || '').trim() !== cleanEmpresaId) {
    throw new Error('La acción IA pertenece a otra empresa.');
  }
  if (action.status !== 'en_ejecucion' && action.status !== 'fallida') {
    throw new Error(`La acción se encuentra en estado "${action.status}" y no requiere recuperación.`);
  }

  const inspection = await inspectCommercialOutcomeForAiAction(action);

  let targetResolution: 'mark_executed' | 'mark_failed' | 'reopen_pending';
  if (inspection.outcome === 'confirmed_executed') {
    targetResolution = 'mark_executed';
  } else if (manualResolution) {
    if (manualResolution === 'mark_executed') {
      throw new Error(
        `No se puede confirmar como ejecutada sin verificación real de efecto comercial en PostgreSQL (${inspection.detail}).`
      );
    }
    if (manualResolution === 'mark_failed' && inspection.outcome === 'unknown') {
      throw new Error(
        `No se puede marcar como fallida con resultado indeterminado (${inspection.detail}). Verifica primero en base de datos para evitar descartar un cambio ya aplicado.`
      );
    }
    if (
      manualResolution === 'reopen_pending' &&
      inspection.outcome === 'unknown' &&
      action.status === 'en_ejecucion'
    ) {
      throw new Error(
        `No se puede reabrir a pendiente mientras el resultado comercial sea indeterminado (${inspection.detail}).`
      );
    }
    targetResolution = manualResolution;
  } else if (inspection.outcome === 'confirmed_not_executed') {
    targetResolution = 'reopen_pending';
  } else {
    throw new Error(
      `Resultado comercial indeterminado: ${inspection.detail} Verifica manualmente antes de cerrar o reabrir para evitar duplicados.`
    );
  }

  let actorUid = actorProfile?.uid || 'local-operator';
  let actorEmail = actorProfile?.email || 'propietario@local';
  let actorRole = actorProfile?.rol || 'superadmin';
  let updatedActions: AiPendingAction[];

  if (isSupabaseConfigured && supabase) {
    const {data: sessionData, error: sessionErr} = await supabase.auth.getSession();
    const session = sessionData?.session;
    if (sessionErr || !session?.user) {
      throw new Error('Inicia sesión para recuperar acciones IA en Supabase.');
    }
    actorUid = session.user.id;
    actorEmail = session.user.email || actorEmail;

    const {data: rpcData, error: rpcErr} = await supabase.rpc('recover_ai_pending_action_yabi', {
      p_action_id: cleanId,
      p_empresa_id: cleanEmpresaId,
      p_resolution: targetResolution,
      p_execution_result:
        targetResolution === 'mark_executed'
          ? inspection.suggestedResult || 'Efecto comercial verificado en Supabase tras interrupción.'
          : null,
      p_execution_error:
        targetResolution === 'mark_failed' || targetResolution === 'reopen_pending'
          ? inspection.detail
          : null,
      p_commercial_ref_id: inspection.commercialRefId || resolveCommercialRefIdHint(action) || null,
      p_superadmin_override: Boolean(superadminOverride && actorProfile?.rol === 'superadmin'),
    });

    if (rpcErr) {
      if (isMissingConcurrencyRpcError(rpcErr)) {
        throw new Error(
          'Falta aplicar ai_actions_concurrency_migration.sql en Supabase para recuperar acciones mediante RPC.'
        );
      }
      throw new Error(classifyAiActionSupabaseError(rpcErr, 'update'));
    }

    const payload = (rpcData || {}) as {
      ok?: boolean;
      error?: string;
      action?: Record<string, unknown>;
    };
    if (payload.ok === false) {
      throw new Error(payload.error || 'No se pudo completar la recuperación en Supabase.');
    }

    const recoveredRow = payload.action
      ? mapAiPendingActionRow(payload.action)
      : {
          ...action,
          status: (targetResolution === 'mark_executed'
            ? 'ejecutada'
            : targetResolution === 'mark_failed'
            ? 'fallida'
            : 'pendiente') as AiPendingAction['status'],
        };
    updatedActions = upsertLocalAiActionCache(cleanEmpresaId, recoveredRow);
  } else {
    const recoveredRow: AiPendingAction = {
      ...action,
      status:
        targetResolution === 'mark_executed'
          ? 'ejecutada'
          : targetResolution === 'mark_failed'
          ? 'fallida'
          : 'pendiente',
      executionResult:
        targetResolution === 'mark_executed'
          ? inspection.suggestedResult || 'Recuperada como ejecutada.'
          : undefined,
      executionError: targetResolution !== 'mark_executed' ? inspection.detail : undefined,
      claimedBy: targetResolution === 'reopen_pending' ? undefined : action.claimedBy,
      claimedAt: targetResolution === 'reopen_pending' ? undefined : action.claimedAt,
      leaseExpiresAt: undefined,
    };
    updatedActions = upsertLocalAiActionCache(cleanEmpresaId, recoveredRow);
  }

  const msg =
    targetResolution === 'mark_executed'
      ? `Recuperada sin re-ejecutar: ${inspection.detail}`
      : targetResolution === 'mark_failed'
      ? `Marcada como fallida tras verificar que no aplicó cambio: ${inspection.detail}`
      : `Reabierta a pendiente tras confirmar que no aplicó cambio: ${inspection.detail}`;

  const auditLogs = await appendAiAuditLog({
    id: genId('ailog'),
    empresaId: cleanEmpresaId,
    agentId: action.proposedByAgent,
    permissionLevel: action.permissionLevel,
    actorUid,
    actorEmail,
    actorRole,
    action: `action_recovered_${targetResolution}:${action.actionType}`,
    summary: `${action.title} → ${msg}`,
    status: targetResolution === 'mark_executed' ? 'ok' : 'error',
    promptTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    estimatedCostUsd: 0,
    createdAt: new Date().toISOString(),
  });

  return {
    resolution: targetResolution,
    updatedActions,
    auditLogs,
    message: msg,
  };
}

export async function processVerifiedAiPendingActionDecision(params: {
  action: AiPendingAction;
  decision: 'approve' | 'reject';
  expectedEmpresaId: string;
  actorProfile: UserProfile | null;
  onExecuteApprovedAction: (action: AiPendingAction) => Promise<string>;
}): Promise<{
  outcome: 'rejected' | 'executed';
  updatedActions: AiPendingAction[];
  auditLogs: AiAuditLog[];
  resultText: string;
  actorEmail: string;
}> {
  const {action, decision, expectedEmpresaId, actorProfile, onExecuteApprovedAction} = params;
  const cleanId = String(action?.id || '').trim();
  const cleanEmpresaId = String(expectedEmpresaId || '').trim();

  if (decision !== 'approve' && decision !== 'reject') {
    throw new Error('Decisión de autorización inválida.');
  }
  if (!cleanId || !cleanEmpresaId) {
    throw new Error('Identificador de acción IA y empresa requeridos.');
  }

  const lockKey = `${cleanEmpresaId}:${cleanId}`;
  if (IN_FLIGHT_AI_ACTION_DECISIONS.has(lockKey)) {
    throw new Error(
      'Esta acción IA ya se está procesando en esta ventana. Espera unos segundos para evitar ejecuciones duplicadas.'
    );
  }
  IN_FLIGHT_AI_ACTION_DECISIONS.add(lockKey);

  try {
    const {claimedAction, actorUid, actorEmail, actorRole} =
      await claimAiPendingActionDistributed({
        action,
        decision,
        expectedEmpresaId: cleanEmpresaId,
        actorProfile,
      });

    const nowIso = new Date().toISOString();

    if (decision === 'reject') {
      const updatedActions = upsertLocalAiActionCache(cleanEmpresaId, claimedAction);
      const auditLogs = await appendAiAuditLog({
        id: genId('ailog'),
        empresaId: cleanEmpresaId,
        agentId: claimedAction.proposedByAgent,
        permissionLevel: claimedAction.permissionLevel,
        actorUid,
        actorEmail,
        actorRole,
        action: `action_rejected:${claimedAction.actionType}`,
        summary: `Acción rechazada: ${claimedAction.title}`,
        status: 'blocked',
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        createdAt: nowIso,
      });
      return {
        outcome: 'rejected',
        updatedActions,
        auditLogs,
        resultText: 'Solicitud rechazada y registrada en auditoría.',
        actorEmail,
      };
    }

    await appendAiAuditLog({
      id: genId('ailog'),
      empresaId: cleanEmpresaId,
      agentId: claimedAction.proposedByAgent,
      permissionLevel: claimedAction.permissionLevel,
      actorUid,
      actorEmail,
      actorRole,
      action: `action_approved:${claimedAction.actionType}`,
      summary: `Reclamo exclusivo (${claimedAction.operationKey || cleanId}) por ${actorEmail}: ejecutando "${claimedAction.title}"`,
      status: 'ok',
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      createdAt: nowIso,
    });

    const commercialRefId = resolveCommercialRefIdHint(claimedAction);
    let resultText = '';

    try {
      resultText = await onExecuteApprovedAction(claimedAction);
    } catch (execErr: unknown) {
      const execMsg =
        execErr instanceof Error
          ? execErr.message
          : 'No se pudo completar la operación aprobada.';
      const inspection = await inspectCommercialOutcomeForAiAction(claimedAction);

      if (inspection.outcome === 'confirmed_executed') {
        const finalText = inspection.suggestedResult || execMsg;
        try {
          const updatedActions = await finalizeAiPendingActionDistributed({
            action: claimedAction,
            finalStatus: 'ejecutada',
            executionResult: finalText,
            commercialRefId: inspection.commercialRefId || commercialRefId,
            actorEmail,
          });
          const auditLogs = await appendAiAuditLog({
            id: genId('ailog'),
            empresaId: cleanEmpresaId,
            agentId: claimedAction.proposedByAgent,
            permissionLevel: claimedAction.permissionLevel,
            actorUid,
            actorEmail,
            actorRole,
            action: `action_executed:${claimedAction.actionType}`,
            summary: `Efecto comercial confirmado en BD tras excepción de red: ${claimedAction.title} → ${finalText}`,
            status: 'ok',
            promptTokens: 0,
            outputTokens: 0,
            totalTokens: 0,
            estimatedCostUsd: 0,
            createdAt: new Date().toISOString(),
          });
          return {
            outcome: 'executed',
            updatedActions,
            auditLogs,
            resultText: finalText,
            actorEmail,
          };
        } catch {
          throw new Error(
            `El cambio comercial se aplicó en base de datos (${finalText}), pero falló confirmar el cierre. Usa "Verificar resultado y recuperar" sin volver a ejecutar.`
          );
        }
      }

      if (inspection.outcome === 'confirmed_not_executed') {
        await finalizeAiPendingActionDistributed({
          action: claimedAction,
          finalStatus: 'fallida',
          executionError: execMsg,
          commercialRefId: inspection.commercialRefId || commercialRefId,
          actorEmail,
        }).catch(() => []);
        await appendAiAuditLog({
          id: genId('ailog'),
          empresaId: cleanEmpresaId,
          agentId: claimedAction.proposedByAgent,
          permissionLevel: claimedAction.permissionLevel,
          actorUid,
          actorEmail,
          actorRole,
          action: `action_execution_failed:${claimedAction.actionType}`,
          summary: `Fallo confirmado sin efecto comercial en "${claimedAction.title}": ${execMsg}`,
          status: 'error',
          promptTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          createdAt: new Date().toISOString(),
        });
        throw new Error(
          `No se completó la ejecución (${execMsg}). Se verificó que no hubo cambio comercial y la acción quedó marcada como fallida.`
        );
      }

      // Resultado comercial desconocido -> NO marcar automáticamente como fallida; mantener en_ejecucion para verificación.
      await appendAiAuditLog({
        id: genId('ailog'),
        empresaId: cleanEmpresaId,
        agentId: claimedAction.proposedByAgent,
        permissionLevel: claimedAction.permissionLevel,
        actorUid,
        actorEmail,
        actorRole,
        action: `action_execution_interrupted:${claimedAction.actionType}`,
        summary: `Ejecución interrumpida con resultado indeterminado en "${claimedAction.title}": ${execMsg}. Detalle verificación: ${inspection.detail}`,
        status: 'error',
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        createdAt: new Date().toISOString(),
      });
      throw new Error(
        `Ejecución interrumpida (${execMsg}). La acción permanece bloqueada en "en_ejecucion" (${inspection.detail}) para verificar antes de reabrir o cerrar.`
      );
    }

    let updatedActions: AiPendingAction[];
    try {
      updatedActions = await finalizeAiPendingActionDistributed({
        action: claimedAction,
        finalStatus: 'ejecutada',
        executionResult: resultText,
        commercialRefId,
        actorEmail,
      });
    } catch (persistErr: unknown) {
      const persistMsg =
        persistErr instanceof Error
          ? persistErr.message
          : 'No se confirmó el cierre en Supabase.';
      await appendAiAuditLog({
        id: genId('ailog'),
        empresaId: cleanEmpresaId,
        agentId: claimedAction.proposedByAgent,
        permissionLevel: claimedAction.permissionLevel,
        actorUid,
        actorEmail,
        actorRole,
        action: `action_persist_failed:${claimedAction.actionType}`,
        summary: `Operación comercial ejecutada ("${resultText}"), pero falló el cierre a ejecutada (se conserva en_ejecucion): ${persistMsg}`,
        status: 'error',
        promptTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimatedCostUsd: 0,
        createdAt: new Date().toISOString(),
      });
      if (isSupabaseConfigured && supabase) {
        await loadAiPendingActions(cleanEmpresaId).catch(() => []);
      }
      throw new Error(
        `La operación comercial devolvió "${resultText}", pero no se confirmó el cierre en Supabase: ${persistMsg}. La acción sigue bloqueada en "en_ejecucion" para evitar duplicados; usa "Verificar resultado y recuperar".`
      );
    }

    const auditLogs = await appendAiAuditLog({
      id: genId('ailog'),
      empresaId: cleanEmpresaId,
      agentId: claimedAction.proposedByAgent,
      permissionLevel: claimedAction.permissionLevel,
      actorUid,
      actorEmail,
      actorRole,
      action: `action_executed:${claimedAction.actionType}`,
      summary: `Aprobado y ejecutado: ${claimedAction.title} → ${resultText}`,
      status: 'ok',
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      createdAt: new Date().toISOString(),
    });

    return {
      outcome: 'executed',
      updatedActions,
      auditLogs,
      resultText,
      actorEmail,
    };
  } finally {
    IN_FLIGHT_AI_ACTION_DECISIONS.delete(lockKey);
  }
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
