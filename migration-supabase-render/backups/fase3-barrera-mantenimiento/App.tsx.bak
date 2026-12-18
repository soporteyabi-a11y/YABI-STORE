import React, {Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  Building2,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Cpu,
  CreditCard,
  Download,
  Headphones,
  Image as ImageIcon,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Menu,
  Monitor,
  Moon,
  Package,
  Receipt,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Star,
  Sun,
  Truck,
  UserCheck,
  UserCog,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import {AiAgentWidget} from './components/AiAgentWidget';
import {StorefrontView} from './components/StorefrontView';
import {useOnlineStatus, usePWAInstall} from './hooks/usePWAInstall';
import type {AdminAiContext} from './services/aiAgent';
import {
  buildAiActionOperationKey,
  buildDeterministicAiPurchaseId,
  fetchFreshProductForAiAction,
  fetchFreshSaleForAiAction,
  findExistingPurchaseForAiAction,
  invalidateAiEcosystemCache,
} from './services/aiEcosystem';

const AiControlCenterView = lazy(() =>
  import('./components/AiControlCenterView').then((m) => ({
    default: m.AiControlCenterView,
  }))
);
const AuthModal = lazy(() =>
  import('./components/AuthModal').then((m) => ({default: m.AuthModal}))
);
const BannersView = lazy(() =>
  import('./components/BannersView').then((m) => ({default: m.BannersView}))
);
const CustomersView = lazy(() =>
  import('./components/CustomersView').then((m) => ({default: m.CustomersView}))
);
const DashboardView = lazy(() =>
  import('./components/DashboardView').then((m) => ({default: m.DashboardView}))
);
const EmpresasView = lazy(() =>
  import('./components/EmpresasView').then((m) => ({default: m.EmpresasView}))
);
const EmailsModal = lazy(() =>
  import('./components/HeaderToolsModals').then((m) => ({default: m.EmailsModal}))
);
const ScannerModal = lazy(() =>
  import('./components/HeaderToolsModals').then((m) => ({default: m.ScannerModal}))
);
const InventoryView = lazy(() =>
  import('./components/InventoryView').then((m) => ({default: m.InventoryView}))
);
const MobileNativeHubView = lazy(() =>
  import('./components/MobileNativeHubView').then((m) => ({default: m.MobileNativeHubView}))
);
const PosView = lazy(() => import('./components/PosView').then((m) => ({default: m.PosView})));
const PurchasesView = lazy(() =>
  import('./components/PurchasesView').then((m) => ({default: m.PurchasesView}))
);
const ReceiptModal = lazy(() =>
  import('./components/ReceiptModal').then((m) => ({default: m.ReceiptModal}))
);
const ReportsView = lazy(() =>
  import('./components/ReportsView').then((m) => ({default: m.ReportsView}))
);
const ReviewsView = lazy(() =>
  import('./components/ReviewsView').then((m) => ({default: m.ReviewsView}))
);
const SalesView = lazy(() =>
  import('./components/SalesView').then((m) => ({default: m.SalesView}))
);
const SubscriptionView = lazy(() =>
  import('./components/SubscriptionView').then((m) => ({default: m.SubscriptionView}))
);
const SupportView = lazy(() =>
  import('./components/SupportView').then((m) => ({default: m.SupportView}))
);
const TeamView = lazy(() =>
  import('./components/TeamView').then((m) => ({default: m.TeamView}))
);
import {sendTransactionalEmail} from './services/notifications';
import {checkWompiTransactionStatus} from './services/wompiCheckout';
import {
  adjustAiProductStockCloud,
  changeSaleStatusCloud,
  cloneEmpresaStarterCloud,
  commitSaleCloud,
  createAiPurchaseDraftCloud,
  createEmployeeCloud,
  deleteAllSalesCloud,
  deleteBannerCloud,
  deleteCustomerCloud,
  deleteEmployeeCloud,
  deleteProductCloud,
  deletePurchaseCloud,
  deleteReviewCloud,
  deleteSaleCloud,
  deleteSupplierCloud,
  flushOfflineQueueCloud,
  getOfflineQueueCountAsync,
  hydrateEmpresaFromIndexedDb,
  initOfflinePersistence,
  isSupabaseConfigured,
  loadPublicStorefrontCloud,
  loadUserContext,
  localStore,
  purgeDemoDataCloud,
  receivePurchaseCloud,
  restoreCompanyBackupCloud,
  saveBannerCloud,
  saveCustomerCloud,
  saveEmpresaConfigCloud,
  saveProductCloud,
  savePurchaseCloud,
  saveReviewCloud,
  saveSaleCloud,
  saveSupplierCloud,
  saveTicketCloud,
  submitPublicReviewCloud,
  subscribeEmpresaRealtime,
  subscribeEmpresasListCloud,
  updateAiProductPriceCloud,
  updateEmployeeCloud,
  wipeCompanyOperationsCloud,
  yabiAuth,
  type SaleStockDelta,
} from './services/yabiDb';
import {
  DEMO_EMAIL_IDS,
  isDemoBanner,
  isDemoCustomer,
  isDemoProduct,
  isDemoPurchase,
  isDemoReview,
  isDemoSale,
  isDemoSupplier,
  isDemoTicket,
  stripDemoFromEmpresaConfig,
} from './data/demoSeed';
import {resolveEmpresaLogo, withPersistedLogo} from './utils/storeLogo';
import {initAppAutoUpdate} from './utils/appAutoUpdate';
import type {
  AiPendingAction,
  AppTab,
  CartItem,
  Customer,
  EmailLog,
  EmpresaConfig,
  PaymentMethod,
  Product,
  Purchase,
  Sale,
  StoreBanner,
  StoreReview,
  Supplier,
  SupportTicket,
  ToastMessage,
  UserProfile,
} from './types/yabi';
import {mergeRecordsById, type YabiBackupBundle} from './utils/backupRestore';
import {currentTimeHM, downloadCSV, formatCOP, genId, todayISO} from './utils/format';
import {resolveShippingConfig} from './utils/shippingColombia';
import {evaluateSubscriptionStatus, formatShortDateEs} from './utils/subscriptionTrial';

interface OrderNotification {
  id: string;
  saleId: string;
  orden: string;
  cliente: string;
  total: number;
  pago: PaymentMethod;
  fecha: string;
  hora?: string;
  read: boolean;
}

function playOrderNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.13);
      gain.gain.setValueAtTime(0.001, now + idx * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.13 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.13 + 0.24);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.13);
      osc.stop(now + idx * 0.13 + 0.26);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 700);
  } catch {
    // ignore browser autoplay audio restrictions
  }
}

interface NavEntry {
  id: AppTab;
  label: string;
  mobileLabel: string;
  icon: React.ComponentType<{className?: string}>;
  group: 'PRINCIPAL' | 'GESTIÓN' | 'COMERCIAL' | 'OPERACIÓN';
}

const SIDEBAR_ITEMS: NavEntry[] = [
  {id: 'dashboard', label: 'Dashboard', mobileLabel: 'Inicio', icon: LayoutDashboard, group: 'PRINCIPAL'},
  {id: 'empresas', label: 'Multi-Empresas', mobileLabel: 'Empresas', icon: Building2, group: 'PRINCIPAL'},
  {id: 'team', label: 'Empleados', mobileLabel: 'Equipo', icon: UserCog, group: 'GESTIÓN'},
  {id: 'customers', label: 'Clientes', mobileLabel: 'Clientes', icon: Users, group: 'GESTIÓN'},
  {id: 'inventory', label: 'Productos', mobileLabel: 'Stock', icon: Package, group: 'GESTIÓN'},
  {id: 'suppliers', label: 'Proveedores', mobileLabel: 'Proveed.', icon: Truck, group: 'GESTIÓN'},
  {id: 'banners', label: 'Banners', mobileLabel: 'Banners', icon: ImageIcon, group: 'GESTIÓN'},
  {id: 'reviews', label: 'Reseñas', mobileLabel: 'Reseñas', icon: Star, group: 'GESTIÓN'},
  {id: 'sales', label: 'Ventas', mobileLabel: 'Ventas', icon: Receipt, group: 'COMERCIAL'},
  {id: 'purchases', label: 'Compras', mobileLabel: 'Compras', icon: ShoppingCart, group: 'COMERCIAL'},
  {id: 'pos', label: 'Punto de Venta', mobileLabel: 'POS', icon: Monitor, group: 'OPERACIÓN'},
  {id: 'reports', label: 'Reportes', mobileLabel: 'Reportes', icon: BarChart3, group: 'OPERACIÓN'},
  {id: 'subscription', label: 'Mi Suscripción', mobileLabel: 'Plan', icon: CreditCard, group: 'OPERACIÓN'},
  {id: 'config', label: 'Configuración', mobileLabel: 'Ajustes', icon: Settings, group: 'OPERACIÓN'},
  {id: 'support', label: 'Soporte', mobileLabel: 'Soporte', icon: Headphones, group: 'OPERACIÓN'},
  {id: 'ai_center', label: 'Centro de IA', mobileLabel: 'IA', icon: Cpu, group: 'OPERACIÓN'},
];

const SIDEBAR_GROUPS: NavEntry['group'][] = ['PRINCIPAL', 'GESTIÓN', 'COMERCIAL', 'OPERACIÓN'];

function readInitialUrlIntent() {
  if (typeof window === 'undefined') {
    return {
      isStorefront: false,
      isAdminPanel: false,
      empresaParam: null as string | null,
      productParam: null as string | null,
      categoryParam: null as string | null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const hashStr = (window.location.hash || '').replace(/^#/, '');
  const hashMatch = /^tienda=([A-Za-z0-9_-]+)/i.exec(hashStr);
  const pathMatch = /^\/tienda\/([A-Za-z0-9_-]+)/i.exec(window.location.pathname || '');
  const vista = (params.get('vista') || '').toLowerCase();
  const isAdminPanel = vista === 'panel' || vista === 'admin' || params.has('panel');
  const isStorefront =
    Boolean(pathMatch) ||
    Boolean(hashMatch) ||
    vista === 'tienda' ||
    vista === 'store' ||
    params.has('tienda') ||
    params.has('producto') ||
    params.has('utm_source');
  const empresaParam =
    params.get('empresa')?.trim().toUpperCase() ||
    (pathMatch ? pathMatch[1].toUpperCase() : null) ||
    (hashMatch ? hashMatch[1].toUpperCase() : null);
  const productParam = params.get('producto')?.trim() || null;
  const categoryParam = params.get('cat')?.trim() || null;
  return {isStorefront, isAdminPanel, empresaParam, productParam, categoryParam};
}

export default function App() {
  const [urlIntent, setUrlIntent] = useState(() => readInitialUrlIntent());
  const [activeTab, setActiveTab] = useState<AppTab>(() => {
    if (urlIntent.isStorefront) return 'storefront';
    if (urlIntent.isAdminPanel || !isSupabaseConfigured) return 'dashboard';
    return 'storefront';
  });
  const [publicStoreMode, setPublicStoreMode] = useState<boolean>(() => {
    if (urlIntent.isStorefront) return true;
    if (urlIntent.isAdminPanel || !isSupabaseConfigured) return false;
    return true;
  });
  const [storeTheme, setStoreTheme] = useState<'azul' | 'gris'>(() => {
    try {
      const migrated = localStorage.getItem('yabi_theme_v2_celeste');
      if (!migrated) {
        localStorage.setItem('yabi_theme_v2_celeste', '1');
        localStorage.setItem('yabi_theme', 'light');
      }
      const saved = localStorage.getItem('yabi_store_theme');
      if (saved === 'gris' || saved === 'azul') return saved;
      return 'azul';
    } catch {
      return 'azul';
    }
  });
  const handleToggleStoreTheme = useCallback(() => {
    setStoreTheme((prev) => (prev === 'azul' ? 'gris' : 'azul'));
  }, []);

  const [empresas, setEmpresas] = useState<EmpresaConfig[]>(() => localStore.getEmpresas());
  const [activeEmpresaId, setActiveEmpresaId] = useState<string>(
    () => urlIntent.empresaParam || localStore.getActiveEmpresaId()
  );
  const [empresa, setEmpresa] = useState<EmpresaConfig>(() =>
    stripDemoFromEmpresaConfig(
      localStore.getEmpresa(urlIntent.empresaParam || localStore.getActiveEmpresaId())
    ).empresa
  );
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [unlinkedAccount, setUnlinkedAccount] = useState(false);
  const [dataSource, setDataSource] = useState<'cloud' | 'local'>('local');
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(
    () => localStore.getOfflineQueue().length
  );
  const [loading, setLoading] = useState<boolean>(false);

  const [products, setProducts] = useState<Product[]>(() =>
    localStore.getProducts().filter((p) => !isDemoProduct(p))
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    !urlIntent.isAdminPanel ? [] : localStore.getCustomers().filter((c) => !isDemoCustomer(c))
  );
  const [suppliers, setSuppliers] = useState<Supplier[]>(() =>
    !urlIntent.isAdminPanel ? [] : localStore.getSuppliers().filter((s) => !isDemoSupplier(s))
  );
  const [purchases, setPurchases] = useState<Purchase[]>(() =>
    !urlIntent.isAdminPanel ? [] : localStore.getPurchases().filter((p) => !isDemoPurchase(p))
  );
  const [banners, setBanners] = useState<StoreBanner[]>(() =>
    localStore.getBanners().filter((b) => !isDemoBanner(b))
  );
  const [employees, setEmployees] = useState<UserProfile[]>(() =>
    !urlIntent.isAdminPanel ? [] : localStore.getEmployees()
  );
  const [sales, setSales] = useState<Sale[]>(() =>
    !urlIntent.isAdminPanel ? [] : localStore.getSales().filter((s) => !isDemoSale(s))
  );
  const [tickets, setTickets] = useState<SupportTicket[]>(() =>
    !urlIntent.isAdminPanel ? [] : localStore.getTickets().filter((t) => !isDemoTicket(t))
  );
  const [reviews, setReviews] = useState<StoreReview[]>(() => {
    const clean = localStore.getReviews().filter((r) => !isDemoReview(r));
    return !urlIntent.isAdminPanel ? clean.filter((r) => r.estado === 'Aprobada') : clean;
  });
  const [emails, setEmails] = useState<EmailLog[]>(() =>
    !urlIntent.isAdminPanel
      ? []
      : localStore.getEmails().filter((m) => !DEMO_EMAIL_IDS.includes(m.id))
  );
  const [wishlist, setWishlist] = useState<string[]>(() => localStore.getWishlist());

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [passwordRecoveryOpen, setPasswordRecoveryOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? /type=recovery/i.test(window.location.hash) : false
  );
  const [scannerOpen, setScannerOpen] = useState(false);
  const [emailsOpen, setEmailsOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openSidebarGroup, setOpenSidebarGroup] = useState<NavEntry['group'] | null>(null);
  const [empresaMenuOpen, setEmpresaMenuOpen] = useState(false);
  const [receiptSale, setReceiptSale] = useState<Sale | null>(null);
  const [receiptCash, setReceiptCash] = useState<number | undefined>(undefined);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [orderNotifications, setOrderNotifications] = useState<OrderNotification[]>([]);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [platformOwnerRemote, setPlatformOwnerRemote] = useState<EmpresaConfig | null>(null);
  const [publicStoreUnavailable, setPublicStoreUnavailable] = useState(false);
  const seenSalesScopeRef = useRef<string | null>(null);
  const seenSaleIdsRef = useRef<Set<string>>(new Set());
  const isFlushingOfflineRef = useRef(false);
  const autoCloudPurgedRef = useRef<Set<string>>(new Set());
  const salesRef = useRef<Sale[]>(sales);
  const notifMenuRef = useRef<HTMLDivElement>(null);
  const empresaMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    salesRef.current = sales;
  }, [sales]);

  const [pendingUpdateApply, setPendingUpdateApply] = useState<(() => void) | null>(null);
  const deferReloadRef = useRef(false);
  useEffect(() => {
    deferReloadRef.current = Boolean(
      receiptSale || authModalOpen || passwordRecoveryOpen || scannerOpen || emailsOpen
    );
  }, [receiptSale, authModalOpen, passwordRecoveryOpen, scannerOpen, emailsOpen]);

  useEffect(() => {
    initAppAutoUpdate({
      shouldDeferReload: () => {
        if (deferReloadRef.current) return true;
        const activeTag = document.activeElement?.tagName;
        return activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
      },
      onUpdateReady: (applyNow) => {
        setPendingUpdateApply(() => applyNow);
      },
    });
  }, []);

  useEffect(() => {
    if (!notifMenuOpen && !empresaMenuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (notifMenuOpen && notifMenuRef.current && !notifMenuRef.current.contains(target)) {
        setNotifMenuOpen(false);
      }
      if (empresaMenuOpen && empresaMenuRef.current && !empresaMenuRef.current.contains(target)) {
        setEmpresaMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifMenuOpen(false);
        setEmpresaMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [notifMenuOpen, empresaMenuOpen]);

  useEffect(() => {
    setOpenSidebarGroup(null);
  }, [activeTab]);

  const handleEnterModule = useCallback((tabId: AppTab) => {
    setActiveTab(tabId);
    setOpenSidebarGroup(null);
    setMobileMenuOpen(false);
  }, []);

  const isOnline = useOnlineStatus();
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();

  const notify = useCallback((text: string, tone: 'success' | 'info' | 'error' = 'info') => {
    const id = genId('T');
    setToasts((prev) => [...prev.slice(-2), {id, text, tone}]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const pushOnlineOrderNotification = useCallback(
    (incoming: Sale) => {
      setOrderNotifications((prev) => {
        if (prev.some((n) => n.saleId === incoming.id)) return prev;
        return [
          {
            id: incoming.id,
            saleId: incoming.id,
            orden: incoming.orden,
            cliente: incoming.cliente,
            total: incoming.total,
            pago: incoming.pago,
            fecha: incoming.fecha,
            hora: incoming.hora,
            read: false,
          },
          ...prev,
        ].slice(0, 20);
      });
      notify(
        `Nuevo pedido online ${incoming.orden} · ${incoming.cliente} (${formatCOP(incoming.total)} · ${incoming.pago}). Verifica el pago antes de entregar.`,
        'success'
      );
      playOrderNotificationChime();
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification(`Nuevo pedido online ${incoming.orden}`, {
            body: `${incoming.cliente} · ${formatCOP(incoming.total)} (${incoming.pago})`,
          });
        } catch {
          // ignore notification API errors in restricted contexts
        }
      }
    },
    [notify]
  );

  const handleRequestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') {
      notify('Tu navegador no admite notificaciones externas; verás los avisos aquí en el panel.', 'info');
      return;
    }
    try {
      const res = await Notification.requestPermission();
      setNotifPermission(res);
      if (res === 'granted') {
        notify('Alertas de nuevos pedidos activadas en este dispositivo.', 'success');
      } else {
        notify('Puedes revisar siempre los pedidos pendientes en la campana del panel.', 'info');
      }
    } catch {
      notify('No se pudo solicitar permiso de notificaciones.', 'info');
    }
  };

  const handleLogout = useCallback(async () => {
    await yabiAuth.logout();
    setCustomers([]);
    setSuppliers([]);
    setPurchases([]);
    setEmployees([]);
    setSales([]);
    setTickets([]);
    setEmails([]);
    await localStore.clearSensitiveLocalData(activeEmpresaId);
    setPublicStoreMode(true);
    setActiveTab('storefront');
    notify('Sesión cerrada y caché local protegida.', 'info');
  }, [activeEmpresaId, notify]);

  useEffect(() => {
    const root = document.documentElement;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    root.classList.remove('dark');
    root.setAttribute('data-store-theme', storeTheme);
    if (themeMeta) {
      themeMeta.setAttribute(
        'content',
        activeTab === 'storefront' && storeTheme === 'azul'
          ? '#073568'
          : storeTheme === 'azul'
          ? '#E5F5FF'
          : '#F3F7FC'
      );
    }
    try {
      localStorage.setItem('yabi_theme', 'light');
      localStorage.setItem('yabi_store_theme', storeTheme);
    } catch {
      // ignore
    }
  }, [storeTheme, activeTab]);

  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const isStoreView = activeTab === 'storefront';
    const plainName = empresa.nombre.replace(/['’`]/g, '');
    const searchAlias =
      plainName && plainName.toLowerCase() !== empresa.nombre.toLowerCase()
        ? `${empresa.nombre} (${plainName})`
        : empresa.nombre;
    const nextTitle = isStoreView
      ? `${searchAlias} – Tienda Online y Catálogo en Vivo`
      : `${searchAlias} · YA'BI Store – POS y Tienda`;
    const nextDesc = isStoreView
      ? `Compra en línea en ${searchAlias}. Envío nacional o recogida en ${[empresa.direccion, empresa.ciudad].filter(Boolean).join(', ') || 'tienda física'} y atención directa por WhatsApp.`
      : `Plataforma POS, inventario en tiempo real y tienda online de ${searchAlias} con YA'BI Store.`;
    document.title = nextTitle;
    const canonicalHref = isStoreView
      ? `${window.location.origin}/?vista=tienda&empresa=${encodeURIComponent(empresa.id || 'EMP001')}`
      : `${window.location.origin}${window.location.pathname}`;
    const setMeta = (selector: string, attr: 'content' | 'href', val: string) => {
      const el = document.querySelector(selector);
      if (el) el.setAttribute(attr, val);
    };
    let canonicalEl = document.querySelector('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalHref);

    let ogUrlEl = document.querySelector('meta[property="og:url"]');
    if (!ogUrlEl) {
      ogUrlEl = document.createElement('meta');
      ogUrlEl.setAttribute('property', 'og:url');
      document.head.appendChild(ogUrlEl);
    }
    ogUrlEl.setAttribute('content', canonicalHref);

    setMeta('meta[name="description"]', 'content', nextDesc);
    setMeta('meta[property="og:title"]', 'content', nextTitle);
    setMeta('meta[property="og:description"]', 'content', nextDesc);
    setMeta('meta[name="twitter:title"]', 'content', nextTitle);
    setMeta('meta[name="twitter:description"]', 'content', nextDesc);

    let ldJsonEl = document.getElementById('yabi-dynamic-ldjson');
    if (!ldJsonEl) {
      ldJsonEl = document.createElement('script');
      ldJsonEl.id = 'yabi-dynamic-ldjson';
      ldJsonEl.setAttribute('type', 'application/ld+json');
      document.head.appendChild(ldJsonEl);
    }
    const sameAs = [empresa.instagram, empresa.facebook]
      .map((s) => (s || '').trim())
      .filter((s) => /^https?:\/\//i.test(s));
    const alternateNames = Array.from(
      new Set([empresa.nombre, plainName, 'YA\'BI Store'].filter(Boolean))
    );
    ldJsonEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: empresa.nombre,
      alternateName: alternateNames,
      url: canonicalHref,
      description: nextDesc,
      telephone: empresa.whatsapp || empresa.telefono || undefined,
      address:
        empresa.direccion || empresa.ciudad
          ? {
              '@type': 'PostalAddress',
              streetAddress: empresa.direccion || undefined,
              addressLocality: empresa.ciudad || undefined,
              addressCountry: 'CO',
            }
          : undefined,
      ...(sameAs.length > 0 ? {sameAs} : {}),
    });
  }, [activeTab, empresa]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopOrHash = () => {
      const nextIntent = readInitialUrlIntent();
      setUrlIntent(nextIntent);
      if (nextIntent.isStorefront) {
        setPublicStoreMode(true);
        setActiveTab('storefront');
        if (nextIntent.empresaParam) {
          setActiveEmpresaId(nextIntent.empresaParam);
        }
      }
    };
    window.addEventListener('popstate', onPopOrHash);
    window.addEventListener('hashchange', onPopOrHash);
    return () => {
      window.removeEventListener('popstate', onPopOrHash);
      window.removeEventListener('hashchange', onPopOrHash);
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const queryParams = new URLSearchParams(window.location.search);
      const authErr =
        hashParams.get('error_description') || queryParams.get('error_description');
      if (authErr) {
        notify(`Error de confirmación en Supabase: ${authErr}`, 'error');
        window.history.replaceState({}, document.title, window.location.pathname);
      }

      const wompiTxId = queryParams.get('id')?.trim();
      if (wompiTxId && /^[A-Za-z0-9_-]{4,80}$/.test(wompiTxId)) {
        const envParam = (queryParams.get('env') || '').trim().toLowerCase();
        let savedEnv: string | null = null;
        try {
          savedEnv = sessionStorage.getItem('yabi_wompi_env');
        } catch {
          // ignore
        }
        const inferredSandbox =
          envParam === 'test' ||
          savedEnv === 'sandbox' ||
          Boolean(empresa.wompiPublicKey?.trim().startsWith('pub_test_'));
        (async () => {
          let tx = await checkWompiTransactionStatus(wompiTxId, inferredSandbox);
          if (!tx && !envParam) {
            tx = await checkWompiTransactionStatus(wompiTxId, !inferredSandbox);
          }
          if (!tx) return;
          if (tx.status === 'APPROVED') {
            notify('¡Pago aprobado en Wompi! Tu pedido quedó confirmado.', 'success');
            if (tx.reference) {
              setSales((prev) =>
                prev.map((s) => (s.id === tx.reference ? {...s, estado: 'Pagada'} : s))
              );
            }
          } else if (tx.status === 'DECLINED' || tx.status === 'ERROR') {
            notify('El pago en Wompi no fue aprobado. Puedes reintentar o escribirnos por WhatsApp.', 'error');
          } else if (tx.status === 'PENDING') {
            notify('Pago en verificación en Wompi. Te confirmaremos en unos instantes.', 'info');
          }
          try {
            sessionStorage.removeItem('yabi_wompi_env');
          } catch {
            // ignore
          }
          const nextSearch = new URLSearchParams(window.location.search);
          nextSearch.delete('id');
          nextSearch.delete('env');
          const cleanQs = nextSearch.toString();
          window.history.replaceState(
            {},
            document.title,
            `${window.location.pathname}${cleanQs ? `?${cleanQs}` : ''}`
          );
        })();
      }
    }

    let unsubEmpresas: (() => void) | null = null;
    let unsubAuth: (() => void) | null = null;

    try {
      unsubAuth = yabiAuth.subscribe(
        async (fbUser) => {
          if (unsubEmpresas) {
            unsubEmpresas();
            unsubEmpresas = null;
          }
          if (fbUser) {
            if (localStore.getProducts(activeEmpresaId).length === 0) {
              setLoading(true);
            }
            try {
              const ctx = await loadUserContext(fbUser.uid);
              if (ctx.setupWarning) {
                notify(ctx.setupWarning, 'error');
              }
              setUnlinkedAccount(Boolean(ctx.unlinkedAccount));
              const fallbackRole: UserProfile['rol'] = 'vendedor';
              const resolvedProfile: UserProfile = ctx.profile || {
                uid: fbUser.uid,
                nombre: fbUser.displayName || fbUser.email || 'Usuario YA’BI',
                email: fbUser.email || '',
                rol: fallbackRole,
                empresaId: ctx.empresa.id,
              };
              const isSuper = resolvedProfile.rol === 'superadmin';
              const preferredId =
                urlIntent.isStorefront && urlIntent.empresaParam && isSuper
                  ? urlIntent.empresaParam
                  : isSuper
                  ? localStore.getActiveEmpresaId() || ctx.empresa.id
                  : ctx.empresa.id;

              setUserProfile(resolvedProfile);
              setActiveEmpresaId(preferredId);
              setEmpresa(
                preferredId === ctx.empresa.id
                  ? ctx.empresa
                  : {...ctx.empresa, id: preferredId}
              );
              if (!urlIntent.isStorefront) {
                setPublicStoreMode(false);
                setActiveTab((prev) => (prev === 'storefront' ? 'dashboard' : prev));
              }

              unsubEmpresas = subscribeEmpresasListCloud(
                isSuper,
                ctx.empresa.id,
                (list) => {
                  if (list.length > 0) {
                    setEmpresas(list);
                  }
                }
              );
            } catch {
              setLoading(false);
            }
          } else {
            setUserProfile(null);
            setUnlinkedAccount(false);
            const localList = localStore.getEmpresas();
            const storedId = urlIntent.empresaParam || localStore.getActiveEmpresaId();
            const validId = urlIntent.empresaParam
              ? urlIntent.empresaParam
              : localList.some((e) => e.id === storedId)
              ? storedId
              : localList[0]?.id || 'EMP001';
            localStore.saveActiveEmpresaId(validId);
            setEmpresas(localList);
            setActiveEmpresaId(validId);
            setDataSource('local');
            setLoading(false);
            if (!urlIntent.isAdminPanel && (isSupabaseConfigured || urlIntent.isStorefront)) {
              setPublicStoreMode(true);
              setActiveTab('storefront');
            }
          }
        },
        () => {
          setPasswordRecoveryOpen(true);
        }
      );
    } catch {
      setLoading(false);
    }

    return () => {
      if (unsubAuth) unsubAuth();
      if (unsubEmpresas) unsubEmpresas();
    };
  }, [notify]);

  useEffect(() => {
    if (!userProfile || userProfile.rol === 'superadmin' || !isSupabaseConfigured || !isOnline) {
      return;
    }
    let cancelled = false;
    loadPublicStorefrontCloud('EMP001')
      .then((pub) => {
        if (!cancelled && pub.empresa) {
          setPlatformOwnerRemote(pub.empresa);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userProfile, isOnline]);

  useEffect(() => {
    let disposed = false;
    setPublicStoreUnavailable(false);

    const hideSensitiveLocalCache = !userProfile && (publicStoreMode || isSupabaseConfigured);

    // Hydrate synchronous fallback first, then upgrade from IndexedDB (supports >5MB catalogs & offline queue)
    const cleanLocal = localStore.purgeDemoLocalData(activeEmpresaId);
    setEmpresa(cleanLocal.empresa);
    setProducts(cleanLocal.products);
    setBanners(cleanLocal.banners);
    setWishlist(cleanLocal.wishlist);
    if (hideSensitiveLocalCache) {
      setCustomers([]);
      setSuppliers([]);
      setPurchases([]);
      setEmployees([]);
      setSales([]);
      setTickets([]);
      setReviews(cleanLocal.reviews.filter((r) => r.estado === 'Aprobada'));
      setEmails([]);
    } else {
      setCustomers(cleanLocal.customers);
      setSuppliers(cleanLocal.suppliers);
      setPurchases(cleanLocal.purchases);
      setEmployees(cleanLocal.employees);
      setSales(cleanLocal.sales);
      setTickets(cleanLocal.tickets);
      setReviews(cleanLocal.reviews);
      setEmails(cleanLocal.emails);
    }

    (async () => {
      await initOfflinePersistence();
      const [idbSnap, qCount] = await Promise.all([
        hydrateEmpresaFromIndexedDb(activeEmpresaId),
        getOfflineQueueCountAsync(),
      ]);
      if (disposed) return;
      setPendingSyncCount(qCount);
      if (idbSnap && (!userProfile || !isOnline)) {
        if (idbSnap.empresa) setEmpresa(stripDemoFromEmpresaConfig(idbSnap.empresa).empresa);
        if (idbSnap.products) setProducts(idbSnap.products.filter((p) => !isDemoProduct(p)));
        if (idbSnap.banners) setBanners(idbSnap.banners.filter((b) => !isDemoBanner(b)));
        if (idbSnap.wishlist) setWishlist(idbSnap.wishlist);
        if (idbSnap.reviews) {
          const cleanReviews = idbSnap.reviews.filter((r) => !isDemoReview(r));
          setReviews(
            hideSensitiveLocalCache
              ? cleanReviews.filter((r) => r.estado === 'Aprobada')
              : cleanReviews
          );
        }
        if (!hideSensitiveLocalCache) {
          if (idbSnap.customers) setCustomers(idbSnap.customers.filter((c) => !isDemoCustomer(c)));
          if (idbSnap.suppliers) setSuppliers(idbSnap.suppliers.filter((s) => !isDemoSupplier(s)));
          if (idbSnap.purchases) setPurchases(idbSnap.purchases.filter((p) => !isDemoPurchase(p)));
          if (idbSnap.employees) setEmployees(idbSnap.employees);
          if (idbSnap.sales) setSales(idbSnap.sales.filter((s) => !isDemoSale(s)));
          if (idbSnap.tickets) setTickets(idbSnap.tickets.filter((t) => !isDemoTicket(t)));
          if (idbSnap.emails) {
            setEmails(idbSnap.emails.filter((m) => !DEMO_EMAIL_IDS.includes(m.id)));
          }
        }
      }
    })();

    if (!userProfile || !isSupabaseConfigured) {
      if (!userProfile && isSupabaseConfigured && isOnline) {
        setDataSource('local');
        setLoading(false);
        loadPublicStorefrontCloud(activeEmpresaId)
          .then((pub) => {
            if (disposed) return;
            if (pub.empresa) {
              setPublicStoreUnavailable(false);
              const cleanEmp = stripDemoFromEmpresaConfig(pub.empresa).empresa;
              setEmpresa(cleanEmp);
              localStore.saveEmpresa(cleanEmp);
              if (pub.hasCloudProducts) {
                const pendingProds = localStore
                  .getOfflineQueue()
                  .filter(
                    (op): op is Extract<typeof op, {type: 'saveProduct'}> =>
                      op.type === 'saveProduct' &&
                      op.empresaId === activeEmpresaId &&
                      !isDemoProduct(op.product)
                  )
                  .map((op) => op.product);
                const cloudProds = pub.products.filter((p) => !isDemoProduct(p));
                const cloudIds = new Set(cloudProds.map((p) => p.id));
                const mergedProducts = [
                  ...pendingProds.filter((p) => !cloudIds.has(p.id)),
                  ...cloudProds,
                ];
                setProducts(mergedProducts);
                localStore.saveProducts(mergedProducts, activeEmpresaId);
              }
              if (pub.hasCloudBanners) {
                const cleanBanners = pub.banners.filter((b) => !isDemoBanner(b));
                setBanners(cleanBanners);
                localStore.saveBanners(cleanBanners, activeEmpresaId);
              }
              if (pub.hasCloudReviews) {
                const cleanRevs = pub.reviews.filter((r) => !isDemoReview(r));
                setReviews(cleanRevs);
                localStore.saveReviews(cleanRevs, activeEmpresaId);
              }
              setDataSource('cloud');
            } else if (activeEmpresaId !== 'EMP001') {
              setPublicStoreUnavailable(true);
            }
          })
          .catch((err: unknown) => {
            if (disposed) return;
            const msg = String((err as {message?: string})?.message || '');
            if (/permission denied|rls|policy/i.test(msg)) {
              notify(
                'Ejecuta el SQL actualizado (Copiar Solo Tablas) en Supabase para habilitar la lectura pública de la tienda.',
                'info'
              );
            }
          });
      } else {
        setDataSource('local');
        setLoading(false);
      }
      return () => {
        disposed = true;
      };
    }

    if (!isOnline || localStore.getProducts(activeEmpresaId).length > 0) {
      if (!isOnline) setDataSource('local');
      setLoading(false);
    } else {
      setLoading(true);
    }

    const isSuper = userProfile.rol === 'superadmin';
    const isAdmin = isSuper || userProfile.rol === 'admin';
    const cloudPurgeKey = `yabi_cloud_demo_purged_v4_${activeEmpresaId}`;
    if (
      isAdmin &&
      !unlinkedAccount &&
      isOnline &&
      !autoCloudPurgedRef.current.has(activeEmpresaId) &&
      localStorage.getItem(cloudPurgeKey) !== '1'
    ) {
      autoCloudPurgedRef.current.add(activeEmpresaId);
      purgeDemoDataCloud(activeEmpresaId)
        .then((purgedCount) => {
          if (disposed) return;
          try {
            localStorage.setItem(cloudPurgeKey, '1');
          } catch {
            // ignore
          }
          if (purgedCount > 0) {
            localStore.purgeDemoLocalData(activeEmpresaId);
          }
        })
        .catch(() => {
          autoCloudPurgedRef.current.delete(activeEmpresaId);
        });
    }

    const unsubCloud = subscribeEmpresaRealtime(activeEmpresaId, isSuper, {
      onEmpresa: (e) => {
        const cleanEmp = stripDemoFromEmpresaConfig(e).empresa;
        localStore.saveEmpresa(cleanEmp);
        setEmpresa(cleanEmp);
        setEmpresas((prev) =>
          prev.some((x) => x.id === cleanEmp.id)
            ? prev.map((x) => (x.id === cleanEmp.id ? cleanEmp : x))
            : [...prev, cleanEmp]
        );
      },
      onProducts: (list) => {
        const clean = list.filter((p) => !isDemoProduct(p));
        localStore.saveProducts(clean, activeEmpresaId);
        setProducts(clean);
      },
      onCustomers: (list) => {
        const clean = list.filter((c) => !isDemoCustomer(c));
        localStore.saveCustomers(clean, activeEmpresaId);
        setCustomers(clean);
      },
      onSuppliers: (list) => {
        const clean = list.filter((s) => !isDemoSupplier(s));
        localStore.saveSuppliers(clean, activeEmpresaId);
        setSuppliers(clean);
      },
      onPurchases: (list) => {
        const clean = list.filter((p) => !isDemoPurchase(p));
        localStore.savePurchases(clean, activeEmpresaId);
        setPurchases(clean);
      },
      onBanners: (list) => {
        const clean = list.filter((b) => !isDemoBanner(b));
        localStore.saveBanners(clean, activeEmpresaId);
        setBanners(clean);
      },
      onSales: (list) => {
        const cleanCloudSales = list.filter((s) => !isDemoSale(s));
        const cloudIds = new Set(cleanCloudSales.map((s) => s.id));
        const localPending = localStore
          .getSales(activeEmpresaId)
          .filter((s) => s.pendingSync && !cloudIds.has(s.id) && !isDemoSale(s));
        const merged = localPending.length > 0 ? [...localPending, ...cleanCloudSales] : cleanCloudSales;

        const scopeKey = `${userProfile.uid}:${activeEmpresaId}`;
        if (seenSalesScopeRef.current !== scopeKey) {
          seenSalesScopeRef.current = scopeKey;
          seenSaleIdsRef.current = new Set(merged.map((s) => s.id));
        } else {
          for (const incoming of merged) {
            if (!seenSaleIdsRef.current.has(incoming.id)) {
              seenSaleIdsRef.current.add(incoming.id);
              if (incoming.origen === 'Tienda Online') {
                pushOnlineOrderNotification(incoming);
              }
            }
          }
        }

        localStore.saveSales(merged, activeEmpresaId);
        setSales(merged);
      },
      onEmployees: (list) => {
        localStore.saveEmployees(list, activeEmpresaId);
        setEmployees(list);
      },
      onTickets: (list) => {
        const clean = list.filter((t) => !isDemoTicket(t));
        localStore.saveTickets(clean, activeEmpresaId);
        setTickets(clean);
      },
      onReviews: (list) => {
        const clean = list.filter((r) => !isDemoReview(r));
        localStore.saveReviews(clean, activeEmpresaId);
        setReviews(clean);
      },
      onSyncStatus: (connected) => {
        setDataSource(connected ? 'cloud' : 'local');
        setLoading(false);
      },
    });

    const safetyTimer = setTimeout(() => setLoading(false), 2500);

    return () => {
      disposed = true;
      clearTimeout(safetyTimer);
      unsubCloud();
    };
  }, [userProfile, activeEmpresaId, isOnline, unlinkedAccount]);

  // Reintento automático de operaciones y ventas guardadas offline al recuperar conexión y sesión
  useEffect(() => {
    if (!isOnline || !userProfile || !isSupabaseConfigured) return;
    if (isFlushingOfflineRef.current) return;

    let cancelled = false;
    isFlushingOfflineRef.current = true;

    (async () => {
      try {
        const flushRes = await flushOfflineQueueCloud();
        let totalSynced = flushRes.syncedCount;
        const syncedSaleIds = new Set<string>(flushRes.syncedSaleIds);
        const queuedPendingSaleIds = new Set<string>(flushRes.remainingSaleIds);

        if (!cancelled) {
          const remainingCount = await getOfflineQueueCountAsync();
          setPendingSyncCount(remainingCount);
        }

        // Solo respalda con saveSaleCloud las ventas pendingSync que NO estén en cola de saveSaleCommit
        const orphanPendingSales = salesRef.current.filter(
          (s) => s.pendingSync && !syncedSaleIds.has(s.id) && !queuedPendingSaleIds.has(s.id)
        );
        for (const sale of orphanPendingSales) {
          try {
            const cleanSale: Sale = {...sale, pendingSync: false};
            await saveSaleCloud(empresa.id, cleanSale);
            syncedSaleIds.add(sale.id);
            totalSynced++;
          } catch {
            // retry on next online transition
          }
        }

        if (!cancelled && (syncedSaleIds.size > 0 || totalSynced > 0)) {
          if (syncedSaleIds.size > 0) {
            setSales((prev) => {
              let changed = false;
              const updated = prev.map((s) => {
                if (s.pendingSync && syncedSaleIds.has(s.id)) {
                  changed = true;
                  return {...s, pendingSync: false};
                }
                return s;
              });
              if (changed) localStore.saveSales(updated, empresa.id);
              return changed ? updated : prev;
            });
          }
          notify(`${totalSynced} operación(es) offline sincronizada(s) en Supabase`, 'success');
        }
      } finally {
        isFlushingOfflineRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOnline, userProfile, empresa.id, pendingSyncCount, notify]);

  const appendEmailLog = (
    entry: Omit<EmailLog, 'id' | 'fecha'>,
    options?: {textBody?: string; allowNotifyOnSend?: boolean}
  ) => {
    const logId = genId('EM');
    const canDispatchCloud = Boolean(userProfile && isOnline && options?.textBody?.trim());
    const newLog: EmailLog = {
      id: logId,
      ...entry,
      fecha: `${todayISO()} ${currentTimeHM()}`,
      estado: entry.estado || 'bitacora',
      detalle:
        entry.detalle ||
        (canDispatchCloud
          ? 'Enviando correo transaccional...'
          : !userProfile
          ? 'Registrado en bitácora local (pedido público)'
          : !isOnline
          ? 'Registrado en bitácora local (sin conexión)'
          : 'Registrado en bitácora local'),
    };
    const empresaSnapshotId = empresa.id;
    setEmails((prev) => {
      const next = [newLog, ...prev].slice(0, 30);
      localStore.saveEmails(next, empresaSnapshotId);
      return next;
    });

    if (canDispatchCloud && options?.textBody) {
      void sendTransactionalEmail({
        to: entry.para,
        subject: entry.asunto,
        textBody: options.textBody,
        tipo: entry.tipo,
      }).then((res) => {
        const nextEstado: EmailLog['estado'] = res.sent
          ? 'enviado'
          : res.mode === 'error'
          ? 'error'
          : 'bitacora';
        setEmails((prev) => {
          const next = prev.map((item) =>
            item.id === logId
              ? {
                  ...item,
                  estado: nextEstado,
                  detalle: res.message || item.detalle,
                }
              : item
          );
          localStore.saveEmails(next, empresaSnapshotId);
          return next;
        });
        if (options.allowNotifyOnSend) {
          if (res.sent) {
            notify(`Correo enviado a ${entry.para}`, 'success');
          } else if (res.mode === 'error') {
            notify(res.message || 'No se pudo enviar el correo', 'error');
          } else {
            notify(res.message || 'Registrado en bitácora (sin Resend)', 'info');
          }
        }
      });
    }
    return logId;
  };

  const nextSequentialCode = (prefix: string, existing: string[], floor: number): string => {
    const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`^${escaped}(\\d+)$`, 'i');
    const maxNum = existing.reduce((max, code) => {
      const m = regex.exec((code || '').trim());
      return m ? Math.max(max, Number(m[1])) : max;
    }, floor);
    return `${prefix}${maxNum + 1}`;
  };

  const isCloudBusinessRejection = (err: unknown): boolean => {
    const msg = err instanceof Error ? err.message : String(err || '');
    return /stock insuficiente|no disponible|suscripci[óo]n pausada|no autorizado|conflicto|cup[óo]n|ya fue recibida|ya fue registrada|requiere|inv[áa]lid|tienda no disponible|carrito debe/i.test(
      msg
    );
  };

  const handleCompleteSale = async (payload: {
    items: CartItem[];
    customer: Customer | null;
    discount: number;
    couponCode?: string;
    shippingCost?: number;
    shippingCity?: string;
    distanciaKm?: number;
    paymentMethod: PaymentMethod;
    cashReceived: number;
    customerNameOverride?: string;
    origen?: 'POS' | 'Tienda Online';
    deliveryNotes?: string;
    transportadora?: string;
    customerInfo?: {
      nombre: string;
      tel: string;
      email?: string;
      ciudad?: string;
      dir?: string;
    };
  }) => {
    const subtotal = payload.items.reduce((sum, i) => sum + i.product.precio * i.qty, 0);
    const envio = Math.max(0, Number(payload.shippingCost || 0));
    const total = Math.max(0, subtotal - payload.discount + envio);
    const costoTotal = payload.items.reduce((sum, i) => sum + i.product.costo * i.qty, 0);
    const totalQty = payload.items.reduce((sum, i) => sum + i.qty, 0);
    const orderNum = nextSequentialCode(
      '#',
      sales.map((s) => s.orden),
      1000
    );
    const isOnlineOrder = payload.origen === 'Tienda Online';

    let resolvedCustomer: Customer | null = payload.customer;
    if (!resolvedCustomer && payload.customerInfo && (payload.customerInfo.tel || payload.customerInfo.email)) {
      const incomingDigits = payload.customerInfo.tel.replace(/\D/g, '');
      const incomingEmail = (payload.customerInfo.email || '').trim().toLowerCase();
      const existing = customers.find((c) => {
        const cDigits = (c.tel || '').replace(/\D/g, '');
        if (incomingDigits.length >= 7 && cDigits === incomingDigits) return true;
        if (incomingEmail && (c.email || '').trim().toLowerCase() === incomingEmail) return true;
        return false;
      });

      resolvedCustomer = {
        id: existing?.id || genId('C'),
        nombre: payload.customerInfo.nombre.trim() || existing?.nombre || 'Comprador Tienda Online',
        tel: payload.customerInfo.tel.trim() || existing?.tel || '',
        email: payload.customerInfo.email?.trim() || existing?.email || '',
        ciudad: payload.customerInfo.ciudad?.trim() || existing?.ciudad || '',
        dir: payload.customerInfo.dir?.trim() || existing?.dir || '',
        estado: 'Activo',
      };

      if (userProfile || !isSupabaseConfigured) {
        const nextCustomers = existing
          ? customers.map((c) => (c.id === resolvedCustomer!.id ? resolvedCustomer! : c))
          : [resolvedCustomer, ...customers];
        setCustomers(nextCustomers);
        localStore.saveCustomers(nextCustomers, empresa.id);
      }

      if (userProfile && isSupabaseConfigured) {
        if (isOnline) {
          try {
            await saveCustomerCloud(empresa.id, resolvedCustomer);
          } catch {
            const q = localStore.enqueueOfflineOp({
              id: genId('OP'),
              empresaId: empresa.id,
              type: 'saveCustomer',
              customer: resolvedCustomer,
            });
            setPendingSyncCount(q.length);
          }
        } else {
          const q = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'saveCustomer',
            customer: resolvedCustomer,
          });
          setPendingSyncCount(q.length);
        }
      }
    }

    const sale: Sale = {
      id: genId('V'),
      orden: orderNum,
      clienteId: resolvedCustomer?.id || 'C005',
      cliente:
        payload.customerNameOverride ||
        resolvedCustomer?.nombre ||
        'Mostrador / Cliente General',
      productoId: payload.items[0].product.id,
      producto:
        payload.items.length === 1
          ? payload.items[0].product.nombre
          : `${payload.items[0].product.nombre} (+${payload.items.length - 1})`,
      items: payload.items.map((i) => ({
        productoId: i.product.id,
        nombre: i.product.nombre,
        sku: i.product.sku,
        precio: i.product.precio,
        costo: i.product.costo,
        qty: i.qty,
      })),
      precio: payload.items[0].product.precio,
      qty: totalQty,
      desc: payload.discount,
      cuponCodigo: payload.couponCode || undefined,
      envio: envio > 0 ? envio : undefined,
      ciudadDestino: payload.shippingCity || undefined,
      distanciaKm: payload.distanciaKm,
      total,
      costoTotal,
      pago: payload.paymentMethod,
      fecha: todayISO(),
      hora: currentTimeHM(),
      estado: isOnlineOrder ? 'Pendiente' : 'Pagada',
      transportadora: payload.transportadora,
      vendedor: isOnlineOrder ? 'Tienda Web' : userProfile?.nombre || 'Caja Principal',
      origen: payload.origen || 'POS',
      notas: payload.deliveryNotes,
    };

    const updatedStocks: {id: string; stock: number}[] = [];
    const nextProducts = products.map((p) => {
      const bought = payload.items.find((i) => i.product.id === p.id);
      if (!bought) return p;
      const nextStock = Math.max(0, p.stock - bought.qty);
      updatedStocks.push({id: p.id, stock: nextStock});
      return {...p, stock: nextStock};
    });

    const cloudCustomerInfo = payload.customerInfo
      ? {
          tel: payload.customerInfo.tel,
          email: payload.customerInfo.email,
          ciudad: payload.customerInfo.ciudad,
          dir: payload.customerInfo.dir,
        }
      : undefined;

    const prevProductsSnapshot = products;
    const prevSalesSnapshot = sales;
    if (isOnlineOrder && !userProfile && isSupabaseConfigured && !isOnline) {
      const msg =
        'Necesitas conexión a internet para confirmar tu pedido en la tienda. También puedes enviarlo por WhatsApp.';
      notify(msg, 'error');
      throw new Error(msg);
    }

    if ((userProfile || isOnlineOrder) && isOnline && isSupabaseConfigured) {
      if (userProfile && dataSource !== 'cloud') {
        const nextSales = [sale, ...sales];
        setProducts(nextProducts);
        setSales(nextSales);
        localStore.saveProducts(nextProducts, empresa.id);
        localStore.saveSales(nextSales, empresa.id);
      } else if (!userProfile) {
        setProducts(nextProducts);
        localStore.saveProducts(nextProducts, empresa.id);
      }
      try {
        await commitSaleCloud(empresa.id, sale, updatedStocks, cloudCustomerInfo);
      } catch (err: unknown) {
        if ((!userProfile && isOnlineOrder) || isCloudBusinessRejection(err)) {
          setProducts(prevProductsSnapshot);
          setSales(prevSalesSnapshot);
          localStore.saveProducts(prevProductsSnapshot, empresa.id);
          localStore.saveSales(prevSalesSnapshot, empresa.id);
          const errMsg =
            err instanceof Error && isCloudBusinessRejection(err)
              ? err.message
              : 'No pudimos registrar tu pedido en el servidor en este momento. Intenta de nuevo o envíanos tu pedido por WhatsApp.';
          notify(errMsg, 'error');
          throw err instanceof Error ? err : new Error(errMsg);
        }
        const offlineSale: Sale = {...sale, pendingSync: true};
        const nextSales = [offlineSale, ...sales];
        setProducts(nextProducts);
        setSales(nextSales);
        localStore.saveProducts(nextProducts, empresa.id);
        localStore.saveSales(nextSales, empresa.id);
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'saveSaleCommit',
          sale: offlineSale,
          updatedStocks,
          customerInfo: cloudCustomerInfo,
        });
        setPendingSyncCount(queue.length);
        notify('Venta guardada en caché local; se sincronizará con Supabase al reconectar', 'info');
      }
    } else if (userProfile && !isOnline) {
      const offlineSale: Sale = {...sale, pendingSync: true};
      const nextSales = [offlineSale, ...sales];
      setProducts(nextProducts);
      setSales(nextSales);
      localStore.saveProducts(nextProducts, empresa.id);
      localStore.saveSales(nextSales, empresa.id);
      const queue = localStore.enqueueOfflineOp({
        id: genId('OP'),
        empresaId: empresa.id,
        type: 'saveSaleCommit',
        sale: offlineSale,
        updatedStocks,
        customerInfo: cloudCustomerInfo,
      });
      setPendingSyncCount(queue.length);
      notify('Sin internet: venta guardada en cola offline para Supabase', 'info');
    } else {
      const nextSales = [sale, ...sales];
      setProducts(nextProducts);
      setSales(nextSales);
      localStore.saveProducts(nextProducts, empresa.id);
      localStore.saveSales(nextSales, empresa.id);
    }

    if (resolvedCustomer?.email) {
      const itemsText = (sale.items || [])
        .map((it) => `- ${it.qty}x ${it.nombre}: ${formatCOP(it.precio * it.qty)}`)
        .join('\n');
      const receiptEmailBody = [
        `Hola ${sale.cliente},`,
        '',
        `Registramos tu ${isOnlineOrder ? 'pedido' : 'compra'} ${orderNum} en ${empresa.nombre}.`,
        `Fecha: ${sale.fecha} ${sale.hora || ''}`,
        `Canal: ${sale.origen || 'POS'}`,
        `Estado: ${sale.estado} (${sale.pago})`,
        '',
        'Detalle:',
        itemsText || `- ${sale.qty}x ${sale.producto}`,
        sale.desc > 0 ? `Descuento: -${formatCOP(sale.desc)}` : '',
        sale.envio && sale.envio > 0 ? `Envío: ${formatCOP(sale.envio)}` : '',
        `Total: ${formatCOP(sale.total)}`,
        '',
        `Gracias por comprar en ${empresa.nombre}.`,
      ]
        .filter((line) => line !== '')
        .join('\n');

      appendEmailLog(
        {
          para: resolvedCustomer.email,
          asunto: `Recibo de compra ${orderNum} — ${empresa.nombre}`,
          tipo: 'Recibo',
        },
        {textBody: receiptEmailBody}
      );
    }

    setReceiptCash(payload.cashReceived);
    setReceiptSale(sale);
    if (isOnlineOrder && userProfile) {
      seenSaleIdsRef.current.add(sale.id);
      pushOnlineOrderNotification(sale);
    }
    void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});
    notify(
      isOnlineOrder
        ? `Pedido ${orderNum} reservado como Pendiente`
        : `Venta ${orderNum} registrada`,
      'success'
    );
    return sale;
  };

  const handleUpdateSale = async (
    updatedSale: Sale,
    options?: {restock?: boolean; motivo?: string}
  ) => {
    const prevSale = sales.find((s) => s.id === updatedSale.id);
    const statusChanged = Boolean(prevSale && prevSale.estado !== updatedSale.estado);
    const willBeReturned =
      updatedSale.estado === 'Cancelada' || updatedSale.estado === 'Devuelta';
    const prevRestocked = Boolean(prevSale?.stockReingresado);
    const shouldRestock = willBeReturned
      ? updatedSale.estado === 'Cancelada'
        ? options?.restock ?? true
        : options?.restock !== undefined
        ? options.restock
        : statusChanged
        ? true
        : prevRestocked
      : false;

    const needsRestock = Boolean(
      prevSale && willBeReturned && shouldRestock && !prevRestocked
    );
    const needsDeduct = Boolean(
      prevSale && (!willBeReturned || !shouldRestock) && prevRestocked
    );
    const isStatusOrStockOp =
      statusChanged || needsRestock || needsDeduct || (willBeReturned && options !== undefined);

    const nextSale: Sale = {...updatedSale};
    const updatedStocks: {id: string; stock: number}[] = [];
    const stockDeltas: SaleStockDelta[] = [];
    let totalUnitsMoved = 0;

    if (prevSale && isStatusOrStockOp) {
      const rawLineItems: {
        productoId?: string;
        sku?: string;
        nombre?: string;
        qty: number;
      }[] =
        updatedSale.items && updatedSale.items.length > 0
          ? updatedSale.items.map((it) => {
              const raw = it as {productoId?: string; id?: string; sku?: string; nombre?: string; qty: number};
              return {
                productoId: raw.productoId || raw.id || '',
                sku: raw.sku,
                nombre: raw.nombre,
                qty: Number(raw.qty || 0),
              };
            })
          : [
              {
                productoId: updatedSale.productoId || '',
                nombre: updatedSale.producto
                  ? updatedSale.producto.replace(/\s*\(\+\d+\)$/, '').trim()
                  : undefined,
                qty: Number(updatedSale.qty || 0),
              },
            ];

      const findProductForLine = (item: {
        productoId?: string;
        sku?: string;
        nombre?: string;
      }) => {
        const pid = (item.productoId || '').trim();
        const sku = (item.sku || '').trim().toLowerCase();
        const nom = (item.nombre || '').trim().toLowerCase();
        return (
          (pid ? products.find((p) => p.id === pid) : undefined) ||
          (sku
            ? products.find((p) => (p.sku || '').trim().toLowerCase() === sku)
            : undefined) ||
          (nom
            ? products.find((p) => (p.nombre || '').trim().toLowerCase() === nom)
            : undefined)
        );
      };

      const deltaByLocalProdId = new Map<string, number>();

      if (needsRestock || needsDeduct) {
        const sign = needsRestock ? 1 : -1;
        for (const item of rawLineItems) {
          if (!item.qty || item.qty <= 0) continue;
          const matched = findProductForLine(item);
          const effectiveId = matched?.id || item.productoId || undefined;
          stockDeltas.push({
            productoId: effectiveId,
            sku: matched?.sku || item.sku,
            nombre: matched?.nombre || item.nombre,
            delta: sign * item.qty,
          });
          if (matched) {
            deltaByLocalProdId.set(
              matched.id,
              (deltaByLocalProdId.get(matched.id) || 0) + sign * item.qty
            );
          }
          totalUnitsMoved += item.qty;
        }
        nextSale.stockReingresado = needsRestock;
      } else if (!willBeReturned) {
        nextSale.stockReingresado = false;
        nextSale.motivoDevolucion = undefined;
      }

      if (willBeReturned && options?.motivo) {
        nextSale.motivoDevolucion = options.motivo;
      }

      if (deltaByLocalProdId.size > 0) {
        const nextProducts = products.map((p) => {
          const delta = deltaByLocalProdId.get(p.id);
          if (!delta) return p;
          const nextStock = Math.max(0, p.stock + delta);
          updatedStocks.push({id: p.id, stock: nextStock});
          return {...p, stock: nextStock};
        });
        setProducts(nextProducts);
        localStore.saveProducts(nextProducts, empresa.id);
      }
    }

    const next = sales.map((s) => (s.id === nextSale.id ? nextSale : s));
    setSales(next);
    localStore.saveSales(next, empresa.id);
    void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});

    let cloudError = false;
    let downgradedToCancel = false;
    let shouldSendPaymentReceiptEmail = Boolean(
      prevSale?.estado === 'Pendiente' && nextSale.estado === 'Pagada'
    );

    if (userProfile) {
      const enqueueOp = (saleForQueue: Sale) => {
        const queue = isStatusOrStockOp
          ? localStore.enqueueOfflineOp({
              id: genId('OP'),
              empresaId: empresa.id,
              type: 'changeSaleStatus',
              sale: saleForQueue,
              restock: shouldRestock,
              motivo: options?.motivo || saleForQueue.motivoDevolucion,
              updatedStocks,
              stockDeltas,
            })
          : localStore.enqueueOfflineOp({
              id: genId('OP'),
              empresaId: empresa.id,
              type: 'saveSale',
              sale: saleForQueue,
            });
        setPendingSyncCount(queue.length);
      };

      if (isOnline && isSupabaseConfigured) {
        try {
          if (isStatusOrStockOp) {
            const res = await changeSaleStatusCloud(
              empresa.id,
              nextSale,
              shouldRestock,
              options?.motivo || nextSale.motivoDevolucion,
              updatedStocks,
              stockDeltas
            );
            if (res?.alreadyInTargetState || res?.transitioned === false) {
              shouldSendPaymentReceiptEmail = false;
            }
            if (res?.downgradedToCancel) {
              downgradedToCancel = true;
              const syncedSale: Sale = {
                ...nextSale,
                estado: 'Cancelada',
                stockReingresado: res.stockReingresado,
              };
              const syncedSales = next.map((s) =>
                s.id === syncedSale.id ? syncedSale : s
              );
              setSales(syncedSales);
              localStore.saveSales(syncedSales, empresa.id);
            }
          } else {
            await saveSaleCloud(empresa.id, nextSale);
          }
        } catch (err: unknown) {
          cloudError = true;
          const msg = err instanceof Error ? err.message : '';
          if (/check constraint|ventas_estado_check|Devuelta/i.test(msg)) {
            notify(
              'Ejecuta el SQL actualizado (Configuración → Copiar Solo Tablas 20 KB) en Supabase para guardar devoluciones en la nube.',
              'error'
            );
          }
          enqueueOp(nextSale);
        }
      } else {
        enqueueOp(nextSale);
      }
    }

    if (shouldSendPaymentReceiptEmail) {
      const phoneMatch = /Cel:\s*([+\d\s()-]{7,20})/i.exec(nextSale.notas || '');
      const salePhoneDigits = phoneMatch ? phoneMatch[1].replace(/\D/g, '') : '';
      const saleNameNorm = (nextSale.cliente || '').trim().toLowerCase();
      const isGenericName =
        !saleNameNorm ||
        saleNameNorm === 'mostrador / cliente general' ||
        saleNameNorm === 'comprador tienda online';
      const matchedCustomer =
        customers.find((c) => c.id === nextSale.clienteId) ||
        (salePhoneDigits.length >= 7
          ? customers.find((c) => (c.tel || '').replace(/\D/g, '') === salePhoneDigits)
          : undefined) ||
        (!isGenericName
          ? customers.find((c) => (c.nombre || '').trim().toLowerCase() === saleNameNorm)
          : undefined);
      const customerEmail = matchedCustomer?.email?.trim();
      if (customerEmail && customerEmail.includes('@')) {
        appendEmailLog(
          {
            para: customerEmail,
            asunto: `Pago confirmado ${nextSale.orden} — ${empresa.nombre}`,
            tipo: 'Recibo',
          },
          {
            textBody: [
              `Hola ${nextSale.cliente},`,
              '',
              `Confirmamos la aprobación del pago de tu orden ${nextSale.orden} en ${empresa.nombre}.`,
              `Total pagado: ${formatCOP(nextSale.total)} (${nextSale.pago}).`,
              nextSale.transportadora
                ? `Transportadora: ${nextSale.transportadora}${nextSale.guia ? ` · Guía: ${nextSale.guia}` : ''}`
                : '',
              '',
              'Pronto recibirás actualizaciones de despacho.',
            ]
              .filter((line) => line !== '')
              .join('\n'),
          }
        );
      }
    }

    if (cloudError) {
      notify(
        `No se pudo confirmar en la nube; la orden ${nextSale.orden} quedó en cola para sincronizar`,
        'info'
      );
    } else if (needsRestock && totalUnitsMoved > 0) {
      notify(
        downgradedToCancel
          ? `Orden ${nextSale.orden} anulada (Cancelada) · +${totalUnitsMoved} ud(s) devueltas al inventario. Ejecuta el SQL de Configuración para guardar el estado "Devuelta".`
          : `Orden ${nextSale.orden} (${nextSale.estado}) · +${totalUnitsMoved} ud(s) devueltas al inventario`,
        downgradedToCancel ? 'info' : 'success'
      );
    } else if (needsDeduct && totalUnitsMoved > 0) {
      notify(
        `Orden ${nextSale.orden} (${nextSale.estado}) · -${totalUnitsMoved} ud(s) descontadas del inventario`,
        'info'
      );
    } else {
      notify(`Orden ${nextSale.orden} actualizada`, 'success');
    }
  };

  const handleSaveProduct = async (product: Product) => {
    const exists = products.some((p) => p.id === product.id);
    const next = exists
      ? products.map((p) => (p.id === product.id ? product : p))
      : [product, ...products];
    setProducts(next);
    localStore.saveProducts(next, empresa.id);
    void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});
    if (userProfile && isSupabaseConfigured) {
      if (isOnline) {
        try {
          await saveProductCloud(empresa.id, product);
        } catch (err: unknown) {
          const errMsg = err instanceof Error ? err.message : String(err || '');
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'saveProduct',
            product,
          });
          setPendingSyncCount(queue.length);
          if (/row-level security|permission|rls|not authorized|401|403|jwt|policy|column/i.test(errMsg)) {
            notify(
              `Guardado solo localmente. Supabase rechazó la publicación: ${errMsg}`,
              'error'
            );
            return;
          }
          notify(
            'Guardado localmente. Se sincronizará a tu tienda en la nube al restablecer conexión.',
            'info'
          );
          return;
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'saveProduct',
          product,
        });
        setPendingSyncCount(queue.length);
        notify('Producto guardado offline. Se publicará en línea al volver a conectarte.', 'info');
        return;
      }
    } else if (isSupabaseConfigured && !userProfile) {
      notify(
        'Producto guardado solo en este navegador. Inicia sesión con tu cuenta de tienda para publicarlo en tu tienda web.',
        'info'
      );
      return;
    }
    notify(exists ? 'Producto actualizado' : 'Producto creado', 'success');
  };

  const handleDeleteProduct = async (productId: string) => {
    const prevSnapshot = products;
    const next = products.filter((p) => p.id !== productId);
    setProducts(next);
    localStore.saveProducts(next, empresa.id);
    void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});
    if (userProfile) {
      if (isOnline && isSupabaseConfigured) {
        try {
          await deleteProductCloud(empresa.id, productId);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err || '');
          if (/rechaz[óo] eliminar|row-level security|permission|rls|not authorized|401|403|jwt|policy/i.test(msg)) {
            setProducts(prevSnapshot);
            localStore.saveProducts(prevSnapshot, empresa.id);
            notify(msg || 'No tienes permiso para eliminar este producto en Supabase.', 'error');
            return;
          }
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'deleteProduct',
            productId,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'deleteProduct',
          productId,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify('Producto eliminado del inventario', 'info');
  };

  const handleAdjustStock = async (productId: string, delta: number) => {
    const target = products.find((p) => p.id === productId);
    if (!target) return;
    const updated = {...target, stock: Math.max(0, target.stock + delta)};
    const next = products.map((p) => (p.id === productId ? updated : p));
    setProducts(next);
    localStore.saveProducts(next, empresa.id);
    void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});
    if (userProfile) {
      if (isOnline) {
        try {
          await saveProductCloud(empresa.id, updated);
        } catch {
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'saveProduct',
            product: updated,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'saveProduct',
          product: updated,
        });
        setPendingSyncCount(queue.length);
      }
    }
  };

  const handleCreatePurchase = async (purchase: Purchase) => {
    const next = [purchase, ...purchases];
    setPurchases(next);
    localStore.savePurchases(next, empresa.id);
    void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});
    if (userProfile) {
      if (isOnline) {
        try {
          await savePurchaseCloud(empresa.id, purchase);
        } catch {
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'savePurchase',
            purchase,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'savePurchase',
          purchase,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify(`Orden ${purchase.orden} creada`, 'success');
  };

  const mapFreshProductRowForAi = (row: Record<string, unknown>): Product => {
    const rawImgs = Array.isArray(row.imgs)
      ? row.imgs.map((v) => String(v || '').trim()).filter(Boolean)
      : [];
    const primaryRowImg = row.img ? String(row.img).trim() : '';
    const orderedImgs =
      rawImgs.length > 0
        ? Array.from(new Set([...rawImgs, ...(primaryRowImg ? [primaryRowImg] : [])]))
        : Array.from(new Set(primaryRowImg ? [primaryRowImg] : []));
    return {
      id: String(row.id),
      nombre: String(row.nombre || ''),
      sku: String(row.sku || ''),
      cat: String(row.cat || 'General'),
      precio: Number(row.precio || 0),
      costo: Number(row.costo || 0),
      stock: Number(row.stock || 0),
      minStock: Number(row.min_stock ?? 5),
      proveedor: row.proveedor ? String(row.proveedor) : undefined,
      img: orderedImgs[0] || undefined,
      imgs: orderedImgs.length > 0 ? orderedImgs : undefined,
      estado:
        String(row.estado || '').trim().toLowerCase() === 'inactivo' ? 'Inactivo' : 'Activo',
      desc: row.descripcion ? String(row.descripcion) : undefined,
      destacado: Boolean(row.destacado),
    };
  };

  const mapFreshSaleRowForAi = (row: Record<string, unknown>): Sale => {
    const rawNotas = row.notas ? String(row.notas) : '';
    const retMatch = rawNotas.match(/\[RET:([01])(?:\|([^\]]*))?\]/);
    const envioMatch = rawNotas.match(/\[ENVIO:(\d+)\|([^|\]]*)\|(\d*)\]/);
    const cleanNotas = rawNotas
      .replace(/\s*\[RET:[01](?:\|[^\]]*)?\]/g, '')
      .replace(/\s*\[ENVIO:\d+\|[^|\]]*\|\d*\]/g, '')
      .trim();
    const hasStockCol =
      row.stock_reingresado !== undefined && row.stock_reingresado !== null;
    const stockReingresado = hasStockCol
      ? Boolean(row.stock_reingresado)
      : retMatch
      ? retMatch[1] === '1'
      : false;
    const motivoDevolucion = row.motivo_devolucion
      ? String(row.motivo_devolucion)
      : retMatch && retMatch[2]
      ? retMatch[2].trim()
      : undefined;
    const envio =
      row.envio !== undefined && row.envio !== null
        ? Number(row.envio || 0)
        : envioMatch
        ? Number(envioMatch[1] || 0)
        : undefined;
    const ciudadDestino = row.ciudad_destino
      ? String(row.ciudad_destino)
      : envioMatch && envioMatch[2]
      ? envioMatch[2].trim()
      : undefined;
    const distanciaKm =
      row.distancia_km !== undefined && row.distancia_km !== null
        ? Number(row.distancia_km)
        : envioMatch && envioMatch[3]
        ? Number(envioMatch[3])
        : undefined;
    return {
      id: String(row.id),
      orden: String(row.orden || ''),
      clienteId: row.cliente_id ? String(row.cliente_id) : undefined,
      cliente: String(row.cliente || 'Mostrador'),
      productoId: String(row.producto_id || ''),
      producto: String(row.producto || ''),
      items: Array.isArray(row.items) ? (row.items as Sale['items']) : undefined,
      precio: Number(row.precio || 0),
      qty: Number(row.qty || 1),
      desc: Number(row.descuento || 0),
      envio,
      ciudadDestino,
      distanciaKm,
      total: Number(row.total || 0),
      costoTotal:
        row.costo_total !== null && row.costo_total !== undefined
          ? Number(row.costo_total)
          : undefined,
      pago: (row.pago as Sale['pago']) || 'Efectivo',
      fecha: String(row.fecha || '').slice(0, 10),
      hora: row.hora ? String(row.hora) : undefined,
      estado: (row.estado as Sale['estado']) || 'Pagada',
      motivoDevolucion,
      stockReingresado,
      transportadora: row.transportadora ? String(row.transportadora) : undefined,
      guia: row.guia ? String(row.guia) : undefined,
      vendedor: row.vendedor ? String(row.vendedor) : undefined,
      notas: cleanNotas || undefined,
      origen: (row.origen as Sale['origen']) || 'POS',
    };
  };

  const mapFreshPurchaseRowForAi = (row: Record<string, unknown>): Purchase => ({
    id: String(row.id),
    orden: String(row.orden || ''),
    proveedor: String(row.proveedor || ''),
    productoId: String(row.producto_id || ''),
    producto: String(row.producto || ''),
    qty: Number(row.qty || 1),
    costo: Number(row.costo || 0),
    total: Number(row.total || 0),
    fecha: String(row.fecha || '').slice(0, 10),
    estado: (row.estado as Purchase['estado']) || 'Pendiente',
    notas: row.notas ? String(row.notas) : undefined,
  });

  const handleExecuteApprovedAiAction = async (
    action: AiPendingAction
  ): Promise<string> => {
    const canApprove =
      (!isSupabaseConfigured && !userProfile) ||
      userProfile?.rol === 'superadmin' ||
      userProfile?.rol === 'admin';
    if (!canApprove) {
      throw new Error(
        'Solo administradores o el propietario pueden aprobar y ejecutar operaciones sensibles.'
      );
    }

    const useCloudAuthority = Boolean(isSupabaseConfigured && userProfile);
    if (useCloudAuthority && !isOnline) {
      throw new Error(
        'Sin conexión a internet. Las operaciones IA requieren confirmación directa en Supabase para evitar duplicados o divergencias.'
      );
    }

    const numVal = Number(action.payload?.numericValue || 0);
    const noteVal =
      typeof action.payload?.textNote === 'string' ? action.payload.textNote : '';
    const opKey = action.operationKey || buildAiActionOperationKey(action.id);

    const syncLocalProductState = (prod: Product) => {
      setProducts((prev) => {
        const exists = prev.some((p) => p.id === prod.id);
        const next = exists
          ? prev.map((p) => (p.id === prod.id ? prod : p))
          : [prod, ...prev];
        localStore.saveProducts(next, empresa.id);
        return next;
      });
      void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});
    };

    const syncLocalSaleState = (sale: Sale) => {
      setSales((prev) => {
        const exists = prev.some((s) => s.id === sale.id);
        const next = exists ? prev.map((s) => (s.id === sale.id ? sale : s)) : [sale, ...prev];
        localStore.saveSales(next, empresa.id);
        return next;
      });
      void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});
    };

    const syncLocalPurchaseState = (purchase: Purchase) => {
      setPurchases((prev) => {
        const exists = prev.some((p) => p.id === purchase.id);
        const next = exists
          ? prev.map((p) => (p.id === purchase.id ? purchase : p))
          : [purchase, ...prev];
        localStore.savePurchases(next, empresa.id);
        return next;
      });
      void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});
    };

    if (action.actionType === 'update_product_price') {
      if (!Number.isFinite(numVal) || numVal <= 0) {
        throw new Error('El nuevo precio sugerido debe ser mayor a $0.');
      }
      const nextPrice = Math.round(numVal);
      let target: Product | undefined;
      if (useCloudAuthority && action.targetId) {
        const freshRow = await fetchFreshProductForAiAction(empresa.id, action.targetId);
        if (freshRow) target = mapFreshProductRowForAi(freshRow);
      } else {
        target = products.find((p) => p.id === action.targetId);
      }
      if (!target) throw new Error('Producto objetivo no encontrado en el catálogo.');

      if (useCloudAuthority) {
        const rpcRes = await updateAiProductPriceCloud({
          actionId: action.id,
          empresaId: empresa.id,
          productId: target.id,
          newPrice: nextPrice,
        });
        const syncedProd = rpcRes.product || {...target, precio: nextPrice};
        syncLocalProductState(syncedProd);
        if (rpcRes.alreadyExecuted) {
          return (
            rpcRes.summary ||
            `Precio de ${syncedProd.nombre} ya fue aplicado previamente en Supabase (idempotente).`
          );
        }
        notify(`Precio de ${syncedProd.nombre} actualizado`, 'success');
        return `Precio de ${syncedProd.nombre} actualizado a ${formatCOP(syncedProd.precio)}.`;
      }

      if (Math.round(target.precio) === nextPrice) {
        syncLocalProductState(target);
        return `Precio de ${target.nombre} ya estaba actualizado en ${formatCOP(nextPrice)} (verificado sin duplicar).`;
      }
      const updatedProduct: Product = {...target, precio: nextPrice};
      await handleSaveProduct(updatedProduct);
      return `Precio de ${target.nombre} actualizado a ${formatCOP(nextPrice)}.`;
    }

    if (action.actionType === 'adjust_product_stock') {
      const nextStock = Math.max(0, Math.round(numVal));
      let target: Product | undefined;
      if (useCloudAuthority && action.targetId) {
        const freshRow = await fetchFreshProductForAiAction(empresa.id, action.targetId);
        if (freshRow) target = mapFreshProductRowForAi(freshRow);
      } else {
        target = products.find((p) => p.id === action.targetId);
      }
      if (!target) throw new Error('Producto objetivo no encontrado en inventario.');

      if (useCloudAuthority) {
        const rawBase = action.payload?.baselineStock;
        const baselineStock =
          rawBase !== undefined &&
          rawBase !== null &&
          String(rawBase).trim() !== '' &&
          Number.isFinite(Number(rawBase))
            ? Math.round(Number(rawBase))
            : null;
        const rpcRes = await adjustAiProductStockCloud({
          actionId: action.id,
          empresaId: empresa.id,
          productId: target.id,
          targetStock: nextStock,
          baselineStock,
        });
        const syncedProd =
          rpcRes.product ||
          {
            ...target,
            stock: typeof rpcRes.newStock === 'number' ? rpcRes.newStock : nextStock,
          };
        syncLocalProductState(syncedProd);
        if (rpcRes.alreadyExecuted) {
          return (
            rpcRes.summary ||
            `Ajuste de stock para ${syncedProd.nombre} ya fue aplicado previamente en Supabase (idempotente).`
          );
        }
        notify(`Stock de ${syncedProd.nombre} ajustado`, 'success');
        return rpcRes.concurrentDriftDetected
          ? `Stock de ${syncedProd.nombre} ajustado a ${syncedProd.stock} unidades (preservando ventas concurrentes).`
          : `Stock de ${syncedProd.nombre} ajustado a ${syncedProd.stock} unidades.`;
      }

      if (Math.round(target.stock) === nextStock) {
        syncLocalProductState(target);
        return `Stock de ${target.nombre} ya se encontraba en ${nextStock} unidades (verificado sin duplicar).`;
      }
      const updatedProduct: Product = {...target, stock: nextStock};
      await handleSaveProduct(updatedProduct);
      return `Stock de ${target.nombre} ajustado a ${nextStock} unidades.`;
    }

    if (
      action.actionType === 'confirm_sale_payment' ||
      action.actionType === 'cancel_sale' ||
      action.actionType === 'mark_sale_returned'
    ) {
      let targetSale: Sale | undefined;
      if (useCloudAuthority && action.targetId) {
        const freshRow = await fetchFreshSaleForAiAction(empresa.id, action.targetId);
        if (freshRow) targetSale = mapFreshSaleRowForAi(freshRow);
      } else {
        targetSale = sales.find((s) => s.id === action.targetId);
      }
      if (!targetSale) throw new Error('Orden objetivo no encontrada en Ventas.');

      const nextEstado: Sale['estado'] =
        action.actionType === 'confirm_sale_payment'
          ? 'Pagada'
          : action.actionType === 'cancel_sale'
          ? 'Cancelada'
          : 'Devuelta';

      if (!useCloudAuthority && targetSale.estado === nextEstado) {
        syncLocalSaleState(targetSale);
        return `Orden ${targetSale.orden} ya se encuentra en estado ${nextEstado} (verificado sin re-ejecutar).`;
      }
      if (
        action.actionType === 'confirm_sale_payment' &&
        targetSale.estado !== nextEstado &&
        targetSale.estado !== 'Pendiente'
      ) {
        throw new Error(
          `La orden ${targetSale.orden} está en estado "${targetSale.estado}" y no requiere confirmación de pago.`
        );
      }

      const motivo = noteVal || 'Autorizado desde Centro de IA';
      const willBeReturned = nextEstado === 'Cancelada' || nextEstado === 'Devuelta';

      if (!useCloudAuthority) {
        await handleUpdateSale(
          {
            ...targetSale,
            estado: nextEstado,
            motivoDevolucion: willBeReturned ? motivo : targetSale.motivoDevolucion,
          },
          {
            restock: willBeReturned,
            motivo,
          }
        );
        return `Orden ${targetSale.orden} actualizada a estado ${nextEstado}.`;
      }

      const prevRestocked = Boolean(targetSale.stockReingresado);
      const shouldRestock = willBeReturned;
      const needsRestock = willBeReturned && shouldRestock && !prevRestocked;
      const updatedStocks: {id: string; stock: number}[] = [];
      const stockDeltas: SaleStockDelta[] = [];
      const deltaByLocalProdId = new Map<string, number>();

      if (needsRestock) {
        const rawLineItems: {
          productoId?: string;
          sku?: string;
          nombre?: string;
          qty: number;
        }[] =
          targetSale.items && targetSale.items.length > 0
            ? targetSale.items.map((it) => {
                const raw = it as {
                  productoId?: string;
                  id?: string;
                  sku?: string;
                  nombre?: string;
                  qty: number;
                };
                return {
                  productoId: raw.productoId || raw.id || '',
                  sku: raw.sku,
                  nombre: raw.nombre,
                  qty: Number(raw.qty || 0),
                };
              })
            : [
                {
                  productoId: targetSale.productoId || '',
                  nombre: targetSale.producto
                    ? targetSale.producto.replace(/\s*\(\+\d+\)$/, '').trim()
                    : undefined,
                  qty: Number(targetSale.qty || 0),
                },
              ];

        for (const item of rawLineItems) {
          if (!item.qty || item.qty <= 0) continue;
          const pid = (item.productoId || '').trim();
          const sku = (item.sku || '').trim().toLowerCase();
          const nom = (item.nombre || '').trim().toLowerCase();
          const matched =
            (pid ? products.find((p) => p.id === pid) : undefined) ||
            (sku
              ? products.find((p) => (p.sku || '').trim().toLowerCase() === sku)
              : undefined) ||
            (nom
              ? products.find((p) => (p.nombre || '').trim().toLowerCase() === nom)
              : undefined);
          stockDeltas.push({
            productoId: matched?.id || pid || undefined,
            sku: matched?.sku || item.sku,
            nombre: matched?.nombre || item.nombre,
            delta: item.qty,
          });
          if (matched) {
            deltaByLocalProdId.set(
              matched.id,
              (deltaByLocalProdId.get(matched.id) || 0) + item.qty
            );
          }
        }
        deltaByLocalProdId.forEach((delta, prodId) => {
          const cur = products.find((p) => p.id === prodId);
          if (cur) {
            updatedStocks.push({id: prodId, stock: Math.max(0, cur.stock + delta)});
          }
        });
      }

      const nextSale: Sale = {
        ...targetSale,
        estado: nextEstado,
        stockReingresado: willBeReturned ? needsRestock || prevRestocked : false,
        motivoDevolucion: willBeReturned ? motivo : undefined,
      };

      const res = await changeSaleStatusCloud(
        empresa.id,
        nextSale,
        shouldRestock,
        motivo,
        updatedStocks,
        stockDeltas,
        action.id
      );

      const effectiveEstado = res?.effectiveEstado || nextSale.estado;
      const effectiveSale: Sale = {
        ...nextSale,
        estado: effectiveEstado,
        stockReingresado: res?.stockReingresado ?? nextSale.stockReingresado,
        motivoDevolucion: res?.motivo ?? nextSale.motivoDevolucion,
      };

      const didTransition = res?.transitioned !== false && !res?.alreadyInTargetState;

      if (didTransition && deltaByLocalProdId.size > 0) {
        setProducts((prev) => {
          const nextProds = prev.map((p) => {
            const delta = deltaByLocalProdId.get(p.id);
            return delta ? {...p, stock: Math.max(0, p.stock + delta)} : p;
          });
          localStore.saveProducts(nextProds, empresa.id);
          return nextProds;
        });
      }
      syncLocalSaleState(effectiveSale);

      if (!didTransition) {
        return `Orden ${effectiveSale.orden} ya se encontraba en estado ${effectiveSale.estado} (verificado sin re-ejecutar ni reenviar correo).`;
      }

      if (
        action.actionType === 'confirm_sale_payment' &&
        (res?.previousEstado || targetSale.estado) === 'Pendiente' &&
        effectiveSale.estado === 'Pagada'
      ) {
        const phoneMatch = /Cel:\s*([+\d\s()-]{7,20})/i.exec(effectiveSale.notas || '');
        const salePhoneDigits = phoneMatch ? phoneMatch[1].replace(/\D/g, '') : '';
        const saleNameNorm = (effectiveSale.cliente || '').trim().toLowerCase();
        const isGenericName =
          !saleNameNorm ||
          saleNameNorm === 'mostrador / cliente general' ||
          saleNameNorm === 'comprador tienda online';
        const matchedCustomer =
          customers.find((c) => c.id === effectiveSale.clienteId) ||
          (salePhoneDigits.length >= 7
            ? customers.find((c) => (c.tel || '').replace(/\D/g, '') === salePhoneDigits)
            : undefined) ||
          (!isGenericName
            ? customers.find((c) => (c.nombre || '').trim().toLowerCase() === saleNameNorm)
            : undefined);
        const customerEmail = matchedCustomer?.email?.trim();
        if (customerEmail && customerEmail.includes('@')) {
          appendEmailLog(
            {
              para: customerEmail,
              asunto: `Pago confirmado ${effectiveSale.orden} — ${empresa.nombre}`,
              tipo: 'Recibo',
            },
            {
              textBody: [
                `Hola ${effectiveSale.cliente},`,
                '',
                `Confirmamos la aprobación del pago de tu orden ${effectiveSale.orden} en ${empresa.nombre}.`,
                `Total pagado: ${formatCOP(effectiveSale.total)} (${effectiveSale.pago}).`,
                effectiveSale.transportadora
                  ? `Transportadora: ${effectiveSale.transportadora}${
                      effectiveSale.guia ? ` · Guía: ${effectiveSale.guia}` : ''
                    }`
                  : '',
                '',
                'Pronto recibirás actualizaciones de despacho.',
              ]
                .filter((line) => line !== '')
                .join('\n'),
            }
          );
        }
      }

      notify(`Orden ${effectiveSale.orden} actualizada a ${effectiveSale.estado}`, 'success');
      return `Orden ${effectiveSale.orden} actualizada a estado ${effectiveSale.estado}.`;
    }

    if (action.actionType === 'create_purchase_draft') {
      const detPurchaseId = buildDeterministicAiPurchaseId(action.id, empresa.id);

      if (useCloudAuthority) {
        const existingCloud = await findExistingPurchaseForAiAction(
          empresa.id,
          action.id,
          opKey
        );
        if (existingCloud) {
          const mappedExisting = mapFreshPurchaseRowForAi(existingCloud);
          syncLocalPurchaseState(mappedExisting);
          return `Borrador de compra ${mappedExisting.orden} ya estaba registrado (estado: ${mappedExisting.estado}; idempotente sin sobrescribir).`;
        }
      } else {
        const existingLocal = purchases.find(
          (p) => p.id === detPurchaseId || (p.notas || '').includes(`[ai_op:${opKey}]`)
        );
        if (existingLocal) {
          return `Borrador de compra ${existingLocal.orden} ya estaba registrado (idempotente, sin duplicar).`;
        }
      }

      let targetProd: Product | undefined;
      if (useCloudAuthority && action.targetId) {
        const freshProd = await fetchFreshProductForAiAction(empresa.id, action.targetId);
        if (freshProd) targetProd = mapFreshProductRowForAi(freshProd);
      }
      if (!targetProd) {
        targetProd = products.find((p) => p.id === action.targetId) || products[0];
      }
      if (!targetProd) {
        throw new Error('No hay producto base para crear la orden de compra.');
      }
      const qty = Math.max(1, Math.round(numVal || targetProd.minStock * 2 || 5));
      const baseNotes = (noteVal || 'Reposición sugerida por Inventario Inteligente IA').trim();
      const taggedNotes = baseNotes.includes(`[ai_op:${opKey}]`)
        ? baseNotes
        : `${baseNotes} [ai_op:${opKey}]`;
      const newOrder: Purchase = {
        id: detPurchaseId,
        orden: nextSequentialCode(
          'OC-',
          purchases.map((p) => p.orden),
          201
        ),
        proveedor: targetProd.proveedor || suppliers[0]?.empresa || 'Proveedor General',
        productoId: targetProd.id,
        producto: targetProd.nombre,
        qty,
        costo: Number(targetProd.costo || 0),
        total: Number(targetProd.costo || 0) * qty,
        fecha: todayISO(),
        estado: 'Pendiente',
        notas: taggedNotes,
      };
      if (useCloudAuthority) {
        const rpcRes = await createAiPurchaseDraftCloud({
          actionId: action.id,
          empresaId: empresa.id,
          purchase: newOrder,
        });
        syncLocalPurchaseState(rpcRes.purchase);
        if (rpcRes.alreadyExists) {
          return `Borrador de compra ${rpcRes.purchase.orden} ya estaba registrado (estado: ${rpcRes.purchase.estado}; idempotente sin sobrescribir).`;
        }
        notify(`Orden ${rpcRes.purchase.orden} creada`, 'success');
        return `Borrador de compra ${rpcRes.purchase.orden} creado (${rpcRes.purchase.qty} ud de ${rpcRes.purchase.producto}).`;
      } else {
        await handleCreatePurchase(newOrder);
      }
      return `Borrador de compra ${newOrder.orden} creado (${qty} ud de ${targetProd.nombre}).`;
    }

    if (action.actionType === 'launch_promo_campaign') {
      return `Campaña aprobada lista para difusión manual: ${
        noteVal || action.title
      }`;
    }

    throw new Error('Tipo de operación no soportada.');
  };

  const handleReceivePurchase = async (purchase: Purchase) => {
    if (purchase.estado === 'Recibida') return;
    const prevPurchasesSnapshot = purchases;
    const prevProductsSnapshot = products;
    const targetProd = products.find((p) => p.id === purchase.productoId);
    const newStock = (targetProd?.stock || 0) + purchase.qty;

    const nextPurchases = purchases.map((p) =>
      p.id === purchase.id ? {...p, estado: 'Recibida' as const} : p
    );
    const nextProducts = products.map((p) =>
      p.id === purchase.productoId ? {...p, stock: newStock} : p
    );
    setPurchases(nextPurchases);
    setProducts(nextProducts);
    localStore.savePurchases(nextPurchases, empresa.id);
    localStore.saveProducts(nextProducts, empresa.id);

    if (userProfile) {
      if (isOnline) {
        try {
          await receivePurchaseCloud(empresa.id, purchase.id, purchase.productoId, newStock);
        } catch (err: unknown) {
          if (isCloudBusinessRejection(err)) {
            setPurchases(prevPurchasesSnapshot);
            setProducts(prevProductsSnapshot);
            localStore.savePurchases(prevPurchasesSnapshot, empresa.id);
            localStore.saveProducts(prevProductsSnapshot, empresa.id);
            notify(
              err instanceof Error ? err.message : 'No se pudo recibir la orden en la nube.',
              'error'
            );
            return;
          }
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'receivePurchase',
            purchaseId: purchase.id,
            productId: purchase.productoId,
            newStock,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'receivePurchase',
          purchaseId: purchase.id,
          productId: purchase.productoId,
          newStock,
        });
        setPendingSyncCount(queue.length);
      }
    }
    void invalidateAiEcosystemCache(empresa.id, {syncServer: Boolean(userProfile)});
    notify(`${purchase.orden} recibida · Stock actualizado (+${purchase.qty})`, 'success');
  };

  const handleQuickRestock = (product: Product) => {
    setActiveTab('purchases');
    notify(`Crea orden de compra para reponer ${product.nombre}`, 'info');
  };

  const handleSaveCustomer = async (customer: Customer) => {
    const exists = customers.some((c) => c.id === customer.id);
    const next = exists
      ? customers.map((c) => (c.id === customer.id ? customer : c))
      : [customer, ...customers];
    setCustomers(next);
    localStore.saveCustomers(next, empresa.id);
    if (userProfile) {
      if (isOnline) {
        try {
          await saveCustomerCloud(empresa.id, customer);
        } catch {
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'saveCustomer',
            customer,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'saveCustomer',
          customer,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify(exists ? 'Cliente actualizado' : 'Cliente guardado', 'success');
  };

  const handleSaveSupplier = async (supplier: Supplier) => {
    const exists = suppliers.some((s) => s.id === supplier.id);
    const next = exists
      ? suppliers.map((s) => (s.id === supplier.id ? supplier : s))
      : [supplier, ...suppliers];
    setSuppliers(next);
    localStore.saveSuppliers(next, empresa.id);
    if (userProfile) {
      if (isOnline) {
        try {
          await saveSupplierCloud(empresa.id, supplier);
        } catch {
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'saveSupplier',
            supplier,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'saveSupplier',
          supplier,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify(exists ? 'Proveedor actualizado' : 'Proveedor guardado', 'success');
  };

  const handleDeleteCustomer = async (customerId: string) => {
    const prevSnapshot = customers;
    const next = customers.filter((c) => c.id !== customerId);
    setCustomers(next);
    localStore.saveCustomers(next, empresa.id);
    if (userProfile) {
      if (isOnline && isSupabaseConfigured) {
        try {
          await deleteCustomerCloud(empresa.id, customerId);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err || '');
          if (/rechaz[óo] eliminar|row-level security|permission|rls|not authorized|401|403|jwt|policy/i.test(msg)) {
            setCustomers(prevSnapshot);
            localStore.saveCustomers(prevSnapshot, empresa.id);
            notify(msg || 'No tienes permiso para eliminar este cliente en Supabase.', 'error');
            return;
          }
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'deleteCustomer',
            customerId,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'deleteCustomer',
          customerId,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify('Cliente eliminado', 'info');
  };

  const handleDeleteSupplier = async (supplierId: string) => {
    const prevSnapshot = suppliers;
    const next = suppliers.filter((s) => s.id !== supplierId);
    setSuppliers(next);
    localStore.saveSuppliers(next, empresa.id);
    if (userProfile) {
      if (isOnline && isSupabaseConfigured) {
        try {
          await deleteSupplierCloud(empresa.id, supplierId);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err || '');
          if (/rechaz[óo] eliminar|row-level security|permission|rls|not authorized|401|403|jwt|policy/i.test(msg)) {
            setSuppliers(prevSnapshot);
            localStore.saveSuppliers(prevSnapshot, empresa.id);
            notify(msg || 'No tienes permiso para eliminar este proveedor en Supabase.', 'error');
            return;
          }
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'deleteSupplier',
            supplierId,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'deleteSupplier',
          supplierId,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify('Proveedor eliminado', 'info');
  };

  const handleDeletePurchase = async (purchaseId: string) => {
    const prevSnapshot = purchases;
    const next = purchases.filter((p) => p.id !== purchaseId);
    setPurchases(next);
    localStore.savePurchases(next, empresa.id);
    if (userProfile) {
      if (isOnline && isSupabaseConfigured) {
        try {
          await deletePurchaseCloud(empresa.id, purchaseId);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err || '');
          if (/rechaz[óo] eliminar|row-level security|permission|rls|not authorized|401|403|jwt|policy/i.test(msg)) {
            setPurchases(prevSnapshot);
            localStore.savePurchases(prevSnapshot, empresa.id);
            notify(msg || 'No tienes permiso para eliminar esta compra en Supabase.', 'error');
            return;
          }
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'deletePurchase',
            purchaseId,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'deletePurchase',
          purchaseId,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify('Orden de compra eliminada', 'info');
  };

  const handleDeleteSale = async (saleId: string) => {
    const prevSnapshot = sales;
    const next = sales.filter((s) => s.id !== saleId);
    setSales(next);
    localStore.saveSales(next, empresa.id);
    if (userProfile) {
      if (isOnline && isSupabaseConfigured) {
        try {
          await deleteSaleCloud(empresa.id, saleId);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err || '');
          if (/rechaz[óo] eliminar|row-level security|permission|rls|not authorized|401|403|jwt|policy/i.test(msg)) {
            setSales(prevSnapshot);
            localStore.saveSales(prevSnapshot, empresa.id);
            notify(msg || 'No tienes permiso para eliminar esta venta en Supabase.', 'error');
            return;
          }
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'deleteSale',
            saleId,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'deleteSale',
          saleId,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify('Venta eliminada', 'info');
  };

  const handleClearSalesAndReports = async () => {
    try {
      if (userProfile && isOnline && isSupabaseConfigured) {
        await deleteAllSalesCloud(empresa.id);
      }
      const hadOperatingExpenses = Boolean(
        empresa.shippingConfig?.gastosOperativos && empresa.shippingConfig.gastosOperativos.length > 0
      );
      const clearedEmpresa = localStore.clearSalesAndReportsData(empresa.id);
      if (hadOperatingExpenses) {
        setEmpresa(clearedEmpresa);
        if (userProfile && isOnline && isSupabaseConfigured) {
          await saveEmpresaConfigCloud(clearedEmpresa);
        }
      }
      setSales([]);
      setPendingSyncCount(localStore.getOfflineQueue().length);
      notify(
        'Ventas de prueba eliminadas y reportes reiniciados en $0. Tu catálogo, clientes e inventario se conservan.',
        'success'
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'No se pudieron eliminar las ventas de prueba';
      notify(msg, 'error');
    }
  };

  const handleCreateEmployee = async (payload: {
    nombre: string;
    email: string;
    pass: string;
    rol: 'admin' | 'vendedor' | 'bodega';
  }) => {
    if (userProfile && isOnline && isSupabaseConfigured) {
      if (unlinkedAccount) {
        const msg =
          'Tu cuenta aún no está vinculada en Supabase. Pulsa "Activar cuenta ahora" arriba o ejecuta el SQL de Configuración → Copiar Solo Tablas (20 KB).';
        notify(msg, 'error');
        throw new Error(msg);
      }
      try {
        const uid = await createEmployeeCloud({...payload, empresaId: empresa.id});
        const createdEmp: UserProfile = {
          uid,
          nombre: payload.nombre.trim(),
          email: payload.email.trim().toLowerCase(),
          rol: payload.rol,
          empresaId: empresa.id,
        };
        setEmployees((prev) => {
          const next = [createdEmp, ...prev.filter((e) => e.uid !== uid)];
          localStore.saveEmployees(next, empresa.id);
          return next;
        });
        notify(`Cuenta creada en Supabase para ${createdEmp.nombre}`, 'success');
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Error al crear la cuenta de empleado';
        notify(msg, 'error');
        throw err instanceof Error ? err : new Error(msg);
      }
    }
    const localEmp: UserProfile = {
      uid: genId('USR'),
      nombre: payload.nombre.trim(),
      email: payload.email.trim().toLowerCase(),
      rol: payload.rol,
      empresaId: empresa.id,
    };
    const next = [localEmp, ...employees];
    setEmployees(next);
    localStore.saveEmployees(next, empresa.id);
    notify('Empleado guardado en almacenamiento local', 'info');
  };

  const handleUpdateEmployee = async (payload: {
    uid: string;
    nombre: string;
    email: string;
    rol: UserProfile['rol'];
    pass?: string;
  }) => {
    const cleanName = payload.nombre.trim();
    const cleanEmail = payload.email.trim().toLowerCase();
    if (userProfile && isOnline && isSupabaseConfigured) {
      if (unlinkedAccount) {
        const msg =
          'Tu cuenta aún no está vinculada en Supabase. Pulsa "Activar cuenta ahora" arriba o ejecuta el SQL de Configuración → Copiar Solo Tablas (20 KB).';
        notify(msg, 'error');
        throw new Error(msg);
      }
      try {
        await updateEmployeeCloud({
          uid: payload.uid,
          nombre: cleanName,
          email: cleanEmail,
          rol: payload.rol,
          pass: payload.pass,
        });
        setEmployees((prev) => {
          const next = prev.map((e) =>
            e.uid === payload.uid
              ? {...e, nombre: cleanName, email: cleanEmail, rol: payload.rol}
              : e
          );
          localStore.saveEmployees(next, empresa.id);
          return next;
        });
        if (userProfile.uid === payload.uid) {
          setUserProfile((prev) =>
            prev ? {...prev, nombre: cleanName, email: cleanEmail} : prev
          );
        }
        notify(`Datos actualizados para ${cleanName}`, 'success');
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Error al actualizar el empleado';
        notify(msg, 'error');
        throw err instanceof Error ? err : new Error(msg);
      }
    }
    const next = employees.map((e) =>
      e.uid === payload.uid
        ? {...e, nombre: cleanName, email: cleanEmail, rol: payload.rol}
        : e
    );
    setEmployees(next);
    localStore.saveEmployees(next, empresa.id);
    notify('Empleado actualizado en almacenamiento local', 'info');
  };

  const handleDeleteEmployee = async (uid: string) => {
    if (userProfile && isOnline && isSupabaseConfigured) {
      try {
        await deleteEmployeeCloud(uid);
        setEmployees((prev) => {
          const next = prev.filter((e) => e.uid !== uid);
          localStore.saveEmployees(next, empresa.id);
          return next;
        });
        notify('Cuenta eliminada de Supabase', 'info');
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Error al eliminar la cuenta';
        notify(msg, 'error');
        return;
      }
    }
    const next = employees.filter((e) => e.uid !== uid);
    setEmployees(next);
    localStore.saveEmployees(next, empresa.id);
    notify('Empleado eliminado del almacenamiento local', 'info');
  };

  const handlePurgeDemoData = async () => {
    try {
      if (userProfile && isOnline && isSupabaseConfigured) {
        await purgeDemoDataCloud(empresa.id);
      }
      const cleaned = localStore.purgeDemoLocalData(empresa.id);
      setEmpresa(cleaned.empresa);
      setProducts(cleaned.products);
      setBanners(cleaned.banners);
      setCustomers(cleaned.customers);
      setSuppliers(cleaned.suppliers);
      setPurchases(cleaned.purchases);
      setEmployees(cleaned.employees);
      setSales(cleaned.sales);
      setTickets(cleaned.tickets);
      setReviews(cleaned.reviews);
      setEmails(cleaned.emails);
      setWishlist(cleaned.wishlist);
      try {
        localStorage.setItem(`yabi_cloud_demo_purged_v4_${empresa.id}`, '1');
      } catch {
        // ignore
      }
      notify('Datos de demostración eliminados. Tu catálogo y reportes quedaron limpios.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'No se pudieron limpiar los datos demo';
      notify(msg, 'error');
    }
  };

  const handleWipeCompanyData = async () => {
    try {
      if (userProfile && isOnline && isSupabaseConfigured) {
        await wipeCompanyOperationsCloud(empresa.id);
      }
      localStore.wipeCompanyLocalData(empresa.id);
      if (!isSupabaseConfigured) {
        try {
          localStorage.setItem(`yabi_dev_wiped_${empresa.id}`, '1');
        } catch {
          // ignore
        }
      }
      setProducts([]);
      setBanners([]);
      setCustomers([]);
      setSuppliers([]);
      setPurchases([]);
      setSales([]);
      setTickets([]);
      setReviews([]);
      setEmails([]);
      setWishlist([]);
      notify(`Catálogo, ventas y registros de ${empresa.nombre} reiniciados en cero.`, 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al vaciar los registros';
      notify(msg, 'error');
    }
  };

  const handleRestoreJsonBackup = async (bundle: YabiBackupBundle) => {
    const incomingProducts = bundle.collections.productos;
    const incomingCustomers = bundle.collections.clientes;
    const incomingSuppliers = bundle.collections.proveedores;
    const incomingPurchases = bundle.collections.compras;
    const incomingBanners = bundle.collections.banners;
    const incomingSales = bundle.collections.ventas;
    const incomingTickets = bundle.collections.soporte.map((t) => ({
      ...t,
      empresaId: empresa.id,
    }));
    const incomingReviews = bundle.collections.resenas.map((r) => ({
      ...r,
      empresaId: empresa.id,
    }));

    const nextProducts = mergeRecordsById(products, incomingProducts);
    const nextCustomers = mergeRecordsById(customers, incomingCustomers);
    const nextSuppliers = mergeRecordsById(suppliers, incomingSuppliers);
    const nextPurchases = mergeRecordsById(purchases, incomingPurchases);
    const nextBanners = mergeRecordsById(banners, incomingBanners);
    const nextSales = mergeRecordsById(sales, incomingSales);
    const nextTickets = mergeRecordsById(tickets, incomingTickets);
    const nextReviews = mergeRecordsById(reviews, incomingReviews);

    setProducts(nextProducts);
    setCustomers(nextCustomers);
    setSuppliers(nextSuppliers);
    setPurchases(nextPurchases);
    setBanners(nextBanners);
    setSales(nextSales);
    setTickets(nextTickets);
    setReviews(nextReviews);

    localStore.saveProducts(nextProducts, empresa.id);
    localStore.saveCustomers(nextCustomers, empresa.id);
    localStore.saveSuppliers(nextSuppliers, empresa.id);
    localStore.savePurchases(nextPurchases, empresa.id);
    localStore.saveBanners(nextBanners, empresa.id);
    localStore.saveSales(nextSales, empresa.id);
    localStore.saveTickets(nextTickets, empresa.id);
    localStore.saveReviews(nextReviews, empresa.id);

    const totalIncoming =
      incomingProducts.length +
      incomingCustomers.length +
      incomingSuppliers.length +
      incomingPurchases.length +
      incomingBanners.length +
      incomingSales.length +
      incomingTickets.length +
      incomingReviews.length;

    if (userProfile && isOnline && isSupabaseConfigured) {
      try {
        const res = await restoreCompanyBackupCloud(empresa.id, {
          products: incomingProducts,
          customers: incomingCustomers,
          suppliers: incomingSuppliers,
          purchases: incomingPurchases,
          banners: incomingBanners,
          sales: incomingSales,
          tickets: incomingTickets,
          reviews: incomingReviews,
        });
        notify(
          `Respaldo restaurado en ${empresa.nombre}: ${res.restoredCount} registros sincronizados en Supabase${
            res.failedCount > 0 ? ` (${res.failedCount} omitidos)` : ''
          }.`,
          res.failedCount > 0 ? 'info' : 'success'
        );
        return;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Error al subir respaldo a la nube';
        notify(`${msg}. Datos restaurados en el almacenamiento local.`, 'info');
        return;
      }
    }

    notify(
      `Respaldo restaurado localmente en ${empresa.nombre} (${totalIncoming} registros fusionados).`,
      'success'
    );
  };

  const handleSwitchEmpresa = (targetId: string) => {
    if (!targetId || targetId === activeEmpresaId) {
      setEmpresaMenuOpen(false);
      return;
    }
    if (userProfile && userProfile.rol !== 'superadmin' && targetId !== userProfile.empresaId) {
      notify('Tu cuenta solo tiene acceso a su sede asignada', 'error');
      return;
    }
    const target = empresas.find((e) => e.id === targetId);
    if (target && target.activa === false) {
      notify(`La empresa ${target.nombre} está suspendida. Reactívala para operar.`, 'error');
      return;
    }
    localStore.saveActiveEmpresaId(targetId);
    setOrderNotifications([]);
    setNotifMenuOpen(false);
    setReceiptSale(null);
    setPublicStoreUnavailable(false);
    seenSalesScopeRef.current = null;
    seenSaleIdsRef.current.clear();
    setActiveEmpresaId(targetId);
    if (target) setEmpresa(target);
    setEmpresaMenuOpen(false);
    notify(`Operando en ${target?.nombre || targetId}`, 'success');
  };

  const handleOpenExclusiveStore = (targetEmpresaId?: string) => {
    const targetId = (targetEmpresaId || empresa.id || 'EMP001').trim().toUpperCase();
    const targetObj = empresas.find((e) => e.id === targetId);
    if (targetObj) setEmpresa(targetObj);
    localStore.saveActiveEmpresaId(targetId);
    setActiveEmpresaId(targetId);
    setUrlIntent({
      isStorefront: true,
      isAdminPanel: false,
      empresaParam: targetId,
      productParam: null,
      categoryParam: null,
    });
    setPublicStoreMode(true);
    setActiveTab('storefront');
    if (typeof window !== 'undefined') {
      const nextUrl = `/?vista=tienda&empresa=${encodeURIComponent(targetId)}`;
      window.history.pushState({}, '', nextUrl);
    }
  };

  const handleSaveEmpresa = async (
    updated: EmpresaConfig,
    options?: {isNew?: boolean; cloneFromCurrent?: boolean}
  ) => {
    if (options?.isNew) {
      if (empresas.some((e) => e.id === updated.id)) {
        notify(`Ya existe una empresa con el código ${updated.id}`, 'error');
        return;
      }
      localStore.seedEmpresaCollections(
        updated,
        options.cloneFromCurrent ? {products, customers, banners} : undefined
      );
      if (!userProfile) {
        setEmpresas(localStore.getEmpresas());
      } else {
        setEmpresas((prev) => [...prev, updated]);
        if (isOnline) {
          try {
            await saveEmpresaConfigCloud(updated);
            if (options.cloneFromCurrent) {
              await cloneEmpresaStarterCloud(updated.id, {products, customers, banners});
            }
          } catch {
            const queue = localStore.enqueueOfflineOp({
              id: genId('OP'),
              empresaId: updated.id,
              type: 'saveEmpresa',
              empresa: updated,
            });
            setPendingSyncCount(queue.length);
          }
        } else {
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: updated.id,
            type: 'saveEmpresa',
            empresa: updated,
          });
          setPendingSyncCount(queue.length);
        }
      }
      localStore.saveActiveEmpresaId(updated.id);
      setActiveEmpresaId(updated.id);
      setEmpresa(updated);
      notify(`Empresa ${updated.nombre} (${updated.id}) creada y activada`, 'success');
      return;
    }

    const normalizedInput = withPersistedLogo(updated);
    const safeUpdated: EmpresaConfig =
      !options?.isNew &&
      userProfile &&
      userProfile.rol !== 'superadmin' &&
      normalizedInput.id === empresa.id
        ? {
            ...normalizedInput,
            plan: empresa.plan,
            activa: empresa.activa,
            suscripcionEstado: empresa.suscripcionEstado,
            pruebaFin: empresa.pruebaFin,
            pagadoHasta: empresa.pagadoHasta,
          }
        : normalizedInput;

    const nextList = localStore.upsertEmpresa(safeUpdated);
    setEmpresas((prev) => {
      if (prev.length === 0) return nextList;
      return prev.some((e) => e.id === safeUpdated.id)
        ? prev.map((e) => (e.id === safeUpdated.id ? safeUpdated : e))
        : [...prev, safeUpdated];
    });
    if (safeUpdated.id === empresa.id) {
      setEmpresa(safeUpdated);
    }
    void invalidateAiEcosystemCache(safeUpdated.id, {syncServer: Boolean(userProfile)});
    if (userProfile) {
      if (isOnline) {
        try {
          await saveEmpresaConfigCloud(safeUpdated);
        } catch {
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: safeUpdated.id,
            type: 'saveEmpresa',
            empresa: safeUpdated,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: safeUpdated.id,
          type: 'saveEmpresa',
          empresa: safeUpdated,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify('Configuración de empresa guardada', 'success');
  };

  const handleChangePlan = async (plan: NonNullable<EmpresaConfig['plan']>) => {
    if (isSupabaseConfigured && userProfile && userProfile.rol !== 'superadmin') {
      notify(
        'Para cambiar o renovar tu plan, reporta el pago al propietario de YA’BI Store.',
        'info'
      );
      return;
    }
    const updated = {...empresa, plan};
    await handleSaveEmpresa(updated);
    notify(`Plan actualizado a ${plan}`, 'success');
  };

  const handleClaimOwner = async () => {
    if (!userProfile) return;
    try {
      await yabiAuth.claimOwnerAccount({
        nombreTienda: empresa.nombre || "DIGITAL YA'BI",
        nombreDueno: userProfile.nombre || 'Propietario',
        nit: empresa.nit,
        direccion: empresa.direccion,
        ciudad: empresa.ciudad,
        telefono: empresa.telefono,
        iva: empresa.iva,
      });
      const ctx = await loadUserContext(userProfile.uid);
      if (ctx.profile) {
        setUserProfile(ctx.profile);
        setUnlinkedAccount(false);
        setEmpresa(ctx.empresa);
        setActiveEmpresaId(ctx.empresa.id);
        notify('DIGITAL YA’BI activada como Propietario con Plan Oro ($0)', 'success');
      } else if (ctx.setupWarning) {
        notify(ctx.setupWarning, 'error');
      }
    } catch (err: unknown) {
      const msg = (err as {message?: string})?.message || '';
      notify(
        msg.includes('registrar_dueno_yabi')
          ? 'Primero ejecuta en Supabase → SQL Editor el script de Configuración → Copiar Solo Tablas (20 KB).'
          : msg || 'No se pudo activar la cuenta de propietario todavía.',
        'error'
      );
    }
  };

  const handleSaveBanner = async (banner: StoreBanner) => {
    const exists = banners.some((b) => b.id === banner.id);
    const next = exists
      ? banners.map((b) => (b.id === banner.id ? banner : b))
      : [banner, ...banners];
    setBanners(next);
    localStore.saveBanners(next, empresa.id);
    if (userProfile) {
      if (isOnline) {
        try {
          await saveBannerCloud(empresa.id, banner);
        } catch {
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'saveBanner',
            banner,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'saveBanner',
          banner,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify(exists ? 'Banner actualizado' : 'Banner publicado en tienda', 'success');
  };

  const handleDeleteBanner = async (bannerId: string) => {
    const prevSnapshot = banners;
    const next = banners.filter((b) => b.id !== bannerId);
    setBanners(next);
    localStore.saveBanners(next, empresa.id);
    if (userProfile) {
      if (isOnline && isSupabaseConfigured) {
        try {
          await deleteBannerCloud(empresa.id, bannerId);
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err || '');
          if (/rechaz[óo] eliminar|row-level security|permission|rls|not authorized|401|403|jwt|policy/i.test(msg)) {
            setBanners(prevSnapshot);
            localStore.saveBanners(prevSnapshot, empresa.id);
            notify(msg || 'No tienes permiso para eliminar este banner en Supabase.', 'error');
            return;
          }
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'deleteBanner',
            bannerId,
          });
          setPendingSyncCount(queue.length);
        }
      } else {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'deleteBanner',
          bannerId,
        });
        setPendingSyncCount(queue.length);
      }
    }
    notify('Banner eliminado', 'info');
  };

  const handleCreateTicket = async (ticket: SupportTicket) => {
    const next = [ticket, ...tickets];
    setTickets(next);
    localStore.saveTickets(next, empresa.id);
    if (isSupabaseConfigured && isOnline) {
      try {
        await saveTicketCloud(ticket);
      } catch {
        if (userProfile) {
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'saveTicket',
            ticket,
          });
          setPendingSyncCount(queue.length);
        }
      }
    } else if (userProfile) {
      const queue = localStore.enqueueOfflineOp({
        id: genId('OP'),
        empresaId: empresa.id,
        type: 'saveTicket',
        ticket,
      });
      setPendingSyncCount(queue.length);
    }
    appendEmailLog(
      {
        para: 'soporteyabi@gmail.com',
        asunto: `Ticket ${ticket.id}: ${ticket.asunto}`,
        tipo: 'Soporte',
      },
      {
        textBody: [
          `Nuevo ticket de soporte ${ticket.id}`,
          `Empresa: ${empresa.nombre} (${empresa.id})`,
          `Prioridad: ${ticket.prioridad}`,
          `Creado por: ${ticket.creadoPor || userProfile?.nombre || 'Equipo'}`,
          `Fecha: ${ticket.fecha}`,
          '',
          ticket.mensaje,
        ].join('\n'),
      }
    );
    notify(`Mensaje ${ticket.id} enviado a ${empresa.nombre}`, 'success');
  };

  const handleSubmitPublicReview = async (payload: {
    productoId?: string;
    productoNombre?: string;
    clienteNombre: string;
    calificacion: 1 | 2 | 3 | 4 | 5;
    comentario: string;
  }) => {
    const newReview: StoreReview = {
      id: genId('REV'),
      empresaId: empresa.id,
      productoId: payload.productoId,
      productoNombre: payload.productoNombre,
      clienteNombre: payload.clienteNombre,
      calificacion: payload.calificacion,
      comentario: payload.comentario,
      estado: 'Pendiente',
      fecha: todayISO(),
    };
    const next = [newReview, ...reviews];
    setReviews(next);
    localStore.saveReviews(next, empresa.id);
    if (isSupabaseConfigured && isOnline) {
      try {
        await submitPublicReviewCloud(newReview);
        notify('¡Gracias! Tu reseña quedó pendiente de aprobación.', 'success');
        return;
      } catch {
        if (userProfile) {
          const queue = localStore.enqueueOfflineOp({
            id: genId('OP'),
            empresaId: empresa.id,
            type: 'saveReview',
            review: newReview,
          });
          setPendingSyncCount(queue.length);
        }
        notify('Reseña guardada localmente (pendiente de aprobación).', 'info');
        return;
      }
    }
    if (userProfile) {
      const queue = localStore.enqueueOfflineOp({
        id: genId('OP'),
        empresaId: empresa.id,
        type: 'saveReview',
        review: newReview,
      });
      setPendingSyncCount(queue.length);
    }
    notify('¡Gracias! Tu reseña quedó guardada para revisión.', 'success');
  };

  const handleSaveReview = async (review: StoreReview) => {
    const next = reviews.some((r) => r.id === review.id)
      ? reviews.map((r) => (r.id === review.id ? review : r))
      : [review, ...reviews];
    setReviews(next);
    localStore.saveReviews(next, empresa.id);
    if (userProfile && isSupabaseConfigured && isOnline) {
      try {
        await saveReviewCloud(review);
      } catch {
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'saveReview',
          review,
        });
        setPendingSyncCount(queue.length);
      }
    } else if (userProfile) {
      const queue = localStore.enqueueOfflineOp({
        id: genId('OP'),
        empresaId: empresa.id,
        type: 'saveReview',
        review,
      });
      setPendingSyncCount(queue.length);
    }
    const label =
      review.estado === 'Aprobada'
        ? 'Reseña aprobada y publicada en tu tienda web'
        : review.estado === 'Oculta'
        ? 'Reseña ocultada del sitio público'
        : 'Reseña actualizada';
    notify(label, 'success');
  };

  const handleDeleteReview = async (reviewId: string) => {
    const prevSnapshot = reviews;
    const next = reviews.filter((r) => r.id !== reviewId);
    setReviews(next);
    localStore.saveReviews(next, empresa.id);
    if (userProfile && isSupabaseConfigured && isOnline) {
      try {
        await deleteReviewCloud(empresa.id, reviewId);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err || '');
        if (/rechaz[óo] eliminar|row-level security|permission|rls|not authorized|401|403|jwt|policy/i.test(msg)) {
          setReviews(prevSnapshot);
          localStore.saveReviews(prevSnapshot, empresa.id);
          notify(msg || 'No tienes permiso para eliminar esta reseña en Supabase.', 'error');
          return;
        }
        const queue = localStore.enqueueOfflineOp({
          id: genId('OP'),
          empresaId: empresa.id,
          type: 'deleteReview',
          reviewId,
        });
        setPendingSyncCount(queue.length);
      }
    } else if (userProfile) {
      const queue = localStore.enqueueOfflineOp({
        id: genId('OP'),
        empresaId: empresa.id,
        type: 'deleteReview',
        reviewId,
      });
      setPendingSyncCount(queue.length);
    }
    notify('Reseña eliminada', 'info');
  };

  const handleToggleWishlist = (productId: string) => {
    const next = wishlist.includes(productId)
      ? wishlist.filter((id) => id !== productId)
      : [...wishlist, productId];
    setWishlist(next);
    localStore.saveWishlist(next, empresa.id);
  };

  const handleExportActiveCSV = () => {
    const dateTag = todayISO();
    if (activeTab === 'inventory') {
      downloadCSV(
        `yabi-inventario-${dateTag}.csv`,
        ['SKU', 'Nombre', 'Categoría', 'Precio', 'Costo', 'Stock', 'Mínimo', 'Estado'],
        products.map((p) => [p.sku, p.nombre, p.cat, p.precio, p.costo, p.stock, p.minStock, p.estado])
      );
      notify('Inventario exportado en CSV', 'success');
      return;
    }
    if (activeTab === 'customers') {
      downloadCSV(
        `yabi-clientes-${dateTag}.csv`,
        ['Nombre', 'Correo', 'Teléfono', 'Ciudad', 'Dirección'],
        customers.map((c) => [c.nombre, c.email, c.tel, c.ciudad, c.dir])
      );
      notify('Clientes exportados en CSV', 'success');
      return;
    }
    if (activeTab === 'suppliers') {
      downloadCSV(
        `yabi-proveedores-${dateTag}.csv`,
        ['Empresa', 'NIT', 'Contacto', 'Teléfono', 'Dirección', 'Categoría', 'Saldo'],
        suppliers.map((s) => [s.empresa, s.nit, s.contacto, s.tel, s.dir || '', s.cat, s.saldo])
      );
      notify('Proveedores exportados en CSV', 'success');
      return;
    }
    if (activeTab === 'purchases') {
      downloadCSV(
        `yabi-compras-${dateTag}.csv`,
        ['Orden', 'Proveedor', 'Producto', 'Cantidad', 'Costo', 'Total', 'Fecha', 'Estado'],
        purchases.map((c) => [c.orden, c.proveedor, c.producto, c.qty, c.costo, c.total, c.fecha, c.estado])
      );
      notify('Órdenes de compra exportadas en CSV', 'success');
      return;
    }
    downloadCSV(
      `yabi-ventas-${dateTag}.csv`,
      ['Orden', 'Fecha', 'Cliente', 'Producto', 'Cantidad', 'Total', 'Pago', 'Estado', 'Guía'],
      sales.map((s) => [
        s.orden,
        s.fecha,
        s.cliente,
        s.producto,
        s.qty,
        s.total,
        s.pago,
        s.estado,
        s.guia || '',
      ])
    );
    notify('Ventas exportadas en CSV', 'success');
  };

  const getSidebarCount = (id: AppTab): number | null => {
    if (id === 'empresas') return empresas.length > 1 ? empresas.length : null;
    if (id === 'customers') return customers.length;
    if (id === 'inventory') return products.length;
    if (id === 'suppliers') return suppliers.length;
    if (id === 'banners') return banners.length > 0 ? banners.length : null;
    if (id === 'reviews') {
      const pending = reviews.filter((r) => r.estado === 'Pendiente').length;
      return pending > 0 ? pending : null;
    }
    if (id === 'sales') return sales.length;
    if (id === 'purchases') return purchases.length;
    return null;
  };

  const canSwitchEmpresas =
    (!isSupabaseConfigured && !userProfile) || userProfile?.rol === 'superadmin';

  const activeTitle =
    activeTab === 'storefront'
      ? 'Tienda Online'
      : SIDEBAR_ITEMS.find((item) => item.id === activeTab)?.label || 'Dashboard';

  const mobilePrimaryTabs: AppTab[] = ['dashboard', 'pos', 'inventory', 'sales'];

  const pendingOnlineOrders = useMemo(
    () => sales.filter((s) => s.origen === 'Tienda Online' && s.estado === 'Pendiente'),
    [sales]
  );

  const platformOwnerEmpresa = useMemo(() => {
    const fromList = empresas.find((e) => e.id === 'EMP001');
    if (fromList) return fromList;
    if (empresa.id === 'EMP001') return empresa;
    return platformOwnerRemote || localStore.getEmpresa('EMP001');
  }, [empresas, empresa, platformOwnerRemote]);

  const isOwnerOperator =
    (!isSupabaseConfigured && !userProfile) || userProfile?.rol === 'superadmin';
  const isAdminOperator = isOwnerOperator || userProfile?.rol === 'admin';
  const activeSubEval = useMemo(
    () =>
      evaluateSubscriptionStatus(empresa, {
        isOwnerEmpresa: isOwnerOperator || empresa.id === 'EMP001',
      }),
    [empresa, isOwnerOperator]
  );
  const isSubscriberWorkspaceLocked = Boolean(
    userProfile &&
      userProfile.rol !== 'superadmin' &&
      empresa.id !== 'EMP001' &&
      activeSubEval.isBlocked
  );
  const isPublicStorePaused = Boolean(
    activeTab === 'storefront' &&
      empresa.id !== 'EMP001' &&
      (publicStoreUnavailable ||
        evaluateSubscriptionStatus(empresa, {isOwnerEmpresa: false}).isBlocked)
  );
  const trialDueEmpresas = useMemo(() => {
    if (userProfile?.rol !== 'superadmin') return [];
    return empresas.filter((e) => {
      if (e.id === 'EMP001') return false;
      const ev = evaluateSubscriptionStatus(e);
      return ev.isBlocked || (ev.status === 'trial' && (ev.daysLeft ?? 7) <= 3);
    });
  }, [empresas, userProfile?.rol]);

  const unreadNotificationsCount = useMemo(() => {
    const ids = new Set<string>();
    for (const n of orderNotifications) {
      if (!n.read) ids.add(n.saleId);
    }
    for (const p of pendingOnlineOrders) {
      ids.add(p.id);
    }
    return ids.size + trialDueEmpresas.length;
  }, [orderNotifications, pendingOnlineOrders, trialDueEmpresas.length]);

  const isPublicCustomerView = publicStoreMode && !userProfile && activeTab === 'storefront';

  const adminAiContext = useMemo<AdminAiContext | undefined>(() => {
    if (isPublicCustomerView) return undefined;
    const monthKey = todayISO().slice(0, 7);
    const validMonthSales = sales.filter(
      (s) =>
        s.estado !== 'Cancelada' &&
        s.estado !== 'Devuelta' &&
        (s.fecha || '').startsWith(monthKey)
    );
    const periodRevenueCOP = validMonthSales.reduce((acc, s) => acc + Number(s.total || 0), 0);
    const posRevenueCOP = validMonthSales
      .filter((s) => (s.origen || 'POS') === 'POS')
      .reduce((acc, s) => acc + Number(s.total || 0), 0);
    const webRevenueCOP = validMonthSales
      .filter((s) => (s.origen || 'POS') === 'Tienda Online')
      .reduce((acc, s) => acc + Number(s.total || 0), 0);

    const monthPurchases = purchases.filter((p) => (p.fecha || '').startsWith(monthKey));
    const purchasesTotalCOP = monthPurchases.reduce((acc, p) => acc + Number(p.total || 0), 0);

    const shippingCfg = resolveShippingConfig(empresa);
    const operatingExpensesCOP = (shippingCfg.gastosOperativos || [])
      .filter((g) => (g.fecha || '').startsWith(monthKey))
      .reduce((acc, g) => acc + Number(g.monto || 0), 0);

    const netFlowCOP = periodRevenueCOP - (purchasesTotalCOP + operatingExpensesCOP);
    const netMarginPct =
      periodRevenueCOP > 0
        ? (netFlowCOP / periodRevenueCOP) * 100
        : purchasesTotalCOP + operatingExpensesCOP > 0
        ? -100
        : 0;

    const clientMap = new Map<string, {nombre: string; orders: number; totalCOP: number}>();
    for (const s of validMonthSales) {
      const rawName = (s.cliente || 'Cliente Mostrador').trim();
      const matched = s.clienteId
        ? customers.find((c) => c.id === s.clienteId)
        : customers.find((c) => c.nombre.trim().toLowerCase() === rawName.toLowerCase());
      const key = matched ? `cid:${matched.id}` : `name:${rawName.toLowerCase()}`;
      const cur = clientMap.get(key) || {
        nombre: matched ? matched.nombre : rawName,
        orders: 0,
        totalCOP: 0,
      };
      cur.orders += 1;
      cur.totalCOP += Number(s.total || 0);
      clientMap.set(key, cur);
    }
    const sortedClients = Array.from(clientMap.values()).sort(
      (a, b) => b.orders - a.orders || b.totalCOP - a.totalCOP
    );
    const topClientRaw = sortedClients[0] || null;
    const topClient = topClientRaw
      ? {
          ...topClientRaw,
          sharePct:
            periodRevenueCOP > 0 ? (topClientRaw.totalCOP / periodRevenueCOP) * 100 : 0,
        }
      : null;

    const highestSaleRaw =
      [...validMonthSales].sort((a, b) => Number(b.total || 0) - Number(a.total || 0))[0] || null;
    const highestSale = highestSaleRaw
      ? {
          orden: highestSaleRaw.orden,
          cliente: highestSaleRaw.cliente,
          producto: highestSaleRaw.producto,
          totalCOP: Number(highestSaleRaw.total || 0),
        }
      : null;

    const activeProducts = products.filter(
      (p) => (p.estado || 'Activo').trim().toLowerCase() !== 'inactivo'
    );
    const lowStockProducts = activeProducts
      .filter((p) => p.stock <= p.minStock)
      .slice(0, 15)
      .map((p) => ({
        nombre: p.nombre,
        sku: p.sku,
        stock: p.stock,
        minStock: p.minStock,
      }));

    return {
      empresaId: empresa.id,
      empresaNombre: empresa.nombre,
      ciudad: empresa.ciudad,
      plan: empresa.plan || 'Pro',
      periodLabel: monthKey,
      totalSalesCount: validMonthSales.length,
      pendingOrdersCount: pendingOnlineOrders.length,
      periodRevenueCOP,
      posRevenueCOP,
      webRevenueCOP,
      purchasesTotalCOP,
      operatingExpensesCOP,
      netFlowCOP,
      netMarginPct,
      lowStockProducts,
      topProducts: activeProducts.slice(0, 12).map((p) => ({
        nombre: p.nombre,
        precio: p.precio,
        stock: p.stock,
      })),
      topClient,
      highestSale,
    };
  }, [isPublicCustomerView, empresa, sales, purchases, products, customers, pendingOnlineOrders.length]);

  const isStorefrontActive = activeTab === 'storefront';
  const isPosActive = activeTab === 'pos';
  const isAzulTheme = storeTheme === 'azul';

  return (
    <div
      data-store-theme={storeTheme}
      className="min-h-screen flex relative overflow-x-clip yabi-store-canvas text-[#073568] transition-colors duration-200"
    >
      {/* Subtle decorative concentric orbital rings matching YA'BI Store Admin canvas */}
      {!isStorefrontActive && !isPosActive && (
        <svg
          aria-hidden="true"
          className={`pointer-events-none fixed top-0 right-0 w-[440px] h-[440px] z-0 ${
            isAzulTheme ? 'text-[#1266C5]/10' : 'text-slate-400/15'
          }`}
          viewBox="0 0 400 400"
          fill="none"
        >
          <circle cx="380" cy="40" r="110" stroke="currentColor" strokeWidth="1" />
          <circle cx="380" cy="40" r="175" stroke="currentColor" strokeWidth="1" strokeOpacity="0.7" />
          <circle cx="380" cy="40" r="245" stroke="currentColor" strokeWidth="1" strokeOpacity="0.45" />
          <circle cx="206" cy="214" r="3" fill="currentColor" fillOpacity="0.8" />
        </svg>
      )}
      {/* Desktop Left Sidebar (240px) */}
      {!isPublicCustomerView && (
      <aside
        className={`hidden lg:flex lg:flex-col lg:w-60 lg:fixed lg:inset-y-0 lg:left-0 z-30 border-r backdrop-blur-md ${
          isAzulTheme
            ? 'border-[#BCE3FA] bg-white/75'
            : 'border-[#DCE5F0] bg-white/90'
        }`}
      >
        {/* Brand Header & Multi-Empresa Switcher */}
        <div ref={empresaMenuRef} className={`px-4 py-3.5 border-b relative ${isAzulTheme ? 'border-[#BCE3FA]/80' : 'border-[#DCE5F0]'}`}>
          <div className={`rounded-xl border px-3 py-2.5 shadow-sm bg-white ${isAzulTheme ? 'border-[#BCE3FA]' : 'border-[#DCE5F0]'}`}>
            <img
              src="/assets/aistudio/image_090fd411.png"
              alt="YA'BI Store"
              className="w-full h-auto rounded-lg object-contain block brightness-[1.03] contrast-[1.02]"
            />
          </div>
          <p className="mt-1.5 px-1 text-[10px] font-bold uppercase tracking-wider text-[#1266C5] truncate">
            Software POS · Gestión
          </p>

          <button
            type="button"
            onClick={() => setEmpresaMenuOpen((o) => !o)}
            className="mt-2.5 w-full p-2.5 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#0B1525]/60 hover:border-[#00C8FF] text-left transition-colors"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {resolveEmpresaLogo(empresa) && (
                  <img
                    src={resolveEmpresaLogo(empresa)!}
                    alt={`Logo ${empresa.nombre}`}
                    className="w-8 h-8 rounded-full object-cover scale-[1.06] border border-[#BCE3FA] bg-white shrink-0 shadow-xs"
                  />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-white truncate">
                    {empresa.nombre}
                  </p>
                  <div className="mt-0.5 flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-semibold text-sky-600 dark:text-[#00C8FF]">
                      {empresa.id}
                    </span>
                    <span className="px-1.5 py-0.5 rounded border border-purple-500/50 bg-purple-500/10 text-[9px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-300">
                      {(empresa.plan || 'Pro').toUpperCase()}
                    </span>
                  </div>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                  empresaMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </div>
            <p className="mt-1 text-[10px] text-slate-400 truncate">
              {dataSource === 'cloud' ? 'Supabase Live' : 'Caché Offline / Local'}
              {pendingSyncCount > 0 ? ` · ${pendingSyncCount} pend.` : ''}
              {canSwitchEmpresas && empresas.length > 1 ? ` · ${empresas.length} empresas` : ''}
            </p>
          </button>

          {empresaMenuOpen && (
            <div className="absolute left-3 right-3 top-full mt-1.5 z-50 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] shadow-xl p-2 space-y-1">
              <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                Cambiar empresa
              </p>
              <div className="max-h-48 overflow-y-auto space-y-1">
                {(empresas.length > 0 ? empresas : [empresa]).map((empItem) => {
                  const isCurrent = empItem.id === empresa.id;
                  const disabled = empItem.activa === false || (!canSwitchEmpresas && !isCurrent);
                  return (
                    <button
                      key={empItem.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleSwitchEmpresa(empItem.id)}
                      className={`w-full px-2.5 py-2 rounded-xl text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                        isCurrent
                          ? 'bg-sky-500/15 dark:bg-[#00C8FF]/15 text-sky-700 dark:text-[#00C8FF] font-semibold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#070E1A] disabled:opacity-45'
                      }`}
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-mono text-[10px] mr-1.5">{empItem.id}</span>
                        {empItem.nombre}
                      </span>
                      {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setEmpresaMenuOpen(false);
                  setActiveTab('empresas');
                }}
                className="w-full mt-1 px-2.5 py-2 rounded-xl border-t border-slate-100 dark:border-[#0D1E35] text-xs font-semibold text-sky-600 dark:text-[#00C8FF] hover:bg-slate-50 dark:hover:bg-[#070E1A] flex items-center gap-2"
              >
                <Building2 className="w-3.5 h-3.5" />
                Gestionar Multi-Empresas
              </button>
            </div>
          )}
        </div>

        {/* Grouped Collapsible Navigation */}
        <nav className="flex-1 px-3 py-3 space-y-2 overflow-y-auto" aria-label="Navegación principal">
          {SIDEBAR_GROUPS.map((group) => {
            const items = SIDEBAR_ITEMS.filter((item) => item.group === group);
            const isGroupOpen = openSidebarGroup === group;
            const activeItemInGroup = items.find((item) => item.id === activeTab);
            return (
              <div
                key={group}
                className="rounded-xl border border-slate-200/70 dark:border-[#0D1E35] bg-slate-50/50 dark:bg-[#0B1525]/35 overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isGroupOpen}
                  onClick={() =>
                    setOpenSidebarGroup((prev) => (prev === group ? null : group))
                  }
                  className={`w-full min-h-[42px] px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    activeItemInGroup || isGroupOpen
                      ? 'bg-sky-500/10 dark:bg-[#00C8FF]/10 text-sky-700 dark:text-[#00C8FF]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-[#0B1525]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-widest">
                      {group}
                    </p>
                    {activeItemInGroup && !isGroupOpen && (
                      <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {activeItemInGroup.label}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono tabular-nums text-slate-400 dark:text-slate-500">
                      {items.length}
                    </span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        isGroupOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {isGroupOpen && (
                  <div className="p-1.5 space-y-1 border-t border-slate-200/70 dark:border-[#0D1E35] bg-white/75 dark:bg-[#070E1A]/55">
                    {items.map((item) => {
                      const Icon = item.icon;
                      const active = activeTab === item.id;
                      const count = getSidebarCount(item.id);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleEnterModule(item.id)}
                          className={`w-full min-h-[36px] px-2.5 rounded-lg text-[13px] font-medium flex items-center justify-between gap-2 transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-sky-500/15 dark:bg-[#00C8FF]/15 text-sky-700 dark:text-[#00C8FF] border border-sky-500/30 dark:border-[#00C8FF]/30'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#0B1525] border border-transparent'
                          }`}
                        >
                          <span className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {count !== null && (
                            <span
                              className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-mono font-bold flex items-center justify-center ${
                                active
                                  ? 'bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14]'
                                  : 'bg-sky-500/15 dark:bg-[#00C8FF]/15 text-sky-700 dark:text-[#00C8FF]'
                              }`}
                            >
                              {count}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Bottom Storefront Link */}
        <div className="p-3 border-t border-slate-200 dark:border-[#0D1E35] space-y-2">
          <button
            type="button"
            onClick={() => setActiveTab('storefront')}
            className={`w-full min-h-[40px] px-3 rounded-xl text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
              activeTab === 'storefront'
                ? 'bg-sky-500/15 dark:bg-[#00C8FF]/15 text-sky-700 dark:text-[#00C8FF]'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#0B1525]'
            }`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver a la tienda</span>
          </button>

          {userProfile ? (
            <div className="p-2.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#0B1525]/60 space-y-2">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-slate-800 dark:text-white truncate">
                    {userProfile.nombre}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {userProfile.email || userProfile.rol}
                  </p>
                </div>
                <button
                  type="button"
                  title="Cerrar sesión"
                  aria-label="Cerrar sesión"
                  onClick={handleLogout}
                  className="min-h-[30px] min-w-[30px] rounded-lg border border-slate-200 dark:border-[#0D1E35] flex items-center justify-center text-slate-500 hover:text-rose-500 hover:border-rose-500/40 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="w-full min-h-[32px] px-2.5 rounded-lg border border-slate-200 dark:border-[#0D1E35] text-[11px] font-medium text-sky-600 dark:text-[#00C8FF] hover:bg-slate-100 dark:hover:bg-[#070E1A] flex items-center justify-center gap-1.5"
              >
                <LogIn className="w-3 h-3" />
                Cambiar cuenta / Registrar
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="w-full min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#0B1525] flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 text-[#00C8FF]" />
              Iniciar sesión
            </button>
          )}
        </div>
      </aside>
      )}

      {/* Main Content Shell */}
      <div className={`flex-1 ${isPublicCustomerView ? '' : 'lg:ml-60'} flex flex-col min-w-0 relative z-10`}>
        {/* Admin / Authenticated Top Bar (Storefront uses its own unified commercial header when in public view) */}
        {!isPublicCustomerView && (
        <header
          className={`sticky top-0 z-30 h-14 px-4 sm:px-6 border-b backdrop-blur-md flex items-center justify-between gap-3 ${
            isPosActive
              ? isAzulTheme
                ? 'border-b-2 border-[#1266C5] bg-white/88 text-[#073568] shadow-[0_6px_18px_-12px_rgba(7,53,104,0.28)]'
                : 'border-[#DCE5F0] bg-white/95 text-[#073568]'
              : isAzulTheme
              ? 'border-[#BCE3FA] bg-white/80 text-[#073568]'
              : 'border-[#DCE5F0] bg-white/95 text-[#073568]'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {!isPublicCustomerView && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Abrir menú de módulos"
                className="lg:hidden min-h-[36px] min-w-[36px] shrink-0 rounded-lg border border-slate-200/80 bg-white/85 flex items-center justify-center text-[#073568]"
              >
                <Menu className="w-4 h-4" />
              </button>
            )}
            <div className={`${isPublicCustomerView ? '' : 'lg:hidden'} flex items-center gap-2 shrink-0`}>
              <img
                src="/assets/aistudio/image_090fd411.png"
                alt="YA'BI Store"
                className="h-7 sm:h-9 w-auto rounded-lg border border-[#BCE3FA] bg-white px-1.5 sm:px-2 py-0.5 object-contain shrink-0 shadow-xs brightness-[1.03] contrast-[1.02]"
              />
            </div>
            <span className={`${isPublicCustomerView ? 'hidden sm:inline' : 'hidden sm:inline lg:hidden'} text-slate-300`}>/</span>
            <h1 className="hidden sm:block text-sm sm:text-base font-bold truncate text-[#073568]">
              {isPublicCustomerView ? empresa.nombre : activeTitle}
            </h1>
            {!isPublicCustomerView && (
              <button
                type="button"
                onClick={() => setActiveTab('empresas')}
                title="Ver o cambiar empresa activa"
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/50 hover:border-[#00C8FF] text-[11px] font-semibold text-slate-700 dark:text-slate-200 max-w-[180px]"
              >
                <Building2 className="w-3.5 h-3.5 text-[#00C8FF] shrink-0" />
                <span className="font-mono text-sky-600 dark:text-[#00C8FF] shrink-0">{empresa.id}</span>
                <span className="truncate">{empresa.nombre}</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-amber-500 font-medium px-2">
                <WifiOff className="w-3.5 h-3.5" />
                Offline{pendingSyncCount > 0 ? ` (${pendingSyncCount})` : ''}
              </span>
            )}

            {!isPublicCustomerView && (
              <>
                <div ref={notifMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setNotifMenuOpen((o) => !o)}
                    aria-label="Notificaciones de pedidos en línea"
                    title="Pedidos online y alertas"
                    className={`relative min-h-[36px] min-w-[36px] px-2.5 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors ${
                      unreadNotificationsCount > 0
                        ? 'border-amber-500/50 bg-amber-500/10 text-amber-600 dark:text-amber-300'
                        : 'border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/50 text-slate-700 dark:text-slate-200 hover:border-[#00C8FF]'
                    }`}
                  >
                    <Bell className="w-4 h-4" />
                    {unreadNotificationsCount > 0 && (
                      <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-[#050A14] text-[10px] font-mono font-extrabold flex items-center justify-center">
                        {unreadNotificationsCount}
                      </span>
                    )}
                  </button>

                  {notifMenuOpen && (
                    <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] shadow-2xl z-50 overflow-hidden">
                      <div className="px-4 py-3 border-b border-slate-200 dark:border-[#0D1E35] flex items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            Pedidos Tienda Online
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {pendingOnlineOrders.length} pendiente(s) por validar pago
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {notifPermission === 'default' && (
                            <button
                              type="button"
                              onClick={handleRequestBrowserNotifications}
                              className="px-2 py-1 rounded-lg bg-sky-500/15 text-sky-700 dark:text-[#00C8FF] text-[10px] font-semibold"
                            >
                              Activar avisos
                            </button>
                          )}
                          {orderNotifications.some((n) => !n.read) && (
                            <button
                              type="button"
                              onClick={() =>
                                setOrderNotifications((prev) =>
                                  prev.map((n) => ({...n, read: true}))
                                )
                              }
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-[#0D1E35] text-[10px] font-medium text-slate-500 dark:text-slate-300"
                            >
                              Leídas
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-[#0D1E35]">
                        {trialDueEmpresas.length > 0 && (
                          <div className="px-4 py-2.5 bg-amber-500/10 space-y-1.5">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                              Suscripciones por revisar ({trialDueEmpresas.length})
                            </p>
                            {trialDueEmpresas.map((subEmp) => {
                              const ev = evaluateSubscriptionStatus(subEmp);
                              return (
                                <button
                                  key={subEmp.id}
                                  type="button"
                                  onClick={() => {
                                    setNotifMenuOpen(false);
                                    setActiveTab('empresas');
                                  }}
                                  className="w-full text-left flex items-center justify-between gap-2 text-[11px] hover:underline"
                                >
                                  <span className="font-semibold text-slate-900 dark:text-white truncate">
                                    {subEmp.nombre} ({subEmp.id})
                                  </span>
                                  <span className="font-mono text-[10px] text-amber-700 dark:text-amber-300 shrink-0">
                                    {ev.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {pendingOnlineOrders.length === 0 &&
                        orderNotifications.length === 0 &&
                        trialDueEmpresas.length === 0 ? (
                          <p className="px-4 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                            Cuando un cliente compre en tu tienda online recibirás una alerta aquí al instante.
                          </p>
                        ) : (
                          <>
                            {pendingOnlineOrders.map((po) => (
                              <button
                                key={po.id}
                                type="button"
                                onClick={() => {
                                  setOrderNotifications((prev) =>
                                    prev.map((n) =>
                                      n.saleId === po.id ? {...n, read: true} : n
                                    )
                                  );
                                  setNotifMenuOpen(false);
                                  setActiveTab('sales');
                                }}
                                className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#0E1A2E]/60 transition-colors flex items-start justify-between gap-2.5"
                              >
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                    {po.orden} · {po.cliente}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                                    {po.producto} · {po.pago}
                                  </p>
                                  <p className="text-[10px] text-amber-600 dark:text-amber-300 mt-0.5 font-medium">
                                    Verificar comprobante antes de aprobar o entregar
                                  </p>
                                </div>
                                <div className="text-right shrink-0">
                                  <p className="text-xs font-mono font-bold text-slate-900 dark:text-white">
                                    {formatCOP(po.total)}
                                  </p>
                                  <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[9px] font-bold uppercase">
                                    Pendiente
                                  </span>
                                </div>
                              </button>
                            ))}
                            {orderNotifications
                              .filter(
                                (n) => !pendingOnlineOrders.some((po) => po.id === n.saleId)
                              )
                              .map((n) => (
                                <button
                                  key={n.id}
                                  type="button"
                                  onClick={() => {
                                    setOrderNotifications((prev) =>
                                      prev.map((x) =>
                                        x.id === n.id ? {...x, read: true} : x
                                      )
                                    );
                                    setNotifMenuOpen(false);
                                    setActiveTab('sales');
                                  }}
                                  className="w-full px-4 py-3 text-left hover:bg-slate-50 dark:hover:bg-[#0E1A2E]/60 transition-colors flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                      {n.orden} · {n.cliente}
                                    </p>
                                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                      {n.pago} · {n.fecha} {n.hora || ''}
                                    </p>
                                  </div>
                                  <span className="text-xs font-mono font-bold text-slate-700 dark:text-slate-200 shrink-0">
                                    {formatCOP(n.total)}
                                  </span>
                                </button>
                              ))}
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  aria-label="Escáner"
                  className="hidden sm:inline-flex min-h-[36px] px-3 rounded-lg border border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/50 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 hover:border-[#00C8FF] items-center gap-1.5"
                >
                  <Camera className="w-3.5 h-3.5 text-[#00C8FF]" />
                  <span>Escáner</span>
                </button>

                <button
                  type="button"
                  onClick={() => setEmailsOpen(true)}
                  aria-label="Emails"
                  className="hidden md:inline-flex min-h-[36px] px-3 rounded-lg border border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/50 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 hover:border-[#00C8FF] items-center gap-1.5"
                >
                  <Mail className="w-3.5 h-3.5 text-[#00C8FF]" />
                  <span>Emails</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportActiveCSV}
                  aria-label="Exportar CSV"
                  className="hidden md:inline-flex min-h-[36px] px-3 rounded-lg border border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/50 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 hover:border-[#00C8FF] items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5 text-[#00C8FF]" />
                  <span>CSV</span>
                </button>

                <AiAgentWidget
                  mode="admin"
                  empresaNombre={empresa.nombre}
                  adminContext={adminAiContext}
                  onOpenAiCenter={() => setActiveTab('ai_center')}
                  onNotify={notify}
                />
              </>
            )}

            {isInstallable && !isInstalled && (
              <button
                type="button"
                onClick={install}
                className="hidden md:inline-flex min-h-[36px] px-3 rounded-lg border border-sky-500/40 bg-sky-500/10 text-xs font-semibold text-sky-600 dark:text-[#00C8FF] items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Instalar
              </button>
            )}

            <div
              role="group"
              aria-label="Selector de tema global de la aplicación"
              className={`inline-flex items-center p-0.5 rounded-lg border shrink-0 ${
                isAzulTheme
                  ? 'bg-[#EAF7FF]/90 border-[#BCE3FA]'
                  : 'bg-[#F3F7FC] border-[#DCE5F0]'
              }`}
            >
              <button
                type="button"
                onClick={() => setStoreTheme('azul')}
                aria-pressed={isAzulTheme}
                aria-label="Tema Azul Celeste"
                title="Tema Azul Celeste en toda la app"
                className={`h-7 px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
                  isAzulTheme
                    ? 'bg-[#1266C5] text-white shadow-sm'
                    : 'text-[#556E8A] hover:text-[#073568]'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#8DD8FF] border border-white/70 shrink-0" />
                <span className="hidden xl:inline">Azul</span>
              </button>
              <button
                type="button"
                onClick={() => setStoreTheme('gris')}
                aria-pressed={!isAzulTheme}
                aria-label="Tema Gris Claro"
                title="Tema Gris Claro en toda la app"
                className={`h-7 px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
                  !isAzulTheme
                    ? 'bg-white text-[#073568] border border-[#DCE5F0] shadow-sm'
                    : 'text-[#556E8A] hover:text-[#073568]'
                }`}
              >
                <span className="w-2.5 h-2.5 rounded-full bg-[#DCE5F0] border border-slate-400/50 shrink-0" />
                <span className="hidden xl:inline">Gris Claro</span>
              </button>
            </div>

            {!isPublicCustomerView && activeTab === 'storefront' && (
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="hidden sm:inline-flex min-h-[36px] px-3 rounded-lg border border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/50 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#00C8FF] items-center gap-1.5"
              >
                <LayoutDashboard className="w-3.5 h-3.5 text-[#00C8FF]" />
                Panel
              </button>
            )}

            {userProfile ? (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                title="Cuenta conectada · Cambiar cuenta o cerrar sesión"
                className="inline-flex min-h-[36px] px-3 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-[#00E87C] text-xs font-bold items-center gap-1.5 whitespace-nowrap"
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden sm:inline max-w-[120px] truncate">
                  {userProfile.rol === 'superadmin' ? 'Propietario' : userProfile.nombre}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAuthModalMode('login');
                  setAuthModalOpen(true);
                }}
                className="inline-flex min-h-[36px] px-2.5 sm:px-3.5 rounded-lg bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold items-center gap-1.5 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span className="sm:hidden">{isPublicCustomerView ? 'Acceso' : 'Entrar'}</span>
                <span className="hidden sm:inline">{isPublicCustomerView ? 'Acceso equipo' : 'Iniciar sesión'}</span>
              </button>
            )}
          </div>
        </header>
        )}

        {/* Active Viewport */}
        <main
          className={
            isStorefrontActive
              ? 'flex-1 w-full'
              : 'flex-1 px-4 sm:px-6 py-5 max-w-[1440px] w-full mx-auto'
          }
        >
          {userProfile &&
            userProfile.rol !== 'superadmin' &&
            empresa.id !== 'EMP001' &&
            activeSubEval.status === 'trial' &&
            activeTab !== 'storefront' &&
            activeTab !== 'subscription' && (
              <div className="mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                  <span>
                    <strong>Prueba gratis de 7 días:</strong> te quedan{' '}
                    <strong>{activeSubEval.daysLeft} día(s)</strong> (vence el{' '}
                    <strong>{formatShortDateEs(activeSubEval.endsAtIso)}</strong>). Realiza el pago antes del vencimiento para no pausar tu tienda.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('subscription')}
                  className="min-h-[32px] px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-[#050A14] text-xs font-bold shrink-0"
                >
                  Ver pago y plan
                </button>
              </div>
            )}

          {loading && activeTab !== 'storefront' && products.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center gap-5">
              <div className="w-full max-w-sm rounded-2xl border border-[#BCE3FA] bg-white/95 px-6 py-6 shadow-lg text-center space-y-3">
                <div className="w-20 h-20 mx-auto rounded-2xl bg-gradient-to-br from-[#D8F1FF] via-[#56B9FF] to-[#0E5CC0] p-1.5 shadow-md flex items-center justify-center">
                  <div className="w-full h-full rounded-xl bg-white p-1.5 flex items-center justify-center">
                    <img
                      src="/assets/aistudio/image_76d8be1c.png"
                      alt="Ícono YA'BI Store"
                      className="w-full h-full object-contain brightness-[1.03] contrast-[1.03]"
                    />
                  </div>
                </div>
                <img
                  src="/assets/aistudio/image_090fd411.png"
                  alt="YA'BI Store"
                  className="w-full max-w-[220px] mx-auto h-auto rounded-xl object-contain brightness-[1.03] contrast-[1.02]"
                />
                <p className="text-xs font-semibold text-[#1266C5]">
                  Iniciando YA&apos;BI STORE · Sincronizando datos…
                </p>
              </div>
              <div className="w-full grid grid-cols-2 md:grid-cols-4 gap-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 rounded-2xl bg-white/60 border border-[#BCE3FA]/60"
                  />
                ))}
              </div>
            </div>
          ) : isSubscriberWorkspaceLocked && activeTab !== 'storefront' && activeTab !== 'support' ? (
            <Suspense
              fallback={
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Cargando módulo…
                </div>
              }
            >
              <div className="space-y-5">
                <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
                      <Lock className="w-5 h-5" />
                    </div>
                    <div className="text-xs space-y-1">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        Tu tienda está temporalmente pausada por vencimiento de prueba o pago pendiente
                      </p>
                      <p className="text-slate-700 dark:text-slate-200">
                        Tus productos, clientes y ventas están guardados de forma segura. Reporta el pago de tu plan para reactivar el POS y tu tienda en línea.
                      </p>
                    </div>
                  </div>
                </div>
                <SubscriptionView
                  empresa={empresa}
                  platformOwner={platformOwnerEmpresa}
                  productsCount={products.length}
                  employeesCount={employees.length}
                  isOwner={false}
                  unlinkedAccount={unlinkedAccount}
                  onClaimOwner={handleClaimOwner}
                  onChangePlan={handleChangePlan}
                />
              </div>
            </Suspense>
          ) : (
            <Suspense
              fallback={
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Cargando módulo…
                </div>
              }
            >
              {activeTab === 'dashboard' && (
                <DashboardView
                  sales={sales}
                  products={products}
                  customers={customers}
                  purchases={purchases}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                  onInspectSale={(s) => {
                    setReceiptCash(undefined);
                    setReceiptSale(s);
                  }}
                  onQuickRestock={handleQuickRestock}
                />
              )}
              {activeTab === 'empresas' && (
                <EmpresasView
                  empresas={empresas}
                  activeEmpresa={empresa}
                  activeProductsCount={products.length}
                  activeCustomersCount={customers.length}
                  activeSales={sales}
                  employees={employees}
                  userProfile={userProfile}
                  isCloudConnected={dataSource === 'cloud'}
                  onSwitchEmpresa={handleSwitchEmpresa}
                  onSaveEmpresa={handleSaveEmpresa}
                  onNavigateTab={(tab) => setActiveTab(tab)}
                />
              )}
              {activeTab === 'team' && (
                <TeamView
                  employees={employees}
                  activeEmpresaId={empresa.id}
                  activeEmpresaNombre={empresa.nombre}
                  isSuperAdmin={(!isSupabaseConfigured && !userProfile) || userProfile?.rol === 'superadmin'}
                  currentUserUid={userProfile?.uid}
                  isCloudConnected={dataSource === 'cloud'}
                  unlinkedAccount={unlinkedAccount}
                  onClaimOwner={handleClaimOwner}
                  onCreateEmployee={handleCreateEmployee}
                  onUpdateEmployee={handleUpdateEmployee}
                  onDeleteEmployee={handleDeleteEmployee}
                />
              )}
              {(activeTab === 'customers' || activeTab === 'suppliers') && (
                <CustomersView
                  defaultSegment={activeTab === 'suppliers' ? 'suppliers' : 'customers'}
                  customers={customers}
                  suppliers={suppliers}
                  onSaveCustomer={handleSaveCustomer}
                  onSaveSupplier={handleSaveSupplier}
                  onDeleteCustomer={isAdminOperator ? handleDeleteCustomer : undefined}
                  onDeleteSupplier={isAdminOperator ? handleDeleteSupplier : undefined}
                />
              )}
              {activeTab === 'inventory' && (
                <InventoryView
                  empresaId={empresa.id}
                  isCloudConnected={dataSource === 'cloud'}
                  products={products}
                  onSaveProduct={handleSaveProduct}
                  onDeleteProduct={handleDeleteProduct}
                  onAdjustStock={handleAdjustStock}
                  onNotify={notify}
                />
              )}
              {activeTab === 'banners' && (
                <BannersView
                  empresaId={empresa.id}
                  isCloudConnected={dataSource === 'cloud'}
                  banners={banners}
                  onSaveBanner={handleSaveBanner}
                  onDeleteBanner={handleDeleteBanner}
                  onNotify={notify}
                />
              )}
              {activeTab === 'sales' && (
                <SalesView
                  sales={sales}
                  onUpdateSale={handleUpdateSale}
                  onDeleteSale={isAdminOperator ? handleDeleteSale : undefined}
                  onClearAllSales={isAdminOperator ? handleClearSalesAndReports : undefined}
                  onInspectSale={(s) => {
                    setReceiptCash(undefined);
                    setReceiptSale(s);
                  }}
                />
              )}
              {activeTab === 'purchases' && (
                <PurchasesView
                  empresa={empresa}
                  purchases={purchases}
                  products={products}
                  suppliers={suppliers}
                  onCreatePurchase={handleCreatePurchase}
                  onReceivePurchase={handleReceivePurchase}
                  onDeletePurchase={isAdminOperator ? handleDeletePurchase : undefined}
                />
              )}
              {activeTab === 'pos' && (
                <PosView
                  products={products}
                  customers={customers}
                  ivaRate={empresa.iva}
                  storeTheme={storeTheme}
                  onToggleStoreTheme={handleToggleStoreTheme}
                  onCompleteSale={async (p) => {
                    await handleCompleteSale({...p, origen: 'POS'});
                  }}
                  onNotify={notify}
                />
              )}
              {activeTab === 'reports' && (
                <ReportsView
                  empresa={empresa}
                  sales={sales}
                  purchases={purchases}
                  products={products}
                  customers={customers}
                  onInspectSale={(s) => {
                    setReceiptCash(undefined);
                    setReceiptSale(s);
                  }}
                  onSaveEmpresa={handleSaveEmpresa}
                  onClearAllSales={isAdminOperator ? handleClearSalesAndReports : undefined}
                  onNotify={notify}
                />
              )}
              {activeTab === 'subscription' && (
                <SubscriptionView
                  empresa={empresa}
                  platformOwner={platformOwnerEmpresa}
                  productsCount={products.length}
                  employeesCount={employees.length}
                  isOwner={(!isSupabaseConfigured && !userProfile) || userProfile?.rol === 'superadmin'}
                  unlinkedAccount={unlinkedAccount}
                  onClaimOwner={handleClaimOwner}
                  onChangePlan={handleChangePlan}
                />
              )}
              {activeTab === 'config' && (
                <MobileNativeHubView
                  darkMode={isAzulTheme}
                  onToggleDarkMode={handleToggleStoreTheme}
                  empresa={empresa}
                  empresas={empresas}
                  userProfile={userProfile}
                  unlinkedAccount={unlinkedAccount}
                  dataSource={dataSource}
                  products={products}
                  customers={customers}
                  suppliers={suppliers}
                  purchases={purchases}
                  sales={sales}
                  banners={banners}
                  employees={employees}
                  tickets={tickets}
                  reviews={reviews}
                  isInstallable={isInstallable}
                  isInstalled={isInstalled}
                  isIOS={isIOS}
                  onInstallPWA={install}
                  onSaveEmpresa={handleSaveEmpresa}
                  onClaimOwner={handleClaimOwner}
                  onOpenAuth={() => setAuthModalOpen(true)}
                  onOpenPublicStore={handleOpenExclusiveStore}
                  onLogout={handleLogout}
                  onPurgeDemoData={handlePurgeDemoData}
                  onWipeCompanyData={handleWipeCompanyData}
                  onRestoreJsonBackup={handleRestoreJsonBackup}
                  onNotify={notify}
                />
              )}
              {activeTab === 'reviews' && (
                <ReviewsView
                  reviews={reviews}
                  onSaveReview={handleSaveReview}
                  onDeleteReview={handleDeleteReview}
                />
              )}
              {activeTab === 'support' && (
                <SupportView
                  empresaId={empresa.id}
                  empresa={empresa}
                  userProfile={userProfile}
                  tickets={tickets}
                  onCreateTicket={handleCreateTicket}
                />
              )}
              {activeTab === 'ai_center' && (
                <AiControlCenterView
                  empresa={empresa}
                  products={products}
                  sales={sales}
                  purchases={purchases}
                  customers={customers}
                  tickets={tickets}
                  reviews={reviews}
                  userProfile={userProfile}
                  onExecuteApprovedAction={handleExecuteApprovedAiAction}
                  onNotify={notify}
                />
              )}
              {activeTab === 'storefront' &&
                (isPublicStorePaused ? (
                  <div className="max-w-xl mx-auto my-10 rounded-3xl border border-slate-200/90 dark:border-[#0D1E35] bg-white/85 dark:bg-[#0B1525]/80 p-7 sm:p-9 text-center space-y-4 shadow-sm">
                    <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-300 flex items-center justify-center mx-auto">
                      <AlertTriangle className="w-6 h-6" />
                    </div>
                    <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                      Tienda temporalmente pausada
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      Esta tienda se encuentra en revisión o pendiente de renovación de suscripción en YA&apos;BI Store. Si eres el administrador del negocio, inicia sesión para reactivarla.
                    </p>
                    <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                      {userProfile ? (
                        <button
                          type="button"
                          onClick={() => setActiveTab('subscription')}
                          className="min-h-[42px] px-5 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold"
                        >
                          Ir a Mi Suscripción
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setAuthModalMode('login');
                            setAuthModalOpen(true);
                          }}
                          className="min-h-[42px] px-5 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold"
                        >
                          Acceso administrador
                        </button>
                      )}
                      {empresa.id !== 'EMP001' && (
                        <button
                          type="button"
                          onClick={() => handleSwitchEmpresa('EMP001')}
                          className="min-h-[42px] px-5 rounded-xl border border-slate-300 dark:border-[#0D1E35] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-[#00C8FF]"
                        >
                          Ver tienda principal
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <StorefrontView
                    empresa={empresa}
                    products={products}
                    banners={banners}
                    wishlist={wishlist}
                    reviews={reviews}
                    initialProductKey={urlIntent.productParam}
                    initialCategory={urlIntent.categoryParam}
                    storeTheme={storeTheme}
                    onToggleStoreTheme={handleToggleStoreTheme}
                    userProfile={userProfile}
                    onOpenAuth={() => {
                      setAuthModalMode('login');
                      setAuthModalOpen(true);
                    }}
                    isOnline={isOnline}
                    isInstallable={isInstallable}
                    isInstalled={isInstalled}
                    onInstallPWA={install}
                    hasAdminBottomBar={!isPublicCustomerView}
                    onToggleWishlist={handleToggleWishlist}
                    onSubmitReview={handleSubmitPublicReview}
                    onPlaceOnlineOrder={(p) =>
                      handleCompleteSale({...p, origen: 'Tienda Online'})
                    }
                    onSendCustomerSupport={async ({nombre, contacto, asunto, mensaje}) => {
                      await handleCreateTicket({
                        id: genId('TK'),
                        empresaId: empresa.id,
                        asunto: `[Tienda Online] ${asunto}`,
                        mensaje: `${mensaje}\n\nCliente: ${nombre} · Contacto: ${contacto}`,
                        prioridad: 'Media',
                        estado: 'Abierto',
                        fecha: todayISO(),
                        creadoPor: `${nombre} (${contacto})`,
                      });
                    }}
                    onOpenSubscribe={() => {
                      setAuthModalMode('register');
                      setAuthModalOpen(true);
                    }}
                    onNotify={notify}
                  />
                ))}
            </Suspense>
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Tab Bar (5 tabs, <= 64px) */}
      {!isPublicCustomerView && (
      <nav
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t pb-safe backdrop-blur-md ${
          isAzulTheme
            ? 'bg-white/88 border-[#BCE3FA]'
            : 'bg-white/95 border-[#DCE5F0]'
        }`}
        aria-label="Navegación móvil"
      >
        <div className="grid grid-cols-5 h-16">
          {mobilePrimaryTabs.map((tabId) => {
            const item = SIDEBAR_ITEMS.find((n) => n.id === tabId)!;
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setActiveTab(item.id);
                }}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-[#1266C5]' : 'text-[#556E8A]'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-medium tracking-tight leading-none">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
              !mobilePrimaryTabs.includes(activeTab)
                ? 'text-sky-600 dark:text-[#00C8FF]'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px] font-medium tracking-tight leading-none">Más</span>
          </button>
        </div>
      </nav>
      )}

      {/* Mobile "Más" Bottom Sheet (Grouped Collapsible Menu) */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/70 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#0B1525] rounded-t-3xl border-t border-slate-200 dark:border-[#0D1E35] p-5 space-y-3 pb-safe max-h-[82vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/assets/aistudio/image_090fd411.png"
                  alt="YA'BI Store"
                  className="h-9 w-auto rounded-lg border border-[#BCE3FA] bg-white px-2 py-0.5 object-contain shrink-0 brightness-[1.03] contrast-[1.02]"
                />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#073568] truncate">
                    Módulos de YA&apos;BI Store
                  </h3>
                  <p className="text-xs text-[#556E8A] truncate">{empresa.nombre}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {SIDEBAR_GROUPS.map((group) => {
                const items = SIDEBAR_ITEMS.filter((item) => item.group === group);
                const isGroupOpen = openSidebarGroup === group;
                const activeItemInGroup = items.find((item) => item.id === activeTab);
                return (
                  <div
                    key={group}
                    className="rounded-2xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/60 overflow-hidden"
                  >
                    <button
                      type="button"
                      aria-expanded={isGroupOpen}
                      onClick={() =>
                        setOpenSidebarGroup((prev) => (prev === group ? null : group))
                      }
                      className={`w-full min-h-[46px] px-4 py-2.5 flex items-center justify-between gap-2 text-left ${
                        activeItemInGroup || isGroupOpen
                          ? 'text-sky-600 dark:text-[#00C8FF]'
                          : 'text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-widest">
                          {group}
                        </p>
                        {activeItemInGroup && !isGroupOpen && (
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {activeItemInGroup.label}
                          </p>
                        )}
                      </div>
                      <ChevronDown
                        className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                          isGroupOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {isGroupOpen && (
                      <div className="p-2.5 pt-2 border-t border-slate-200/80 dark:border-[#0D1E35] grid grid-cols-2 gap-2 bg-white dark:bg-[#0B1525]">
                        {items.map((item) => {
                          const Icon = item.icon;
                          const active = activeTab === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleEnterModule(item.id)}
                              className={`min-h-[46px] px-3 py-2.5 rounded-xl border text-left flex items-center gap-2.5 ${
                                active
                                  ? 'bg-sky-600 dark:bg-[#00C8FF] border-transparent text-white dark:text-[#050A14]'
                                  : 'bg-slate-50 dark:bg-[#070E1A] border-slate-200 dark:border-[#0D1E35] text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              <Icon className="w-4 h-4 shrink-0" />
                              <span className="text-xs font-semibold truncate">{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => handleEnterModule('storefront')}
                className={`w-full min-h-[46px] px-4 rounded-2xl border text-left flex items-center gap-3 ${
                  activeTab === 'storefront'
                    ? 'bg-sky-600 dark:bg-[#00C8FF] border-transparent text-white dark:text-[#050A14]'
                    : 'bg-slate-50 dark:bg-[#070E1A] border-slate-200 dark:border-[#0D1E35] text-slate-800 dark:text-slate-200'
                }`}
              >
                <ShoppingBag className="w-4 h-4 shrink-0" />
                <span className="text-xs font-semibold">Ver Tienda Online</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setAuthModalOpen(true);
              }}
              className="w-full min-h-[46px] rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-semibold flex items-center justify-center gap-2"
            >
              {userProfile ? <UserCheck className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
              {userProfile ? `Cuenta: ${userProfile.email || userProfile.nombre}` : 'Iniciar sesión'}
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      <Suspense fallback={null}>
        {(authModalOpen || passwordRecoveryOpen) && (
          <AuthModal
            open={authModalOpen || passwordRecoveryOpen}
            defaultEmpresa={empresa}
            currentUser={userProfile}
            initialMode={authModalMode}
            forceRecoveryMode={passwordRecoveryOpen}
            onRecoveryComplete={() => setPasswordRecoveryOpen(false)}
            onLogout={handleLogout}
            onSaveLocalEmpresa={handleSaveEmpresa}
            onEnterLocalPanel={() => {
              setAuthModalOpen(false);
              setPublicStoreMode(false);
              setActiveTab('dashboard');
            }}
            onClose={() => {
              setAuthModalOpen(false);
              setPasswordRecoveryOpen(false);
            }}
            onSuccess={() => {
              setPublicStoreMode(false);
              setActiveTab('dashboard');
            }}
            onNotify={notify}
          />
        )}

        {scannerOpen && (
          <ScannerModal
            open={scannerOpen}
            products={products}
            onClose={() => setScannerOpen(false)}
            onSelectProductToPos={(prod) => {
              setActiveTab('pos');
              notify(`Producto ${prod.sku} listo en Punto de Venta`, 'info');
            }}
          />
        )}

        {emailsOpen && (
          <EmailsModal
            open={emailsOpen}
            emails={emails}
            onClose={() => setEmailsOpen(false)}
          />
        )}

        {receiptSale && (
          <ReceiptModal
            sale={receiptSale}
            empresa={empresa}
            cashReceived={receiptCash}
            customerEmail={
              userProfile
                ? customers.find((c) => c.id === receiptSale.clienteId)?.email
                : undefined
            }
            onSendEmail={
              userProfile
                ? (email, textBody) => {
                    appendEmailLog(
                      {
                        para: email,
                        asunto: `Comprobante ${receiptSale.orden} — ${empresa.nombre}`,
                        tipo: 'Recibo',
                      },
                      {textBody, allowNotifyOnSend: true}
                    );
                  }
                : undefined
            }
            onClose={() => setReceiptSale(null)}
            onNotify={(msg) => notify(msg, 'success')}
          />
        )}
      </Suspense>

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div className="fixed top-16 right-4 z-50 space-y-2 max-w-xs w-full pointer-events-none">
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`px-4 py-3 rounded-xl border text-xs font-medium shadow-lg pointer-events-auto ${
                t.tone === 'error'
                  ? 'bg-rose-600 border-rose-500 text-white'
                  : t.tone === 'success'
                  ? isStorefrontActive
                    ? 'bg-[#073568] border-[#1266C5] text-white font-semibold'
                    : 'bg-slate-900 dark:bg-[#00C8FF] border-slate-800 dark:border-[#00C8FF] text-white dark:text-[#050A14] font-semibold'
                  : isStorefrontActive
                  ? 'bg-white border-[#DCE5F0] text-[#073568]'
                  : 'bg-white dark:bg-[#0B1525] border-slate-200 dark:border-[#0D1E35] text-slate-900 dark:text-white'
              }`}
            >
              {t.text}
            </div>
          ))}
        </div>
      )}
      {/* Deferred App Update Banner (only shown if user was actively typing or viewing a modal) */}
      {pendingUpdateApply && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] max-w-md w-[calc(100%-1.5rem)] rounded-2xl bg-[#073568] border border-[#1684E8]/60 text-white px-4 py-3 shadow-2xl flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold">Nueva versión disponible</p>
            <p className="text-[11px] text-blue-100 truncate">
              Se detectó una actualización reciente de YA&apos;BI Store.
            </p>
          </div>
          <button
            type="button"
            onClick={() => pendingUpdateApply()}
            className="shrink-0 min-h-[36px] px-3.5 rounded-xl bg-[#1684E8] hover:bg-[#1266C5] text-white text-xs font-bold transition-colors"
          >
            Actualizar ahora
          </button>
        </div>
      )}
    </div>
  );
}
