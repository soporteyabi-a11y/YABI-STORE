import React, {useEffect, useMemo, useState} from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  DollarSign,
  FileText,
  History,
  Loader2,
  Lock,
  Megaphone,
  MessageSquare,
  Package,
  Play,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Truck,
  XCircle,
} from 'lucide-react';
import {isSupabaseConfigured} from '../services/supabaseClient';
import type {
  AiAgentId,
  AiAgentPolicy,
  AiAuditLog,
  AiAutomationRun,
  AiConversationMessage,
  AiConversationRecord,
  AiPendingAction,
  AiPermissionLevel,
  Customer,
  EmpresaConfig,
  Product,
  Purchase,
  Sale,
  StoreReview,
  SupportTicket,
  UserProfile,
} from '../types/yabi';
import {computeEcosystemBusinessSnapshot} from '../utils/analyticsEngine';
import {formatCOP, genId} from '../utils/format';
import {
  AI_AGENTS_CATALOG,
  appendAiAuditLog,
  askEcosystemAgent,
  buildDefaultPolicies,
  fetchAiEcosystemMetrics,
  loadAiAuditLogs,
  loadAiConversations,
  loadAiPendingActions,
  loadAiPolicies,
  loadAutomationRuns,
  processVerifiedAiPendingActionDecision,
  recoverInterruptedAiPendingAction,
  runIdempotentAutomation,
  saveAiConversation,
  saveAiPendingAction,
  saveAiPolicy,
  type EcosystemServerMetrics,
} from '../services/aiEcosystem';

type CenterSubTab =
  | 'console'
  | 'agents'
  | 'approvals'
  | 'alerts'
  | 'reports'
  | 'audit'
  | 'permissions';

interface AiControlCenterViewProps {
  empresa: EmpresaConfig;
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  customers: Customer[];
  tickets: SupportTicket[];
  reviews: StoreReview[];
  userProfile: UserProfile | null;
  onExecuteApprovedAction: (action: AiPendingAction) => Promise<string>;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const AGENT_ICON_MAP: Record<AiAgentId, React.ComponentType<{className?: string}>> = {
  director: Cpu,
  vendedor: ShoppingBag,
  inventario: Package,
  pedidos: Truck,
  comercial: BarChart3,
  marketing: Megaphone,
  seguridad: ShieldCheck,
};

const AUTOMATION_TASKS: Array<{
  key: AiAutomationRun['taskKey'];
  label: string;
  desc: string;
}> = [
  {
    key: 'stock_alerts',
    label: 'Alertas de stock mínimo',
    desc: 'Detecta productos agotados y referencias bajo el stock mínimo.',
  },
  {
    key: 'daily_sales_brief',
    label: 'Resumen diario de ventas',
    desc: 'Consolida órdenes del día e ingresos acumulados del mes.',
  },
  {
    key: 'pending_orders_check',
    label: 'Pedidos sin gestionar',
    desc: 'Identifica pedidos web pendientes o con más de 24h de espera.',
  },
  {
    key: 'slow_rotation_scan',
    label: 'Detección baja rotación',
    desc: 'Lista referencias con stock activo y cero ventas en 30 días.',
  },
  {
    key: 'security_anomaly_scan',
    label: 'Escaneo de anomalías',
    desc: 'Revisa descuentos >25% y precios activos por debajo del costo.',
  },
];

export const AiControlCenterView: React.FC<AiControlCenterViewProps> = ({
  empresa,
  products,
  sales,
  purchases,
  customers,
  tickets,
  reviews,
  userProfile,
  onExecuteApprovedAction,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<CenterSubTab>('console');
  const [selectedAgent, setSelectedAgent] = useState<AiAgentId>('director');
  const [policies, setPolicies] = useState<AiAgentPolicy[]>(() =>
    buildDefaultPolicies(empresa.id)
  );
  const [conversations, setConversations] = useState<AiConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [pendingActions, setPendingActions] = useState<AiPendingAction[]>([]);
  const [auditLogs, setAuditLogs] = useState<AiAuditLog[]>([]);
  const [automationRuns, setAutomationRuns] = useState<AiAutomationRun[]>([]);
  const [promptInput, setPromptInput] = useState('');
  const [sending, setSending] = useState(false);
  const [executingActionId, setExecutingActionId] = useState<string | null>(null);
  const [actionErrors, setActionErrors] = useState<Record<string, string>>({});
  const [runningTaskKey, setRunningTaskKey] = useState<string | null>(null);
  const [logAgentFilter, setLogAgentFilter] = useState<'all' | AiAgentId>('all');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [serverMetrics, setServerMetrics] = useState<EcosystemServerMetrics | null>(null);

  const isAuthorizedAdmin =
    (!isSupabaseConfigured && !userProfile) ||
    userProfile?.rol === 'superadmin' ||
    userProfile?.rol === 'admin';

  const snapshot = useMemo(
    () =>
      computeEcosystemBusinessSnapshot({
        empresa,
        products,
        sales,
        purchases,
        customers,
        tickets,
        reviews,
      }),
    [empresa, products, sales, purchases, customers, tickets, reviews]
  );

  useEffect(() => {
    let cancelled = false;
    const loadAll = async () => {
      const [pols, convs, acts, logs, runs] = await Promise.all([
        loadAiPolicies(empresa.id),
        loadAiConversations(empresa.id),
        loadAiPendingActions(empresa.id),
        loadAiAuditLogs(empresa.id),
        loadAutomationRuns(empresa.id),
      ]);
      if (cancelled) return;
      setPolicies(pols);
      setConversations(convs);
      setPendingActions(acts);
      setAuditLogs(logs);
      setAutomationRuns(runs);
      setActiveConvId(convs[0]?.id || null);
      const metrics = await fetchAiEcosystemMetrics(empresa.id);
      if (!cancelled) setServerMetrics(metrics);
    };
    loadAll();
    return () => {
      cancelled = true;
    };
  }, [empresa.id]);

  const activeAgentMeta = useMemo(
    () => AI_AGENTS_CATALOG.find((a) => a.id === selectedAgent) || AI_AGENTS_CATALOG[0],
    [selectedAgent]
  );

  const activePolicy = useMemo(
    () =>
      policies.find((p) => p.agentId === selectedAgent) ||
      buildDefaultPolicies(empresa.id)[0],
    [policies, selectedAgent, empresa.id]
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConvId) || null,
    [conversations, activeConvId]
  );

  const pendingCount = useMemo(
    () => pendingActions.filter((a) => a.status === 'pendiente').length,
    [pendingActions]
  );

  const interruptedCount = useMemo(
    () =>
      pendingActions.filter((a) => a.status === 'en_ejecucion' || a.status === 'fallida')
        .length,
    [pendingActions]
  );

  const usageStats = useMemo(() => {
    const totalTokens = auditLogs.reduce((acc, l) => acc + Number(l.totalTokens || 0), 0);
    const totalCostUsd = auditLogs.reduce(
      (acc, l) => acc + Number(l.estimatedCostUsd || 0),
      0
    );
    const totalQueries = auditLogs.filter((l) => l.action === 'ai_query').length;
    const blockedCount = auditLogs.filter((l) => l.status === 'blocked').length;
    return {totalTokens, totalCostUsd, totalQueries, blockedCount};
  }, [auditLogs]);

  const filteredLogs = useMemo(
    () =>
      logAgentFilter === 'all'
        ? auditLogs
        : auditLogs.filter((l) => l.agentId === logAgentFilter),
    [auditLogs, logAgentFilter]
  );

  const handleSendPrompt = async (overrideText?: string) => {
    const text = (overrideText ?? promptInput).trim();
    if (!text || sending) return;

    setSending(true);
    if (!overrideText) setPromptInput('');

    const nowIso = new Date().toISOString();
    const userMsg: AiConversationMessage = {
      id: genId('aimsg'),
      role: 'user',
      text,
      createdAt: nowIso,
    };

    const existingConv =
      activeConversation && activeConversation.agentId === selectedAgent
        ? activeConversation
        : null;
    const convId = existingConv?.id || genId('aiconv');
    const priorMessages = existingConv ? existingConv.messages : [];
    const historyForModel = priorMessages.slice(-8).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    try {
      const resp = await askEcosystemAgent({
        agentId: selectedAgent,
        message: text,
        history: historyForModel,
        snapshot,
        policy: activePolicy,
        actor: userProfile,
      });

      const createdActionIds: string[] = [];
      let updatedActions = pendingActions;
      for (const prop of resp.proposedActions) {
        const matchedProd =
          prop.actionType === 'adjust_product_stock' && prop.targetId
            ? products.find((p) => p.id === prop.targetId)
            : undefined;
        const enrichedPayload =
          matchedProd && prop.payload?.baselineStock === undefined
            ? {...prop.payload, baselineStock: matchedProd.stock}
            : prop.payload;
        const newAct: AiPendingAction = {
          id: genId('aiact'),
          empresaId: empresa.id,
          proposedByAgent: selectedAgent,
          permissionLevel: prop.permissionLevel,
          actionType: prop.actionType,
          title: prop.title,
          rationale: prop.rationale,
          targetId: prop.targetId,
          targetLabel: prop.targetLabel,
          payload: enrichedPayload,
          status: 'pendiente',
          requestedBy: resp.actor.email || userProfile?.email || 'operador',
          createdAt: new Date().toISOString(),
        };
        createdActionIds.push(newAct.id);
        updatedActions = await saveAiPendingAction(newAct);
      }
      if (createdActionIds.length > 0) {
        setPendingActions(updatedActions);
        onNotify(
          `${createdActionIds.length} solicitud(es) enviada(s) a Tareas Pendientes de Autorización.`,
          'info'
        );
      }

      const modelMsg: AiConversationMessage = {
        id: genId('aimsg'),
        role: 'model',
        text: resp.reply,
        delegatedAgents: resp.delegatedAgents,
        copyDraft: resp.copyDraft,
        suggestedFollowUps: resp.suggestedFollowUps,
        proposedActionIds: createdActionIds,
        modelUsed: resp.model,
        cachedResponse: resp.cached,
        orchestrationMode: resp.orchestration?.mode,
        contradictionsDetected: resp.orchestration?.contradictionsDetected,
        createdAt: new Date().toISOString(),
      };

      const nextRecord: AiConversationRecord = {
        id: convId,
        empresaId: empresa.id,
        agentId: selectedAgent,
        title: existingConv ? existingConv.title : text.slice(0, 60),
        messages: [...priorMessages, userMsg, modelMsg],
        createdAt: existingConv ? existingConv.createdAt : nowIso,
        updatedAt: new Date().toISOString(),
      };

      await saveAiConversation(nextRecord, userProfile?.uid);
      setConversations((prev) => [
        nextRecord,
        ...prev.filter((c) => c.id !== nextRecord.id),
      ]);
      setActiveConvId(nextRecord.id);
      const [refreshedLogs, refreshedMetrics] = await Promise.all([
        loadAiAuditLogs(empresa.id),
        fetchAiEcosystemMetrics(empresa.id),
      ]);
      setAuditLogs(refreshedLogs);
      if (refreshedMetrics) setServerMetrics(refreshedMetrics);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Error consultando el ecosistema de IA';
      onNotify(msg, 'error');
      const refreshedLogs = await loadAiAuditLogs(empresa.id);
      setAuditLogs(refreshedLogs);
    } finally {
      setSending(false);
    }
  };

  const handleDecision = async (
    action: AiPendingAction,
    decision: 'approve' | 'reject'
  ) => {
    if (!isAuthorizedAdmin) {
      onNotify(
        'Solo administradores o propietarios pueden autorizar operaciones Nivel 2/3.',
        'error'
      );
      return;
    }
    if (action.status !== 'pendiente' || executingActionId) return;

    setExecutingActionId(action.id);
    setActionErrors((prev) => {
      if (!(action.id in prev)) return prev;
      const next = {...prev};
      delete next[action.id];
      return next;
    });

    try {
      const result = await processVerifiedAiPendingActionDecision({
        action,
        decision,
        expectedEmpresaId: empresa.id,
        actorProfile: userProfile,
        onExecuteApprovedAction,
      });
      setPendingActions(result.updatedActions);
      setAuditLogs(result.auditLogs);
      onNotify(result.resultText, result.outcome === 'rejected' ? 'info' : 'success');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudo verificar o ejecutar la operación.';
      setActionErrors((prev) => ({...prev, [action.id]: msg}));
      const [refreshedActions, refreshedLogs] = await Promise.all([
        loadAiPendingActions(empresa.id),
        loadAiAuditLogs(empresa.id),
      ]);
      setPendingActions(refreshedActions);
      setAuditLogs(refreshedLogs);
      onNotify(msg, 'error');
    } finally {
      setExecutingActionId(null);
    }
  };

  const handleRecoverAction = async (
    action: AiPendingAction,
    manualResolution?: 'mark_executed' | 'mark_failed' | 'reopen_pending',
    superadminOverride = false
  ) => {
    if (!isAuthorizedAdmin) {
      onNotify(
        'Solo administradores o propietarios pueden verificar o recuperar acciones IA.',
        'error'
      );
      return;
    }
    if ((action.status !== 'en_ejecucion' && action.status !== 'fallida') || executingActionId) {
      return;
    }

    setExecutingActionId(action.id);
    setActionErrors((prev) => {
      if (!(action.id in prev)) return prev;
      const next = {...prev};
      delete next[action.id];
      return next;
    });

    try {
      const result = await recoverInterruptedAiPendingAction({
        action,
        expectedEmpresaId: empresa.id,
        actorProfile: userProfile,
        manualResolution,
        superadminOverride,
      });
      setPendingActions(result.updatedActions);
      setAuditLogs(result.auditLogs);
      onNotify(
        result.message,
        result.resolution === 'mark_executed' ? 'success' : 'info'
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo verificar o recuperar el estado comercial de la acción.';
      setActionErrors((prev) => ({...prev, [action.id]: msg}));
      const [refreshedActions, refreshedLogs] = await Promise.all([
        loadAiPendingActions(empresa.id),
        loadAiAuditLogs(empresa.id),
      ]);
      setPendingActions(refreshedActions);
      setAuditLogs(refreshedLogs);
      onNotify(msg, 'error');
    } finally {
      setExecutingActionId(null);
    }
  };

  const handleRefreshApprovals = async () => {
    const [refreshedActions, refreshedLogs] = await Promise.all([
      loadAiPendingActions(empresa.id),
      loadAiAuditLogs(empresa.id),
    ]);
    setPendingActions(refreshedActions);
    setAuditLogs(refreshedLogs);
    onNotify('Estado de solicitudes IA actualizado desde Supabase.', 'info');
  };

  const handleRunTask = async (
    taskKey: AiAutomationRun['taskKey'],
    allowDuplicateWindow = false
  ) => {
    if (runningTaskKey) return;
    setRunningTaskKey(taskKey);
    try {
      const res = await runIdempotentAutomation({
        taskKey,
        snapshot,
        actor: userProfile,
        forceWindowSuffix: allowDuplicateWindow
          ? String(Date.now()).slice(-6)
          : undefined,
      });
      setAutomationRuns(res.runs);
      const logs = await loadAiAuditLogs(empresa.id);
      setAuditLogs(logs);
      onNotify(
        res.skipped
          ? `${res.run.summary} Usa "Forzar nueva corrida" si deseas repetir hoy.`
          : res.run.summary,
        res.skipped ? 'info' : 'success'
      );
    } finally {
      setRunningTaskKey(null);
    }
  };

  const handleTogglePolicy = async (
    pol: AiAgentPolicy,
    patch: Partial<AiAgentPolicy>
  ) => {
    if (!isAuthorizedAdmin) {
      onNotify('Solo administradores pueden modificar permisos de agentes.', 'error');
      return;
    }
    const next = await saveAiPolicy({...pol, ...patch});
    setPolicies(next);
    const logs = await appendAiAuditLog({
      id: genId('ailog'),
      empresaId: empresa.id,
      agentId: pol.agentId,
      permissionLevel: (patch.maxPermissionLevel || pol.maxPermissionLevel) as AiPermissionLevel,
      actorUid: userProfile?.uid || 'local-operator',
      actorEmail: userProfile?.email || 'operador@local',
      actorRole: userProfile?.rol || 'superadmin',
      action: 'policy_updated',
      summary: `Política actualizada para "${pol.agentId}" (activo: ${
        patch.enabled ?? pol.enabled
      }, nivel máx: ${patch.maxPermissionLevel ?? pol.maxPermissionLevel})`,
      status: 'ok',
      promptTokens: 0,
      outputTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      createdAt: new Date().toISOString(),
    });
    setAuditLogs(logs);
    onNotify(`Permisos actualizados para ${pol.agentId}`, 'success');
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
      onNotify('Texto copiado al portapapeles', 'success');
      setTimeout(() => setCopiedMsgId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      onNotify('No se pudo copiar automáticamente', 'error');
    }
  };

  const SUB_TABS: Array<{
    id: CenterSubTab;
    label: string;
    icon: React.ComponentType<{className?: string}>;
    badge?: number;
  }> = [
    {id: 'console', label: "Director de IA YA'BI", icon: Sparkles},
    {id: 'agents', label: 'Agentes y Estado', icon: Bot},
    {
      id: 'approvals',
      label: 'Autorizaciones',
      icon: Lock,
      badge: pendingCount > 0 ? pendingCount : undefined,
    },
    {
      id: 'alerts',
      label: 'Alertas y Tareas',
      icon: AlertTriangle,
      badge: snapshot.detectedAlerts.length > 0 ? snapshot.detectedAlerts.length : undefined,
    },
    {id: 'reports', label: 'Informes Ejecutivos', icon: FileText},
    {id: 'audit', label: 'Auditoría Inmutable', icon: Activity},
    {id: 'permissions', label: 'Permisos y Costos', icon: Settings2},
  ];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/80 dark:bg-[#0B1525]/85 p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
              <Cpu className="w-6 h-6 text-sky-600 dark:text-[#00C8FF]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                  Centro de Inteligencia Artificial YA&apos;BI
                </h2>
                <span className="px-2 py-0.5 rounded border border-emerald-500/35 bg-emerald-500/10 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-[#00E87C]">
                  6 Agentes + Director Activo
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Orquestación multi-agente conectada a {empresa.nombre} ({empresa.id}) con control por niveles, auditoría inmutable y aprobación humana obligatoria en operaciones sensibles.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/80 dark:bg-[#070E1A]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Alertas activas
              </p>
              <p className="font-mono text-base font-bold text-amber-600 dark:text-amber-400">
                {snapshot.detectedAlerts.length}
              </p>
            </div>
            <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/80 dark:bg-[#070E1A]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Por aprobar
              </p>
              <p className="font-mono text-base font-bold text-sky-600 dark:text-[#00C8FF]">
                {pendingCount}
              </p>
            </div>
            <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/80 dark:bg-[#070E1A]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Consultas IA
              </p>
              <p className="font-mono text-base font-bold text-slate-900 dark:text-white">
                {usageStats.totalQueries}
              </p>
            </div>
            <div className="px-3 py-2 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/80 dark:bg-[#070E1A]">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Costo est. USD
              </p>
              <p className="font-mono text-base font-bold text-emerald-600 dark:text-[#00E87C]">
                ${usageStats.totalCostUsd.toFixed(4)}
              </p>
            </div>
          </div>
        </div>

        {/* Sub-navigation */}
        <div className="mt-4 pt-4 border-t border-slate-200/80 dark:border-[#0D1E35] flex flex-wrap gap-1.5">
          {SUB_TABS.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors border ${
                  active
                    ? 'bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] border-sky-600 dark:border-[#00C8FF]'
                    : 'bg-white dark:bg-[#070E1A] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#0D1E35] hover:border-[#00C8FF]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                {typeof t.badge === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                      active
                        ? 'bg-white/25 text-white dark:bg-[#050A14]/20 dark:text-[#050A14]'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: CONSOLA DIRECTOR DE IA + HISTORIAL */}
      {subTab === 'console' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Left: Agent Selector + Conversation History */}
          <div className="xl:col-span-4 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/80 dark:bg-[#0B1525]/85 p-4 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Seleccionar interlocutor IA
              </p>
              <div className="space-y-1.5">
                {AI_AGENTS_CATALOG.map((agent) => {
                  const Icon = AGENT_ICON_MAP[agent.id];
                  const pol = policies.find((p) => p.agentId === agent.id);
                  const isSel = selectedAgent === agent.id;
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      onClick={() => {
                        setSelectedAgent(agent.id);
                        const match = conversations.find((c) => c.agentId === agent.id);
                        setActiveConvId(match?.id || null);
                      }}
                      className={`w-full px-3 py-2.5 rounded-xl border text-left transition-colors flex items-center justify-between gap-2 ${
                        isSel
                          ? 'border-sky-500 dark:border-[#00C8FF] bg-sky-500/10'
                          : 'border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/50 dark:bg-[#070E1A]/60 hover:border-[#00C8FF]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isSel
                              ? 'text-sky-600 dark:text-[#00C8FF]'
                              : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {agent.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {agent.shortRole}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                          pol?.enabled === false
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-[#00E87C]'
                        }`}
                      >
                        {pol?.enabled === false ? 'Pausado' : `N${pol?.maxPermissionLevel || 3}`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Historial de conversaciones */}
            <div className="rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/80 dark:bg-[#0B1525]/85 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#00C8FF]" />
                  <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                    Historial ({conversations.length})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveConvId(null)}
                  className="text-[11px] font-semibold text-sky-600 dark:text-[#00C8FF] hover:underline"
                >
                  + Nueva sesión
                </button>
              </div>
              {conversations.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Aún no hay conversaciones registradas para esta empresa.
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {conversations.map((conv) => (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => {
                        setSelectedAgent(conv.agentId);
                        setActiveConvId(conv.id);
                      }}
                      className={`w-full px-3 py-2 rounded-xl border text-left transition-colors ${
                        activeConvId === conv.id
                          ? 'border-[#00C8FF] bg-sky-500/10'
                          : 'border-slate-200/70 dark:border-[#0D1E35] hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {conv.title}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {conv.agentId.toUpperCase()} · {conv.messages.length} mensajes ·{' '}
                        {conv.updatedAt.slice(0, 10)}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right: Chat Console */}
          <div className="xl:col-span-8 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/90 flex flex-col min-h-[540px] max-h-[680px] overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-[#0D1E35] bg-slate-50/80 dark:bg-[#070E1A]/80 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-[#00C8FF]">
                    {activeAgentMeta.code}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {activeAgentMeta.name}
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {activeAgentMeta.description}
                </p>
              </div>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Permiso máx: Nivel {activePolicy.maxPermissionLevel}
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {!activeConversation || activeConversation.agentId !== selectedAgent ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A] text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Consulta directamente datos reales de {empresa.nombre}. Las acciones sensibles (cambios de precio, ajustes de stock, confirmaciones o cancelaciones de pedidos) pasan siempre a la bandeja de <strong>Autorizaciones</strong> antes de ejecutarse.
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                      Preguntas estratégicas recomendadas
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {activeAgentMeta.starterPrompts.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => handleSendPrompt(q)}
                          className="p-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A]/70 hover:border-[#00C8FF] text-left text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                activeConversation.messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col gap-2 ${
                      msg.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] font-medium'
                          : 'bg-slate-100 dark:bg-[#070E1A] border border-slate-200 dark:border-[#0D1E35] text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {msg.text}
                    </div>

                    {msg.role === 'model' &&
                      (msg.modelUsed ||
                        msg.orchestrationMode ||
                        (msg.delegatedAgents && msg.delegatedAgents.length > 0)) && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {msg.modelUsed && (
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-mono font-semibold ${
                                msg.cachedResponse || msg.modelUsed === 'cache'
                                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-[#00E87C]'
                                  : 'bg-slate-200/70 dark:bg-slate-800 border-slate-300/60 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {msg.cachedResponse || msg.modelUsed === 'cache'
                                ? 'Caché · 0 tokens'
                                : msg.modelUsed}
                            </span>
                          )}
                          {msg.orchestrationMode && (
                            <span className="px-2 py-0.5 rounded bg-indigo-500/10 border border-indigo-500/25 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
                              Orquestación: {msg.orchestrationMode}
                            </span>
                          )}
                          {msg.delegatedAgents && msg.delegatedAgents.length > 0 && (
                            <>
                              <span className="text-[10px] font-semibold uppercase text-slate-400">
                                Especialistas:
                              </span>
                              {msg.delegatedAgents.map((da) => (
                                <span
                                  key={da}
                                  className="px-2 py-0.5 rounded bg-sky-500/10 border border-sky-500/25 text-[10px] font-semibold text-sky-700 dark:text-[#00C8FF]"
                                >
                                  {da}
                                </span>
                              ))}
                            </>
                          )}
                        </div>
                      )}

                    {msg.role === 'model' &&
                      msg.contradictionsDetected &&
                      msg.contradictionsDetected.length > 0 && (
                        <div className="w-full max-w-xl rounded-xl border border-amber-500/35 bg-amber-500/5 px-3 py-2 space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                            Contradicciones / Riesgos Cruzados Detectados
                          </p>
                          {msg.contradictionsDetected.map((c, idx) => (
                            <p
                              key={`${msg.id}_ctr_${idx}`}
                              className="text-[11px] text-slate-700 dark:text-slate-200"
                            >
                              • {c}
                            </p>
                          ))}
                        </div>
                      )}

                    {msg.role === 'model' && msg.copyDraft && (
                      <div className="w-full max-w-xl rounded-xl border border-sky-500/30 bg-sky-500/5 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-[#00C8FF]">
                            Borrador listo para copiar (Marketing / WhatsApp)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyText(msg.id, msg.copyDraft || '')}
                            className="px-2.5 py-1 rounded-lg border border-sky-500/30 bg-white dark:bg-[#0B1525] text-[11px] font-bold text-sky-700 dark:text-[#00C8FF] inline-flex items-center gap-1"
                          >
                            {copiedMsgId === msg.id ? (
                              <>
                                <Check className="w-3 h-3" /> Copiado
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> Copiar
                              </>
                            )}
                          </button>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap">
                          {msg.copyDraft}
                        </p>
                      </div>
                    )}

                    {msg.role === 'model' &&
                      msg.proposedActionIds &&
                      msg.proposedActionIds.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSubTab('approvals')}
                          className="px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          Ver {msg.proposedActionIds.length} solicitud(es) en Autorizaciones
                        </button>
                      )}

                    {msg.role === 'model' &&
                      msg.suggestedFollowUps &&
                      msg.suggestedFollowUps.length > 0 &&
                      !sending && (
                        <div className="flex flex-wrap gap-1.5">
                          {msg.suggestedFollowUps.map((fq) => (
                            <button
                              key={fq}
                              type="button"
                              onClick={() => handleSendPrompt(fq)}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A] hover:border-[#00C8FF] text-[11px] text-slate-600 dark:text-slate-300"
                            >
                              {fq}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                ))
              )}

              {sending && (
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-[#00C8FF]" />
                  <span>{activeAgentMeta.name} analizando datos reales…</span>
                </div>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendPrompt();
              }}
              className="p-3.5 border-t border-slate-200 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/80 flex items-center gap-2"
            >
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                placeholder={`Pregúntale a ${activeAgentMeta.name}…`}
                maxLength={1000}
                className="flex-1 h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#00C8FF]"
              />
              <button
                type="submit"
                disabled={sending || !promptInput.trim()}
                className="h-11 px-4 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Enviar</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* TAB 2: PANEL GENERAL DE AGENTES */}
      {subTab === 'agents' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {AI_AGENTS_CATALOG.map((agent) => {
            const Icon = AGENT_ICON_MAP[agent.id];
            const pol = policies.find((p) => p.agentId === agent.id);
            const agentLogs = auditLogs.filter((l) => l.agentId === agent.id);
            const agentAlerts = snapshot.detectedAlerts.filter(
              (a) => a.agentId === agent.id
            );
            return (
              <div
                key={agent.id}
                className="rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center">
                        <Icon className="w-5 h-5 text-sky-600 dark:text-[#00C8FF]" />
                      </div>
                      <div>
                        <p className="text-[10px] font-mono font-bold text-slate-400">
                          {agent.code}
                        </p>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {agent.name}
                        </h3>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        pol?.enabled === false
                          ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-[#00E87C]'
                      }`}
                    >
                      {pol?.enabled === false ? 'Inactivo' : 'Operativo'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {agent.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-200/70 dark:border-[#0D1E35] flex items-center justify-between gap-2 text-xs">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5">
                    <p>
                      Nivel permitido: <strong className="text-slate-800 dark:text-white">Nivel {pol?.maxPermissionLevel || agent.defaultLevel}</strong>
                    </p>
                    <p>
                      Eventos: <strong className="font-mono">{agentLogs.length}</strong> · Alertas:{' '}
                      <strong className="font-mono">{agentAlerts.length}</strong>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedAgent(agent.id);
                      setSubTab('console');
                    }}
                    className="min-h-[34px] px-3 rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-[#00C8FF] text-xs font-bold inline-flex items-center gap-1"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Consultar
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: TAREAS PENDIENTES DE AUTORIZACIÓN (NIVEL 2 & 3) */}
      {subTab === 'approvals' && (
        <div className="rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Tareas Pendientes de Autorización (Operaciones Nivel 2 y 3)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ningún agente puede modificar precios, inventario, estados de pedido o finanzas automáticamente. Toda operación requiere aprobación explícita con bloqueo distribuido.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {interruptedCount > 0 && (
                <span className="px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/35 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  {interruptedCount} por verificar/recuperar
                </span>
              )}
              <button
                type="button"
                onClick={handleRefreshApprovals}
                className="min-h-[34px] px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#00C8FF] inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sincronizar
              </button>
              {!isAuthorizedAdmin && (
                <span className="px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-semibold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  Solo lectura para rol {userProfile?.rol}
                </span>
              )}
            </div>
          </div>

          {pendingActions.length === 0 ? (
            <div className="p-8 text-center rounded-2xl border border-dashed border-slate-300 dark:border-[#0D1E35] text-xs text-slate-500 dark:text-slate-400">
              No hay solicitudes propuestas por los agentes todavía. Cuando pidas al Director de IA ajustar un precio, reponer stock o confirmar/cancelar un pedido, aparecerá aquí para tu aprobación.
            </div>
          ) : (
            <div className="space-y-3">
              {pendingActions.map((act) => {
                const statusBadgeClass =
                  act.status === 'pendiente'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : act.status === 'en_ejecucion' || act.status === 'aprobada'
                    ? 'bg-sky-500/15 text-sky-700 dark:text-[#00C8FF]'
                    : act.status === 'ejecutada'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#00E87C]'
                    : act.status === 'fallida'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                    : 'bg-slate-200 dark:bg-slate-800 text-slate-500';
                const statusLabel =
                  act.status === 'en_ejecucion'
                    ? 'EN EJECUCIÓN'
                    : act.status.toUpperCase();
                return (
                  <div
                    key={act.id}
                    className="p-4 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            act.permissionLevel === 3
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                              : 'bg-sky-500/15 text-sky-700 dark:text-[#00C8FF]'
                          }`}
                        >
                          Nivel {act.permissionLevel} · {act.actionType}
                        </span>
                        <span className="text-[11px] text-slate-400 font-mono">
                          Agente: {act.proposedByAgent}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${statusBadgeClass}`}
                        >
                          {statusLabel}
                        </span>
                        {act.executionAttempts && act.executionAttempts > 0 ? (
                          <span className="text-[10px] font-mono text-slate-400">
                            Intentos: {act.executionAttempts}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {act.title}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {act.rationale}
                      </p>
                      {act.targetLabel && (
                        <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          Objetivo: {act.targetLabel} ({act.targetId || 'N/A'}) · Valor/Cant:{' '}
                          {String(act.payload?.numericValue ?? '-')}
                        </p>
                      )}
                      {act.claimedBy && act.status === 'en_ejecucion' && (
                        <p className="text-[11px] text-sky-700 dark:text-[#00C8FF] font-medium">
                          Reclamada por: {act.claimedBy}
                          {act.leaseExpiresAt
                            ? ` · Lease hasta ${new Date(act.leaseExpiresAt).toLocaleTimeString()}`
                            : ''}
                        </p>
                      )}
                      {act.executionResult && (
                        <p className="text-[11px] text-emerald-700 dark:text-[#00E87C] font-medium">
                          Resultado: {act.executionResult}
                          {act.decidedBy ? ` (${act.decidedBy})` : ''}
                        </p>
                      )}
                      {act.executionError && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                          Último detalle de fallo: {act.executionError}
                        </p>
                      )}
                      {actionErrors[act.id] && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                          Error de validación/ejecución: {actionErrors[act.id]}
                        </p>
                      )}
                    </div>

                    {act.status === 'pendiente' && isAuthorizedAdmin && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={executingActionId === act.id}
                          onClick={() => handleDecision(act, 'reject')}
                          className="min-h-[38px] px-3.5 rounded-xl border border-slate-300 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs font-bold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5"
                        >
                          <XCircle className="w-4 h-4 text-rose-500" />
                          Rechazar
                        </button>
                        <button
                          type="button"
                          disabled={executingActionId === act.id}
                          onClick={() => handleDecision(act, 'approve')}
                          className="min-h-[38px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                        >
                          {executingActionId === act.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                          Aprobar y Ejecutar
                        </button>
                      </div>
                    )}

                    {(act.status === 'en_ejecucion' || act.status === 'fallida') &&
                      isAuthorizedAdmin && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={executingActionId === act.id}
                            onClick={() => handleRecoverAction(act)}
                            className="min-h-[38px] px-3.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                          >
                            {executingActionId === act.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <RefreshCw className="w-4 h-4" />
                            )}
                            Verificar resultado y recuperar
                          </button>
                          {act.status === 'fallida' && (
                            <button
                              type="button"
                              disabled={executingActionId === act.id}
                              onClick={() => handleRecoverAction(act, 'reopen_pending')}
                              className="min-h-[36px] px-3 rounded-xl border border-slate-300 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs font-semibold text-slate-700 dark:text-slate-200"
                            >
                              Reabrir a pendiente
                            </button>
                          )}
                          {userProfile?.rol === 'superadmin' &&
                            act.status === 'en_ejecucion' &&
                            /bloqueo activo|override/i.test(actionErrors[act.id] || '') && (
                              <button
                                type="button"
                                disabled={executingActionId === act.id}
                                onClick={() => handleRecoverAction(act, undefined, true)}
                                className="min-h-[36px] px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs font-semibold text-amber-700 dark:text-amber-300"
                              >
                                Forzar verificación (Superadmin)
                              </button>
                            )}
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: ALERTAS Y AUTOMATIZACIONES */}
      {subTab === 'alerts' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          <div className="xl:col-span-6 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 p-5 space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Alertas Operativas y de Seguridad en Tiempo Real
            </h3>
            {snapshot.detectedAlerts.length === 0 ? (
              <p className="text-xs text-emerald-700 dark:text-[#00E87C] p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                Sin anomalías ni alertas críticas detectadas en este momento.
              </p>
            ) : (
              <div className="space-y-2.5">
                {snapshot.detectedAlerts.map((alt) => (
                  <div
                    key={alt.id}
                    className={`p-3.5 rounded-xl border ${
                      alt.severity === 'alta'
                        ? 'border-rose-500/35 bg-rose-500/5'
                        : alt.severity === 'media'
                        ? 'border-amber-500/35 bg-amber-500/5'
                        : 'border-sky-500/30 bg-sky-500/5'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {alt.category} · Agente {alt.agentId} · Severidad {alt.severity}
                      </span>
                      {alt.metricValue && (
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                          {alt.metricValue}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white mt-1">
                      {alt.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {alt.detail}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="xl:col-span-6 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Automatizaciones Controladas e Idempotentes
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Cada tarea registra su ventana diaria para evitar duplicaciones y deja traza en auditoría.
              </p>
            </div>
            <div className="space-y-2">
              {AUTOMATION_TASKS.map((task) => (
                <div
                  key={task.key}
                  className="p-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white">
                      {task.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {task.desc}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={runningTaskKey === task.key}
                      onClick={() => handleRunTask(task.key, false)}
                      className="min-h-[34px] px-3 rounded-lg bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold inline-flex items-center gap-1"
                    >
                      {runningTaskKey === task.key ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      Ejecutar
                    </button>
                    <button
                      type="button"
                      disabled={runningTaskKey === task.key}
                      onClick={() => handleRunTask(task.key, true)}
                      title="Forzar nueva corrida en la misma fecha"
                      className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-[#0D1E35] text-slate-600 dark:text-slate-300 hover:border-[#00C8FF]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {automationRuns.length > 0 && (
              <div className="pt-2 space-y-1.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Últimas tareas ejecutadas
                </p>
                <div className="max-h-48 overflow-y-auto space-y-1.5">
                  {automationRuns.slice(0, 10).map((run) => (
                    <div
                      key={run.id}
                      className="px-3 py-2 rounded-lg border border-slate-200/70 dark:border-[#0D1E35] text-[11px] flex items-center justify-between gap-2"
                    >
                      <span className="text-slate-700 dark:text-slate-200 truncate">
                        <strong>{run.taskKey}</strong>: {run.summary}
                      </span>
                      <span className="font-mono text-slate-400 shrink-0">
                        {run.runWindow}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: INFORMES COMERCIALES EJECUTIVOS */}
      {subTab === 'reports' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Ingresos del Mes
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white">
                {formatCOP(snapshot.monthRevenueCOP)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                POS {formatCOP(snapshot.posRevenueCOP)} · Web {formatCOP(snapshot.webRevenueCOP)}
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Utilidad Bruta (Productos)
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-sky-600 dark:text-[#00C8FF]">
                {formatCOP(snapshot.grossProfitCOP)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Margen bruto estimado: {snapshot.grossMarginPct.toFixed(1)}%
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Utilidad Neta Operativa
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-indigo-600 dark:text-indigo-400">
                {formatCOP(snapshot.netOperatingProfitCOP)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Descontando gastos internos ({formatCOP(snapshot.operatingExpensesCOP)})
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Flujo de Caja Operativo
              </p>
              <p
                className={`mt-1 font-mono text-xl font-bold ${
                  snapshot.netCashFlowCOP >= 0
                    ? 'text-emerald-600 dark:text-[#00E87C]'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatCOP(snapshot.netCashFlowCOP)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Ingresos menos compras ({formatCOP(snapshot.purchasesTotalCOP)}) y gastos
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 space-y-2.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Productos Más Rentables (Margen Unitario)
              </h4>
              {snapshot.highMarginProducts.slice(0, 5).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-[#0D1E35] last:border-none"
                >
                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {p.nombre}
                  </span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-[#00E87C] shrink-0">
                    {p.marginPct.toFixed(1)}% · {formatCOP(p.precio)}
                  </span>
                </div>
              ))}
            </div>
            <div className="p-5 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 space-y-2.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Baja Rotación (&gt;30 días sin ventas)
              </h4>
              {snapshot.slowMovingProducts.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Todo el catálogo activo registra movimiento en los últimos 30 días.
                </p>
              ) : (
                snapshot.slowMovingProducts.slice(0, 5).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-[#0D1E35] last:border-none"
                  >
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                      {p.nombre}
                    </span>
                    <span className="font-mono text-amber-600 dark:text-amber-400 shrink-0">
                      {p.stock} ud · {formatCOP(p.precio)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: AUDITORÍA INMUTABLE */}
      {subTab === 'audit' && (
        <div className="rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#00C8FF]" />
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Registro de Actividades y Auditoría Inmutable
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Solo lectura (append-only). Ningún agente ni operador puede editar o eliminar entradas de auditoría.
              </p>
            </div>
            <select
              value={logAgentFilter}
              onChange={(e) => setLogAgentFilter(e.target.value as 'all' | AiAgentId)}
              className="h-9 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A] text-xs text-slate-800 dark:text-white"
            >
              <option value="all">Todos los agentes</option>
              {AI_AGENTS_CATALOG.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-[#0D1E35] text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Fecha</th>
                  <th className="py-2 pr-3">Agente</th>
                  <th className="py-2 pr-3">Usuario / Rol</th>
                  <th className="py-2 pr-3">Nivel</th>
                  <th className="py-2 pr-3">Detalle</th>
                  <th className="py-2 pr-3">Estado</th>
                  <th className="py-2 text-right">Tokens</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#0D1E35]">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-400">
                      Sin eventos de auditoría registrados aún.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.slice(0, 50).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                        {log.createdAt.replace('T', ' ').slice(0, 16)}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold text-slate-800 dark:text-slate-200">
                        {log.agentId}
                      </td>
                      <td className="py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                        {log.actorEmail}{' '}
                        <span className="text-[10px] font-mono text-slate-400">
                          ({log.actorRole})
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">N{log.permissionLevel}</td>
                      <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-200 max-w-md truncate">
                        {log.summary}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                            log.status === 'ok'
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#00E87C]'
                              : log.status === 'pending_approval'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-mono text-slate-500">
                        {log.totalTokens}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 7: PERMISOS Y CONSUMO/COSTOS IA */}
      {subTab === 'permissions' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 flex items-center gap-3">
              <Clock className="w-8 h-8 text-sky-600 dark:text-[#00C8FF] shrink-0" />
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">
                  Tokens Totales Consumidos
                </p>
                <p className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                  {usageStats.totalTokens.toLocaleString('es-CO')}
                </p>
              </div>
            </div>
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 flex items-center gap-3">
              <DollarSign className="w-8 h-8 text-emerald-600 dark:text-[#00E87C] shrink-0" />
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">
                  Costo Acumulado Estimado
                </p>
                <p className="font-mono text-lg font-bold text-emerald-600 dark:text-[#00E87C]">
                  ${usageStats.totalCostUsd.toFixed(5)} USD
                </p>
              </div>
            </div>
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 flex items-center gap-3">
              <ShieldCheck className="w-8 h-8 text-amber-500 shrink-0" />
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400">
                  Intentos Bloqueados
                </p>
                <p className="font-mono text-lg font-bold text-slate-900 dark:text-white">
                  {usageStats.blockedCount}
                </p>
              </div>
            </div>
          </div>

          {serverMetrics && (
            <div className="rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    Telemetría en Tiempo Real, Caché y Enrutamiento de Modelos ({empresa.id})
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Simple: <span className="font-mono">{serverMetrics.activeModels.simple}</span> ·
                    Operativo/Complejo:{' '}
                    <span className="font-mono">{serverMetrics.activeModels.complex}</span> · Catálogo
                    verificado: {serverMetrics.verifiedModelsCount} modelos
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const fresh = await fetchAiEcosystemMetrics(empresa.id);
                    if (fresh) setServerMetrics(fresh);
                  }}
                  className="min-h-[32px] px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] text-xs font-semibold text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5 hover:border-[#00C8FF]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Actualizar
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]">
                  <p className="text-[10px] uppercase text-slate-400 font-bold">
                    Aciertos de Caché
                  </p>
                  <p className="font-mono text-base font-bold text-emerald-600 dark:text-[#00E87C]">
                    {serverMetrics.telemetry.cacheHits} / {serverMetrics.telemetry.requestsTotal}
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]">
                  <p className="text-[10px] uppercase text-slate-400 font-bold">
                    Tokens Ahorrados (Caché)
                  </p>
                  <p className="font-mono text-base font-bold text-sky-600 dark:text-[#00C8FF]">
                    {serverMetrics.telemetry.estimatedSavedTokens.toLocaleString('es-CO')}
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]">
                  <p className="text-[10px] uppercase text-slate-400 font-bold">
                    Thinking Tokens
                  </p>
                  <p className="font-mono text-base font-bold text-slate-900 dark:text-white">
                    {serverMetrics.telemetry.thinkingTokens.toLocaleString('es-CO')}
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]">
                  <p className="text-[10px] uppercase text-slate-400 font-bold">
                    Latencia Promedio
                  </p>
                  <p className="font-mono text-base font-bold text-slate-900 dark:text-white">
                    {serverMetrics.telemetry.requestsTotal > 0
                      ? `${Math.round(
                          serverMetrics.telemetry.totalLatencyMs /
                            serverMetrics.telemetry.requestsTotal
                        )} ms`
                      : '0 ms'}
                  </p>
                </div>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/85 p-5 space-y-3">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Matriz de Permisos por Agente (Niveles 1, 2 y 3)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Nivel 1: Solo consulta · Nivel 2: Borradores y recomendaciones · Nivel 3: Propuestas sensibles con autorización obligatoria.
              </p>
            </div>
            <div className="space-y-2.5">
              {policies.map((pol) => {
                const meta = AI_AGENTS_CATALOG.find((a) => a.id === pol.agentId);
                return (
                  <div
                    key={pol.id}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A] flex flex-col md:flex-row md:items-center md:justify-between gap-3"
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {meta?.name || pol.agentId}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {meta?.shortRole}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                        <input
                          type="checkbox"
                          checked={pol.enabled}
                          disabled={!isAuthorizedAdmin}
                          onChange={(e) =>
                            handleTogglePolicy(pol, {enabled: e.target.checked})
                          }
                          className="rounded border-slate-300"
                        />
                        Activo
                      </label>
                      <select
                        value={pol.maxPermissionLevel}
                        disabled={!isAuthorizedAdmin}
                        onChange={(e) =>
                          handleTogglePolicy(pol, {
                            maxPermissionLevel: Number(
                              e.target.value
                            ) as AiPermissionLevel,
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs"
                      >
                        <option value={1}>Nivel 1 · Solo Consulta</option>
                        <option value={2}>Nivel 2 · Controlado</option>
                        <option value={3}>Nivel 3 · Sensible (c/aprobación)</option>
                      </select>
                      <select
                        value={pol.dailyQueryLimit}
                        disabled={!isAuthorizedAdmin}
                        onChange={(e) =>
                          handleTogglePolicy(pol, {
                            dailyQueryLimit: Number(e.target.value),
                          })
                        }
                        className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs font-mono"
                      >
                        <option value={50}>50/día</option>
                        <option value={120}>120/día</option>
                        <option value={200}>200/día</option>
                        <option value={500}>500/día</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
