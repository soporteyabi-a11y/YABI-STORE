import React, {useMemo, useState} from 'react';
import {
  ArrowRightLeft,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Layers,
  MapPin,
  Monitor,
  Phone,
  Plus,
  Power,
  Search,
  ShieldAlert,
  Store,
  Users,
  X,
} from 'lucide-react';
import {isSupabaseConfigured} from '../services/supabaseClient';
import {localStore} from '../services/yabiDb';
import type {AppTab, EmpresaConfig, Sale, UserProfile} from '../types/yabi';
import {formatCOP} from '../utils/format';
import {
  addDaysIso,
  evaluateSubscriptionStatus,
  formatShortDateEs,
} from '../utils/subscriptionTrial';
import {
  DIGITAL_YABI_OFFICIAL_LOGO,
  resolveEmpresaLogo,
  withPersistedLogo,
} from '../utils/storeLogo';

interface EmpresasViewProps {
  empresas: EmpresaConfig[];
  activeEmpresa: EmpresaConfig;
  activeProductsCount: number;
  activeCustomersCount: number;
  activeSales: Sale[];
  employees: UserProfile[];
  userProfile: UserProfile | null;
  isCloudConnected: boolean;
  onSwitchEmpresa: (empresaId: string) => void;
  onSaveEmpresa: (
    empresa: EmpresaConfig,
    options?: {isNew?: boolean; cloneFromCurrent?: boolean}
  ) => Promise<void>;
  onNavigateTab: (tab: AppTab) => void;
}

type AccentPalette = {
  hex: string;
  label: string;
  topBarClass: string;
  dotClass: string;
  ringClass: string;
  swatchClass: string;
};

const COLOR_PRESETS: AccentPalette[] = [
  {
    hex: '#5A738E',
    label: 'Azul Pizarra',
    topBarClass: 'bg-[#5A738E]',
    dotClass: 'bg-[#5A738E]',
    ringClass: 'border-[#5A738E]/60',
    swatchClass: 'bg-[#5A738E]',
  },
  {
    hex: '#2E6F56',
    label: 'Salvia',
    topBarClass: 'bg-[#2E6F56]',
    dotClass: 'bg-[#2E6F56]',
    ringClass: 'border-[#2E6F56]/60',
    swatchClass: 'bg-[#2E6F56]',
  },
  {
    hex: '#233345',
    label: 'Tinta Oscura',
    topBarClass: 'bg-[#233345]',
    dotClass: 'bg-[#233345]',
    ringClass: 'border-[#233345]/60',
    swatchClass: 'bg-[#233345]',
  },
  {
    hex: '#9A6B26',
    label: 'Ámbar Suave',
    topBarClass: 'bg-[#9A6B26]',
    dotClass: 'bg-[#9A6B26]',
    ringClass: 'border-[#9A6B26]/60',
    swatchClass: 'bg-[#9A6B26]',
  },
  {
    hex: '#BA1A1A',
    label: 'Terracota',
    topBarClass: 'bg-[#BA1A1A]',
    dotClass: 'bg-[#BA1A1A]',
    ringClass: 'border-[#BA1A1A]/60',
    swatchClass: 'bg-[#BA1A1A]',
  },
  {
    hex: '#8AA1B8',
    label: 'Plata Azul',
    topBarClass: 'bg-[#8AA1B8]',
    dotClass: 'bg-[#8AA1B8]',
    ringClass: 'border-[#8AA1B8]/60',
    swatchClass: 'bg-[#8AA1B8]',
  },
];

function getPreset(colorHex?: string): AccentPalette {
  const normalized = (colorHex || '#5A738E').toUpperCase();
  return COLOR_PRESETS.find((p) => p.hex.toUpperCase() === normalized) || COLOR_PRESETS[0];
}

function suggestNextEmpresaId(empresas: EmpresaConfig[]): string {
  let maxNum = 0;
  for (const e of empresas) {
    const match = /^EMP(\d+)$/i.exec(e.id || '');
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const next = maxNum + 1;
  return `EMP${String(next).padStart(3, '0')}`;
}

export const EmpresasView: React.FC<EmpresasViewProps> = ({
  empresas,
  activeEmpresa,
  activeProductsCount,
  activeCustomersCount,
  activeSales,
  employees,
  userProfile,
  isCloudConnected,
  onSwitchEmpresa,
  onSaveEmpresa,
  onNavigateTab,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'trial_due' | 'suspended'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIsNew, setEditingIsNew] = useState(false);
  const [cloneTemplate, setCloneTemplate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [form, setForm] = useState<EmpresaConfig>({
    id: 'EMP002',
    nombre: '',
    nit: '',
    direccion: '',
    ciudad: '',
    telefono: '',
    iva: 0,
    plan: 'Pro',
    color: '#5A738E',
    activa: true,
  });

  const canManageMultiEmpresa =
    (!isSupabaseConfigured && !userProfile) || userProfile?.rol === 'superadmin';
  const canEditActive =
    canManageMultiEmpresa || userProfile?.rol === 'admin';

  const activeList = useMemo(() => {
    const merged = empresas.length > 0 ? empresas : [activeEmpresa];
    return merged.map((emp) => {
      const isCurrent = emp.id === activeEmpresa.id;
      const empStaffCount = employees.filter((u) => u.empresaId === emp.id).length;

      if (isCurrent) {
        const validSales = activeSales.filter(
          (s) => s.estado !== 'Cancelada' && s.estado !== 'Devuelta'
        );
        return {
          empresa: emp,
          isCurrent: true,
          productsCount: activeProductsCount,
          customersCount: activeCustomersCount,
          salesCount: validSales.length,
          revenue: validSales.reduce((acc, s) => acc + (Number(s.total) || 0), 0),
          staffCount: empStaffCount,
          metricsExact: true,
        };
      }

      if (!isCloudConnected) {
        const snap = localStore.getEmpresaSnapshot(emp);
        const localStaff = localStore.getEmployees(emp.id).length;
        return {
          empresa: emp,
          isCurrent: false,
          productsCount: snap.productsCount,
          customersCount: snap.customersCount,
          salesCount: snap.salesCount,
          revenue: snap.revenue,
          staffCount: localStaff,
          metricsExact: true,
        };
      }

      return {
        empresa: emp,
        isCurrent: false,
        productsCount: 0,
        customersCount: 0,
        salesCount: 0,
        revenue: 0,
        staffCount: empStaffCount,
        metricsExact: false,
      };
    });
  }, [
    empresas,
    activeEmpresa,
    activeProductsCount,
    activeCustomersCount,
    activeSales,
    employees,
    isCloudConnected,
  ]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeList.filter(({empresa}) => {
      const evalSub = evaluateSubscriptionStatus(empresa);
      const isActive = !evalSub.isBlocked;
      if (statusFilter === 'active' && !isActive) return false;
      if (statusFilter === 'suspended' && isActive) return false;
      if (
        statusFilter === 'trial_due' &&
        !(evalSub.status === 'trial' || evalSub.status === 'expired' || evalSub.status === 'paused')
      ) {
        return false;
      }
      if (!q) return true;
      return (
        empresa.nombre.toLowerCase().includes(q) ||
        empresa.id.toLowerCase().includes(q) ||
        (empresa.nit || '').toLowerCase().includes(q) ||
        (empresa.ciudad || '').toLowerCase().includes(q) ||
        (empresa.direccion || '').toLowerCase().includes(q)
      );
    });
  }, [activeList, search, statusFilter]);

  const totals = useMemo(() => {
    const totalEmpresas = activeList.length;
    const activasCount = activeList.filter((i) => !evaluateSubscriptionStatus(i.empresa).isBlocked).length;
    const suspendidasCount = totalEmpresas - activasCount;
    const trialDueCount = activeList.filter((i) => {
      const s = evaluateSubscriptionStatus(i.empresa).status;
      return s === 'trial' || s === 'expired' || s === 'paused';
    }).length;
    const totalRevenue = activeList.reduce((acc, i) => acc + i.revenue, 0);
    const totalSales = activeList.reduce((acc, i) => acc + i.salesCount, 0);
    return {totalEmpresas, activasCount, suspendidasCount, trialDueCount, totalRevenue, totalSales};
  }, [activeList]);

  const openCreateModal = () => {
    const nextId = suggestNextEmpresaId(empresas.length > 0 ? empresas : [activeEmpresa]);
    setEditingIsNew(true);
    setCloneTemplate(false);
    setForm({
      id: nextId,
      nombre: '',
      nit: '',
      direccion: '',
      ciudad: activeEmpresa.ciudad || '',
      telefono: '',
      iva: 0,
      plan: 'Pro',
      color: COLOR_PRESETS[(empresas.length || 1) % COLOR_PRESETS.length].hex,
      activa: true,
    });
    setModalOpen(true);
  };

  const openEditModal = (emp: EmpresaConfig) => {
    setEditingIsNew(false);
    setCloneTemplate(false);
    setForm({
      ...emp,
      iva: Number(emp.iva ?? 0),
      plan: emp.plan || 'Pro',
      color: emp.color || '#5A738E',
      activa: emp.activa !== false,
    });
    setModalOpen(true);
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanId = form.id
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (!cleanId || !form.nombre.trim()) return;

    setSaving(true);
    try {
      await onSaveEmpresa(
        withPersistedLogo({
          ...form,
          id: cleanId,
          nombre: form.nombre.trim(),
          nit: form.nit?.trim() || '',
          direccion: form.direccion?.trim() || '',
          ciudad: form.ciudad?.trim() || '',
          telefono: form.telefono?.trim() || '',
          iva: Number(form.iva ?? 0),
          activa: form.activa !== false,
        }),
        {isNew: editingIsNew, cloneFromCurrent: editingIsNew && cloneTemplate}
      );
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (emp: EmpresaConfig) => {
    const evalSub = evaluateSubscriptionStatus(emp);
    const willActivate = evalSub.isBlocked;
    await onSaveEmpresa(
      {
        ...emp,
        activa: willActivate,
        suscripcionEstado: willActivate ? 'activa' : 'pausada',
        pagadoHasta: willActivate ? emp.pagadoHasta || addDaysIso(30) : emp.pagadoHasta,
      },
      {isNew: false}
    );
  };

  const handleConfirmPaidCycle = async (emp: EmpresaConfig) => {
    await onSaveEmpresa(
      {
        ...emp,
        activa: true,
        suscripcionEstado: 'activa',
        pagadoHasta: addDaysIso(30),
      },
      {isNew: false}
    );
  };

  const handleExtendTrial7Days = async (emp: EmpresaConfig) => {
    await onSaveEmpresa(
      {
        ...emp,
        activa: true,
        suscripcionEstado: 'prueba',
        pruebaFin: addDaysIso(7),
      },
      {isNew: false}
    );
  };

  const handleCopyStoreLink = async (empId: string) => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : '';
    const url = `${origin}/?vista=tienda&empresa=${encodeURIComponent(empId)}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // ignore
    }
    setCopiedId(empId);
    setTimeout(() => setCopiedId((prev) => (prev === empId ? null : prev)), 2000);
  };

  const activePreset = getPreset(activeEmpresa.color);

  return (
    <div className="space-y-5 pb-24 lg:pb-8">
      {/* Consolidated Multi-Empresa KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#556577]">
            <span className="font-medium">Empresas / Sedes</span>
            <Building2 className="w-4 h-4 text-[#5A738E]" />
          </div>
          <p className="mt-2 text-2xl font-display font-extrabold text-[#233345] font-mono">
            {totals.totalEmpresas}
          </p>
          <p className="mt-1 text-[11px] text-[#556577]">
            {totals.activasCount} activas · {totals.suspendidasCount} suspendidas
          </p>
        </div>

        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#556577]">
            <span className="font-medium">Operando ahora</span>
            <span className={`w-2.5 h-2.5 rounded-full ${activePreset.dotClass}`} />
          </div>
          <p className="mt-2 text-base font-bold text-[#233345] truncate">
            {activeEmpresa.nombre}
          </p>
          <p className="mt-1 text-[11px] font-mono text-[#5A738E] truncate">
            {activeEmpresa.id} · Plan {(activeEmpresa.plan || 'Pro').toUpperCase()}
          </p>
        </div>

        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#556577]">
            <span className="font-medium">
              {isCloudConnected ? 'Ingresos sede activa' : 'Ingresos consolidados'}
            </span>
            <Layers className="w-4 h-4 text-[#2E6F56]" />
          </div>
          <p className="mt-2 text-xl sm:text-2xl font-display font-extrabold text-[#233345] font-mono">
            {formatCOP(totals.totalRevenue)}
          </p>
          <p className="mt-1 text-[11px] text-[#556577]">
            {totals.totalSales} venta(s) acumuladas
          </p>
        </div>

        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-[#556577]">
            <span className="font-medium">Modo multi-empresa</span>
            <ArrowRightLeft className="w-4 h-4 text-[#5A738E]" />
          </div>
          <p className="mt-2 text-base font-bold text-[#233345]">
            {canManageMultiEmpresa ? 'Control Global' : 'Sede Asignada'}
          </p>
          <p className="mt-1 text-[11px] text-[#556577] truncate">
            {isCloudConnected
              ? userProfile?.rol === 'superadmin'
                ? 'Superadmin en tiempo real'
                : `Rol ${userProfile?.rol || 'usuario'}`
              : 'Aislamiento local por empresa'}
          </p>
        </div>
      </div>

      {/* Search, Filter & Create Toolbar */}
      <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#556577] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, código (EMP001), NIT o ciudad…"
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
            />
          </div>

          <div className="inline-flex flex-wrap rounded-xl border border-[#DFD4C3] bg-[#F3ECE1] p-1">
            {(
              [
                {id: 'all', label: 'Todas'},
                {id: 'active', label: 'Activas'},
                {
                  id: 'trial_due',
                  label: `Prueba / Cobro (${totals.trialDueCount})`,
                },
                {id: 'suspended', label: 'Suspendidas'},
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStatusFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  statusFilter === opt.id
                    ? 'bg-[#233345] text-[#FBF8F3]'
                    : 'text-[#556577] hover:text-[#233345]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {canManageMultiEmpresa ? (
          <button
            type="button"
            onClick={openCreateModal}
            className="min-h-[44px] px-4 rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-bold flex items-center justify-center gap-2 shrink-0 whitespace-nowrap transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nueva empresa
          </button>
        ) : (
          <div className="px-3 py-2 rounded-xl border border-[#9A6B26]/30 bg-[#9A6B26]/10 text-xs text-[#9A6B26] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Cuenta vinculada únicamente a {activeEmpresa.id}</span>
          </div>
        )}
      </div>

      {/* Empresas Grid */}
      {filtered.length === 0 ? (
        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-12 text-center shadow-xs">
          <Building2 className="w-10 h-10 text-[#556577] mx-auto mb-3" />
          <p className="text-sm font-semibold text-[#233345]">
            No se encontraron empresas con ese filtro
          </p>
          <p className="text-xs text-[#556577] mt-1">
            Prueba otra búsqueda o crea una nueva empresa para comenzar a operar por separado.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map(
            ({
              empresa: emp,
              isCurrent,
              productsCount,
              customersCount,
              salesCount,
              revenue,
              staffCount,
              metricsExact,
            }) => {
              const preset = getPreset(emp.color);
              const subEval = evaluateSubscriptionStatus(emp);
              const isActiva = !subEval.isBlocked;
              const isSubscriberStore = emp.id !== 'EMP001';
              const ivaPct = Number(emp.iva ?? 0);
              const canSwitch = canManageMultiEmpresa && !isCurrent;
              const canEdit = canManageMultiEmpresa || (canEditActive && isCurrent);
              const canSuspend =
                canManageMultiEmpresa &&
                !isCurrent &&
                isSubscriberStore &&
                (totals.activasCount > 1 || !isActiva);

              return (
                <article
                  key={emp.id}
                  className={`bg-[#F7F3EC] border rounded-2xl overflow-hidden flex flex-col justify-between transition-colors shadow-xs ${
                    isCurrent ? `${preset.ringClass}` : 'border-[#DFD4C3]'
                  } ${!isActiva ? 'opacity-80' : ''}`}
                >
                  {/* Accent Stripe */}
                  <div className={`h-1.5 w-full ${preset.topBarClass}`} />

                  <div className="p-5 space-y-4 flex-1">
                    {/* Top Row: ID, Plan & Active Status */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-2 py-0.5 rounded-md bg-[#F3ECE1] border border-[#DFD4C3] font-mono text-[11px] font-bold text-[#233345]">
                            {emp.id}
                          </span>
                          <span className="px-2 py-0.5 rounded-md border border-[#8AA1B8]/40 bg-[#E7EEF6] text-[10px] font-bold uppercase tracking-wider text-[#233345]">
                            {emp.plan || 'Pro'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                              subEval.isBlocked
                                ? 'bg-[#BA1A1A]/10 border-[#BA1A1A]/30 text-[#BA1A1A]'
                                : subEval.status === 'trial'
                                ? 'bg-[#9A6B26]/10 border-[#9A6B26]/30 text-[#9A6B26]'
                                : 'bg-[#2E6F56]/10 border-[#2E6F56]/30 text-[#2E6F56]'
                            }`}
                          >
                            {subEval.label}
                          </span>
                        </div>
                        <div className="mt-2 flex items-center gap-2.5 min-w-0">
                          {resolveEmpresaLogo(emp) && (
                            <img
                              src={resolveEmpresaLogo(emp)!}
                              alt={`Logo ${emp.nombre}`}
                              className="w-9 h-9 rounded-full object-cover scale-[1.05] border border-[#8AA1B8]/50 bg-[#FBF8F3] shrink-0 shadow-xs"
                            />
                          )}
                          <h3 className="text-lg font-display font-bold text-[#233345] truncate">
                            {emp.nombre}
                          </h3>
                        </div>
                        {isSubscriberStore && subEval.endsAtIso && (
                          <p className="text-[11px] text-[#556577] mt-0.5">
                            {subEval.status === 'active'
                              ? `Pago vigente hasta ${formatShortDateEs(subEval.endsAtIso)}`
                              : subEval.status === 'trial'
                              ? `Prueba 7 días vence ${formatShortDateEs(subEval.endsAtIso)}`
                              : `Venció el ${formatShortDateEs(subEval.endsAtIso)}`}
                          </p>
                        )}
                      </div>

                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#E7EEF6] text-[#233345] text-[11px] font-bold shrink-0">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#5A738E]" />
                          En uso
                        </span>
                      )}
                    </div>

                    {/* Company Details */}
                    <div className="space-y-1.5 text-xs text-[#556577]">
                      <p className="font-mono">
                        NIT: <span className="text-[#233345]">{emp.nit || 'Sin registrar'}</span>
                      </p>
                      {(emp.direccion || emp.ciudad) && (
                        <p className="flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#556577] shrink-0 mt-0.5" />
                          <span className="line-clamp-2">
                            {[emp.direccion, emp.ciudad].filter(Boolean).join(' · ')}
                          </span>
                        </p>
                      )}
                      {emp.telefono && (
                        <p className="flex items-center gap-1.5">
                          <Phone className="w-3.5 h-3.5 text-[#556577] shrink-0" />
                          <span>{emp.telefono}</span>
                        </p>
                      )}
                      <p className="text-[11px] font-medium text-[#556577]">
                        Régimen:{' '}
                        <span className="text-[#233345]">
                          {ivaPct > 0 ? `Responsable de IVA (${ivaPct}%)` : 'No responsable de IVA (0%)'}
                        </span>
                      </p>
                    </div>

                    {/* Metrics Box */}
                    {metricsExact ? (
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <div className="p-2.5 rounded-xl bg-[#FBF8F3] border border-[#DFD4C3]">
                          <p className="text-[10px] text-[#556577] uppercase font-semibold">Productos</p>
                          <p className="text-sm font-mono font-bold text-[#233345] mt-0.5">
                            {productsCount}
                          </p>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#FBF8F3] border border-[#DFD4C3]">
                          <p className="text-[10px] text-[#556577] uppercase font-semibold">Ventas</p>
                          <p className="text-sm font-mono font-bold text-[#233345] mt-0.5">
                            {salesCount}
                          </p>
                        </div>
                        <div className="p-2.5 rounded-xl bg-[#FBF8F3] border border-[#DFD4C3]">
                          <p className="text-[10px] text-[#556577] uppercase font-semibold">Ingresos</p>
                          <p className="text-xs font-mono font-bold text-[#2E6F56] mt-0.5 truncate">
                            {formatCOP(revenue)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="p-3 rounded-xl bg-[#FBF8F3] border border-[#DFD4C3] flex items-center justify-between text-xs text-[#556577]">
                        <span className="flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-[#5A738E]" />
                          {staffCount} usuario(s) asignados
                        </span>
                        <span className="text-[11px] font-medium text-[#5A738E]">
                          Entra para sincronizar
                        </span>
                      </div>
                    )}

                    {metricsExact && (
                      <p className="text-[11px] text-[#556577]">
                        {customersCount} cliente(s) · {staffCount} miembro(s) de equipo
                      </p>
                    )}
                  </div>

                  {/* Card Footer Actions */}
                  <div className="px-5 py-3.5 border-t border-[#DFD4C3] bg-[#F3ECE1]/55 flex flex-wrap items-center gap-2">
                    {isCurrent ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onNavigateTab('pos')}
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <Monitor className="w-3.5 h-3.5" />
                          Abrir POS
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateTab('storefront')}
                          className="min-h-[38px] px-3 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-semibold text-[#233345] hover:border-[#8AA1B8] flex items-center gap-1.5"
                        >
                          <Store className="w-3.5 h-3.5 text-[#5A738E]" />
                          Tienda
                        </button>
                      </>
                    ) : (
                      canSwitch && (
                        <button
                          type="button"
                          onClick={() => onSwitchEmpresa(emp.id)}
                          disabled={!isActiva}
                          className="flex-1 min-h-[38px] px-3 rounded-xl bg-[#233345] hover:bg-[#5A738E] disabled:opacity-45 text-[#FBF8F3] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Entrar a operar
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopyStoreLink(emp.id)}
                      title={`Copiar enlace exclusivo de ${emp.nombre}`}
                      className="min-h-[38px] px-3 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-semibold text-[#2E6F56] hover:border-[#2E6F56]/50 flex items-center gap-1.5"
                    >
                      {copiedId === emp.id ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedId === emp.id ? 'Copiado' : 'Link'}
                    </button>

                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEditModal(emp)}
                        aria-label={`Editar ${emp.nombre}`}
                        className="min-h-[38px] px-3 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-semibold text-[#233345] hover:border-[#8AA1B8] flex items-center gap-1.5"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Editar
                      </button>
                    )}

                    {canManageMultiEmpresa && isSubscriberStore && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleConfirmPaidCycle(emp)}
                          title="Confirmar pago y activar 30 días"
                          className="min-h-[38px] px-2.5 rounded-xl border border-[#2E6F56]/35 bg-[#2E6F56]/10 text-[#2E6F56] text-[11px] font-bold hover:bg-[#2E6F56]/20"
                        >
                          Pago +30d
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExtendTrial7Days(emp)}
                          title="Otorgar o reiniciar 7 días de prueba"
                          className="min-h-[38px] px-2.5 rounded-xl border border-[#9A6B26]/35 bg-[#9A6B26]/10 text-[#9A6B26] text-[11px] font-semibold hover:bg-[#9A6B26]/20"
                        >
                          +7d prueba
                        </button>
                      </>
                    )}

                    {canSuspend && (
                      <button
                        type="button"
                        onClick={() => handleToggleActive(emp)}
                        aria-label={isActiva ? `Suspender ${emp.nombre}` : `Activar ${emp.nombre}`}
                        title={isActiva ? 'Pausar / suspender empresa' : 'Reactivar empresa'}
                        className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center bg-[#FBF8F3] ${
                          isActiva
                            ? 'border-[#BA1A1A]/30 text-[#BA1A1A] hover:bg-[#BA1A1A]/10'
                            : 'border-[#2E6F56]/30 text-[#2E6F56] hover:bg-[#2E6F56]/10'
                        }`}
                      >
                        <Power className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </article>
              );
            }
          )}
        </div>
      )}

      {/* Create / Edit Empresa Modal (Opaque Surface) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/45 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1]/60 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Building2 className="w-5 h-5 text-[#5A738E]" />
                <h3 className="text-base font-bold text-[#233345]">
                  {editingIsNew ? 'Crear nueva empresa / sucursal' : `Editar ${form.nombre}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitModal} className="p-5 space-y-4 overflow-y-auto pb-safe">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    Código ID *
                  </label>
                  <input
                    required
                    disabled={!editingIsNew}
                    value={form.id}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        id: e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''),
                      })
                    }
                    placeholder="EMP002"
                    className="w-full h-11 px-3 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] disabled:opacity-60 font-mono text-sm text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    Nombre comercial *
                  </label>
                  <input
                    required
                    value={form.nombre}
                    onChange={(e) => setForm({...form, nombre: e.target.value})}
                    placeholder="Ej: YA’BI Sucursal Norte"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    NIT / Documento
                  </label>
                  <input
                    value={form.nit || ''}
                    onChange={(e) => setForm({...form, nit: e.target.value})}
                    placeholder="901.000.123-4"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] font-mono text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    Teléfono / WhatsApp
                  </label>
                  <input
                    value={form.telefono || ''}
                    onChange={(e) => setForm({...form, telefono: e.target.value})}
                    placeholder="+57 300 000 0000"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    Dirección
                  </label>
                  <input
                    value={form.direccion || ''}
                    onChange={(e) => setForm({...form, direccion: e.target.value})}
                    placeholder="Calle / Carrera / Local"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    Ciudad
                  </label>
                  <input
                    value={form.ciudad || ''}
                    onChange={(e) => setForm({...form, ciudad: e.target.value})}
                    placeholder="Cali, Medellín, Bogotá…"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-[#556577]">
                    Logo de la tienda (URL o ruta)
                  </label>
                  <button
                    type="button"
                    onClick={() => setForm({...form, logoUrl: DIGITAL_YABI_OFFICIAL_LOGO})}
                    className="text-[11px] font-semibold text-[#5A738E] hover:underline"
                  >
                    Usar logo DIGITAL YA&apos;BI
                  </button>
                </div>
                <div className="flex items-center gap-2.5">
                  {resolveEmpresaLogo(form) && (
                    <img
                      src={resolveEmpresaLogo(form)!}
                      alt="Vista previa logo"
                      className="w-10 h-10 rounded-full object-cover scale-[1.05] border border-[#8AA1B8]/50 bg-[#FBF8F3] shrink-0"
                    />
                  )}
                  <input
                    value={form.logoUrl !== undefined ? form.logoUrl : resolveEmpresaLogo(form) || ''}
                    onChange={(e) => setForm({...form, logoUrl: e.target.value})}
                    placeholder="https://... o vacío para quitar"
                    className="flex-1 h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] font-mono text-xs text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    Régimen fiscal (IVA)
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={Number(form.iva ?? 0) > 0 ? 'responsable' : 'no_responsable'}
                      onChange={(e) => {
                        const isResp = e.target.value === 'responsable';
                        setForm({
                          ...form,
                          iva: isResp ? (Number(form.iva) > 0 ? Number(form.iva) : 19) : 0,
                        });
                      }}
                      className="flex-1 h-11 px-3 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
                    >
                      <option value="no_responsable">No responsable de IVA (0%)</option>
                      <option value="responsable">Responsable de IVA</option>
                    </select>
                    {Number(form.iva ?? 0) > 0 && (
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={form.iva ?? 19}
                        onChange={(e) =>
                          setForm({...form, iva: Math.max(0, Number(e.target.value))})
                        }
                        className="w-16 h-11 px-2 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] font-mono text-sm text-center text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
                      />
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    Plan asignado
                  </label>
                  <select
                    disabled={!canManageMultiEmpresa}
                    value={form.plan || 'Pro'}
                    onChange={(e) =>
                      setForm({...form, plan: e.target.value as EmpresaConfig['plan']})
                    }
                    className="w-full h-11 px-3 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] disabled:opacity-60 text-sm text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
                  >
                    <option value="Básico">Básico</option>
                    <option value="Plata">Plata</option>
                    <option value="Pro">Pro</option>
                    <option value="Oro">Oro</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#556577] mb-2">
                  Color identificador
                </label>
                <div className="flex flex-wrap items-center gap-2.5">
                  {COLOR_PRESETS.map((preset) => {
                    const selected =
                      (form.color || '#5A738E').toUpperCase() === preset.hex.toUpperCase();
                    return (
                      <button
                        key={preset.hex}
                        type="button"
                        onClick={() => setForm({...form, color: preset.hex})}
                        aria-label={preset.label}
                        className={`h-9 px-3 rounded-xl border flex items-center gap-2 text-xs font-medium transition-colors ${
                          selected
                            ? 'border-[#233345] bg-[#E7EEF6] text-[#233345] font-semibold'
                            : 'border-[#DFD4C3] bg-[#F7F3EC] text-[#556577]'
                        }`}
                      >
                        <span className={`w-3 h-3 rounded-full ${preset.swatchClass}`} />
                        <span>{preset.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {editingIsNew && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cloneTemplate}
                    onChange={(e) => setCloneTemplate(e.target.checked)}
                    className="mt-0.5 rounded border-[#DFD4C3] accent-[#233345]"
                  />
                  <span className="text-xs text-[#233345]">
                    <strong>Copiar catálogo actual como plantilla</strong> ({activeProductsCount} productos y {activeCustomersCount} clientes de {activeEmpresa.id}). Si lo dejas sin marcar, iniciará en cero.
                  </span>
                </label>
              )}

              {canManageMultiEmpresa && (
                <label className="flex items-center justify-between p-3 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] cursor-pointer">
                  <span className="text-xs font-semibold text-[#233345]">
                    Empresa activa para operar en POS y Tienda Online
                  </span>
                  <input
                    type="checkbox"
                    checked={form.activa !== false}
                    onChange={(e) => setForm({...form, activa: e.target.checked})}
                    className="rounded border-[#DFD4C3] accent-[#233345]"
                  />
                </label>
              )}

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="flex-1 min-h-[44px] rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm font-semibold text-[#556577] hover:text-[#233345]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-bold transition-colors"
                >
                  {saving ? 'Guardando…' : editingIsNew ? 'Crear empresa' : 'Guardar cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
