import React, {useEffect, useState} from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  Copy,
  CreditCard,
  Database,
  Download,
  ExternalLink,
  Globe,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  RotateCcw,
  Share2,
  Smartphone,
  Sun,
  Tag,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import {isSupabaseConfigured, uploadImageToStorage} from '../services/yabiDb';
import {renderApiUrl} from '../services/supabaseClient';
import {parseYabiBackupJson, type YabiBackupBundle} from '../utils/backupRestore';
import {
  fileToDataUrl,
  formatBytesShort,
  optimizeImageForUpload,
} from '../utils/imageOptimizer';
import {
  DIGITAL_YABI_OFFICIAL_LOGO,
  resolveEmpresaLogo,
  withPersistedLogo,
} from '../utils/storeLogo';
import {buildFullSupabaseSql, SUPABASE_SCHEMA_SQL} from '../utils/supabaseSqlExport';
import {
  COLOMBIA_CITIES,
  COLOMBIA_DEPARTMENTS,
  resolveShippingConfig,
} from '../utils/shippingColombia';
import type {
  Customer,
  EmpresaConfig,
  EmpresaShippingConfig,
  Product,
  Purchase,
  Sale,
  StoreBanner,
  StoreReview,
  Supplier,
  SupportTicket,
  UserProfile,
} from '../types/yabi';

interface MobileNativeHubViewProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  empresa: EmpresaConfig;
  empresas?: EmpresaConfig[];
  userProfile: UserProfile | null;
  unlinkedAccount?: boolean;
  dataSource: 'cloud' | 'local';
  products: Product[];
  customers: Customer[];
  suppliers: Supplier[];
  purchases: Purchase[];
  sales: Sale[];
  banners: StoreBanner[];
  employees: UserProfile[];
  tickets: SupportTicket[];
  reviews?: StoreReview[];
  isInstallable: boolean;
  isInstalled: boolean;
  isIOS: boolean;
  onInstallPWA: () => Promise<boolean>;
  onSaveEmpresa: (empresa: EmpresaConfig) => Promise<void>;
  onClaimOwner?: () => Promise<void>;
  onOpenAuth: () => void;
  onOpenPublicStore?: (empresaId?: string) => void;
  onLogout: () => Promise<void>;
  onPurgeDemoData?: () => Promise<void>;
  onWipeCompanyData?: () => Promise<void>;
  onRestoreJsonBackup?: (bundle: YabiBackupBundle) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const RN_SNIPPETS: {id: string; title: string; path: string; code: string}[] = [
  {
    id: 'supabase-rn',
    title: 'Configuración Supabase Nativa (Expo + AsyncStorage)',
    path: 'react-native-app/src/config/supabase.ts',
    code: `import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (process.env.EXPO_PUBLIC_SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '').trim();

export const isRnSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabaseRn = isRnSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;`,
  },
];

export const MobileNativeHubView: React.FC<MobileNativeHubViewProps> = ({
  darkMode,
  onToggleDarkMode,
  empresa,
  empresas = [],
  userProfile,
  unlinkedAccount = false,
  dataSource,
  products,
  customers,
  suppliers,
  purchases,
  sales,
  banners,
  employees,
  tickets,
  reviews = [],
  isInstallable,
  isInstalled,
  isIOS,
  onInstallPWA,
  onSaveEmpresa,
  onClaimOwner,
  onOpenAuth,
  onOpenPublicStore,
  onLogout,
  onPurgeDemoData,
  onWipeCompanyData,
  onRestoreJsonBackup,
  onNotify,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [empForm, setEmpForm] = useState<EmpresaConfig>(empresa);
  const [savingEmp, setSavingEmp] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [claimingOwner, setClaimingOwner] = useState(false);
  const [purgingDemo, setPurgingDemo] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wipingAll, setWipingAll] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<YabiBackupBundle | null>(null);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const [zoneDept, setZoneDept] = useState<string>(COLOMBIA_DEPARTMENTS[0] || 'Antioquia');
  const [zoneRate, setZoneRate] = useState<string>('18000');
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    empresa: true,
    migracion: false,
    seo: false,
    apariencia: false,
    limpieza: false,
    reactNative: false,
  });
  const [openSubSections, setOpenSubSections] = useState<Record<string, boolean>>({
    pagos: false,
    envios: false,
    cupon: false,
  });

  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({...prev, [key]: !prev[key]}));

  const toggleSubSection = (key: string) =>
    setOpenSubSections((prev) => ({...prev, [key]: !prev[key]}));

  useEffect(() => {
    setEmpForm(empresa);
  }, [empresa]);

  const activeShipping = resolveShippingConfig(empForm);
  const updateShipping = (patch: Partial<EmpresaShippingConfig>) => {
    setEmpForm((prev) => ({
      ...prev,
      shippingConfig: {
        ...resolveShippingConfig(prev),
        ...patch,
      },
    }));
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      onNotify('Código copiado al portapapeles', 'success');
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      onNotify('No se pudo copiar automáticamente', 'error');
    }
  };

  const activeStoreLogo = resolveEmpresaLogo(empForm);

  const handleUploadStoreLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const optimized = await optimizeImageForUpload(file, 'logos');
      const savingsNote = optimized.wasOptimized
        ? ` (${formatBytesShort(optimized.originalBytes)} → ${formatBytesShort(optimized.optimizedBytes)})`
        : '';
      let nextLogoUrl = '';
      if (dataSource === 'cloud' && isSupabaseConfigured) {
        try {
          nextLogoUrl = await uploadImageToStorage(empForm.id, 'logos', optimized.file);
        } catch {
          nextLogoUrl = await fileToDataUrl(optimized.file);
        }
      } else {
        nextLogoUrl = await fileToDataUrl(optimized.file);
      }
      const nextEmp = withPersistedLogo({...empForm, logoUrl: nextLogoUrl});
      setEmpForm(nextEmp);
      await onSaveEmpresa(nextEmp);
      onNotify(`Logo de tienda actualizado y listo para imprimir${savingsNote}`, 'success');
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'No se pudo cargar el logo de la tienda',
        'error'
      );
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleApplyLogoValue = async (nextLogo: string, feedbackMsg: string) => {
    const nextEmp = withPersistedLogo({...empForm, logoUrl: nextLogo});
    setEmpForm(nextEmp);
    setSavingEmp(true);
    try {
      await onSaveEmpresa(nextEmp);
      onNotify(feedbackMsg, 'success');
    } finally {
      setSavingEmp(false);
    }
  };

  const handleSaveEmpresa = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingEmp(true);
    try {
      await onSaveEmpresa(withPersistedLogo(empForm));
    } finally {
      setSavingEmp(false);
    }
  };

  const handleExportMigrationBundle = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      sourceProject: 'yabi-store',
      empresa,
      collections: {
        productos: products,
        clientes: customers,
        proveedores: suppliers,
        compras: purchases,
        ventas: sales,
        banners,
        usuarios: employees,
        soporte: tickets,
        resenas: reviews,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yabi-store-backup-supabase-${empresa.id}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Respaldo JSON completo descargado para migrar a Supabase / Render', 'success');
  };

  const handleSelectBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseYabiBackupJson(text);
      setPendingRestore(parsed);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudo leer el archivo JSON.';
      onNotify(msg, 'error');
    }
  };

  const handleConfirmRestoreBackup = async () => {
    if (!pendingRestore || !onRestoreJsonBackup) return;
    setRestoringBackup(true);
    try {
      await onRestoreJsonBackup(pendingRestore);
      setPendingRestore(null);
    } finally {
      setRestoringBackup(false);
    }
  };

  const generateSqlText = () =>
    buildFullSupabaseSql({
      empresa,
      extraEmpresas: empresas,
      products,
      customers,
      suppliers,
      purchases,
      banners,
      sales,
      tickets,
      reviews,
    });

  const handleCopySchemaOnlySql = async () => {
    await handleCopy('schema-sql', SUPABASE_SCHEMA_SQL);
    onNotify('SQL de estructura y funciones (~20 KB) copiado. Pégalo en Supabase → SQL Editor → Run.', 'success');
  };

  const handleCopyFullSql = async () => {
    const sql = generateSqlText();
    await handleCopy('full-sql', sql);
    onNotify('SQL completo (sin imágenes pesadas) copiado. Pégalo en Supabase -> SQL Editor.', 'success');
  };

  const handleDownloadFullSql = () => {
    const sql = generateSqlText();
    const blob = new Blob([sql], {type: 'application/sql;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `yabi-store-supabase-${empresa.id}-${new Date().toISOString().slice(0, 10)}.sql`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('Archivo .SQL completo descargado para Supabase SQL Editor', 'success');
  };

  const handleDownloadSitemap = () => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://yabi-store-web.onrender.com';
    const activeStores = (empresas.length > 0 ? empresas : [empresa]).filter(
      (e) => e.activa !== false
    );
    const urls = [
      `  <url>\n    <loc>${origin}/</loc>\n    <changefreq>daily</changefreq>\n    <priority>1.0</priority>\n  </url>`,
      ...activeStores.map(
        (e) =>
          `  <url>\n    <loc>${origin}/?vista=tienda&amp;empresa=${encodeURIComponent(e.id)}</loc>\n    <changefreq>daily</changefreq>\n    <priority>0.9</priority>\n  </url>`
      ),
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
    const blob = new Blob([xml], {type: 'application/xml;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sitemap.xml';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('sitemap.xml descargado con las tiendas activas', 'success');
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-8 max-w-5xl">
      {/* Account & Cloud Sync */}
      <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
            Motor: Supabase Postgres + Realtime + Render · Empresa: {empresa.id} · Estado:{' '}
            {dataSource === 'cloud'
              ? 'Conectado a Supabase Realtime'
              : 'Almacenamiento Local + Caché Offline'}
          </p>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            {userProfile ? userProfile.nombre : empresa.nombre}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {userProfile
              ? `${userProfile.email} · Rol ${userProfile.rol}`
              : 'Operando en almacenamiento local del dispositivo. Inicia sesión con tu cuenta de YA’BI Store para sincronizar con Supabase.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {userProfile && unlinkedAccount && onClaimOwner && (
            <button
              type="button"
              disabled={claimingOwner}
              onClick={async () => {
                setClaimingOwner(true);
                try {
                  await onClaimOwner();
                } finally {
                  setClaimingOwner(false);
                }
              }}
              className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-[#050A14] text-sm font-bold flex items-center gap-2"
            >
              {claimingOwner ? 'Activando…' : 'Activar Dueño Oro ($0)'}
            </button>
          )}
          {userProfile ? (
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#0D1E35] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#0E1A2E] flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Cerrar sesión
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[44px] px-4 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-semibold flex items-center gap-2"
            >
              <LogIn className="w-4 h-4" />
              Conectar cuenta
            </button>
          )}
        </div>
      </div>

      {/* Company Settings (Collapsible) */}
      <form
        onSubmit={handleSaveEmpresa}
        className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          onClick={() => toggleSection('empresa')}
          aria-expanded={Boolean(openSections.empresa)}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#0E1A2E]/40 transition-colors"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-[#00C8FF] flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Datos fiscales y configuración de empresa
                </h3>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-sky-500/10 text-sky-700 dark:text-[#00C8FF] border border-sky-500/25">
                  {empresa.nombre} · {empresa.ciudad || 'Colombia'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Identificación fiscal, pagos online, tarifas de envío y cupón de primera compra web.
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.empresa ? 'rotate-180 text-sky-600 dark:text-[#00C8FF]' : ''
            }`}
          />
        </button>

        {openSections.empresa && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-200/70 dark:border-[#0D1E35] space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Se imprime en recibos de venta, órdenes de compra, reportes y se sincroniza en <span className="font-mono">empresas/{empresa.id}</span>.
            </p>

            {/* Editable Store Logo Card */}
            <div className="rounded-2xl border border-[#BCE3FA] dark:border-[#0D1E35] bg-[#EAF7FF]/55 dark:bg-[#070E1A]/60 p-4 flex flex-col sm:flex-row sm:items-center gap-4">
              <div className="w-20 h-20 rounded-full border-2 border-[#BCE3FA] bg-white shadow-sm overflow-hidden flex items-center justify-center shrink-0 mx-auto sm:mx-0">
                {activeStoreLogo ? (
                  <img
                    src={activeStoreLogo}
                    alt={`Logo ${empForm.nombre}`}
                    className="w-full h-full object-cover scale-[1.06]"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400">
                    <ImageIcon className="w-6 h-6" />
                    <span className="text-[10px] font-semibold mt-0.5">Sin logo</span>
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-[#073568] dark:text-white">
                      Logo oficial de tu tienda ({empForm.nombre || "DIGITAL YA'BI"})
                    </h4>
                    <p className="text-[11px] text-[#556E8A] dark:text-slate-400">
                      Editable en cualquier momento. Se imprime automáticamente en recibos de venta y todos los documentos.
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                      activeStoreLogo
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#00E87C]'
                        : 'bg-slate-200/80 text-slate-600'
                    }`}
                  >
                    {activeStoreLogo ? 'Activo en documentos' : 'Sin logo'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-[#1266C5] hover:bg-[#1684E8] text-white text-xs font-bold cursor-pointer transition-colors">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingLogo ? 'Subiendo…' : 'Subir / Cambiar imagen'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/avif"
                      disabled={uploadingLogo || savingEmp}
                      onChange={handleUploadStoreLogo}
                      className="sr-only"
                    />
                  </label>

                  <button
                    type="button"
                    disabled={uploadingLogo || savingEmp}
                    onClick={() =>
                      handleApplyLogoValue(
                        DIGITAL_YABI_OFFICIAL_LOGO,
                        "Logo oficial DIGITAL YA'BI aplicado a documentos y tienda"
                      )
                    }
                    className="min-h-[38px] px-3 rounded-xl border border-[#BCE3FA] bg-white hover:border-[#1266C5] text-[#073568] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#1266C5]" />
                    Logo DIGITAL YA&apos;BI
                  </button>

                  {activeStoreLogo && (
                    <button
                      type="button"
                      disabled={uploadingLogo || savingEmp}
                      onClick={() =>
                        handleApplyLogoValue(
                          '',
                          'Logo retirado. Puedes subir o pegar otro cuando desees.'
                        )
                      }
                      className="min-h-[38px] px-3 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Quitar
                    </button>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="store-logo-url-input"
                    className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                  >
                    Ruta o URL editable del logo (luego pulsa Guardar configuración)
                  </label>
                  <input
                    id="store-logo-url-input"
                    type="text"
                    value={empForm.logoUrl !== undefined ? empForm.logoUrl : activeStoreLogo || ''}
                    onChange={(e) => setEmpForm({...empForm, logoUrl: e.target.value})}
                    placeholder="https://... o /assets/..."
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-xs text-slate-800 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Nombre comercial
            </label>
            <input
              value={empForm.nombre}
              onChange={(e) => setEmpForm({...empForm, nombre: e.target.value})}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              NIT
            </label>
            <input
              value={empForm.nit || ''}
              onChange={(e) => setEmpForm({...empForm, nit: e.target.value})}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 font-mono text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Dirección
            </label>
            <input
              value={empForm.direccion || ''}
              onChange={(e) => setEmpForm({...empForm, direccion: e.target.value})}
              placeholder="Ej: Cra. 5 # 12-34"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Ciudad
            </label>
            <input
              value={empForm.ciudad || ''}
              onChange={(e) => setEmpForm({...empForm, ciudad: e.target.value})}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Teléfono
            </label>
            <input
              value={empForm.telefono || ''}
              onChange={(e) => setEmpForm({...empForm, telefono: e.target.value})}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              WhatsApp de ventas / soporte
            </label>
            <input
              value={empForm.whatsapp || ''}
              onChange={(e) => setEmpForm({...empForm, whatsapp: e.target.value})}
              placeholder="Ej: +57 316 862 6565"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Instagram (@usuario o link)
            </label>
            <input
              value={empForm.instagram || ''}
              onChange={(e) => setEmpForm({...empForm, instagram: e.target.value})}
              placeholder="Ej: @digitalyabi o https://instagram.com/..."
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Facebook (página o link)
            </label>
            <input
              value={empForm.facebook || ''}
              onChange={(e) => setEmpForm({...empForm, facebook: e.target.value})}
              placeholder="Ej: https://facebook.com/tu-tienda"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Régimen fiscal (IVA)
            </label>
            <div className="flex gap-2">
              <select
                value={Number(empForm.iva ?? 0) > 0 ? 'responsable' : 'no_responsable'}
                onChange={(e) => {
                  const isResp = e.target.value === 'responsable';
                  setEmpForm({
                    ...empForm,
                    iva: isResp ? (Number(empForm.iva) > 0 ? Number(empForm.iva) : 19) : 0,
                  });
                }}
                className="flex-1 h-11 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
              >
                <option value="no_responsable">No responsable de IVA (0%)</option>
                <option value="responsable">Responsable de IVA</option>
              </select>
              {Number(empForm.iva ?? 0) > 0 && (
                <input
                  type="number"
                  min={1}
                  max={30}
                  aria-label="Porcentaje de IVA"
                  value={empForm.iva ?? 19}
                  onChange={(e) => setEmpForm({...empForm, iva: Math.max(0, Number(e.target.value))})}
                  className="w-20 h-11 px-2.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 font-mono text-sm text-slate-900 dark:text-white text-center"
                />
              )}
            </div>
          </div>
          <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/40 dark:bg-[#070E1A]/35 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSubSection('pagos')}
              aria-expanded={Boolean(openSubSections.pagos)}
              className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-100/60 dark:hover:bg-[#0E1A2E]/40 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <CreditCard className="w-4 h-4 text-[#00C8FF] shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-[#00C8FF]">
                  Pagos de la tienda online (Nequi, Llave Bre-B, Bancolombia y Link Wompi)
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  openSubSections.pagos ? 'rotate-180 text-sky-600 dark:text-[#00C8FF]' : ''
                }`}
              />
            </button>
            {openSubSections.pagos && (
              <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-200/70 dark:border-[#0D1E35]">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Número Nequi
                    </label>
                    <input
                      value={empForm.nequiNumero || ''}
                      onChange={(e) => setEmpForm({...empForm, nequiNumero: e.target.value})}
                      placeholder="Ej: 316 862 6565"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Llave Nequi / Bre-B / Daviplata
                    </label>
                    <input
                      value={empForm.llaveBreB || ''}
                      onChange={(e) => setEmpForm({...empForm, llaveBreB: e.target.value})}
                      placeholder="Ej: @digitalyabi o 0090123456"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Cuenta Bancolombia / Banco
                    </label>
                    <input
                      value={empForm.bancoInfo || ''}
                      onChange={(e) => setEmpForm({...empForm, bancoInfo: e.target.value})}
                      placeholder="Ej: Bancolombia Ahorros 123-456789-00"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Link de pago (App Wompi / Bold / Mercado Pago)
                    </label>
                    <input
                      type="url"
                      value={empForm.wompiLink || ''}
                      onChange={(e) => setEmpForm({...empForm, wompiLink: e.target.value})}
                      placeholder="https://checkout.wompi.co/l/..."
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Llave pública Wompi (API Web Checkout)
                    </label>
                    <input
                      value={empForm.wompiPublicKey || ''}
                      onChange={(e) => setEmpForm({...empForm, wompiPublicKey: e.target.value})}
                      placeholder="Opcional: pub_prod_xxxxxxxx"
                      className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 font-mono text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="flex items-end">
                    <label className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 flex items-center justify-between gap-2 cursor-pointer text-xs font-medium text-slate-700 dark:text-slate-200">
                      <span>Permitir pago contra entrega</span>
                      <input
                        type="checkbox"
                        checked={empForm.pagoContraEntrega !== false}
                        onChange={(e) =>
                          setEmpForm({...empForm, pagoContraEntrega: e.target.checked})
                        }
                        className="w-4 h-4 accent-[#00C8FF]"
                      />
                    </label>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  Cada dato configurado (<strong>Nequi</strong>, <strong>Llave Bre-B</strong> y <strong>Bancolombia</strong>) sale en el carrito y recibo con su botón propio de <strong>Copiar</strong>. Si tu app de Wompi en el celular te deja generar un <strong>Link de pago</strong>, pégalo arriba para activar tarjetas y PSE.
                </p>
              </div>
            )}
          </div>

          <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/40 dark:bg-[#070E1A]/35 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSubSection('envios')}
              aria-expanded={Boolean(openSubSections.envios)}
              className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-100/60 dark:hover:bg-[#0E1A2E]/40 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Truck className="w-4 h-4 text-[#00C8FF] shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-[#00C8FF]">
                  Domicilio local y envío nacional (Distancia km + Zonas)
                </span>
                <span className="hidden sm:inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-[#00E87C]">
                  {activeShipping.activo
                    ? `${activeShipping.ciudadBase} · Envío gratis $${Number(activeShipping.envioGratisDesde || 0).toLocaleString('es-CO')}`
                    : 'Inactivo'}
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  openSubSections.envios ? 'rotate-180 text-sky-600 dark:text-[#00C8FF]' : ''
                }`}
              />
            </button>

            {openSubSections.envios && (
              <div className="px-3.5 pb-3.5 pt-3 border-t border-slate-200/70 dark:border-[#0D1E35] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Tarifa automática en el carrito según distancia o departamento
                  </span>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeShipping.activo}
                      onChange={(e) => updateShipping({activo: e.target.checked})}
                      className="w-4 h-4 accent-[#00C8FF]"
                    />
                    Cobrar envío automático en tienda online
                  </label>
                </div>

                {activeShipping.activo && (
                  <div className="space-y-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/50 dark:bg-[#070E1A]/40 p-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Ciudad sede (despacho)
                    </label>
                    <select
                      value={activeShipping.ciudadBase}
                      onChange={(e) => updateShipping({ciudadBase: e.target.value})}
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs text-slate-900 dark:text-white"
                    >
                      {COLOMBIA_CITIES.map((c) => (
                        <option key={`${c.departamento}-${c.ciudad}`} value={c.ciudad}>
                          {c.ciudad} ({c.departamento})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Modo de cálculo nacional
                    </label>
                    <select
                      value={activeShipping.modo}
                      onChange={(e) =>
                        updateShipping({
                          modo: e.target.value as EmpresaShippingConfig['modo'],
                        })
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs text-slate-900 dark:text-white"
                    >
                      <option value="hibrido">Híbrido (Distancia km + Zonas)</option>
                      <option value="distancia">Automático por distancia (km)</option>
                      <option value="zonas">Zonas por departamento</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Domicilio en {activeShipping.ciudadBase} ($)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={activeShipping.domicilioLocal}
                      onChange={(e) =>
                        updateShipping({domicilioLocal: Math.max(0, Number(e.target.value))})
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Envío gratis desde ($ COP, 0 = no)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={activeShipping.envioGratisDesde || 0}
                      onChange={(e) =>
                        updateShipping({envioGratisDesde: Math.max(0, Number(e.target.value))})
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                {(activeShipping.envioGratisDesde || 0) > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-3 py-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      Cobertura del envío gratis:
                    </span>
                    <select
                      value={activeShipping.envioGratisSoloCiudadBase !== false ? 'local' : 'nacional'}
                      onChange={(e) =>
                        updateShipping({
                          envioGratisSoloCiudadBase: e.target.value === 'local',
                        })
                      }
                      className="h-9 px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs font-medium text-slate-900 dark:text-white"
                    >
                      <option value="local">Solo en {activeShipping.ciudadBase} (recomendado)</option>
                      <option value="nacional">Todo el país</option>
                    </select>
                  </div>
                )}

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Cercana (≤ 120 km)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={activeShipping.tarifaCercana}
                      onChange={(e) =>
                        updateShipping({tarifaCercana: Math.max(0, Number(e.target.value))})
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Media (121 – 420 km)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={activeShipping.tarifaMedia}
                      onChange={(e) =>
                        updateShipping({tarifaMedia: Math.max(0, Number(e.target.value))})
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Larga distancia (&gt; 420 km)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={activeShipping.tarifaLejana}
                      onChange={(e) =>
                        updateShipping({tarifaLejana: Math.max(0, Number(e.target.value))})
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Trayecto especial (San Andrés/Amazonía)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      disabled={Boolean(activeShipping.especialAlCobro)}
                      value={activeShipping.tarifaEspecial}
                      onChange={(e) =>
                        updateShipping({tarifaEspecial: Math.max(0, Number(e.target.value))})
                      }
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] disabled:opacity-50 font-mono text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(activeShipping.especialAlCobro)}
                      onChange={(e) =>
                        updateShipping({especialAlCobro: e.target.checked})
                      }
                      className="w-4 h-4 accent-[#00C8FF]"
                    />
                    En trayectos especiales mostrar &quot;Flete al cobro al recibir&quot; ($0 en pedido)
                  </label>
                </div>

                {activeShipping.modo !== 'distancia' && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-[#0D1E35] space-y-2">
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Tarifa fija por departamento (opcional — tiene prioridad sobre el cálculo por km)
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={zoneDept}
                        onChange={(e) => setZoneDept(e.target.value)}
                        className="h-9 px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs text-slate-900 dark:text-white"
                      >
                        {COLOMBIA_DEPARTMENTS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        step={500}
                        value={zoneRate}
                        onChange={(e) => setZoneRate(e.target.value)}
                        placeholder="Tarifa $"
                        className="w-28 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-xs text-slate-900 dark:text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const val = Math.max(0, Number(zoneRate || 0));
                          updateShipping({
                            departamentoTarifas: {
                              ...(activeShipping.departamentoTarifas || {}),
                              [zoneDept]: val,
                            },
                          });
                        }}
                        className="h-9 px-3 rounded-lg bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-semibold"
                      >
                        Aplicar zona
                      </button>
                    </div>
                    {activeShipping.departamentoTarifas &&
                      Object.keys(activeShipping.departamentoTarifas).length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {Object.entries(activeShipping.departamentoTarifas).map(
                            ([dept, rate]) => (
                              <span
                                key={dept}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-sky-500/30 bg-sky-500/10 text-[11px] font-medium text-sky-700 dark:text-[#00C8FF]"
                              >
                                {dept}: ${Number(rate).toLocaleString('es-CO')}
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = {
                                      ...(activeShipping.departamentoTarifas || {}),
                                    };
                                    delete next[dept];
                                    updateShipping({departamentoTarifas: next});
                                  }}
                                  className="text-rose-500 hover:text-rose-400 font-bold"
                                  aria-label={`Quitar tarifa de ${dept}`}
                                >
                                  ×
                                </button>
                              </span>
                            )
                          )}
                        </div>
                      )}
                  </div>
                )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* First-Purchase Coupon & Promo Rules (Collapsible Sub-section) */}
          <div className="sm:col-span-2 lg:col-span-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/40 dark:bg-[#070E1A]/35 overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSubSection('cupon')}
              aria-expanded={Boolean(openSubSections.cupon)}
              className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left hover:bg-slate-100/60 dark:hover:bg-[#0E1A2E]/40 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Tag className="w-4 h-4 text-[#00C8FF] shrink-0" />
                <span className="text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-[#00C8FF]">
                  Gancho de primera compra web (Cupón activable)
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                    activeShipping.cuponActivo
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-[#00E87C]'
                      : 'bg-slate-200/70 dark:bg-[#0D1E35] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {activeShipping.cuponActivo
                    ? `${activeShipping.cuponCodigo || 'BIENVENIDO10'} · ${activeShipping.cuponPorcentaje ?? 10}%`
                    : 'Inactivo'}
                </span>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${
                  openSubSections.cupon ? 'rotate-180 text-sky-600 dark:text-[#00C8FF]' : ''
                }`}
              />
            </button>

            {openSubSections.cupon && (
              <div className="px-3.5 pb-3.5 pt-3 border-t border-slate-200/70 dark:border-[#0D1E35] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Actívalo o desactívalo cuando quieras. Por defecto el cliente solo puede usar un beneficio por compra (cupón o envío gratis).
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateShipping({
                          cuponActivo: true,
                          cuponCodigo: activeShipping.cuponCodigo || 'BIENVENIDO10',
                          cuponPorcentaje: 10,
                          cuponMinimo: 60000,
                          cuponSoloPrimeraCompra: true,
                          acumularCuponYEnvioGratis: false,
                          envioGratisDesde:
                            activeShipping.envioGratisDesde && activeShipping.envioGratisDesde > 0
                              ? activeShipping.envioGratisDesde
                              : 120000,
                          envioGratisSoloCiudadBase: true,
                        })
                      }
                      className="h-9 px-3 rounded-lg border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-[#00C8FF] text-xs font-semibold hover:bg-sky-500/20 transition-colors"
                    >
                      Aplicar recomendado (10% min $60k · envío {activeShipping.ciudadBase} $120k)
                    </button>
                    <label className="inline-flex items-center gap-2 px-3 h-9 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(activeShipping.cuponActivo)}
                        onChange={(e) => updateShipping({cuponActivo: e.target.checked})}
                        className="w-4 h-4 accent-[#00C8FF]"
                      />
                      {activeShipping.cuponActivo ? 'Cupón Activo' : 'Cupón Inactivo'}
                    </label>
                  </div>
                </div>

                {activeShipping.cuponActivo && (
                  <div className="space-y-3 pt-2 border-t border-slate-200/70 dark:border-[#0D1E35]">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Código del cupón
                        </label>
                        <input
                          type="text"
                          maxLength={24}
                          value={activeShipping.cuponCodigo || 'BIENVENIDO10'}
                          onChange={(e) =>
                            updateShipping({
                              cuponCodigo: e.target.value.toUpperCase().replace(/\s+/g, ''),
                            })
                          }
                          placeholder="BIENVENIDO10"
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-sm uppercase text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Descuento (%)
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={activeShipping.cuponPorcentaje ?? 10}
                          onChange={(e) =>
                            updateShipping({
                              cuponPorcentaje: Math.min(50, Math.max(1, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1">
                          Compra mínima ($ COP)
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={5000}
                          value={activeShipping.cuponMinimo ?? 60000}
                          onChange={(e) =>
                            updateShipping({
                              cuponMinimo: Math.max(0, Number(e.target.value)),
                            })
                          }
                          className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-sm text-slate-900 dark:text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-center">
                      <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeShipping.cuponSoloPrimeraCompra !== false}
                          onChange={(e) =>
                            updateShipping({cuponSoloPrimeraCompra: e.target.checked})
                          }
                          className="w-4 h-4 accent-[#00C8FF]"
                        />
                        Válido únicamente en la primera compra web (por celular o correo)
                      </label>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 justify-end">
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 shrink-0">
                          Beneficio por pedido:
                        </span>
                        <select
                          value={activeShipping.acumularCuponYEnvioGratis ? 'acumular' : 'uno_solo'}
                          onChange={(e) =>
                            updateShipping({
                              acumularCuponYEnvioGratis: e.target.value === 'acumular',
                            })
                          }
                          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs font-medium text-slate-900 dark:text-white"
                        >
                          <option value="uno_solo">Uno solo por compra (no acumulable con envío gratis)</option>
                          <option value="acumular">Acumulable con envío gratis</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-end sm:col-span-2 lg:col-span-3">
            <button
              type="submit"
              disabled={savingEmp}
              className="w-full sm:w-auto sm:min-w-[220px] min-h-[44px] px-6 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-semibold"
            >
              {savingEmp ? 'Guardando…' : 'Guardar configuración'}
            </button>
          </div>
        </div>
          </div>
        )}
      </form>

      {/* Supabase / Render Full Migration Backup (Collapsible) */}
      <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('migracion')}
          aria-expanded={Boolean(openSections.migracion)}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#0E1A2E]/40 transition-colors"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-[#00E87C] flex items-center justify-center shrink-0">
              <Database className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Conexión y migración a Supabase + Render
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                    isSupabaseConfigured
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                      : 'bg-[#00C8FF]/15 text-sky-700 dark:text-[#00C8FF] border border-[#00C8FF]/30'
                  }`}
                >
                  {isSupabaseConfigured
                    ? 'Supabase activo'
                    : 'Listo para activar con VITE_SUPABASE_URL'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Exportar SQL completo, copias de respaldo JSON, restauración y guía de despliegue ({products.length} productos, {sales.length} ventas).
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.migracion ? 'rotate-180 text-sky-600 dark:text-[#00C8FF]' : ''
            }`}
          />
        </button>

        {openSections.migracion && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-200/70 dark:border-[#0D1E35] space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Genera el archivo <span className="font-mono text-sky-600 dark:text-[#00C8FF]">.sql</span> listo para pegar directamente en <strong>Supabase → SQL Editor</strong> ({products.length} productos, {sales.length} ventas, {purchases.length} compras, {customers.length} clientes, {suppliers.length} proveedores y {tickets.length} tickets). No pegues el JSON en el SQL Editor; el JSON es respaldo para restaurar datos.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopySchemaOnlySql}
                className="min-h-[42px] px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-[#050A14] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
              >
                {copiedId === 'schema-sql' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedId === 'schema-sql' ? 'Estructura Copiada' : 'Copiar Solo Tablas (20 KB)'}
              </button>
              <button
                type="button"
                onClick={handleCopyFullSql}
                className="min-h-[42px] px-3.5 rounded-xl bg-[#00C8FF] hover:bg-[#33D6FF] text-[#050A14] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
              >
                {copiedId === 'full-sql' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copiedId === 'full-sql' ? 'SQL Copiado' : 'Copiar SQL completo'}
              </button>
              <button
                type="button"
                onClick={handleDownloadFullSql}
                className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
              >
                <Download className="w-4 h-4" />
                Descargar .SQL
              </button>
              <button
                type="button"
                onClick={handleExportMigrationBundle}
                className="min-h-[42px] px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white/80 dark:bg-[#070E1A]/50 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-[#1B3357] text-xs sm:text-sm font-medium flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
              >
                <Download className="w-4 h-4" />
                Descargar JSON
              </button>
              {onRestoreJsonBackup && (
                <label className="min-h-[42px] px-3.5 rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-[#00C8FF] hover:bg-sky-500/20 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap transition-colors">
                  <Upload className="w-4 h-4" />
                  Restaurar JSON
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={handleSelectBackupFile}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {pendingRestore && (
              <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/30 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-slate-900 dark:text-white">
                      Vista previa de restauración en {empresa.nombre} ({empresa.id})
                    </p>
                    <p className="text-slate-600 dark:text-slate-300">
                      Origen: {pendingRestore.sourceEmpresaNombre || 'Respaldo JSON'}{' '}
                      {pendingRestore.sourceEmpresaId ? `(${pendingRestore.sourceEmpresaId})` : ''} · Se fusionarán{' '}
                      <strong>{pendingRestore.collections.productos.length}</strong> productos,{' '}
                      <strong>{pendingRestore.collections.clientes.length}</strong> clientes,{' '}
                      <strong>{pendingRestore.collections.proveedores.length}</strong> proveedores,{' '}
                      <strong>{pendingRestore.collections.compras.length}</strong> compras,{' '}
                      <strong>{pendingRestore.collections.ventas.length}</strong> ventas,{' '}
                      <strong>{pendingRestore.collections.banners.length}</strong> banners,{' '}
                      <strong>{pendingRestore.collections.soporte.length}</strong> tickets y{' '}
                      <strong>{pendingRestore.collections.resenas.length}</strong> reseñas sin borrar registros existentes.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={restoringBackup}
                      onClick={() => setPendingRestore(null)}
                      className="min-h-[38px] px-3.5 rounded-xl border border-slate-300 dark:border-[#0D1E35] text-xs font-semibold text-slate-700 dark:text-slate-200"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={restoringBackup}
                      onClick={handleConfirmRestoreBackup}
                      className="min-h-[38px] px-4 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold disabled:opacity-50"
                    >
                      {restoringBackup ? 'Restaurando…' : 'Confirmar restauración'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
              <div className="p-3 rounded-xl bg-slate-50/65 dark:bg-[#070E1A]/45 border border-slate-200/80 dark:border-[#0D1E35]">
                <p className="font-semibold text-slate-800 dark:text-white">1. Copiar / Descargar SQL</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  Pulsa <strong>Copiar SQL completo</strong> y pégalo en <strong>Supabase → SQL Editor → Run</strong> (crea las 9 tablas, RLS, bucket <span className="font-mono">yabi-media</span> y tus datos).
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50/65 dark:bg-[#070E1A]/45 border border-slate-200/80 dark:border-[#0D1E35]">
                <p className="font-semibold text-slate-800 dark:text-white">2. Usuario Administrador</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  En <strong>Authentication → Users</strong> crea tu cuenta y vincula su UUID en <span className="font-mono text-[#00C8FF]">public.usuarios</span>.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50/65 dark:bg-[#070E1A]/45 border border-slate-200/80 dark:border-[#0D1E35]">
                <p className="font-semibold text-slate-800 dark:text-white">3. Variables Frontend &amp; Render</p>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  Define <span className="font-mono">VITE_SUPABASE_URL</span>, <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> y{' '}
                  <span className="font-mono">{renderApiUrl ? renderApiUrl : 'VITE_RENDER_API_URL'}</span>.
                </p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-amber-800 dark:text-amber-300">
                    Evita errores de <span className="font-mono">localhost</span> en suscripciones y registros
                  </p>
                  <p className="text-amber-700/90 dark:text-amber-200/85 mt-0.5">
                    En <strong>Supabase → Authentication → URL Configuration</strong> reemplaza <span className="font-mono">http://localhost:3000</span> en <strong>Site URL</strong> por la URL de tu app y agrega en <strong>Redirect URLs</strong> tanto tu URL actual como tu dominio en Render (<span className="font-mono">https://*.onrender.com/**</span>), o desactiva <em>Confirm email</em> en <strong>Providers → Email</strong>.
                  </p>
                </div>
                {typeof window !== 'undefined' && window.location?.origin && (
                  <button
                    type="button"
                    onClick={() => handleCopy('site-url', `${window.location.origin}/**`)}
                    className="min-h-[38px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/30 text-amber-900 dark:text-amber-200 font-semibold inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedId === 'site-url' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedId === 'site-url' ? 'Redirect URL copiada' : 'Copiar Redirect URL'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clean Demo / Test Data Card (Collapsible) */}
      {(onPurgeDemoData || onWipeCompanyData) && (
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden">
          <button
            type="button"
            onClick={() => toggleSection('limpieza')}
            aria-expanded={Boolean(openSections.limpieza)}
            className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#0E1A2E]/40 transition-colors"
          >
            <div className="flex items-start gap-3 min-w-0 flex-1">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Limpiar datos de demostración y pruebas ({empresa.id})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Quitar ejemplos precargados o reiniciar la empresa en cero de forma segura.
                </p>
              </div>
            </div>
            <ChevronDown
              className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                openSections.limpieza ? 'rotate-180 text-rose-500' : ''
              }`}
            />
          </button>

          {openSections.limpieza && (
            <div className="px-5 pb-5 pt-3 border-t border-slate-200/70 dark:border-[#0D1E35] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Elimina cualquier registro de demostración residual (productos, ventas, clientes, proveedores, compras, reseñas, banners o gastos demo) tanto de Supabase como de este dispositivo sin borrar los datos reales de tu empresa ni tu sesión.
              </p>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onPurgeDemoData && (
                  <button
                    type="button"
                    disabled={purgingDemo || wipingAll}
                    onClick={async () => {
                      setPurgingDemo(true);
                      try {
                        await onPurgeDemoData();
                      } finally {
                        setPurgingDemo(false);
                      }
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-[#050A14] text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" />
                    {purgingDemo ? 'Limpiando…' : 'Limpiar datos demo'}
                  </button>
                )}

                {onWipeCompanyData &&
                  (confirmWipe ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={wipingAll}
                        onClick={async () => {
                          setWipingAll(true);
                          try {
                            await onWipeCompanyData();
                            setConfirmWipe(false);
                          } finally {
                            setWipingAll(false);
                          }
                        }}
                        className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs sm:text-sm font-bold whitespace-nowrap"
                      >
                        {wipingAll ? 'Vaciando…' : 'Confirmar reinicio en blanco'}
                      </button>
                      <button
                        type="button"
                        disabled={wipingAll}
                        onClick={() => setConfirmWipe(false)}
                        className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={purgingDemo || wipingAll}
                      onClick={() => setConfirmWipe(true)}
                      className="min-h-[44px] px-4 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs sm:text-sm font-semibold whitespace-nowrap"
                    >
                      Vaciar todo (empezar en 0)
                    </button>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Social Media Links & Published SEO Hub (Collapsible) */}
      {(() => {
        const origin =
          typeof window !== 'undefined' && window.location?.origin
            ? window.location.origin
            : 'https://yabi-store-web.onrender.com';
        const baseStoreUrl = `${origin}/?vista=tienda&empresa=${encodeURIComponent(empresa.id)}`;
        const cleanStoreUrl = `${origin}/tienda/${encodeURIComponent(empresa.id)}`;
        const igLink = `${baseStoreUrl}&utm_source=instagram&utm_medium=social`;
        const fbLink = `${baseStoreUrl}&utm_source=facebook&utm_medium=social`;
        const waLink = `${baseStoreUrl}&utm_source=whatsapp&utm_medium=social`;
        const socialPostCopy = `✨ ¡Visita nuestra tienda online ${empresa.nombre}! Compra directo con stock en tiempo real, envío nacional o recogida en ${[empresa.direccion, empresa.ciudad].filter(Boolean).join(', ') || 'tienda física'}. 👉 ${igLink}`;
        return (
          <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => toggleSection('seo')}
              aria-expanded={Boolean(openSections.seo)}
              className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#0E1A2E]/40 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-[#00C8FF] flex items-center justify-center shrink-0">
                  <Share2 className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    Link exclusivo de tu tienda ({empresa.id}) · Facebook, Instagram y SEO
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Enlaces listos para Instagram, Facebook, WhatsApp, copia de publicación y posicionamiento en Google.
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
                  openSections.seo ? 'rotate-180 text-sky-600 dark:text-[#00C8FF]' : ''
                }`}
              />
            </button>

            {openSections.seo && (
              <div className="px-5 pb-5 pt-2 border-t border-slate-200/70 dark:border-[#0D1E35] space-y-4">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Cada suscriptor recibe su propio enlace único ligado a su código (<span className="font-mono text-[#00C8FF]">{empresa.id}</span>). Lleva directo al <strong>catálogo público sin pedir inicio de sesión</strong>.
                </p>

                <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/25 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-semibold text-sky-700 dark:text-[#00C8FF]">
                      Link exclusivo de {empresa.nombre} ({empresa.id})
                    </p>
                    <p className="text-xs font-mono text-slate-800 dark:text-slate-100 break-all">
                      {baseStoreUrl}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Usa este enlace en redes y Google: siempre abre la tienda pública sin requerir reglas extra ni inicio de sesión.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleCopy('exclusive-base', baseStoreUrl)}
                      className="min-h-[38px] px-3.5 rounded-lg bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      {copiedId === 'exclusive-base' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedId === 'exclusive-base' ? 'Link copiado' : 'Copiar link'}
                    </button>
                    <a
                      href={baseStoreUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#00C8FF]" />
                      Abrir pestaña
                    </a>
                    {onOpenPublicStore && (
                      <button
                        type="button"
                        onClick={() => onOpenPublicStore(empresa.id)}
                        className="min-h-[38px] px-3 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs font-semibold text-emerald-700 dark:text-[#00E87C] inline-flex items-center gap-1.5"
                      >
                        Ver aquí
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {[
                    {id: 'ig-link', title: 'Instagram (Bio / Historias)', url: igLink},
                    {id: 'fb-link', title: 'Facebook (Posts / Marketplace)', url: fbLink},
                    {id: 'wa-link', title: 'WhatsApp (Catálogo / Estados)', url: waLink},
                  ].map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-xl bg-slate-50/65 dark:bg-[#070E1A]/45 border border-slate-200/80 dark:border-[#0D1E35] space-y-2"
                    >
                      <p className="text-xs font-semibold text-slate-800 dark:text-white">{item.title}</p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        {item.url}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopy(item.id, item.url)}
                        className="w-full min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs font-semibold text-sky-600 dark:text-[#00C8FF] inline-flex items-center justify-center gap-1.5"
                      >
                        {copiedId === item.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedId === item.id ? 'Copiado' : 'Copiar vínculo'}
                      </button>
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded-xl bg-slate-50/65 dark:bg-[#070E1A]/45 border border-slate-200/80 dark:border-[#0D1E35] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 dark:text-white">
                      Texto listo para publicar en Facebook / Instagram
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{socialPostCopy}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy('post-copy', socialPostCopy)}
                    className="min-h-[38px] px-3.5 rounded-lg bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
                  >
                    {copiedId === 'post-copy' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    Copiar publicación
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <p className="font-semibold text-emerald-700 dark:text-[#00E87C] inline-flex items-center gap-1.5">
                      <Globe className="w-4 h-4" />
                      Cómo hacer que encuentren tu tienda en Google
                    </p>
                    <button
                      type="button"
                      onClick={handleDownloadSitemap}
                      className="min-h-[34px] px-3 rounded-lg border border-emerald-500/35 bg-white/80 dark:bg-[#0B1525] text-emerald-700 dark:text-[#00E87C] text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Descargar sitemap.xml
                    </button>
                  </div>
                  <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-300">
                    <li>
                      <strong>Google Search Console:</strong> registra tu URL pública (la de Render o tu dominio propio), verifica propiedad, envía <span className="font-mono">/sitemap.xml</span> y pulsa <em>Solicitar indexación</em> para que Google muestre el nombre <span className="font-semibold">{empresa.nombre}</span> y tus productos.
                    </li>
                    <li>
                      <strong>Perfil de Negocio en Google (Google Maps):</strong> crea gratis tu ficha con el nombre <span className="font-semibold">{empresa.nombre}</span> y coloca el link exclusivo arriba en el campo <em>Sitio web</em> para salir primero en búsquedas locales.
                    </li>
                    <li>
                      <strong>Facebook / Instagram / WhatsApp:</strong> entra a <span className="font-mono">developers.facebook.com/tools/debug/</span>, pega el link exclusivo y pulsa <strong>Scrape Again</strong> para actualizar la vista previa.
                    </li>
                    <li>
                      <strong>Nota sobre link corto (<span className="font-mono">{cleanStoreUrl}</span>):</strong> solo úsalo si ya configuraste la regla Rewrite <span className="font-mono">/* → /index.html</span> en Render; de lo contrario usa siempre el link exclusivo principal.
                    </li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        );
      })()}

      {/* Appearance & PWA Install Card (Collapsible) */}
      <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('apariencia')}
          aria-expanded={Boolean(openSections.apariencia)}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#0E1A2E]/40 transition-colors"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${darkMode ? 'bg-[#8DD8FF]/25 text-[#1266C5]' : 'bg-slate-200/70 text-[#073568]'}`}>
              <Sun className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-slate-900">
                  Tema de interfaz e Instalación PWA (PC y Móvil)
                </h3>
                <span className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${darkMode ? 'bg-[#D8F1FF] text-[#073568]' : 'bg-slate-200/70 text-slate-700'}`}>
                  {darkMode ? 'Tema Azul Celeste' : 'Tema Gris Claro'}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Alterna entre Azul Celeste y Gris Claro para toda la aplicación o instala YA’BI Store como app en este dispositivo.
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.apariencia ? 'rotate-180 text-[#1266C5]' : ''
            }`}
          />
        </button>

        {openSections.apariencia && (
          <div className="px-5 pb-5 pt-3 border-t border-slate-200/70 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 flex flex-col justify-between gap-3">
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-slate-900">
                  Tema Global de YA’BI Store (PC y Móvil)
                </h4>
                <p className="text-xs text-slate-500">
                  El tema seleccionado (Azul Celeste o Gris Claro) se aplica de forma uniforme a la tienda online, POS y todos los módulos del panel.
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:border-[#1266C5] text-sm font-medium text-[#073568] flex items-center justify-center gap-2.5 transition-colors"
              >
                <span className={`w-3 h-3 rounded-full border ${darkMode ? 'bg-[#DCE5F0] border-slate-400/50' : 'bg-[#8DD8FF] border-[#1266C5]/40'}`} />
                {darkMode ? 'Cambiar a Tema Gris Claro' : 'Cambiar a Tema Azul Celeste'}
              </button>
            </div>

            <div className="rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/50 dark:bg-[#070E1A]/40 p-4 flex flex-col justify-between gap-3">
              <div className="flex items-start gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Icono oficial YA'BI Store"
                  className="w-11 h-11 rounded-xl border border-[#BCE3FA] shadow-sm shrink-0 object-cover"
                />
                <div className="space-y-1 min-w-0">
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Instalación directa (PWA Móvil y PC)
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isInstalled
                    ? 'La aplicación ya está instalada en modo independiente.'
                    : isIOS
                    ? 'En iPhone/iPad abre Compartir en Safari y selecciona "Agregar a inicio".'
                    : 'Instala YA’BI Store en Android, Windows o macOS para operar como app nativa.'}
                  </p>
                </div>
              </div>
              {!isInstalled && isInstallable ? (
                <button
                  type="button"
                  onClick={onInstallPWA}
                  className="min-h-[44px] px-4 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <Download className="w-4 h-4" />
                  Instalar App en este dispositivo
                </button>
              ) : (
                <div className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs text-slate-600 dark:text-slate-300 flex items-center justify-center gap-2">
                  <Monitor className="w-4 h-4 text-[#00C8FF]" />
                  <span>
                    {isInstalled ? 'Ejecutando como App instalada' : 'Usa el menú del navegador → Instalar aplicación'}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* React Native Expo Companion Project (Collapsible) */}
      <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => toggleSection('reactNative')}
          aria-expanded={Boolean(openSections.reactNative)}
          className="w-full p-5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 dark:hover:bg-[#0E1A2E]/40 transition-colors"
        >
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-[#00C8FF]/10 text-[#00C8FF] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Proyecto nativo React Native (Expo) sincronizado en tiempo real
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Código fuente y configuración Expo + AsyncStorage conectado con Supabase Realtime.
              </p>
            </div>
          </div>
          <ChevronDown
            className={`w-5 h-5 text-slate-400 shrink-0 transition-transform duration-200 ${
              openSections.reactNative ? 'rotate-180 text-sky-600 dark:text-[#00C8FF]' : ''
            }`}
          />
        </button>

        {openSections.reactNative && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-200/70 dark:border-[#0D1E35] space-y-4">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Código fuente completo en <span className="font-mono">/react-native-app</span> conectado 100% con <strong>Supabase Realtime + Render</strong> (<span className="font-mono">EXPO_PUBLIC_SUPABASE_URL</span>) y caché offline en AsyncStorage: POS con escáner de cámara, Ventas/Guías, Inventario, Compras atómicas, Clientes/Proveedores, Banners, Reportes omnicanal y Soporte.
            </p>

            <div className="space-y-3">
              {RN_SNIPPETS.map((snippet) => (
                <div
                  key={snippet.id}
                  className="rounded-xl border border-slate-200 dark:border-[#0D1E35] overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-slate-50/65 dark:bg-[#070E1A]/50 border-b border-slate-200/80 dark:border-[#0D1E35] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {snippet.title}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400 truncate">{snippet.path}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(snippet.id, snippet.code)}
                      className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 shrink-0"
                    >
                      {copiedId === snippet.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copiar
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-3.5 text-[11px] font-mono text-slate-700 dark:text-slate-300 bg-white/50 dark:bg-[#0B1525]/35 overflow-x-auto leading-relaxed">
                    <code>{snippet.code}</code>
                  </pre>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
