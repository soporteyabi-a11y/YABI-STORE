import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDownRight,
  Banknote,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  Headphones,
  Heart,
  Layers,
  Mail,
  MapPin,
  MessageCircle,
  Minus,
  Moon,
  PackageCheck,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Sun,
  Tag,
  Trash2,
  Truck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import heroCozyImg from '../assets/images/hero_cozy_minimalist_setup_1798917582621.jpg';
import bannerCozyImg from '../assets/images/banner_cozy_collection_1798917585066.jpg';
import catTecnologiaImg from '../assets/images/cat_tecnologia_cream_1798917583937.jpg';
import catHogarImg from '../assets/images/cat_hogar_cream_1798917584475.jpg';
import catVariosImg from '../assets/images/cat_varios_cream_1798917585096.jpg';
import type {
  CartItem,
  Customer,
  EmpresaConfig,
  PaymentMethod,
  Product,
  Sale,
  StoreBanner,
  StoreReview,
  UserProfile,
} from '../types/yabi';
import {checkFirstPurchaseCouponCloud} from '../services/yabiDb';
import {
  isValidWompiPublicKey,
  lookupPublicOrderStatus,
  sanitizePaymentUrl,
  startWompiWebCheckout,
  type PublicOrderTrackingResult,
} from '../services/wompiCheckout';
import {formatCOP} from '../utils/format';
import {
  COLOMBIA_DEPARTMENTS,
  calculateShippingQuote,
  getCitiesByDepartment,
  resolveCityEntry,
  resolveShippingConfig,
} from '../utils/shippingColombia';
import {AiAgentWidget} from './AiAgentWidget';
import type {StorefrontAiContext} from '../services/aiAgent';
import {CategoryDropdown, type CategoryOption} from './CategoryDropdown';
import {ProductImage, sanitizeImageSrc} from './ProductImage';
import {resolveEmpresaLogo} from '../utils/storeLogo';
import {recordStorefrontUxEvent, type StorefrontUxZone} from './StorefrontHeatmapView';

export type StoreThemeMode = 'azul' | 'gris';
type DepartmentFilter = 'all' | 'tecnologia' | 'hogar' | 'limpieza' | 'ofertas';
type PolicyModalKind = 'privacidad' | 'terminos' | 'envios' | null;

type ProductWithPromo = Product & {
  precioPromocional?: number;
};

interface StorefrontViewProps {
  empresa: EmpresaConfig;
  products: Product[];
  banners: StoreBanner[];
  wishlist: string[];
  initialProductKey?: string | null;
  initialCategory?: string | null;
  storeTheme?: StoreThemeMode;
  onToggleStoreTheme?: () => void;
  userProfile?: UserProfile | null;
  onOpenAuth?: () => void;
  isOnline?: boolean;
  isInstallable?: boolean;
  isInstalled?: boolean;
  onInstallPWA?: () => Promise<boolean> | void;
  hasAdminBottomBar?: boolean;
  onToggleWishlist: (productId: string) => void;
  onPlaceOnlineOrder: (payload: {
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
    deliveryNotes?: string;
    transportadora?: string;
    customerInfo?: {
      nombre: string;
      tel: string;
      email?: string;
      ciudad?: string;
      dir?: string;
    };
  }) => Promise<Sale | void>;
  onSendCustomerSupport?: (payload: {
    nombre: string;
    contacto: string;
    asunto: string;
    mensaje: string;
  }) => Promise<void>;
  reviews?: StoreReview[];
  onSubmitReview?: (payload: {
    productoId?: string;
    productoNombre?: string;
    clienteNombre: string;
    calificacion: 1 | 2 | 3 | 4 | 5;
    comentario: string;
  }) => Promise<void>;
  onOpenSubscribe?: () => void;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const YABI_DEFAULT_ADDRESS = 'Cra. 28H #41-50, Cali, Colombia';
const YABI_DEFAULT_WHATSAPP = '+57 3168626565';
const YABI_DEFAULT_EMAIL = 'digitalyabi@gmail.com';

const DEPT_KEYWORDS: Record<Exclude<DepartmentFilter, 'all' | 'ofertas'>, RegExp> = {
  tecnologia:
    /tecnolog|electr[oó]n|aud[ií]fon|parlante|cargador|cable|celular|smart|watch|mouse|teclado|usb|tablet|comput|pc|gaming|led|c[aá]mara|audio|bluetooth|power|consola|bater[ií]a|proyector|soporte|tr[ií]pode/i,
  hogar:
    /hogar|casa|cocina|sala|habitaci[oó]n|decoraci[oó]n|organizador|l[aá]mpara|termo|vaso|vajilla|cama|almohada|toalla|mueble|electrodom|cafetera|licuadora|olla|sart[eé]n|ba[ñn]o|jard[ií]n/i,
  limpieza:
    /limpieza|aseo|desinfec|detergente|jab[oó]n|escoba|trapero|mop|aspiradora|pa[ñn]o|microfibra|cloro|suavizante|lavado|higiene|aroma|ambientador|multiusos/i,
};

function normalizeWaDigits(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10 && digits.startsWith('3')) return `57${digits}`;
  return digits;
}

function buildWhatsAppUrl(phone: string | undefined, text: string): string | null {
  const digits = normalizeWaDigits(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

function normalizeSocialUrl(raw: string | undefined, kind: 'instagram' | 'facebook'): string | null {
  const val = (raw || '').trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) {
    try {
      const parsed = new URL(val);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.toString();
      }
    } catch {
      return null;
    }
    return null;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(val)) return null;
  const handle = val.replace(/^@+/, '').replace(/^\/+/, '').replace(/[^\w.-]/g, '');
  if (!handle) return null;
  return kind === 'instagram'
    ? `https://instagram.com/${encodeURIComponent(handle)}`
    : `https://facebook.com/${encodeURIComponent(handle)}`;
}

function getPromoPrice(product: Product): number | null {
  const promo = Number((product as ProductWithPromo).precioPromocional);
  if (Number.isFinite(promo) && promo > 0 && promo < product.precio) {
    return promo;
  }
  return null;
}

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  empresa,
  products,
  banners,
  wishlist,
  initialProductKey,
  initialCategory,
  storeTheme: controlledTheme,
  onToggleStoreTheme,
  userProfile = null,
  onOpenAuth,
  isOnline = true,
  isInstallable = false,
  isInstalled = false,
  onInstallPWA,
  hasAdminBottomBar = false,
  onToggleWishlist,
  onPlaceOnlineOrder,
  onSendCustomerSupport,
  reviews = [],
  onSubmitReview,
  onOpenSubscribe,
  onNotify,
}) => {
  const [localTheme, setLocalTheme] = useState<StoreThemeMode>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('yabi_store_theme') === 'gris' ? 'gris' : 'azul';
    }
    return 'azul';
  });
  const activeTheme: StoreThemeMode = controlledTheme || localTheme;
  const isAzul = activeTheme === 'azul';

  const handleThemeSwitch = (target?: StoreThemeMode) => {
    const next = target || (activeTheme === 'azul' ? 'gris' : 'azul');
    if (next === activeTheme) return;
    if (onToggleStoreTheme) {
      onToggleStoreTheme();
    } else {
      setLocalTheme(next);
      if (typeof window !== 'undefined') {
        localStorage.setItem('yabi_store_theme', next);
      }
    }
  };

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(initialCategory || 'Todas');
  const [departmentFilter, setDepartmentFilter] = useState<DepartmentFilter>('all');
  const [onlyWishlist, setOnlyWishlist] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const hydratedCartEmpRef = useRef<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartStep, setCartStep] = useState<'cart' | 'checkout'>('cart');
  const [trackOpen, setTrackOpen] = useState(false);
  const [trackedOrders, setTrackedOrders] = useState<PublicOrderTrackingResult[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(`yabi_storefront_orders_v1_${empresa.id}`);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const [trackOrderInput, setTrackOrderInput] = useState('');
  const [trackLast4Input, setTrackLast4Input] = useState('');
  const [trackLookupResult, setTrackLookupResult] = useState<PublicOrderTrackingResult | null>(null);
  const [trackLookupError, setTrackLookupError] = useState<string | null>(null);
  const [trackSearching, setTrackSearching] = useState(false);
  const [refreshingOrderId, setRefreshingOrderId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerDocId, setCustomerDocId] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [deliveryType, setDeliveryType] = useState<'Envío a domicilio' | 'Recoger en tienda física'>(
    'Envío a domicilio'
  );
  const defaultOrigin = resolveCityEntry(
    empresa.shippingConfig?.ciudadBase || empresa.ciudad || 'Cali'
  );
  const [deliveryDepartment, setDeliveryDepartment] = useState(
    defaultOrigin?.departamento || 'Valle del Cauca'
  );
  const [deliveryCity, setDeliveryCity] = useState(defaultOrigin?.ciudad || 'Cali');
  const [customCity, setCustomCity] = useState('');

  // Reload saved local orders when switching store
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(`yabi_storefront_orders_v1_${empresa.id}`);
      const parsed = raw ? JSON.parse(raw) : [];
      setTrackedOrders(Array.isArray(parsed) ? parsed : []);
    } catch {
      setTrackedOrders([]);
    }
    setTrackLookupResult(null);
    setTrackLookupError(null);
  }, [empresa.id]);

  // Hydrate persistent cart per store once catalog is loaded
  useEffect(() => {
    if (typeof window === 'undefined' || products.length === 0) return;
    if (hydratedCartEmpRef.current === empresa.id) return;
    hydratedCartEmpRef.current = empresa.id;
    try {
      const raw = localStorage.getItem(`yabi_storefront_cart_v1_${empresa.id}`);
      if (!raw) {
        setCart([]);
        return;
      }
      const saved = JSON.parse(raw) as Array<{productId?: string; qty?: number}>;
      if (!Array.isArray(saved)) return;
      const hydrated: CartItem[] = [];
      for (const entry of saved) {
        const prod = products.find(
          (p) =>
            p.id === entry.productId &&
            (p.estado || 'Activo').trim().toLowerCase() !== 'inactivo' &&
            p.stock > 0
        );
        if (prod) {
          hydrated.push({
            product: prod,
            qty: Math.max(1, Math.min(prod.stock, Math.floor(Number(entry.qty || 1)))),
          });
        }
      }
      setCart(hydrated);
    } catch {
      // ignore storage errors
    }
  }, [empresa.id, products]);

  // Persist cart changes for current store
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (hydratedCartEmpRef.current !== empresa.id) return;
    try {
      const minimal = cart.map((i) => ({productId: i.product.id, qty: i.qty}));
      if (minimal.length === 0) {
        localStorage.removeItem(`yabi_storefront_cart_v1_${empresa.id}`);
      } else {
        localStorage.setItem(`yabi_storefront_cart_v1_${empresa.id}`, JSON.stringify(minimal));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [cart, empresa.id]);

  useEffect(() => {
    if (!cartOpen || cart.length === 0) {
      setCartStep('cart');
    }
  }, [cartOpen, cart.length]);

  useEffect(() => {
    if (cartOpen || cart.length > 0) return;
    if (defaultOrigin) {
      setDeliveryDepartment(defaultOrigin.departamento);
      setDeliveryCity(defaultOrigin.ciudad);
      setCustomCity('');
    }
  }, [empresa.id, empresa.shippingConfig?.ciudadBase, empresa.ciudad, cartOpen, cart.length]);
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Nequi');
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [detailImgIdx, setDetailImgIdx] = useState(0);
  const [detailQty, setDetailQty] = useState(1);
  const [cardImgIdx, setCardImgIdx] = useState<Record<string, number>>({});
  const [pressedProductId, setPressedProductId] = useState<string | null>(null);
  const [modalImgPressed, setModalImgPressed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [policyModal, setPolicyModal] = useState<PolicyModalKind>(null);
  const [supName, setSupName] = useState('');
  const [supContact, setSupContact] = useState('');
  const [supSubject, setSupSubject] = useState('');
  const [supMsg, setSupMsg] = useState('');
  const [sendingSupport, setSendingSupport] = useState(false);

  const [reviewName, setReviewName] = useState('');
  const [reviewRating, setReviewRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [reviewProductId, setReviewProductId] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSentNotice, setReviewSentNotice] = useState(false);

  const [modalReviewOpen, setModalReviewOpen] = useState(false);
  const [modalReviewName, setModalReviewName] = useState('');
  const [modalReviewRating, setModalReviewRating] = useState<1 | 2 | 3 | 4 | 5>(5);
  const [modalReviewComment, setModalReviewComment] = useState('');
  const [submittingModalReview, setSubmittingModalReview] = useState(false);
  const [modalReviewSent, setModalReviewSent] = useState(false);
  const [navCatOpen, setNavCatOpen] = useState(false);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null);
  const [couponChecking, setCouponChecking] = useState(false);
  const [couponFeedback, setCouponFeedback] = useState<{
    tone: 'error' | 'success';
    text: string;
  } | null>(null);
  const [benefitChoice, setBenefitChoice] = useState<'auto' | 'coupon' | 'free_shipping'>('auto');
  const navCatRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!navCatOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (navCatRef.current && !navCatRef.current.contains(e.target as Node)) {
        setNavCatOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNavCatOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [navCatOpen]);

  const isYabiMainStore =
    empresa.id === 'EMP001' || /ya['’]?bi/i.test(empresa.nombre || '');
  const displayStoreName = isYabiMainStore
    ? /digital\s*ya['’]?bi/i.test(empresa.nombre || '') || !empresa.nombre?.trim()
      ? "Digital Ya'bi"
      : empresa.nombre.trim()
    : empresa.nombre?.trim() || "Digital Ya'bi";
  const displayAddress =
    [empresa.direccion, empresa.ciudad].filter(Boolean).join(', ') ||
    (isYabiMainStore ? YABI_DEFAULT_ADDRESS : 'Cali, Colombia');
  const waPhone =
    empresa.whatsapp || empresa.telefono || (isYabiMainStore ? YABI_DEFAULT_WHATSAPP : YABI_DEFAULT_WHATSAPP);
  const displayPhone = empresa.whatsapp || empresa.telefono || YABI_DEFAULT_WHATSAPP;
  const displayEmail = YABI_DEFAULT_EMAIL;

  const hasWompiCheckout = isValidWompiPublicKey(empresa.wompiPublicKey);
  const safePayLink = sanitizePaymentUrl(empresa.wompiLink);
  const wompiOption = hasWompiCheckout
    ? {
        value: 'Wompi' as PaymentMethod,
        label: 'Wompi en línea',
        hint: 'Tarjeta, PSE o Nequi',
        badge: 'Inmediato',
        kind: 'online' as const,
      }
    : null;
  const externalLinkOption =
    safePayLink && (!hasWompiCheckout || /bold\.co|mercadopago|mpago/i.test(safePayLink))
      ? /bold\.co/i.test(safePayLink)
        ? {
            value: 'Bold' as PaymentMethod,
            label: 'Bold en línea',
            hint: 'Tarjeta, PSE o Nequi',
            badge: 'En línea',
            kind: 'online' as const,
          }
        : /mercadopago|mpago/i.test(safePayLink)
        ? {
            value: 'MercadoPago' as PaymentMethod,
            label: 'Mercado Pago',
            hint: 'Tarjeta, PSE o Efecty',
            badge: 'En línea',
            kind: 'online' as const,
          }
        : /wompi/i.test(safePayLink)
        ? {
            value: 'Wompi' as PaymentMethod,
            label: 'Wompi (Link)',
            hint: 'Tarjeta, Nequi o PSE',
            badge: 'En línea',
            kind: 'online' as const,
          }
        : {
            value: 'Tarjeta' as PaymentMethod,
            label: 'Pago en línea',
            hint: 'Tarjeta o PSE seguro',
            badge: 'En línea',
            kind: 'online' as const,
          }
      : null;

  // Pago contra entrega deshabilitado temporalmente: todos los pedidos requieren pago previo y envío de ticket
  const allowContraEntrega = false;
  const availablePaymentOptions: Array<{
    value: PaymentMethod;
    label: string;
    hint: string;
    badge: string;
    kind: 'online' | 'transfer' | 'cash';
  }> = [
    ...(wompiOption ? [wompiOption] : []),
    ...(externalLinkOption ? [externalLinkOption] : []),
    {
      value: 'Nequi',
      label: 'Nequi / Bre-B',
      hint: 'Pagas y envías ticket por WhatsApp',
      badge: 'Pago previo',
      kind: 'transfer',
    },
    {
      value: 'Transferencia',
      label: 'Transferencia',
      hint: 'Cuenta o Bre-B · envías ticket',
      badge: 'Pago previo',
      kind: 'transfer',
    },
    ...(allowContraEntrega
      ? [
          {
            value: 'Efectivo' as PaymentMethod,
            label:
              deliveryType === 'Recoger en tienda física'
                ? 'Pagar al retirar en tienda'
                : 'Pago contra entrega',
            hint:
              deliveryType === 'Recoger en tienda física'
                ? 'Efectivo, Nequi o datáfono en caja al retirar'
                : 'Pagas en efectivo al recibir tu pedido',
            badge:
              deliveryType === 'Recoger en tienda física' ? 'En tienda' : 'Al recibir',
            kind: 'cash' as const,
          },
        ]
      : []),
  ];
  const effectivePaymentMethod: PaymentMethod = availablePaymentOptions.some(
    (o) => o.value === paymentMethod
  )
    ? paymentMethod
    : availablePaymentOptions[0].value;
  const generalWaUrl = buildWhatsAppUrl(
    waPhone,
    `Hola ${displayStoreName}, estoy viendo la tienda online y me gustaría recibir asesoría.`
  );
  const instagramUrl = normalizeSocialUrl(empresa.instagram, 'instagram');
  const facebookUrl = normalizeSocialUrl(empresa.facebook, 'facebook');

  const getStoreShareUrl = (productId?: string) => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
    const params = new URLSearchParams();
    params.set('vista', 'tienda');
    params.set('empresa', empresa.id || 'EMP001');
    if (productId) params.set('producto', productId);
    return `${origin}/?${params.toString()}`;
  };

  const handleCopyShareLink = async (product?: Product) => {
    const url = getStoreShareUrl(product?.id);
    const caption = product
      ? `${product.nombre} · ${formatCOP(product.precio)} — Cómpralo aquí: ${url}`
      : url;
    try {
      await navigator.clipboard.writeText(caption);
      onNotify(
        product
          ? 'Enlace y texto del producto copiado para compartir'
          : 'Enlace directo de la tienda copiado para compartir',
        'success'
      );
    } catch {
      onNotify('Copia el enlace desde la barra del navegador', 'info');
    }
  };

  useEffect(() => {
    if (!initialProductKey || products.length === 0) return;
    const key = initialProductKey.trim().toLowerCase();
    const match = products.find(
      (p) => p.id.toLowerCase() === key || p.sku.toLowerCase() === key
    );
    if (match) {
      setDetailImgIdx(0);
      setDetailQty(1);
      setDetailProduct(match);
    }
  }, [initialProductKey, products]);

  useEffect(() => {
    if (initialCategory) {
      setCategory(initialCategory);
      setDepartmentFilter('all');
    }
  }, [initialCategory]);

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supName.trim() || !supMsg.trim() || !onSendCustomerSupport) return;
    setSendingSupport(true);
    try {
      await onSendCustomerSupport({
        nombre: supName.trim(),
        contacto: supContact.trim() || 'Sin contacto especificado',
        asunto: supSubject.trim() || 'Consulta desde Tienda Online',
        mensaje: supMsg.trim(),
      });
      setSupName('');
      setSupContact('');
      setSupSubject('');
      setSupMsg('');
      setSupportOpen(false);
    } finally {
      setSendingSupport(false);
    }
  };

  const getProductGallery = (p: Product): string[] =>
    Array.from(
      new Set(
        [
          ...(Array.isArray(p.imgs) ? p.imgs : []),
          ...(p.img ? [p.img] : []),
        ]
          .map((u) => String(u || '').trim())
          .filter(Boolean)
      )
    );

  const lastHoverTrackRef = useRef<Record<string, number>>({});
  const maxScrollTrackedRef = useRef(0);

  const trackZoneHover = (zone: StorefrontUxZone) => {
    const now = Date.now();
    const prev = lastHoverTrackRef.current[zone] || 0;
    if (now - prev < 1800) return;
    lastHoverTrackRef.current[zone] = now;
    recordStorefrontUxEvent(empresa.id, 'move', zone);
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onScroll = () => {
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) return;
      const pct = Math.min(100, Math.round((window.scrollY / docHeight) * 100));
      if (pct >= maxScrollTrackedRef.current + 15) {
        maxScrollTrackedRef.current = pct;
        recordStorefrontUxEvent(empresa.id, 'scroll', 'product_grid', {
          depthPct: pct,
        });
      }
    };
    window.addEventListener('scroll', onScroll, {passive: true});
    return () => window.removeEventListener('scroll', onScroll);
  }, [empresa.id]);

  const openDetailModal = (product: Product) => {
    recordStorefrontUxEvent(empresa.id, 'click', 'product_card', {
      productId: product.id,
    });
    setDetailImgIdx(cardImgIdx[product.id] || 0);
    setDetailQty(1);
    setModalReviewOpen(false);
    setModalReviewSent(false);
    setDetailProduct(product);
  };

  const activeBanner = banners.find((b) => b.estado === 'Activo');
  const shippingCfg = useMemo(() => resolveShippingConfig(empresa), [empresa]);
  const isProductActive = (p: Product) =>
    (p.estado || 'Activo').trim().toLowerCase() !== 'inactivo';
  const activeCatalogProducts = useMemo(
    () => products.filter(isProductActive),
    [products]
  );
  const featuredProduct = useMemo(() => {
    return activeCatalogProducts.find((p) => p.destacado) || activeCatalogProducts[0] || null;
  }, [activeCatalogProducts]);

  const storefrontAiContext = useMemo<StorefrontAiContext>(
    () => ({
      empresaId: empresa.id,
      empresaNombre: empresa.nombre,
      ciudad: empresa.ciudad,
      whatsapp: empresa.whatsapp || empresa.telefono,
      pagoContraEntrega: false,
      nequi: empresa.nequiNumero,
      llaveBreB: empresa.llaveBreB,
      bancoCuenta: empresa.bancoInfo,
      envioGratisDesde: shippingCfg.envioGratisDesde,
      envioGratisSoloCiudadBase: shippingCfg.envioGratisSoloCiudadBase,
      ciudadBase: shippingCfg.ciudadBase,
      domicilioLocal: shippingCfg.domicilioLocal,
      tarifaCercana: shippingCfg.tarifaCercana,
      tarifaMedia: shippingCfg.tarifaMedia,
      tarifaLejana: shippingCfg.tarifaLejana,
      tarifaEspecial: shippingCfg.tarifaEspecial,
      cuponActivo: Boolean(shippingCfg.cuponActivo),
      cuponCodigo: shippingCfg.cuponActivo ? shippingCfg.cuponCodigo : '',
      cuponPorcentaje: shippingCfg.cuponActivo ? shippingCfg.cuponPorcentaje : 0,
      cuponMinimo: shippingCfg.cuponActivo ? shippingCfg.cuponMinimo : 0,
      cuponSoloPrimeraCompra: shippingCfg.cuponActivo
        ? shippingCfg.cuponSoloPrimeraCompra
        : false,
      acumularCuponYEnvioGratis: shippingCfg.cuponActivo
        ? shippingCfg.acumularCuponYEnvioGratis
        : false,
      productos: activeCatalogProducts.slice(0, 60).map((p) => ({
        id: p.id,
        nombre: p.nombre,
        cat: p.cat,
        precio: p.precio,
        stock: p.stock,
        desc: p.desc,
      })),
    }),
    [empresa, shippingCfg, activeCatalogProducts]
  );

  const approvedReviews = useMemo(
    () =>
      reviews
        .filter((r) => r.estado === 'Aprobada')
        .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || '')),
    [reviews]
  );
  const storeRatingSummary = useMemo(() => {
    const count = approvedReviews.length;
    const avg =
      count > 0
        ? approvedReviews.reduce((acc, r) => acc + r.calificacion, 0) / count
        : 0;
    return {avg, count};
  }, [approvedReviews]);
  const productRatingsMap = useMemo(() => {
    const map = new Map<string, {avg: number; count: number; items: StoreReview[]}>();
    for (const r of approvedReviews) {
      if (!r.productoId) continue;
      const cur = map.get(r.productoId) || {avg: 0, count: 0, items: []};
      cur.items.push(r);
      cur.count += 1;
      map.set(r.productoId, cur);
    }
    for (const [pid, entry] of map.entries()) {
      entry.avg = entry.items.reduce((acc, item) => acc + item.calificacion, 0) / entry.count;
      map.set(pid, entry);
    }
    return map;
  }, [approvedReviews]);

  const handlePublicReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitReview || !reviewName.trim() || !reviewComment.trim()) return;
    setSubmittingReview(true);
    try {
      const targetProd = reviewProductId
        ? products.find((p) => p.id === reviewProductId)
        : undefined;
      await onSubmitReview({
        productoId: targetProd?.id,
        productoNombre: targetProd?.nombre,
        clienteNombre: reviewName.trim(),
        calificacion: reviewRating,
        comentario: reviewComment.trim(),
      });
      setReviewName('');
      setReviewRating(5);
      setReviewProductId('');
      setReviewComment('');
      setReviewSentNotice(true);
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleModalReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitReview || !detailProduct || !modalReviewName.trim() || !modalReviewComment.trim()) {
      return;
    }
    setSubmittingModalReview(true);
    try {
      await onSubmitReview({
        productoId: detailProduct.id,
        productoNombre: detailProduct.nombre,
        clienteNombre: modalReviewName.trim(),
        calificacion: modalReviewRating,
        comentario: modalReviewComment.trim(),
      });
      setModalReviewName('');
      setModalReviewRating(5);
      setModalReviewComment('');
      setModalReviewOpen(false);
      setModalReviewSent(true);
    } finally {
      setSubmittingModalReview(false);
    }
  };

  const scrollToSection = (sectionId: string) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({behavior: 'smooth', block: 'start'});
    }
  };

  const handleSelectDepartment = (dept: DepartmentFilter) => {
    recordStorefrontUxEvent(empresa.id, 'click', 'category_chips');
    setDepartmentFilter(dept);
    setCategory('Todas');
    setOnlyWishlist(false);
    if (dept === 'all') {
      scrollToSection('web-inicio');
    } else {
      scrollToSection('web-catalogo');
    }
  };

  const categoryOptions = useMemo<CategoryOption[]>(() => {
    const active = products.filter(isProductActive);
    const counts = new Map<string, number>();
    for (const p of active) {
      const catName = (p.cat || 'General').trim() || 'General';
      counts.set(catName, (counts.get(catName) || 0) + 1);
    }
    return [
      {name: 'Todas', count: active.length},
      ...Array.from(counts.entries())
        .sort((a, b) => a[0].localeCompare(b[0], 'es'))
        .map(([name, count]) => ({name, count})),
    ];
  }, [products]);

  const inventoryHighlightCards = useMemo(() => {
    if (activeCatalogProducts.length === 0) return [];

    type CategorySummary = {
      name: string;
      count: number;
      totalStock: number;
      minPrice: number;
      representative: Product;
      sampleNames: string;
    };

    const grouped = new Map<string, Product[]>();
    for (const p of activeCatalogProducts) {
      const catName = (p.cat || 'General').trim() || 'General';
      const list = grouped.get(catName) || [];
      list.push(p);
      grouped.set(catName, list);
    }

    const pickRepresentative = (list: Product[]) =>
      [...list].sort((a, b) => {
        const aHasImg = getProductGallery(a).length > 0 ? 1 : 0;
        const bHasImg = getProductGallery(b).length > 0 ? 1 : 0;
        const aScore = (a.stock > 0 ? 4 : 0) + (a.destacado ? 2 : 0) + aHasImg;
        const bScore = (b.stock > 0 ? 4 : 0) + (b.destacado ? 2 : 0) + bHasImg;
        return bScore - aScore;
      })[0];

    const categorySummaries: CategorySummary[] = Array.from(grouped.entries())
      .map(([name, list]) => {
        const sortedForNames = [...list].sort((a, b) => Number(b.stock > 0) - Number(a.stock > 0));
        const minPrice = Math.min(...list.map((p) => getPromoPrice(p) ?? p.precio));
        const totalStock = list.reduce((sum, p) => sum + Math.max(0, p.stock), 0);
        return {
          name,
          count: list.length,
          totalStock,
          minPrice,
          representative: pickRepresentative(list),
          sampleNames: sortedForNames
            .slice(0, 2)
            .map((p) => p.nombre)
            .join(' · '),
        };
      })
      .sort((a, b) => b.count - a.count || b.totalStock - a.totalStock || a.name.localeCompare(b.name, 'es'));

    type HighlightCard = {
      id: string;
      variant: 'split' | 'accent';
      kicker: string;
      title: string;
      description: string;
      ctaLabel?: string;
      imageSrc?: string;
      imageAlt?: string;
      imageCategory?: string;
      onClick: () => void;
    };

    const cards: HighlightCard[] = [];

    const makeCategorySplitCard = (cat: CategorySummary): HighlightCard => ({
      id: `cat-${cat.name}`,
      variant: 'split',
      kicker: `${cat.count} ${cat.count === 1 ? 'producto' : 'productos'}`,
      title: cat.name,
      description: `${cat.sampleNames} · Desde ${formatCOP(cat.minPrice)}`,
      imageSrc: getProductGallery(cat.representative)[0],
      imageAlt: cat.representative.nombre,
      imageCategory: cat.name,
      onClick: () => {
        setCategory(cat.name);
        setDepartmentFilter('all');
        setOnlyWishlist(false);
        scrollToSection('web-catalogo');
      },
    });

    if (categorySummaries[0]) {
      cards.push(makeCategorySplitCard(categorySummaries[0]));
    }

    if (categorySummaries[1]) {
      cards.push(makeCategorySplitCard(categorySummaries[1]));
    } else if (activeCatalogProducts.length >= 2) {
      const firstRepId = categorySummaries[0]?.representative.id;
      const spotlight =
        activeCatalogProducts.find((p) => p.id !== firstRepId && p.stock > 0) ||
        activeCatalogProducts.find((p) => p.id !== firstRepId) ||
        activeCatalogProducts[0];
      const effectivePrice = getPromoPrice(spotlight) ?? spotlight.precio;
      cards.push({
        id: `prod-${spotlight.id}`,
        variant: 'split',
        kicker: spotlight.stock > 0 ? `${spotlight.stock} disponibles` : spotlight.cat || 'Inventario',
        title: spotlight.nombre,
        description: `${spotlight.cat || 'Catálogo'} · ${formatCOP(effectivePrice)}`,
        imageSrc: getProductGallery(spotlight)[0],
        imageAlt: spotlight.nombre,
        imageCategory: spotlight.cat || 'General',
        onClick: () => {
          setModalImgPressed(false);
          openDetailModal(spotlight);
        },
      });
    }

    const promoOrFeatured = activeCatalogProducts.filter((p) => Boolean(getPromoPrice(p) || p.destacado));
    if (promoOrFeatured.length > 0) {
      const minPromoPrice = Math.min(...promoOrFeatured.map((p) => getPromoPrice(p) ?? p.precio));
      cards.push({
        id: 'featured-offers',
        variant: 'accent',
        kicker: `${promoOrFeatured.length} seleccionado${promoOrFeatured.length === 1 ? '' : 's'}`,
        title: 'Ofertas y destacados',
        description: `${promoOrFeatured
          .slice(0, 2)
          .map((p) => p.nombre)
          .join(' · ')} · Desde ${formatCOP(minPromoPrice)}`,
        ctaLabel: 'Ver selección',
        onClick: () => handleSelectDepartment('ofertas'),
      });
    } else if (categorySummaries[2]) {
      const cat3 = categorySummaries[2];
      cards.push({
        id: `cat-accent-${cat3.name}`,
        variant: 'accent',
        kicker: `${cat3.count} ${cat3.count === 1 ? 'producto' : 'productos'}`,
        title: cat3.name,
        description: `${cat3.sampleNames} · Desde ${formatCOP(cat3.minPrice)}`,
        ctaLabel: 'Explorar categoría',
        onClick: () => {
          setCategory(cat3.name);
          setDepartmentFilter('all');
          setOnlyWishlist(false);
          scrollToSection('web-catalogo');
        },
      });
    } else if (activeCatalogProducts.length >= 2) {
      const inStockCount = activeCatalogProducts.filter((p) => p.stock > 0).length;
      const globalMinPrice = Math.min(...activeCatalogProducts.map((p) => getPromoPrice(p) ?? p.precio));
      cards.push({
        id: 'inventory-summary',
        variant: 'accent',
        kicker: 'Inventario en vivo',
        title: 'Todo el catálogo',
        description: `${inStockCount} producto${inStockCount === 1 ? '' : 's'} con disponibilidad inmediata · Desde ${formatCOP(globalMinPrice)}`,
        ctaLabel: 'Ver productos',
        onClick: () => {
          setCategory('Todas');
          setDepartmentFilter('all');
          setOnlyWishlist(false);
          scrollToSection('web-catalogo');
        },
      });
    }

    return cards;
  }, [activeCatalogProducts]);

  const matchesDepartment = (p: Product, dept: DepartmentFilter): boolean => {
    if (dept === 'all') return true;
    if (dept === 'ofertas') {
      return Boolean(getPromoPrice(p) || p.destacado);
    }
    const catStr = (p.cat || '').trim();
    if (DEPT_KEYWORDS[dept].test(catStr)) return true;
    const explicitOtherDept = (
      Object.keys(DEPT_KEYWORDS) as Exclude<DepartmentFilter, 'all' | 'ofertas'>[]
    ).some((other) => other !== dept && DEPT_KEYWORDS[other].test(catStr));
    if (explicitOtherDept) return false;
    return DEPT_KEYWORDS[dept].test(`${p.nombre || ''} ${p.desc || ''}`);
  };

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!isProductActive(p)) return false;
      if (onlyWishlist && !wishlist.includes(p.id)) return false;
      if (!matchesDepartment(p, departmentFilter)) return false;
      const catName = (p.cat || 'General').trim() || 'General';
      if (category !== 'Todas' && catName !== category) return false;
      if (!q) return true;
      return (
        p.nombre.toLowerCase().includes(q) ||
        catName.toLowerCase().includes(q) ||
        (p.desc || '').toLowerCase().includes(q)
      );
    });
  }, [products, category, departmentFilter, search, onlyWishlist, wishlist]);

  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const cartTotal = cart.reduce((sum, i) => sum + i.product.precio * i.qty, 0);

  const cartUpsellProducts = useMemo(() => {
    if (cart.length === 0) return [];
    const inCartIds = new Set(cart.map((i) => i.product.id));
    const cartCats = new Set(
      cart.map((i) => (i.product.cat || 'General').trim().toLowerCase())
    );
    return [...activeCatalogProducts]
      .filter((p) => p.stock > 0 && !inCartIds.has(p.id))
      .sort((a, b) => {
        const aSameCat = cartCats.has((a.cat || 'General').trim().toLowerCase()) ? 1 : 0;
        const bSameCat = cartCats.has((b.cat || 'General').trim().toLowerCase()) ? 1 : 0;
        const aScore = aSameCat * 2 + (a.destacado ? 1 : 0);
        const bScore = bSameCat * 2 + (b.destacado ? 1 : 0);
        return bScore - aScore || a.precio - b.precio;
      })
      .slice(0, 2);
  }, [activeCatalogProducts, cart]);

  const relatedDetailProducts = useMemo(() => {
    if (!detailProduct) return [];
    const targetCat = (detailProduct.cat || 'General').trim().toLowerCase();
    return [...activeCatalogProducts]
      .filter((p) => p.id !== detailProduct.id && p.stock > 0)
      .sort((a, b) => {
        const aSameCat = (a.cat || 'General').trim().toLowerCase() === targetCat ? 1 : 0;
        const bSameCat = (b.cat || 'General').trim().toLowerCase() === targetCat ? 1 : 0;
        return (
          bSameCat - aSameCat ||
          Number(Boolean(b.destacado)) - Number(Boolean(a.destacado))
        );
      })
      .slice(0, 3);
  }, [activeCatalogProducts, detailProduct]);

  const deptCities = useMemo(
    () => getCitiesByDepartment(deliveryDepartment),
    [deliveryDepartment]
  );
  const effectiveDeliveryCity =
    deliveryCity === '__otra__' ? customCity.trim() : deliveryCity;

  const baseShippingQuote = useMemo(
    () =>
      calculateShippingQuote({
        subtotal: cartTotal,
        deliveryType,
        destinationCity: effectiveDeliveryCity,
        destinationDepartment: deliveryDepartment,
        empresa,
        skipFreeShipping: true,
      }),
    [cartTotal, deliveryType, effectiveDeliveryCity, deliveryDepartment, empresa]
  );

  const freeShippingCheckQuote = useMemo(
    () =>
      calculateShippingQuote({
        subtotal: cartTotal,
        deliveryType,
        destinationCity: effectiveDeliveryCity,
        destinationDepartment: deliveryDepartment,
        empresa,
        skipFreeShipping: false,
      }),
    [cartTotal, deliveryType, effectiveDeliveryCity, deliveryDepartment, empresa]
  );

  const couponPct = Math.min(50, Math.max(0, Number(shippingCfg.cuponPorcentaje || 0)));
  const couponMin = Math.max(0, Number(shippingCfg.cuponMinimo || 0));
  const couponValidByAmount = Boolean(
    shippingCfg.cuponActivo && appliedCouponCode && cartTotal >= couponMin && couponPct > 0
  );
  const couponSavings = couponValidByAmount ? Math.round(cartTotal * (couponPct / 100)) : 0;
  const qualifiesForFreeShipping = freeShippingCheckQuote.esGratisPorMonto;
  const shippingSavings = qualifiesForFreeShipping ? baseShippingQuote.costoEnvio : 0;
  const conflictBothEligible =
    !shippingCfg.acumularCuponYEnvioGratis && couponValidByAmount && qualifiesForFreeShipping;
  const resolvedBenefit: 'coupon' | 'free_shipping' | 'none' = conflictBothEligible
    ? benefitChoice === 'free_shipping'
      ? 'free_shipping'
      : benefitChoice === 'coupon'
      ? 'coupon'
      : couponSavings >= shippingSavings
      ? 'coupon'
      : 'free_shipping'
    : couponValidByAmount
    ? 'coupon'
    : qualifiesForFreeShipping
    ? 'free_shipping'
    : 'none';

  const effectiveDiscount =
    conflictBothEligible && resolvedBenefit === 'free_shipping' ? 0 : couponSavings;
  const effectiveCouponCode =
    effectiveDiscount > 0 && appliedCouponCode ? appliedCouponCode : undefined;
  const skipFreeShippingForQuote =
    effectiveDiscount > 0 && !shippingCfg.acumularCuponYEnvioGratis;

  const shippingQuote = useMemo(
    () =>
      calculateShippingQuote({
        subtotal: cartTotal,
        deliveryType,
        destinationCity: effectiveDeliveryCity,
        destinationDepartment: deliveryDepartment,
        empresa,
        skipFreeShipping: skipFreeShippingForQuote,
      }),
    [
      cartTotal,
      deliveryType,
      effectiveDeliveryCity,
      deliveryDepartment,
      empresa,
      skipFreeShippingForQuote,
    ]
  );
  const orderTotal = Math.max(0, cartTotal - effectiveDiscount) + shippingQuote.costoEnvio;

  const checkoutWaUrl = useMemo(() => {
    if (cart.length === 0) return null;
    const itemLines = cart.map(
      (i) => `- ${i.qty}× ${i.product.nombre}: ${formatCOP(i.product.precio * i.qty)}`
    );
    const citySummary =
      deliveryType === 'Recoger en tienda física'
        ? `Recoger en tienda (${displayAddress})`
        : `${effectiveDeliveryCity || shippingQuote.ciudadNormalizada}, ${deliveryDepartment}${
            deliveryAddress.trim() ? ` · Dir: ${deliveryAddress.trim()}` : ''
          }`;
    const msg = [
      `Hola ${displayStoreName}, quiero terminar mi compra y enviar el ticket de pago:`,
      '',
      ...itemLines,
      effectiveDiscount > 0 && effectiveCouponCode
        ? `Cupón ${effectiveCouponCode}: -${formatCOP(effectiveDiscount)}`
        : '',
      deliveryType === 'Recoger en tienda física'
        ? 'Entrega: Recoger en tienda ($0)'
        : shippingQuote.alCobro
        ? `Envío: Al cobro (${shippingQuote.ciudadNormalizada})`
        : `Envío: ${shippingQuote.costoEnvio === 0 ? 'Gratis' : formatCOP(shippingQuote.costoEnvio)}`,
      `Total a pagar: ${formatCOP(orderTotal)}`,
      `Forma de pago: ${effectivePaymentMethod}`,
      `Entrega: ${citySummary}`,
      customerName.trim() ? `Nombre: ${customerName.trim()}` : '',
      customerDocId.trim() ? `Cédula / NIT: ${customerDocId.trim()}` : '',
      customerPhone.trim() ? `Celular: ${customerPhone.trim()}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    return buildWhatsAppUrl(waPhone, msg);
  }, [
    cart,
    deliveryType,
    displayAddress,
    effectiveDeliveryCity,
    shippingQuote.ciudadNormalizada,
    shippingQuote.alCobro,
    shippingQuote.costoEnvio,
    deliveryDepartment,
    deliveryAddress,
    displayStoreName,
    effectiveDiscount,
    effectiveCouponCode,
    orderTotal,
    effectivePaymentMethod,
    customerName,
    customerDocId,
    customerPhone,
    waPhone,
  ]);

  useEffect(() => {
    if (!shippingCfg.cuponActivo || cart.length === 0) {
      setAppliedCouponCode(null);
      setCouponFeedback(null);
      setBenefitChoice('auto');
    }
  }, [shippingCfg.cuponActivo, cart.length]);

  const handleApplyCoupon = async () => {
    const code = couponInput.trim().toUpperCase();
    if (!shippingCfg.cuponActivo) {
      setCouponFeedback({tone: 'error', text: 'Esta tienda no tiene cupones activos.'});
      return;
    }
    if (!code) {
      setCouponFeedback({tone: 'error', text: 'Escribe el código del cupón.'});
      return;
    }
    const cfgCode = (shippingCfg.cuponCodigo || 'BIENVENIDO10').trim().toUpperCase();
    if (code !== cfgCode) {
      setAppliedCouponCode(null);
      setCouponFeedback({tone: 'error', text: 'Código de cupón inválido.'});
      return;
    }
    if (cartTotal < couponMin) {
      setAppliedCouponCode(null);
      setCouponFeedback({
        tone: 'error',
        text: `Este cupón aplica para compras desde ${formatCOP(couponMin)}.`,
      });
      return;
    }
    if (
      shippingCfg.cuponSoloPrimeraCompra !== false &&
      customerPhone.replace(/\D/g, '').length < 7 &&
      !customerEmail.trim()
    ) {
      setCouponFeedback({
        tone: 'error',
        text: 'Ingresa primero tu celular o correo arriba para validar tu primera compra.',
      });
      return;
    }

    setCouponChecking(true);
    setCouponFeedback(null);
    try {
      const check = await checkFirstPurchaseCouponCloud({
        empresaId: empresa.id,
        codigo: code,
        tel: customerPhone,
        email: customerEmail,
      });
      if (!check.eligible) {
        setAppliedCouponCode(null);
        setCouponFeedback({
          tone: 'error',
          text: check.reason || 'Este cupón no aplica para este pedido.',
        });
        return;
      }
      setAppliedCouponCode(code);
      setBenefitChoice('auto');
      setCouponFeedback({
        tone: 'success',
        text: `Cupón ${code} aplicado (${couponPct}% de descuento).`,
      });
    } finally {
      setCouponChecking(false);
    }
  };

  const addToCart = (product: Product, quantityToAdd = 1) => {
    if (product.stock <= 0) {
      onNotify('Producto temporalmente agotado', 'error');
      return;
    }
    recordStorefrontUxEvent(empresa.id, 'click', 'product_card', {
      productId: product.id,
    });
    const safeDelta = Math.max(1, Math.min(product.stock, Math.floor(quantityToAdd)));
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        const nextQty = Math.min(product.stock, existing.qty + safeDelta);
        if (nextQty === existing.qty) return prev;
        return prev.map((i) => (i.product.id === product.id ? {...i, qty: nextQty} : i));
      }
      return [...prev, {product, qty: safeDelta}];
    });
    onNotify(
      safeDelta > 1
        ? `${safeDelta} × ${product.nombre} agregados al carrito`
        : `${product.nombre} agregado al carrito`,
      'success'
    );
  };

  const changeQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => (i.product.id === id ? {...i, qty: Math.min(i.product.stock, i.qty + delta)} : i))
        .filter((i) => i.qty > 0)
    );
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    const phoneDigits = customerPhone.replace(/\D/g, '');
    if (phoneDigits.length < 7) {
      onNotify('Ingresa un número de celular / WhatsApp válido (mínimo 7 dígitos).', 'error');
      return;
    }
    if (
      deliveryType === 'Envío a domicilio' &&
      deliveryCity === '__otra__' &&
      customCity.trim().length < 2
    ) {
      onNotify('Escribe el nombre del municipio de destino.', 'error');
      return;
    }
    if (deliveryType === 'Envío a domicilio' && deliveryAddress.trim().length < 5) {
      onNotify('Ingresa una dirección de entrega completa con barrio o referencias.', 'error');
      return;
    }
    if (!privacyAccepted) {
      onNotify(
        'Debes autorizar el tratamiento de tus datos personales (Ley 1581 de 2012) para confirmar el pedido.',
        'error'
      );
      return;
    }
    setSubmitting(true);
    try {
      if (effectiveCouponCode && shippingCfg.cuponSoloPrimeraCompra !== false) {
        const recheck = await checkFirstPurchaseCouponCloud({
          empresaId: empresa.id,
          codigo: effectiveCouponCode,
          tel: customerPhone,
          email: customerEmail,
        });
        if (!recheck.eligible) {
          setAppliedCouponCode(null);
          const msg = recheck.reason || 'El cupón aplica únicamente en tu primera compra web.';
          setCouponFeedback({tone: 'error', text: msg});
          onNotify(msg, 'error');
          return;
        }
      }

      const cleanName = customerName.trim() || 'Comprador Tienda Online';
      const cleanDocId = customerDocId.trim();
      const cleanPhone = customerPhone.trim();
      const cleanEmail = customerEmail.trim();
      const cleanCity =
        deliveryType === 'Recoger en tienda física'
          ? (empresa.ciudad || '').trim()
          : [effectiveDeliveryCity || shippingQuote.ciudadNormalizada, deliveryDepartment]
              .filter(Boolean)
              .join(', ');
      const cleanDir =
        deliveryType === 'Recoger en tienda física'
          ? `Recoger en tienda (${[empresa.direccion, empresa.ciudad].filter(Boolean).join(', ') || 'Sede principal'})`
          : deliveryAddress.trim();

      const docLabel = cleanDocId ? ` · CC/NIT: ${cleanDocId}` : '';
      const phoneLabel = cleanPhone ? ` · Cel: ${cleanPhone}` : '';
      const couponLabel =
        effectiveDiscount > 0 && effectiveCouponCode
          ? ` · Cupón ${effectiveCouponCode}: -${formatCOP(effectiveDiscount)}`
          : '';
      const shippingLabel =
        deliveryType === 'Recoger en tienda física'
          ? ''
          : shippingQuote.alCobro
          ? ' · Envío: Flete al cobro'
          : shippingQuote.costoEnvio > 0
          ? ` · ${shippingQuote.etiqueta}: ${formatCOP(shippingQuote.costoEnvio)}`
          : ' · Envío gratis';
      const deliveryNotes =
        deliveryType === 'Recoger en tienda física'
          ? `Recoger en tienda física (${[empresa.direccion, empresa.ciudad].filter(Boolean).join(', ') || 'Sede principal'})${couponLabel}${docLabel}${phoneLabel}`
          : `Envío: ${[cleanCity, cleanDir].filter(Boolean).join(' · ') || 'Por confirmar'}${shippingLabel}${couponLabel}${docLabel}${phoneLabel}`;

      const createdSale = await onPlaceOnlineOrder({
        items: cart,
        customer: null,
        discount: effectiveDiscount,
        couponCode: effectiveCouponCode,
        shippingCost: shippingQuote.costoEnvio,
        shippingCity:
          deliveryType === 'Recoger en tienda física'
            ? undefined
            : effectiveDeliveryCity || shippingQuote.ciudadNormalizada,
        distanciaKm:
          deliveryType === 'Recoger en tienda física'
            ? 0
            : shippingQuote.distanciaKm,
        paymentMethod: effectivePaymentMethod,
        cashReceived: orderTotal,
        customerNameOverride: cleanName,
        transportadora: deliveryType === 'Recoger en tienda física' ? 'Recoger en tienda' : undefined,
        deliveryNotes,
        customerInfo: {
          nombre: cleanName,
          tel: cleanPhone,
          email: cleanEmail || undefined,
          ciudad: cleanCity || undefined,
          dir: cleanDir || undefined,
        },
      });
      if (createdSale) {
        const summary: PublicOrderTrackingResult = {
          id: createdSale.id,
          orden: createdSale.orden,
          fecha: createdSale.fecha,
          hora: createdSale.hora,
          estado: createdSale.estado,
          pago: createdSale.pago,
          total: createdSale.total,
          envio: createdSale.envio,
          ciudadDestino: createdSale.ciudadDestino || cleanCity,
          transportadora: createdSale.transportadora,
          guia: createdSale.guia,
          entregaTipo: deliveryType === 'Recoger en tienda física' ? 'tienda' : 'domicilio',
          items: (createdSale.items || []).map((it) => ({
            nombre: it.nombre,
            qty: it.qty,
          })),
        };
        setTrackedOrders((prev) => {
          const next = [summary, ...prev.filter((o) => o.id !== summary.id)].slice(0, 15);
          try {
            localStorage.setItem(
              `yabi_storefront_orders_v1_${empresa.id}`,
              JSON.stringify(next)
            );
          } catch {
            // ignore
          }
          return next;
        });
      }

      setCart([]);
      setAppliedCouponCode(null);
      setCouponInput('');
      setCouponFeedback(null);
      setBenefitChoice('auto');
      setCustomerName('');
      setCustomerDocId('');
      setCustomerPhone('');
      setCustomerEmail('');
      setPrivacyAccepted(false);
      setCustomCity('');
      setDeliveryAddress('');
      setCartOpen(false);

      if (
        createdSale &&
        (effectivePaymentMethod === 'Wompi' ||
          effectivePaymentMethod === 'PSE' ||
          effectivePaymentMethod === 'Tarjeta') &&
        isValidWompiPublicKey(empresa.wompiPublicKey)
      ) {
        onNotify('Redirigiendo al pago seguro en Wompi…', 'info');
        const wompiRes = await startWompiWebCheckout({
          publicKey: empresa.wompiPublicKey!,
          reference: createdSale.id,
          amountCOP: createdSale.total,
          redirectUrl: getStoreShareUrl(),
          customerEmail: cleanEmail,
          customerName: cleanName,
          customerPhone: cleanPhone,
        });
        if (!wompiRes.redirected && wompiRes.reason) {
          onNotify(
            'Pedido registrado. Puedes completar el pago desde tu comprobante o por WhatsApp.',
            'info'
          );
        }
      } else if (
        effectivePaymentMethod === 'Nequi' ||
        effectivePaymentMethod === 'Transferencia'
      ) {
        onNotify(
          'Pedido reservado. Realiza el pago y envía tu ticket por WhatsApp para despachar el envío.',
          'info'
        );
      }
    } catch (err: unknown) {
      const errMsg =
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo confirmar tu pedido. Intenta de nuevo o envíalo por WhatsApp.';
      if (!/No se pudo completar|Sin conexión|stock|cupón/i.test(errMsg)) {
        onNotify(errMsg, 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const departmentLabelMap: Record<DepartmentFilter, string> = {
    all: 'Todo el catálogo',
    tecnologia: 'Tecnología',
    hogar: 'Hogar',
    limpieza: 'Limpieza',
    ofertas: 'Ofertas y destacados',
  };

  return (
    <div
      data-store-theme={activeTheme}
      className="yabi-store-canvas min-h-screen w-full text-[#233345] transition-colors duration-200"
    >
      {/* Unified Cozy Commercial Header */}
      <header className="sticky top-0 z-30">
        {/* Top Utility & Brand Strip */}
        <div
          className={
            isAzul
              ? 'bg-[#FBF8F3]/95 backdrop-blur-md text-[#233345] border-b border-[#DFD4C3] shadow-[0_6px_22px_-16px_rgba(35,51,69,0.16)]'
              : 'bg-[#FBF8F3]/96 backdrop-blur-md text-[#233345] border-b border-[#DFD4C3] shadow-[0_4px_18px_-14px_rgba(35,51,69,0.12)]'
          }
        >
          <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3 lg:gap-5">
            {/* Brand Logo + Slogan */}
            <a
              href="#web-inicio"
              onClick={(e) => {
                e.preventDefault();
                handleSelectDepartment('all');
              }}
              className="flex items-center gap-3 min-w-0 shrink-0 group"
            >
              {resolveEmpresaLogo(empresa) ? (
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden shrink-0 transition-transform duration-200 group-hover:scale-[1.04] bg-[#E7EEF6] border-2 border-[#DFD4C3] shadow-sm">
                  <img
                    src={resolveEmpresaLogo(empresa)!}
                    alt={`Logo ${displayStoreName}`}
                    className="w-full h-full object-cover scale-[1.06]"
                  />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-full flex items-center justify-center font-display font-semibold text-sm tracking-tight shrink-0 transition-transform duration-200 group-hover:scale-[1.03] bg-[#E7EEF6] border border-[#8AA1B8]/45 text-[#233345] shadow-sm">
                  DY
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-display text-lg sm:text-xl font-semibold tracking-tight whitespace-nowrap text-[#233345]">
                    {isYabiMainStore ? "Digital Ya'bi" : displayStoreName}
                  </span>
                </div>
                <p className="text-[11px] font-medium tracking-wide leading-tight whitespace-nowrap text-[#5A738E]">
                  en YA&apos;BY STORE · Alegría que se Expande
                </p>
              </div>
            </a>

            {/* Desktop Prominent Search Bar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                recordStorefrontUxEvent(empresa.id, 'click', 'search');
                scrollToSection('web-catalogo');
              }}
              onMouseEnter={() => trackZoneHover('search')}
              className="hidden md:flex flex-1 max-w-xl items-center relative"
            >
              <Search className="w-4 h-4 absolute left-3.5 pointer-events-none text-[#556577]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tecnología, hogar, limpieza o productos…"
                aria-label="Buscar productos en la tienda"
                className="w-full h-10 pl-10 pr-24 rounded-full text-sm outline-none transition-all bg-[#F3ECE1]/85 text-[#233345] placeholder:text-[#556577] border border-[#DFD4C3] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#D5E2F0]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-[82px] p-1 text-[#556577] hover:text-[#233345]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                className="absolute right-1.5 h-7 px-3.5 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Buscar
              </button>
            </form>

            {/* Right Header Action Controls */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Theme Switcher */}
              <div
                role="group"
                aria-label="Selector de tema visual"
                className="inline-flex items-center p-0.5 rounded-full border bg-[#F3ECE1] border-[#DFD4C3]"
              >
                <button
                  type="button"
                  onClick={() => handleThemeSwitch('azul')}
                  aria-pressed={isAzul}
                  title="Tema 1: Crema Azul Acogedor"
                  className={`min-h-[32px] px-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
                    isAzul
                      ? 'bg-[#E7EEF6] text-[#233345] border border-[#8AA1B8]/40 shadow-xs'
                      : 'text-[#556577] hover:text-[#233345]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 text-[#5A738E] shrink-0" />
                  <span className="hidden xl:inline">Crema Azul</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeSwitch('gris')}
                  aria-pressed={!isAzul}
                  title="Tema 2: Beige Minimalista"
                  className={`min-h-[32px] px-2.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
                    !isAzul
                      ? 'bg-[#FBF8F3] text-[#233345] border border-[#DFD4C3] shadow-xs'
                      : 'text-[#556577] hover:text-[#233345]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 text-[#5A738E] shrink-0" />
                  <span className="hidden xl:inline">Beige</span>
                </button>
              </div>

              {/* WhatsApp Quick Access */}
              {generalWaUrl && (
                <a
                  href={generalWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Asesoría rápida por WhatsApp"
                  className="min-h-[38px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors bg-[#2E6F56]/12 hover:bg-[#2E6F56] border border-[#2E6F56]/30 text-[#2E6F56] hover:text-[#FBF8F3]"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">WhatsApp</span>
                </a>
              )}

              {/* User Account Access */}
              {onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  title={userProfile ? `Cuenta: ${userProfile.nombre}` : 'Acceso de usuario'}
                  className="min-h-[38px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors bg-[#F3ECE1] hover:bg-[#E8DEC9] border border-[#DFD4C3] text-[#233345]"
                >
                  {userProfile ? (
                    <UserCheck className="w-4 h-4 shrink-0 text-[#2E6F56]" />
                  ) : (
                    <User className="w-4 h-4 shrink-0 text-[#5A738E]" />
                  )}
                  <span className="hidden lg:inline max-w-[100px] truncate">
                    {userProfile ? userProfile.nombre : 'Cuenta'}
                  </span>
                </button>
              )}

              {/* Cart Button */}
              <button
                type="button"
                onClick={() => {
                  recordStorefrontUxEvent(empresa.id, 'click', 'cart');
                  setCartOpen(true);
                }}
                onMouseEnter={() => trackZoneHover('cart')}
                aria-label={`Abrir carrito (${cartCount} artículos)`}
                className="min-h-[38px] px-3.5 rounded-full text-xs sm:text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-all active:scale-[0.98] bg-[#E7EEF6] hover:bg-[#D5E2F0] border border-[#8AA1B8]/40 text-[#233345]"
              >
                <ShoppingCart className="w-4 h-4 shrink-0 text-[#233345]" />
                <span className="inline-flex items-center justify-center rounded-full bg-[#233345] px-1.5 min-w-[18px] h-[18px] text-[10px] font-mono font-bold text-[#FBF8F3] tabular-nums">
                  {cartCount}
                </span>
                {cartTotal > 0 && (
                  <span className="hidden sm:inline font-mono tabular-nums text-xs text-[#233345]">
                    {formatCOP(cartTotal)}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Mobile Search Bar Row */}
          <div className="md:hidden px-4 pb-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                recordStorefrontUxEvent(empresa.id, 'click', 'search');
                scrollToSection('web-catalogo');
              }}
              className="relative flex items-center"
            >
              <Search className="w-4 h-4 absolute left-3.5 pointer-events-none text-[#556577]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Buscar en ${displayStoreName}…`}
                aria-label="Buscar productos"
                className="w-full h-10 pl-10 pr-20 rounded-full text-sm outline-none bg-[#F3ECE1]/85 text-[#233345] placeholder:text-[#556577] border border-[#DFD4C3] focus:bg-[#FBF8F3]"
              />
              <button
                type="submit"
                className="absolute right-1.5 h-7 px-3 rounded-full bg-[#233345] text-[#FBF8F3] text-xs font-semibold"
              >
                Ir
              </button>
            </form>
          </div>
        </div>

        {/* Navigation Menu Bar */}
        <nav
          aria-label="Menú principal de la tienda"
          className="bg-[#FBF8F3]/95 backdrop-blur-md border-b border-[#DFD4C3]"
        >
          <div className="max-w-[1380px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-4 min-h-[46px] overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm font-medium">
              {[
                {id: 'all' as DepartmentFilter, label: 'Inicio'},
                {id: 'tecnologia' as DepartmentFilter, label: 'Tecnología'},
                {id: 'hogar' as DepartmentFilter, label: 'Hogar'},
                {id: 'limpieza' as DepartmentFilter, label: 'Limpieza'},
                {id: 'ofertas' as DepartmentFilter, label: 'Ofertas'},
              ].map((item) => {
                const isActive = departmentFilter === item.id && category === 'Todas';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectDepartment(item.id)}
                    className={`min-h-[34px] px-3.5 rounded-full whitespace-nowrap shrink-0 transition-colors ${
                      isActive
                        ? 'bg-[#233345] text-[#FBF8F3] font-semibold shadow-xs'
                        : 'text-[#556577] hover:text-[#233345] hover:bg-[#F3ECE1]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}

              {/* Dynamic Categories Dropdown */}
              <div ref={navCatRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={navCatOpen}
                  onClick={() => setNavCatOpen((prev) => !prev)}
                  className={`min-h-[34px] px-3.5 rounded-full whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors ${
                    category !== 'Todas' || navCatOpen
                      ? 'bg-[#E7EEF6] text-[#233345] font-semibold border border-[#8AA1B8]/45'
                      : 'text-[#556577] hover:text-[#233345] hover:bg-[#F3ECE1]'
                  }`}
                >
                  <span>{category === 'Todas' ? 'Categorías' : category}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-150 ${
                      navCatOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {navCatOpen && (
                  <div
                    role="menu"
                    aria-label="Menú desplegable por categoría"
                    className="fixed sm:absolute left-4 sm:left-0 top-[110px] sm:top-full mt-1.5 z-50 min-w-[230px] w-64 max-h-80 overflow-y-auto rounded-2xl border border-[#DFD4C3] bg-[#FBF8F3] shadow-xl p-1.5 space-y-0.5"
                  >
                    {categoryOptions.map((opt) => {
                      const selected = opt.name === category;
                      return (
                        <button
                          key={opt.name}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setCategory(opt.name);
                            setDepartmentFilter('all');
                            setNavCatOpen(false);
                            scrollToSection('web-catalogo');
                          }}
                          className={`w-full min-h-[38px] px-3 py-2 rounded-xl text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors ${
                            selected
                              ? 'bg-[#E7EEF6] text-[#233345] font-semibold'
                              : 'text-[#233345] hover:bg-[#F3ECE1]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Check
                              className={`w-3.5 h-3.5 shrink-0 ${
                                selected ? 'opacity-100 text-[#233345]' : 'opacity-0'
                              }`}
                            />
                            <span className="truncate">
                              {opt.name === 'Todas' ? 'Todas las categorías' : opt.name}
                            </span>
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-[#556577] shrink-0">
                            {opt.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => scrollToSection('web-contacto')}
                className="min-h-[34px] px-3.5 rounded-full whitespace-nowrap shrink-0 text-[#556577] hover:text-[#233345] hover:bg-[#F3ECE1] transition-colors"
              >
                Contacto
              </button>

              <button
                type="button"
                onClick={() => {
                  setTrackLookupError(null);
                  setTrackOpen(true);
                }}
                className="min-h-[34px] px-3.5 rounded-full whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 text-[#233345] bg-[#E7EEF6] hover:bg-[#D5E2F0] border border-[#8AA1B8]/40 font-semibold transition-colors"
              >
                <PackageCheck className="w-3.5 h-3.5 shrink-0 text-[#5A738E]" />
                <span>Seguir pedido</span>
                {trackedOrders.length > 0 && (
                  <span className="font-mono text-[11px] font-bold tabular-nums">
                    ({trackedOrders.length})
                  </span>
                )}
              </button>
            </div>

            {/* Subtle right indicator */}
            <div className="hidden lg:flex items-center gap-3 text-xs shrink-0 text-[#556577]">
              {!isOnline && (
                <span className="text-amber-700 font-semibold">Modo offline activo</span>
              )}
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Truck className="w-3.5 h-3.5 text-[#5A738E]" />
                Envíos a toda Colombia
              </span>
            </div>
          </div>
        </nav>
      </header>

      {/* Main Storefront Content Container */}
      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 pt-6 sm:pt-8 space-y-12 pb-24 lg:pb-16">
        {/* Promo / Coupon Notification Strip (Only when active in store config) */}
        {(shippingCfg.cuponActivo || (shippingCfg.envioGratisDesde || 0) > 0) && (
          <div className="rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-xs">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[#233345]">
              {shippingCfg.cuponActivo && couponPct > 0 && (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Tag className="w-3.5 h-3.5 text-[#5A738E] shrink-0" />
                  <span>
                    Cupón{' '}
                    <strong className="font-mono text-[#233345]">
                      {shippingCfg.cuponCodigo || 'BIENVENIDO10'}
                    </strong>
                    : {couponPct}% en tu {shippingCfg.cuponSoloPrimeraCompra !== false ? '1ª compra web' : 'compra'}
                    {couponMin > 0 ? ` desde ${formatCOP(couponMin)}` : ''}
                  </span>
                </span>
              )}
              {(shippingCfg.envioGratisDesde || 0) > 0 && (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Truck className="w-3.5 h-3.5 text-[#2E6F56] shrink-0" />
                  <span>
                    Envío gratis{' '}
                    {shippingCfg.envioGratisSoloCiudadBase !== false
                      ? `en ${shippingCfg.ciudadBase}`
                      : 'nacional'}{' '}
                    desde {formatCOP(shippingCfg.envioGratisDesde || 0)}
                  </span>
                </span>
              )}
              {shippingCfg.cuponActivo &&
                (shippingCfg.envioGratisDesde || 0) > 0 &&
                !shippingCfg.acumularCuponYEnvioGratis && (
                  <span className="text-[11px] text-[#556577]">
                    (Un beneficio por compra)
                  </span>
                )}
            </div>
            {shippingCfg.cuponActivo && couponPct > 0 && (
              <button
                type="button"
                onClick={async () => {
                  const code = (shippingCfg.cuponCodigo || 'BIENVENIDO10').trim().toUpperCase();
                  setCouponInput(code);
                  try {
                    await navigator.clipboard.writeText(code);
                    onNotify(`Cupón ${code} copiado. Úsalo en tu carrito.`, 'success');
                  } catch {
                    onNotify(`Código del cupón: ${code}`, 'info');
                  }
                }}
                className="min-h-[30px] px-3 rounded-full border border-[#DFD4C3] bg-[#E7EEF6] text-[#233345] font-mono text-[11px] font-bold hover:bg-[#D5E2F0] transition-colors shrink-0"
              >
                Copiar {shippingCfg.cuponCodigo || 'BIENVENIDO10'}
              </button>
            )}
          </div>
        )}

        {/* Hero Section (Minimalist Cozy Cream-Blue & Beige) */}
        <section id="web-inicio" className="scroll-mt-28 space-y-5">
          <div
            style={{background: 'var(--yb-hero-bg)'}}
            onMouseEnter={() => trackZoneHover('hero_cta')}
            className="border border-[#DFD4C3] rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-center text-[#233345] shadow-[0_18px_40px_-24px_rgba(35,51,69,0.22)]"
          >
            {/* Left Commercial Copy */}
            <div className="lg:col-span-6 p-6 sm:p-9 lg:p-12 flex flex-col justify-center gap-6">
              <div className="space-y-4">
                <div className="inline-flex items-center gap-2 rounded-full border border-[#8AA1B8]/45 bg-[#FBF8F3]/85 px-3.5 py-1.5 text-xs font-medium text-[#5A738E] w-fit">
                  <Sparkles className="w-3.5 h-3.5 text-[#5A738E] shrink-0" />
                  <span>
                    {activeBanner ? activeBanner.titulo : `${displayStoreName} en YA'BY STORE · Envío nacional`}
                  </span>
                </div>

                <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold text-[#233345] tracking-tight leading-[1.12] [text-wrap:balance]">
                  Tecnología, hogar y esencia minimalista para tu día
                </h1>

                <p className="text-sm sm:text-base text-[#556577] leading-relaxed max-w-[52ch]">
                  {activeBanner?.subtitulo
                    ? activeBanner.subtitulo
                    : 'Una curaduría acogedora de audio inalámbrico, iluminación inteligente, accesorios para el hogar y esenciales cotidianos con garantía directa.'}
                </p>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-[#556577]">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#5A738E]" />
                    {displayAddress}
                  </span>
                  <a
                    href={`tel:${displayPhone.replace(/[^+\d]/g, '')}`}
                    className="inline-flex items-center gap-1.5 font-mono tabular-nums hover:text-[#233345] transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#5A738E]" />
                    {displayPhone}
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    recordStorefrontUxEvent(empresa.id, 'click', 'hero_cta');
                    scrollToSection('web-catalogo');
                  }}
                  className="min-h-[46px] px-6 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm transition-all active:scale-[0.98]"
                >
                  <span>{activeBanner?.cta || 'Explorar colección'}</span>
                  <ArrowDownRight className="w-4 h-4" />
                </button>

                {generalWaUrl && (
                  <a
                    href={generalWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] px-5 rounded-full bg-[#FBF8F3]/90 hover:bg-[#E7EEF6] border border-[#8AA1B8]/50 text-[#233345] text-sm font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 text-[#2E6F56]" />
                    WhatsApp Directo
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => handleCopyShareLink()}
                  className="min-h-[46px] px-4 rounded-full border border-[#DFD4C3] bg-[#F3ECE1]/80 hover:bg-[#E8DEC9] text-[#233345] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#5A738E]" />
                  Compartir tienda
                </button>
              </div>

              <div className="grid grid-cols-3 gap-4 border-t border-[#DFD4C3] pt-5 max-w-md">
                <div>
                  <p className="font-mono text-lg sm:text-xl font-semibold text-[#233345] tabular-nums">
                    {activeCatalogProducts.length || '+12'}
                  </p>
                  <p className="text-[11px] sm:text-xs text-[#556577]">Productos en vivo</p>
                </div>
                <div>
                  <p className="font-mono text-lg sm:text-xl font-semibold text-[#233345]">12 meses</p>
                  <p className="text-[11px] sm:text-xs text-[#556577]">Garantía directa</p>
                </div>
                <div>
                  <p className="font-mono text-lg sm:text-xl font-semibold text-[#233345]">Hoy</p>
                  <p className="text-[11px] sm:text-xs text-[#556577]">Despacho {shippingCfg.ciudadBase}</p>
                </div>
              </div>
            </div>

            {/* Right Cozy Visual Showcase */}
            <div className="lg:col-span-6 p-5 sm:p-8 lg:p-10 flex flex-col justify-center gap-3">
              {activeBanner && sanitizeImageSrc(activeBanner.img) ? (
                <div className="space-y-3">
                  <div className="aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#8AA1B8]/40 bg-[#F3ECE1] shadow-sm">
                    <img
                      src={sanitizeImageSrc(activeBanner.img) || bannerCozyImg}
                      alt={activeBanner.titulo || displayStoreName}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex items-center justify-between px-1 text-xs text-[#556577]">
                    <span className="truncate font-medium">
                      Destacado · {activeBanner.titulo}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        recordStorefrontUxEvent(empresa.id, 'click', 'hero_cta');
                        scrollToSection('web-catalogo');
                      }}
                      className="font-semibold text-[#233345] hover:underline whitespace-nowrap shrink-0"
                    >
                      Ver productos →
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#8AA1B8]/40 bg-[#F3ECE1] shadow-sm">
                    <img
                      src={heroCozyImg}
                      alt="Colección YA’BI — Tecnología, hogar y esencia minimalista"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-[1.03]"
                    />
                  </div>
                  <div className="flex items-center justify-between px-1 text-xs text-[#556577]">
                    <span>Colección Hogar &amp; Tech · Stock inmediato</span>
                    <button
                      type="button"
                      onClick={() => {
                        recordStorefrontUxEvent(empresa.id, 'click', 'hero_cta');
                        scrollToSection('web-catalogo');
                      }}
                      className="font-semibold text-[#233345] hover:underline"
                    >
                      Explorar colección →
                    </button>
                  </div>
                  {featuredProduct && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalImgPressed(false);
                        openDetailModal(featuredProduct);
                      }}
                      className="w-full px-4 py-2.5 rounded-2xl border border-[#DFD4C3] bg-[#FBF8F3]/95 hover:bg-[#F7F3EC] hover:border-[#8AA1B8] flex items-center justify-between gap-3 text-left transition-all shadow-xs"
                    >
                      <div className="min-w-0 flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl overflow-hidden border border-[#DFD4C3] shrink-0 bg-[#F3ECE1]">
                          <ProductImage
                            src={getProductGallery(featuredProduct)[0]}
                            alt={featuredProduct.nombre}
                            category={featuredProduct.cat}
                            fit="contain"
                            tone="studio"
                            flush
                            className="w-full h-full"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-[#5A738E]">
                            Producto recomendado
                          </p>
                          <p className="text-xs sm:text-sm font-semibold text-[#233345] truncate">
                            {featuredProduct.nombre}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold font-mono tabular-nums text-[#233345]">
                          {formatCOP(featuredProduct.precio)}
                        </p>
                        <span className="text-[11px] font-medium text-[#5A738E]">
                          Ver detalle →
                        </span>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4-Column Service Trust Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#DFD4C3] rounded-2xl bg-[#F7F3EC] divide-y lg:divide-y-0 lg:divide-x divide-[#DFD4C3] shadow-xs">
            <div className="p-4 space-y-1">
              <p className="text-xs text-[#556577] flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#5A738E] shrink-0" />
                <span>Domicilio en {shippingCfg.ciudadBase}</span>
              </p>
              <p className="text-sm font-bold font-mono tabular-nums text-[#233345]">
                {formatCOP(shippingCfg.domicilioLocal)}
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs text-[#556577] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#5A738E] shrink-0" />
                <span>Envíos nacionales</span>
              </p>
              <p className="text-sm font-semibold text-[#233345]">
                Cálculo automático por ciudad
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs text-[#556577] flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-[#2E6F56] shrink-0" />
                <span>Recogida en sede física</span>
              </p>
              <p className="text-sm font-semibold text-[#233345]">
                Sin costo adicional ($0)
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs text-[#556577] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#2E6F56] shrink-0" />
                <span>Pagos disponibles</span>
              </p>
              <p className="text-sm font-semibold text-[#233345] truncate">
                {[
                  'Nequi / Bre-B',
                  'Transferencia',
                  hasWompiCheckout ? 'Wompi / PSE' : null,
                  'Ticket por WhatsApp',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>
        </section>

        {/* Real Inventory Highlight Cards (Derived dynamically from active store products) */}
        {inventoryHighlightCards.length > 0 && (
          <section
            aria-label="Categorías y productos reales del inventario"
            className={`grid grid-cols-1 gap-4 ${
              inventoryHighlightCards.length === 1
                ? 'md:grid-cols-1 max-w-xl'
                : inventoryHighlightCards.length === 2
                ? 'md:grid-cols-2'
                : 'md:grid-cols-3'
            }`}
          >
            {inventoryHighlightCards.map((card, idx) => {
              const catImgFallback = /tecnolog|audio|watch|electr/i.test(card.imageCategory || card.title)
                ? catTecnologiaImg
                : /hogar|lámpara|lamp|parlante|casa/i.test(card.imageCategory || card.title)
                ? catHogarImg
                : /vario|accesor|cargador|organizador|limpieza/i.test(card.imageCategory || card.title)
                ? catVariosImg
                : undefined;

              return card.variant === 'split' ? (
                <button
                  key={card.id}
                  type="button"
                  onClick={card.onClick}
                  className="yabi-store-card rounded-2xl border border-[#DFD4C3] overflow-hidden text-left group grid grid-cols-5 items-stretch"
                >
                  <div className="col-span-3 p-5 flex flex-col justify-center space-y-1.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider ${
                        idx === 0 ? 'text-[#5A738E]' : 'text-[#2E6F56]'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{card.kicker}</span>
                    </span>
                    <h2 className="font-display text-base sm:text-lg font-semibold text-[#233345] truncate">
                      {card.title}
                    </h2>
                    <p className="text-xs text-[#556577] line-clamp-2 leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                  <div className="col-span-2 h-full min-h-[124px] overflow-hidden bg-[#F3ECE1] border-l border-[#DFD4C3]">
                    <ProductImage
                      src={card.imageSrc || catImgFallback}
                      alt={card.imageAlt || card.title}
                      category={card.imageCategory || card.title}
                      fit={card.imageSrc ? 'contain' : 'cover'}
                      tone="studio"
                      flush
                      className="w-full h-full"
                      imgClassName="group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                </button>
              ) : (
                <button
                  key={card.id}
                  type="button"
                  onClick={card.onClick}
                  className="yabi-store-card rounded-2xl border border-[#8AA1B8]/45 overflow-hidden text-left group p-5 flex flex-col justify-between bg-gradient-to-br from-[#E7EEF6] via-[#FBF8F3] to-[#F3ECE1] text-[#233345]"
                >
                  <div className="space-y-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-[#2E6F56] bg-[#FBF8F3] border border-[#DFD4C3] px-2.5 py-0.5 rounded-full">
                      <Tag className="w-3 h-3 shrink-0" />
                      <span>{card.kicker}</span>
                    </span>
                    <h2 className="font-display text-base sm:text-lg font-semibold text-[#233345] truncate">
                      {card.title}
                    </h2>
                    <p className="text-xs text-[#556577] line-clamp-2 leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#233345] inline-flex items-center gap-1 pt-3 group-hover:translate-x-0.5 transition-transform">
                    {card.ctaLabel || 'Ver selección'} <ArrowDownRight className="w-3.5 h-3.5 text-[#5A738E]" />
                  </span>
                </button>
              );
            })}
          </section>
        )}

        {/* Catalog Section */}
        <section id="web-catalogo" className="scroll-mt-28 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#5A738E]">
                {departmentFilter !== 'all'
                  ? departmentLabelMap[departmentFilter]
                  : 'Catálogo curado'}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[#233345]">
                Productos disponibles
              </h2>
              <p className="text-xs sm:text-sm text-[#556577] mt-0.5">
                {visibleProducts.length} producto{visibleProducts.length === 1 ? '' : 's'} mostrado
                {visibleProducts.length === 1 ? '' : 's'} · Precios en COP con inventario en tiempo real
              </p>
            </div>
            {(departmentFilter !== 'all' || category !== 'Todas' || onlyWishlist || search.trim()) && (
              <button
                type="button"
                onClick={() => {
                  setDepartmentFilter('all');
                  setCategory('Todas');
                  setOnlyWishlist(false);
                  setSearch('');
                }}
                className="self-start sm:self-auto min-h-[36px] px-4 rounded-full border border-[#DFD4C3] bg-[#F3ECE1] hover:bg-[#E8DEC9] text-xs font-semibold text-[#233345] transition-colors"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          {/* Interactive Category Chips */}
          {categoryOptions.length > 1 && (
            <div
              onMouseEnter={() => trackZoneHover('category_chips')}
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Filtros rápidos por categoría"
            >
              {categoryOptions.slice(0, 6).map((opt) => {
                const isSelected = category === opt.name && departmentFilter === 'all';
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => {
                      recordStorefrontUxEvent(empresa.id, 'click', 'category_chips');
                      setCategory(opt.name);
                      setDepartmentFilter('all');
                    }}
                    className={`min-h-[36px] px-4 rounded-full text-xs font-medium transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#233345] text-[#FBF8F3] shadow-xs'
                        : 'bg-[#F3ECE1] border border-[#DFD4C3] text-[#233345] hover:bg-[#E8DEC9]'
                    }`}
                  >
                    {opt.name === 'Todas' ? 'Todos' : opt.name}
                  </button>
                );
              })}
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#556577] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onFocus={() => trackZoneHover('search')}
                placeholder="Filtrar por nombre, categoría o descripción…"
                className="w-full h-11 pl-10 pr-4 rounded-full border border-[#DFD4C3] bg-[#F3ECE1]/80 text-sm text-[#233345] placeholder:text-[#556577] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <CategoryDropdown
                value={category}
                options={categoryOptions}
                onChange={(nextCat) => {
                  recordStorefrontUxEvent(empresa.id, 'click', 'category_chips');
                  setCategory(nextCat);
                  setDepartmentFilter('all');
                }}
                align="right"
                storeTheme={activeTheme}
              />
              <button
                type="button"
                onClick={() => setOnlyWishlist((v) => !v)}
                className={`min-h-[42px] px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5 border transition-colors ${
                  onlyWishlist
                    ? 'bg-rose-500/10 border-rose-500/40 text-rose-700'
                    : 'bg-[#F3ECE1] border-[#DFD4C3] text-[#233345] hover:bg-[#E8DEC9]'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${onlyWishlist ? 'fill-current' : 'text-rose-500'}`} />
                Favoritos ({wishlist.length})
              </button>
            </div>
          </div>

          {/* Product Cards Grid */}
          {visibleProducts.length === 0 ? (
            <div className="rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC] p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#233345]">
                No hay productos que coincidan con este filtro en este momento.
              </p>
              <p className="text-xs text-[#556577] max-w-md mx-auto">
                Explora todas las categorías disponibles en la tienda o consúltanos por WhatsApp para asesorarte.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory('Todas');
                  setDepartmentFilter('all');
                  setOnlyWishlist(false);
                }}
                className="min-h-[42px] px-5 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-xs font-semibold transition-colors"
              >
                Ver todo el catálogo
              </button>
            </div>
          ) : (
            <div
              onMouseMove={() => trackZoneHover('product_grid')}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5"
            >
              {visibleProducts.map((product) => {
                const isFav = wishlist.includes(product.id);
                const gallery = getProductGallery(product);
                const activeIdx = Math.min(cardImgIdx[product.id] || 0, Math.max(0, gallery.length - 1));
                const currentSrc = gallery[activeIdx];
                const cartQty = cart.find((i) => i.product.id === product.id)?.qty || 0;
                const isPressed = pressedProductId === product.id;
                const prodRating = productRatingsMap.get(product.id);
                const promoPrice = getPromoPrice(product);
                const displayPrice = promoPrice ?? product.precio;
                const inStock = product.stock > 0;

                return (
                  <article
                    key={product.id}
                    onPointerDown={() => setPressedProductId(product.id)}
                    onPointerUp={() => setPressedProductId(null)}
                    onPointerCancel={() => setPressedProductId(null)}
                    onPointerLeave={() => setPressedProductId((cur) => (cur === product.id ? null : cur))}
                    className={`yabi-store-card group/card border rounded-2xl overflow-hidden flex flex-col touch-manipulation ${
                      isPressed ? '-translate-y-1 border-[#8AA1B8]' : 'hover:-translate-y-1'
                    }`}
                  >
                    {/* 4:3 Studio Product Image */}
                    <div className="relative aspect-[4/3] overflow-hidden group border-b border-[#DFD4C3] bg-[#F3ECE1]">
                      <button
                        type="button"
                        onClick={() => {
                          setModalImgPressed(false);
                          openDetailModal(product);
                        }}
                        className="w-full h-full block text-left focus:outline-none"
                      >
                        <ProductImage
                          src={currentSrc}
                          alt={product.nombre}
                          category={product.cat}
                          fit="contain"
                          tone="studio"
                          flush
                          className="w-full h-full"
                          imgClassName="group-hover/card:scale-[1.04] transition-transform duration-300"
                        />
                      </button>

                      {/* Wishlist Button */}
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(product.id)}
                        aria-label={`Guardar ${product.nombre} en favoritos`}
                        className="absolute top-2.5 right-2.5 z-20 min-h-[36px] min-w-[36px] rounded-full bg-[#FBF8F3]/95 border border-[#DFD4C3] flex items-center justify-center text-[#556577] hover:text-rose-500 shadow-xs transition-colors"
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`} />
                      </button>

                      {/* Real Promo / Featured Indicator */}
                      {promoPrice ? (
                        <span className="absolute top-2.5 left-2.5 z-20 px-2.5 py-1 rounded-full bg-[#2E6F56] text-[#FBF8F3] text-[11px] font-semibold shadow-xs">
                          Oferta
                        </span>
                      ) : product.destacado ? (
                        <span className="absolute top-2.5 left-2.5 z-20 px-2.5 py-1 rounded-full bg-[#233345] text-[#FBF8F3] text-[11px] font-semibold shadow-xs">
                          Destacado
                        </span>
                      ) : null}

                      {gallery.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCardImgIdx((prev) => ({
                                ...prev,
                                [product.id]: (activeIdx - 1 + gallery.length) % gallery.length,
                              }));
                            }}
                            aria-label="Imagen anterior"
                            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#233345]/80 text-[#FBF8F3] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setCardImgIdx((prev) => ({
                                ...prev,
                                [product.id]: (activeIdx + 1) % gallery.length,
                              }));
                            }}
                            aria-label="Siguiente imagen"
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#233345]/80 text-[#FBF8F3] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                          <div className="absolute bottom-2 inset-x-0 flex items-center justify-center gap-1 pointer-events-none">
                            {gallery.map((_, idx) => (
                              <span
                                key={idx}
                                className={`h-1.5 rounded-full transition-all ${
                                  idx === activeIdx ? 'w-4 bg-[#233345]' : 'w-1.5 bg-[#233345]/25'
                                }`}
                              />
                            ))}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Product Info & Explicit Actions */}
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#E7EEF6] text-[#233345] font-semibold truncate">
                            {product.cat || 'General'}
                          </span>
                          <span
                            className={`font-semibold shrink-0 ${
                              inStock ? 'text-[#2E6F56]' : 'text-[#BA1A1A]'
                            }`}
                          >
                            {inStock ? `Disponible (${product.stock})` : 'Agotado'}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setModalImgPressed(false);
                            openDetailModal(product);
                          }}
                          className="text-left block w-full"
                        >
                          <h3 className="font-display text-[15px] font-semibold text-[#233345] hover:text-[#5A738E] transition-colors line-clamp-2 leading-snug">
                            {product.nombre}
                          </h3>
                        </button>

                        {prodRating && (
                          <p className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[#556577]">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span className="font-semibold text-[#233345]">
                              {prodRating.avg.toFixed(1)}
                            </span>
                            <span>({prodRating.count})</span>
                          </p>
                        )}
                      </div>

                      <div className="space-y-2.5 pt-2.5 border-t border-[#DFD4C3]">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex items-baseline gap-2 min-w-0">
                            <span className="text-lg font-bold font-mono tabular-nums text-[#233345]">
                              {formatCOP(displayPrice)}
                            </span>
                            {promoPrice && (
                              <span className="text-xs font-mono tabular-nums text-[#556577] line-through">
                                {formatCOP(product.precio)}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setModalImgPressed(false);
                              openDetailModal(product);
                            }}
                            className="text-xs font-semibold text-[#5A738E] hover:text-[#233345] hover:underline whitespace-nowrap shrink-0"
                          >
                            Ver detalle
                          </button>
                        </div>

                        {cartQty > 0 ? (
                          <div className="w-full min-h-[42px] px-2 rounded-full border border-[#8AA1B8]/60 bg-[#E7EEF6]/60 flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => changeQty(product.id, -1)}
                              aria-label="Quitar una unidad"
                              className="w-8 h-8 rounded-full bg-[#FBF8F3] border border-[#DFD4C3] flex items-center justify-center text-[#233345] hover:border-[#8AA1B8]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs font-bold text-[#233345] font-mono tabular-nums">
                              {cartQty} en carrito
                            </span>
                            <button
                              type="button"
                              onClick={() => addToCart(product)}
                              disabled={cartQty >= product.stock}
                              aria-label="Agregar otra unidad"
                              className="w-8 h-8 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] flex items-center justify-center disabled:opacity-40"
                            >
                              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(product)}
                            disabled={!inStock}
                            className="w-full min-h-[42px] px-3 rounded-full bg-[#233345] hover:bg-[#5A738E] disabled:bg-[#E8DEC9] disabled:text-[#556577] text-[#FBF8F3] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
                          >
                            <ShoppingCart className="w-4 h-4 shrink-0" />
                            <span>{inStock ? 'Agregar al carrito' : 'Sin stock'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Customer Reviews Section */}
        <section
          id="web-resenas"
          className="scroll-mt-28 pt-8 border-t border-[#DFD4C3] space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#5A738E]">
                Opiniones verificadas
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#233345] [text-wrap:balance]">
                Lo que opinan nuestros clientes
              </h2>
            </div>
            {storeRatingSummary.count > 0 && (
              <div className="flex items-center gap-2 text-sm font-mono tabular-nums text-[#233345]">
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-4 h-4 ${
                        s <= Math.round(storeRatingSummary.avg)
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[#DFD4C3]'
                      }`}
                    />
                  ))}
                </div>
                <span className="font-bold">{storeRatingSummary.avg.toFixed(1)}</span>
                <span className="text-xs text-[#556577]">
                  · {storeRatingSummary.count} reseña{storeRatingSummary.count === 1 ? '' : 's'}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-3">
              {approvedReviews.length === 0 ? (
                <div className="rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC] p-6 space-y-1.5">
                  <p className="text-sm font-bold text-[#233345]">
                    Aún no hay reseñas publicadas
                  </p>
                  <p className="text-xs text-[#556577] max-w-[55ch]">
                    Sé el primero en compartir tu experiencia con {displayStoreName}. Las opiniones se publican tras una breve verificación.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {approvedReviews.slice(0, 8).map((rev) => (
                    <article
                      key={rev.id}
                      className="rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC] p-4 flex flex-col justify-between gap-3 shadow-xs"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-0.5">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={`w-3.5 h-3.5 ${
                                  star <= rev.calificacion
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-[#DFD4C3]'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-[#556577]">
                            {rev.fecha}
                          </span>
                        </div>
                        <p className="text-sm text-[#233345] leading-relaxed">
                          {rev.comentario}
                        </p>
                      </div>
                      <div className="space-y-1.5 pt-2 border-t border-[#DFD4C3]/80">
                        <p className="text-xs font-bold text-[#233345]">
                          {rev.clienteNombre}
                        </p>
                        {rev.productoNombre && (
                          <p className="text-[11px] text-[#5A738E] truncate">
                            Producto: {rev.productoNombre}
                          </p>
                        )}
                        {rev.respuestaAdmin && (
                          <p className="text-[11px] text-[#556577] leading-snug pt-1">
                            <span className="font-semibold text-[#233345]">
                              {displayStoreName}:{' '}
                            </span>
                            {rev.respuestaAdmin}
                          </p>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>

            <form
              onSubmit={handlePublicReviewSubmit}
              className="lg:col-span-5 rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC] p-5 space-y-3.5 shadow-xs"
            >
              <div>
                <h3 className="font-display text-base font-bold text-[#233345]">
                  Dejar mi reseña
                </h3>
                <p className="text-xs text-[#556577] mt-0.5">
                  Tu opinión ayuda a otros compradores. Se revisa antes de publicarse.
                </p>
              </div>

              {reviewSentNotice && (
                <div className="rounded-xl border border-[#2E6F56]/35 bg-[#2E6F56]/10 px-3.5 py-2.5 text-xs font-medium text-[#2E6F56]">
                  ¡Gracias! Recibimos tu reseña y será publicada en cuanto el equipo la apruebe.
                </div>
              )}

              <div className="space-y-1">
                <span className="text-xs font-semibold text-[#233345]">
                  Calificación
                </span>
                <div className="flex items-center gap-1.5">
                  {([1, 2, 3, 4, 5] as const).map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      onClick={() => setReviewRating(starVal)}
                      aria-label={`${starVal} estrella${starVal === 1 ? '' : 's'}`}
                      className="w-10 h-10 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center hover:border-amber-400 transition-colors"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          starVal <= reviewRating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-[#DFD4C3]'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-xs font-mono tabular-nums font-bold text-[#233345]">
                    {reviewRating} / 5
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#233345]">
                  Tu nombre
                </label>
                <input
                  type="text"
                  required
                  value={reviewName}
                  onChange={(e) => {
                    setReviewSentNotice(false);
                    setReviewName(e.target.value);
                  }}
                  placeholder="Ej: Laura Martínez"
                  className="w-full h-10 px-3 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] focus:border-[#8AA1B8] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#233345]">
                  ¿Sobre qué opinas? (opcional)
                </label>
                <select
                  value={reviewProductId}
                  onChange={(e) => setReviewProductId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] focus:border-[#8AA1B8] outline-none"
                >
                  <option value="">Experiencia general con {displayStoreName}</option>
                  {activeCatalogProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#233345]">
                  Tu comentario
                </label>
                <textarea
                  required
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => {
                    setReviewSentNotice(false);
                    setReviewComment(e.target.value);
                  }}
                  placeholder="Cuéntanos cómo fue la calidad, atención o envío…"
                  className="w-full px-3 py-2 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] focus:border-[#8AA1B8] outline-none"
                />
              </div>

              <p className="text-[11px] text-[#556577] leading-snug">
                Al enviar tu reseña autorizas su publicación y el tratamiento de tu nombre conforme a nuestra{' '}
                <button
                  type="button"
                  onClick={() => setPolicyModal('privacidad')}
                  className="font-semibold text-[#233345] hover:underline"
                >
                  Política de Tratamiento de Datos
                </button>
                .
              </p>

              <button
                type="submit"
                disabled={submittingReview || !onSubmitReview}
                className="w-full min-h-[42px] rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-semibold disabled:opacity-50 transition-colors"
              >
                {submittingReview ? 'Enviando reseña…' : 'Enviar reseña'}
              </button>
            </form>
          </div>
        </section>

        {/* Nosotros & Envíos y Garantías */}
        <section className="pt-8 border-t border-[#DFD4C3] grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div
            id="web-nosotros"
            className="scroll-mt-28 rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC] p-6 space-y-4 shadow-xs"
          >
            <p className="text-xs font-semibold text-[#5A738E]">Sobre nosotros</p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#233345] [text-wrap:balance]">
              Compra directa con respaldo {displayStoreName}
            </h2>
            <p className="text-sm text-[#556577] leading-relaxed">
              Somos un comercio formal ubicado en {empresa.ciudad || 'Cali, Colombia'} con atención presencial y despacho en línea. Cada artículo publicado refleja nuestro inventario real para que compres con tranquilidad y respaldo directo.
            </p>
            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-[#DFD4C3] text-xs">
              <div>
                <p className="text-[#556577]">Sede física</p>
                <p className="font-semibold text-[#233345] mt-0.5">{displayAddress}</p>
              </div>
              <div>
                <p className="text-[#556577]">Catálogo activo</p>
                <p className="font-semibold font-mono tabular-nums text-[#233345] mt-0.5">
                  {activeCatalogProducts.length} referencias · {Math.max(0, categoryOptions.length - 1)} categorías
                </p>
              </div>
              {empresa.nit && (
                <div>
                  <p className="text-[#556577]">Identificación comercial</p>
                  <p className="font-semibold font-mono tabular-nums text-[#233345] mt-0.5">
                    NIT {empresa.nit}
                  </p>
                </div>
              )}
              <div>
                <p className="text-[#556577]">Soporte al cliente</p>
                <p className="font-semibold text-[#233345] mt-0.5">
                  WhatsApp y atención web directa
                </p>
              </div>
            </div>
          </div>

          <div
            id="web-envios"
            className={`scroll-mt-28 rounded-2xl border p-6 space-y-4 shadow-xs ${
              isAzul
                ? 'border-[#D5E2F0] bg-[#E7EEF6]/55'
                : 'border-[#DFD4C3] bg-[#F7F3EC]'
            }`}
          >
            <p className="text-xs font-semibold text-[#5A738E]">Envíos y garantías</p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#233345] [text-wrap:balance]">
              Tarifas claras y devoluciones transparentes
            </h2>
            <div className="divide-y divide-[#DFD4C3] border-y border-[#DFD4C3] text-sm">
              <div className="py-3 flex items-start gap-3">
                <Truck className="w-4 h-4 text-[#5A738E] mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#233345]">
                    Domicilio local en {shippingCfg.ciudadBase}:{' '}
                    <span className="font-mono tabular-nums">{formatCOP(shippingCfg.domicilioLocal)}</span>
                  </p>
                  <p className="text-xs text-[#556577]">
                    Recogida en tienda física sin costo ($0) y despacho nacional calculado en el carrito según ciudad y distancia.
                    {(shippingCfg.envioGratisDesde || 0) > 0
                      ? ` Envío gratis ${
                          shippingCfg.envioGratisSoloCiudadBase !== false
                            ? `en ${shippingCfg.ciudadBase}`
                            : 'en todo el país'
                        } en pedidos desde ${formatCOP(shippingCfg.envioGratisDesde || 0)}.`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="py-3 flex items-start gap-3">
                <RotateCcw className="w-4 h-4 text-[#5A738E] mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#233345]">Cambios y devoluciones</p>
                  <p className="text-xs text-[#556577]">
                    Si el producto presenta novedad de calidad o error en el pedido, gestionamos tu cambio o devolución con trazabilidad desde tu comprobante.
                  </p>
                </div>
              </div>
              <div className="py-3 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#2E6F56] mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#233345]">Confirmación de pago segura</p>
                  <p className="text-xs text-[#556577]">
                    Pagos verificados con Wompi, transferencia bancaria o Nequi / Bre-B enviando tu ticket de pago por WhatsApp para despachar tu envío.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Minimalist Cozy Beige Footer */}
      <footer
        id="web-contacto"
        style={{ background: 'var(--yb-footer-bg)' }}
        className="scroll-mt-24 border-t border-[#DFD4C3] bg-[#F3ECE1] text-[#233345]"
      >
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 py-10 space-y-8 pb-24 lg:pb-10">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {/* Brand & Address */}
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                {resolveEmpresaLogo(empresa) && (
                  <img
                    src={resolveEmpresaLogo(empresa)!}
                    alt={`Logo ${displayStoreName}`}
                    className="w-11 h-11 rounded-full object-cover scale-[1.06] border-2 border-white/60 bg-white shrink-0 shadow-sm"
                  />
                )}
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-bold text-[#233345]">
                    {displayStoreName} · Alegría que se Expande
                  </h3>
                </div>
              </div>
              <div className="space-y-1.5 text-xs text-[#556577]">
                <p className="flex items-start gap-2">
                  <MapPin className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[#5A738E]" />
                  <span>{displayAddress}</span>
                </p>
                <p className="flex items-center gap-2 font-mono tabular-nums">
                  <Phone className="w-3.5 h-3.5 shrink-0 text-[#2E6F56]" />
                  <span>WhatsApp: {displayPhone}</span>
                </p>
                <p className="flex items-center gap-2">
                  <Mail className="w-3.5 h-3.5 shrink-0 text-[#5A738E]" />
                  <a href={`mailto:${displayEmail}`} className="hover:underline text-[#233345]">
                    Correo: {displayEmail}
                  </a>
                </p>
              </div>
            </div>

            {/* Departments & Navigation */}
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#233345]">
                Tienda y categorías
              </p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#556577]">
                <button type="button" onClick={() => handleSelectDepartment('all')} className="text-left hover:text-[#233345] hover:underline">
                  Inicio
                </button>
                <button type="button" onClick={() => handleSelectDepartment('tecnologia')} className="text-left hover:text-[#233345] hover:underline">
                  Tecnología
                </button>
                <button type="button" onClick={() => handleSelectDepartment('hogar')} className="text-left hover:text-[#233345] hover:underline">
                  Hogar
                </button>
                <button type="button" onClick={() => handleSelectDepartment('limpieza')} className="text-left hover:text-[#233345] hover:underline">
                  Limpieza
                </button>
                <button type="button" onClick={() => handleSelectDepartment('ofertas')} className="text-left hover:text-[#233345] hover:underline">
                  Ofertas
                </button>
                <button type="button" onClick={() => setCartOpen(true)} className="text-left font-semibold text-[#233345] hover:underline">
                  Carrito ({cartCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTrackLookupError(null);
                    setTrackOpen(true);
                  }}
                  className="text-left font-semibold text-[#233345] hover:underline col-span-2"
                >
                  Seguir pedido
                </button>
              </div>
            </div>

            {/* Policies & Support */}
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#233345]">
                Políticas e información
              </p>
              <div className="flex flex-col items-start gap-2 text-xs text-[#556577]">
                <button type="button" onClick={() => setPolicyModal('privacidad')} className="hover:text-[#233345] hover:underline">
                  Tratamiento de datos y privacidad
                </button>
                <button type="button" onClick={() => setPolicyModal('terminos')} className="hover:text-[#233345] hover:underline">
                  Términos y condiciones
                </button>
                <button type="button" onClick={() => setPolicyModal('envios')} className="hover:text-[#233345] hover:underline">
                  Envíos y devoluciones
                </button>
                {onSendCustomerSupport && (
                  <button
                    type="button"
                    onClick={() => setSupportOpen(true)}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#233345] hover:underline"
                  >
                    <Headphones className="w-3.5 h-3.5 text-[#2E6F56]" />
                    Soporte y Atención al Cliente
                  </button>
                )}
              </div>
            </div>

            {/* Channels & Social */}
            <div className="space-y-3">
              <p className="text-xs font-bold uppercase tracking-wider text-[#233345]">
                Canales y redes
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {generalWaUrl && (
                  <a
                    href={generalWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-4 rounded-full bg-[#2E6F56] hover:bg-[#245844] text-[#FBF8F3] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                )}
                {instagramUrl && (
                  <a
                    href={instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border border-[#DFD4C3] bg-[#FBF8F3] text-[#233345] hover:border-[#8AA1B8] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Instagram
                  </a>
                )}
                {facebookUrl && (
                  <a
                    href={facebookUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border border-[#DFD4C3] bg-[#FBF8F3] text-[#233345] hover:border-[#8AA1B8] transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Facebook
                  </a>
                )}
                {isInstallable && !isInstalled && onInstallPWA && (
                  <button
                    type="button"
                    onClick={() => onInstallPWA()}
                    className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 border border-[#DFD4C3] bg-[#FBF8F3] text-[#233345] hover:border-[#8AA1B8] transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Instalar App
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-[#DFD4C3] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#556577]">
            <span>
              © {new Date().getFullYear()} {displayStoreName} – Alegría que se Expande. Todos los derechos reservados.
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="inline-flex items-center gap-2">
                <img
                  src="/assets/aistudio/image_090fd411.png"
                  alt="YA'BI Store"
                  className="h-7 w-auto rounded-md bg-[#FBF8F3] px-1.5 py-0.5 object-contain border border-[#DFD4C3]"
                />
                <span className="font-semibold text-[#233345]">Software POS YA’BI STORE</span>
              </div>
              {onOpenSubscribe && (
                <button
                  type="button"
                  onClick={onOpenSubscribe}
                  className="hover:text-[#233345] hover:underline font-medium"
                >
                  ¿Tienes un negocio? Crear tienda / Suscripción
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopyShareLink()}
                className="hover:text-[#233345] hover:underline font-semibold text-[#233345]"
              >
                Compartir enlace de la tienda
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Product Detail Modal */}
      {detailProduct && (() => {
        const gallery = getProductGallery(detailProduct);
        const safeIdx = Math.min(detailImgIdx, Math.max(0, gallery.length - 1));
        const activeSrc = gallery[safeIdx];
        const promoPrice = getPromoPrice(detailProduct);
        const unitPrice = promoPrice ?? detailProduct.precio;
        const inStock = detailProduct.stock > 0;
        const detailRating = productRatingsMap.get(detailProduct.id);
        const prodReviews = detailRating?.items || [];

        return (
          <div
            onClick={() => setDetailProduct(null)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/50 backdrop-blur-sm p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-3xl max-h-[92vh] overflow-y-auto bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-3xl shadow-2xl"
            >
              <div className="grid grid-cols-1 md:grid-cols-12">
                {/* Left Gallery */}
                <div className="md:col-span-6 bg-[#F3ECE1] border-b md:border-b-0 md:border-r border-[#DFD4C3] flex flex-col justify-between">
                  <div
                    onPointerDown={() => setModalImgPressed(true)}
                    onPointerUp={() => setModalImgPressed(false)}
                    onPointerCancel={() => setModalImgPressed(false)}
                    onPointerLeave={() => setModalImgPressed(false)}
                    className="relative aspect-[4/3] w-full overflow-hidden group select-none touch-manipulation"
                  >
                    <ProductImage
                      src={activeSrc}
                      alt={detailProduct.nombre}
                      category={detailProduct.cat}
                      fit="contain"
                      tone="studio"
                      flush
                      className="w-full h-full"
                      imgClassName={
                        modalImgPressed
                          ? 'scale-[1.03]'
                          : 'group-hover:scale-[1.02] transition-transform duration-200'
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setDetailProduct(null)}
                      aria-label="Cerrar detalle"
                      className="md:hidden absolute top-3 right-3 z-20 min-h-[42px] min-w-[42px] rounded-full bg-[#FBF8F3]/95 border border-[#DFD4C3] shadow-md flex items-center justify-center text-[#233345]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    {gallery.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setDetailImgIdx((safeIdx - 1 + gallery.length) % gallery.length)}
                          aria-label="Imagen anterior"
                          className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#233345]/80 text-[#FBF8F3] flex items-center justify-center hover:bg-[#233345]"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailImgIdx((safeIdx + 1) % gallery.length)}
                          aria-label="Siguiente imagen"
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#233345]/80 text-[#FBF8F3] flex items-center justify-center hover:bg-[#233345]"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                        <span className="absolute bottom-2.5 right-3 px-2.5 py-0.5 rounded-full bg-[#233345]/80 text-[11px] font-mono text-[#FBF8F3]">
                          {safeIdx + 1} / {gallery.length}
                        </span>
                      </>
                    )}
                  </div>

                  {gallery.length > 1 && (
                    <div className="p-3 border-t border-[#DFD4C3] bg-[#F7F3EC] flex items-center gap-2 overflow-x-auto">
                      {gallery.map((url, idx) => (
                        <button
                          key={url + idx}
                          type="button"
                          onClick={() => setDetailImgIdx(idx)}
                          className={`w-16 aspect-[4/3] rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                            idx === safeIdx
                              ? 'border-[#233345] ring-2 ring-[#8AA1B8]/35'
                              : 'border-[#DFD4C3] opacity-75 hover:opacity-100'
                          }`}
                        >
                          <ProductImage
                            src={url}
                            alt={`${detailProduct.nombre} vista ${idx + 1}`}
                            category={detailProduct.cat}
                            fit="contain"
                            tone="studio"
                            flush
                            className="w-full h-full"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right Details & Actions */}
                <div className="md:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-4 pb-safe bg-[#FBF8F3]">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs font-mono text-[#556577]">
                        {detailProduct.sku} · {detailProduct.cat}
                      </p>
                      <button
                        type="button"
                        onClick={() => setDetailProduct(null)}
                        aria-label="Cerrar detalle"
                        className="hidden md:flex min-h-[36px] min-w-[36px] rounded-full border border-[#DFD4C3] bg-[#F7F3EC] items-center justify-center text-[#556577] hover:text-[#233345] hover:border-[#8AA1B8]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <h3 className="font-display text-xl font-bold text-[#233345] leading-snug">
                      {detailProduct.nombre}
                    </h3>

                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-2xl font-bold font-mono tabular-nums text-[#233345]">
                        {formatCOP(unitPrice)}
                      </span>
                      {promoPrice && (
                        <span className="text-sm font-mono tabular-nums text-[#556577] line-through">
                          {formatCOP(detailProduct.precio)}
                        </span>
                      )}
                      <span
                        className={`text-xs font-semibold ${
                          inStock ? 'text-[#2E6F56]' : 'text-[#BA1A1A]'
                        }`}
                      >
                        {inStock ? `${detailProduct.stock} disponibles` : 'Agotado'}
                      </span>
                    </div>

                    <p className="text-sm text-[#556577] leading-relaxed">
                      {detailProduct.desc ||
                        'Disponible para compra en línea con envío nacional o recogida inmediata en tienda física.'}
                    </p>

                    {/* Real Product & Fulfillment Specs */}
                    <div className="rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] p-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                      <div>
                        <span className="block text-[#556577]">SKU / Ref.</span>
                        <span className="font-mono font-semibold text-[#233345]">{detailProduct.sku}</span>
                      </div>
                      <div>
                        <span className="block text-[#556577]">Categoría</span>
                        <span className="font-semibold text-[#233345]">{detailProduct.cat || 'General'}</span>
                      </div>
                      <div>
                        <span className="block text-[#556577]">Despacho / Retiro</span>
                        <span className="font-semibold text-[#233345]">
                          Desde {shippingCfg.ciudadBase} · Sede $0
                        </span>
                      </div>
                      <div>
                        <span className="block text-[#556577]">Respaldo</span>
                        <span className="font-semibold text-[#2E6F56]">
                          Vendido por {displayStoreName}
                        </span>
                      </div>
                    </div>

                    {/* Quantity Selector */}
                    {inStock && (
                      <div className="flex items-center gap-3 pt-1">
                        <span className="text-xs font-semibold text-[#556577]">Cantidad:</span>
                        <div className="inline-flex items-center gap-1 rounded-full border border-[#DFD4C3] bg-[#F3ECE1] p-1">
                          <button
                            type="button"
                            onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                            aria-label="Reducir cantidad"
                            className="w-8 h-8 rounded-full bg-[#FBF8F3] border border-[#DFD4C3] flex items-center justify-center text-[#233345]"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-sm font-mono font-bold text-[#233345]">
                            {detailQty}
                          </span>
                          <button
                            type="button"
                            onClick={() => setDetailQty((q) => Math.min(detailProduct.stock, q + 1))}
                            aria-label="Aumentar cantidad"
                            className="w-8 h-8 rounded-full bg-[#FBF8F3] border border-[#DFD4C3] flex items-center justify-center text-[#233345]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-[#DFD4C3]">
                    <button
                      type="button"
                      disabled={!inStock}
                      onClick={() => {
                        addToCart(detailProduct, detailQty);
                        setDetailProduct(null);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-full bg-[#233345] hover:bg-[#5A738E] disabled:bg-[#E8DEC9] disabled:text-[#556577] text-[#FBF8F3] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      {inStock ? `Agregar al carrito (${formatCOP(unitPrice * detailQty)})` : 'Sin stock'}
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyShareLink(detailProduct)}
                        className="min-h-[40px] px-3 rounded-full border border-[#DFD4C3] bg-[#F3ECE1] hover:border-[#8AA1B8] text-[#233345] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[#5A738E]" />
                        Compartir
                      </button>
                      {buildWhatsAppUrl(
                        waPhone,
                        `Hola ${displayStoreName}, me interesa "${detailProduct.nombre}" (${detailProduct.sku}) por ${formatCOP(unitPrice)}. Link: ${getStoreShareUrl(detailProduct.id)}`
                      ) && (
                        <a
                          href={
                            buildWhatsAppUrl(
                              waPhone,
                              `Hola ${displayStoreName}, me interesa "${detailProduct.nombre}" (${detailProduct.sku}) por ${formatCOP(unitPrice)}. Link: ${getStoreShareUrl(detailProduct.id)}`
                            )!
                          }
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[40px] px-3 rounded-full bg-[#2E6F56] hover:bg-[#245844] text-[#FBF8F3] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Related Products from Real Inventory */}
              {relatedDetailProducts.length > 0 && (
                <div className="p-5 border-t border-[#DFD4C3] bg-[#F7F3EC] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#233345]">
                      Complementa tu equipo
                    </h4>
                    <span className="text-[11px] text-[#556577]">Inventario disponible</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {relatedDetailProducts.map((rel) => {
                      const relPrice = getPromoPrice(rel) ?? rel.precio;
                      return (
                        <div
                          key={rel.id}
                          className="rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] p-2.5 flex items-center justify-between gap-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => openDetailModal(rel)}
                            className="flex items-center gap-2.5 min-w-0 text-left flex-1 group"
                          >
                            <div className="w-11 h-11 rounded-lg overflow-hidden border border-[#DFD4C3] bg-[#F3ECE1] shrink-0">
                              <ProductImage
                                src={getProductGallery(rel)[0]}
                                alt={rel.nombre}
                                category={rel.cat}
                                fit="contain"
                                tone="studio"
                                flush
                                className="w-full h-full"
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-[#233345] group-hover:text-[#5A738E] truncate">
                                {rel.nombre}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums font-bold text-[#233345]">
                                {formatCOP(relPrice)}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => addToCart(rel, 1)}
                            aria-label={`Agregar ${rel.nombre} al carrito`}
                            className="w-8 h-8 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] flex items-center justify-center shrink-0"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Product Approved Reviews & Quick Form */}
              <div className="p-5 border-t border-[#DFD4C3] bg-[#F3ECE1]/55 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                    {detailRating ? (
                      <span className="font-mono tabular-nums font-semibold text-[#233345]">
                        {detailRating.avg.toFixed(1)} · {detailRating.count} reseña
                        {detailRating.count === 1 ? '' : 's'}
                      </span>
                    ) : (
                      <span className="text-[#556577]">Sin reseñas aprobadas aún</span>
                    )}
                  </div>
                  {onSubmitReview && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalReviewSent(false);
                        setModalReviewOpen((o) => !o);
                      }}
                      className="text-xs font-semibold text-[#5A738E] hover:text-[#233345] hover:underline"
                    >
                      {modalReviewOpen ? 'Cancelar' : 'Escribir reseña'}
                    </button>
                  )}
                </div>

                {modalReviewSent && (
                  <p className="rounded-xl border border-[#2E6F56]/35 bg-[#2E6F56]/10 px-3 py-2 text-xs text-[#2E6F56]">
                    Reseña enviada para revisión. Se publicará al ser aprobada.
                  </p>
                )}

                {modalReviewOpen && (
                  <form
                    onSubmit={handleModalReviewSubmit}
                    className="rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center gap-1">
                      {([1, 2, 3, 4, 5] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setModalReviewRating(s)}
                          aria-label={`${s} estrellas`}
                          className="p-1"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              s <= modalReviewRating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-[#DFD4C3]'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      required
                      value={modalReviewName}
                      onChange={(e) => setModalReviewName(e.target.value)}
                      placeholder="Tu nombre"
                      className="w-full h-9 px-3 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs text-[#233345]"
                    />
                    <textarea
                      required
                      rows={2}
                      value={modalReviewComment}
                      onChange={(e) => setModalReviewComment(e.target.value)}
                      placeholder={`¿Qué te pareció ${detailProduct.nombre}?`}
                      className="w-full px-3 py-1.5 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs text-[#233345]"
                    />
                    <button
                      type="submit"
                      disabled={submittingModalReview}
                      className="w-full min-h-[36px] rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-xs font-semibold disabled:opacity-50"
                    >
                      {submittingModalReview ? 'Enviando…' : 'Enviar reseña'}
                    </button>
                  </form>
                )}

                {prodReviews.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {prodReviews.slice(0, 4).map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#233345]">
                            {rev.clienteNombre}
                          </span>
                          <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-amber-500">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            {rev.calificacion}
                          </span>
                        </div>
                        <p className="text-xs text-[#556577] leading-relaxed">
                          {rev.comentario}
                        </p>
                        {rev.respuestaAdmin && (
                          <p className="text-[11px] text-[#556577] pt-1">
                            <span className="font-semibold text-[#233345]">
                              {displayStoreName}:{' '}
                            </span>
                            {rev.respuestaAdmin}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Online Store Cart & Checkout Drawer */}
      {cartOpen && (
        <div
          onClick={() => setCartOpen(false)}
          className="fixed inset-0 z-50 flex justify-end bg-[#233345]/50 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-[#FBF8F3] h-full flex flex-col border-l border-[#DFD4C3] shadow-2xl"
          >
            {/* Drawer Header */}
            <div className="px-4 py-3 border-b border-[#DFD4C3] bg-[#F3ECE1] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {cart.length > 0 && cartStep === 'checkout' ? (
                  <button
                    type="button"
                    onClick={() => setCartStep('cart')}
                    aria-label="Volver al carrito"
                    className="w-9 h-9 rounded-full border border-[#DFD4C3] bg-[#FBF8F3] text-[#233345] hover:border-[#8AA1B8] flex items-center justify-center shrink-0 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="w-9 h-9 rounded-full bg-[#233345] text-[#FBF8F3] flex items-center justify-center shrink-0">
                    <ShoppingCart className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-[#233345] truncate">
                    {cart.length > 0 && cartStep === 'checkout'
                      ? 'Finalizar compra'
                      : 'Tu carrito de compras'}
                  </h3>
                  <p className="text-[11px] text-[#556577] truncate">
                    {cart.length > 0 && cartStep === 'checkout'
                      ? `Paso 2 de 2 · ${cartCount} ${cartCount === 1 ? 'artículo' : 'artículos'}`
                      : `${cartCount} ${cartCount === 1 ? 'artículo' : 'artículos'} · ${displayStoreName}`}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {cart.length > 0 && cartStep === 'cart' && (
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      setAppliedCouponCode(null);
                      setCouponFeedback(null);
                      onNotify('Carrito vaciado', 'info');
                    }}
                    title="Vaciar carrito"
                    className="min-h-[36px] px-3 rounded-full border border-[#DFD4C3] bg-[#FBF8F3] text-[11px] font-semibold text-[#556577] hover:text-[#BA1A1A] hover:border-rose-300 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Vaciar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  aria-label="Cerrar carrito"
                  className="min-h-[40px] min-w-[40px] rounded-full border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center text-[#556577] hover:text-[#233345] shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Visual 3-Step Purchase Progress Bar */}
            {cart.length > 0 && (
              <div className="px-4 py-2 border-b border-[#DFD4C3] bg-[#F7F3EC] grid grid-cols-3 gap-1.5 text-[11px] font-semibold shrink-0">
                <button
                  type="button"
                  onClick={() => setCartStep('cart')}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-full transition-colors text-left ${
                    cartStep === 'cart'
                      ? 'bg-[#E7EEF6] text-[#233345]'
                      : 'text-[#2E6F56] hover:bg-[#F3ECE1]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                      cartStep === 'cart'
                        ? 'bg-[#233345] text-[#FBF8F3]'
                        : 'bg-[#2E6F56] text-[#FBF8F3]'
                    }`}
                  >
                    {cartStep === 'checkout' ? '✓' : '1'}
                  </span>
                  <span className="truncate">Carrito</span>
                </button>
                <div
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-full ${
                    cartStep === 'checkout' ? 'bg-[#E7EEF6] text-[#233345]' : 'text-[#556577]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                      cartStep === 'checkout'
                        ? 'bg-[#233345] text-[#FBF8F3]'
                        : 'bg-[#E8DEC9] text-[#556577]'
                    }`}
                  >
                    2
                  </span>
                  <span className="truncate">Envío y pago</span>
                </div>
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-full text-[#556577]">
                  <span className="w-4 h-4 rounded-full text-[10px] font-mono font-bold flex items-center justify-center bg-[#E8DEC9] text-[#556577] shrink-0">
                    3
                  </span>
                  <span className="truncate">Ticket / Guía</span>
                </div>
              </div>
            )}

            {cart.length === 0 ? (
              <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#E7EEF6] border border-[#DFD4C3] flex items-center justify-center text-[#233345]">
                  <ShoppingCart className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#233345]">
                  Tu carrito está vacío
                </p>
                <p className="text-xs text-[#556577] max-w-xs">
                  Agrega productos del catálogo para cotizar envío nacional o confirmar tu pedido.
                </p>
                {trackedOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      setTrackOpen(true);
                    }}
                    className="min-h-[40px] px-4 rounded-full border border-[#DFD4C3] bg-[#F3ECE1] text-xs font-semibold text-[#233345] hover:border-[#8AA1B8] inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <PackageCheck className="w-3.5 h-3.5" />
                    Ver mis pedidos ({trackedOrders.length})
                  </button>
                )}
              </div>
            ) : cartStep === 'cart' ? (
              <>
                {/* Step 1: Spacious Cart Items Review */}
                <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
                  {cart.map((item) => (
                    <div
                      key={item.product.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-14 h-14 rounded-xl overflow-hidden border border-[#DFD4C3] bg-[#F3ECE1] shrink-0">
                          <ProductImage
                            src={getProductGallery(item.product)[0]}
                            alt={item.product.nombre}
                            category={item.product.cat}
                            fit="contain"
                            tone="studio"
                            flush
                            className="w-full h-full"
                          />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs sm:text-sm font-semibold text-[#233345] truncate">
                            {item.product.nombre}
                          </p>
                          <p className="text-[11px] text-[#556577] font-mono tabular-nums">
                            {formatCOP(item.product.precio)} c/u
                            {item.qty >= item.product.stock ? ` · Máx. stock (${item.product.stock})` : ''}
                          </p>
                          <p className="text-xs font-mono tabular-nums font-bold text-[#233345]">
                            {formatCOP(item.product.precio * item.qty)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => changeQty(item.product.id, -1)}
                          aria-label={item.qty === 1 ? 'Quitar producto' : 'Disminuir cantidad'}
                          className="w-9 h-9 rounded-full border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center text-[#233345] hover:border-[#8AA1B8]"
                        >
                          {item.qty === 1 ? (
                            <Trash2 className="w-3.5 h-3.5 text-[#BA1A1A]" />
                          ) : (
                            <Minus className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <span className="w-7 text-center text-xs font-mono font-bold text-[#233345] tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => changeQty(item.product.id, 1)}
                          disabled={item.qty >= item.product.stock}
                          aria-label="Aumentar cantidad"
                          className="w-9 h-9 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] flex items-center justify-center disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {(shippingCfg.envioGratisDesde || 0) > 0 && (
                    <div className="rounded-xl border border-[#2E6F56]/30 bg-[#2E6F56]/8 px-3.5 py-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-[#2E6F56]">
                          {cartTotal >= (shippingCfg.envioGratisDesde || 0)
                            ? 'Tu carrito ya alcanza el mínimo para envío gratis en zona habilitada'
                            : `Te faltan ${formatCOP((shippingCfg.envioGratisDesde || 0) - cartTotal)} para envío gratis`}
                        </span>
                        <span className="font-mono tabular-nums text-[10px] text-[#556577]">
                          {Math.min(
                            100,
                            Math.round((cartTotal / (shippingCfg.envioGratisDesde || 1)) * 100)
                          )}
                          %
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#E8DEC9] overflow-hidden">
                        <div
                          className="h-full bg-[#2E6F56] transition-all duration-300"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round((cartTotal / (shippingCfg.envioGratisDesde || 1)) * 100)
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {shippingCfg.cuponActivo && couponPct > 0 && (
                    <p className="text-[11px] text-[#556577] px-1">
                      Cupón disponible: <span className="font-mono font-semibold text-[#233345]">{shippingCfg.cuponCodigo || 'BIENVENIDO10'}</span> ({couponPct}% dto.) — podrás aplicarlo al finalizar compra.
                    </p>
                  )}

                  {/* Cross-Sell Block: Real Inventory Complements */}
                  {cartUpsellProducts.length > 0 && (
                    <div className="pt-2 border-t border-[#DFD4C3] space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#233345]">
                        Completa tu pedido
                      </p>
                      <div className="space-y-2">
                        {cartUpsellProducts.map((upsell) => {
                          const upsellPrice = getPromoPrice(upsell) ?? upsell.precio;
                          return (
                            <div
                              key={upsell.id}
                              className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC]"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-10 h-10 rounded-lg overflow-hidden border border-[#DFD4C3] bg-[#F3ECE1] shrink-0">
                                  <ProductImage
                                    src={getProductGallery(upsell)[0]}
                                    alt={upsell.nombre}
                                    category={upsell.cat}
                                    fit="contain"
                                    tone="studio"
                                    flush
                                    className="w-full h-full"
                                  />
                                </div>
                                <div className="min-w-0">
                                  <p className="text-xs font-semibold text-[#233345] truncate">
                                    {upsell.nombre}
                                  </p>
                                  <p className="text-[11px] font-mono tabular-nums font-bold text-[#233345]">
                                    {formatCOP(upsellPrice)}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => addToCart(upsell, 1)}
                                className="min-h-[32px] px-3 rounded-full border border-[#DFD4C3] bg-[#FBF8F3] hover:bg-[#233345] hover:text-[#FBF8F3] text-[#233345] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors shrink-0 whitespace-nowrap"
                              >
                                <Plus className="w-3 h-3" />
                                Agregar
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Step 1 Sticky Footer */}
                <div className="p-4 border-t border-[#DFD4C3] bg-[#F7F3EC] space-y-3 shrink-0 pb-safe">
                  <div className="space-y-1">
                    <div className="flex justify-between items-baseline text-xs text-[#556577]">
                      <span>Subtotal ({cartCount} {cartCount === 1 ? 'artículo' : 'artículos'})</span>
                      <span className="font-mono tabular-nums font-semibold text-[#233345]">
                        {formatCOP(cartTotal)}
                      </span>
                    </div>
                    <div className="flex justify-between items-baseline text-[11px] text-[#556577]">
                      <span>Envío y forma de pago</span>
                      <span>Se seleccionan en el siguiente paso</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      recordStorefrontUxEvent(empresa.id, 'click', 'cart');
                      setCartStep('checkout');
                    }}
                    className="w-full min-h-[46px] px-5 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-sm whitespace-nowrap"
                  >
                    <span>Finalizar compra ({formatCOP(cartTotal)})</span>
                    <ChevronRight className="w-4 h-4 shrink-0" />
                  </button>
                </div>
              </>
            ) : (
              /* Step 2: Compact, Full-Readability Single-Scroll Finalizar Compra Form */
              <form
                onSubmit={handleCheckout}
                className="flex-1 flex flex-col min-h-0 bg-[#FBF8F3]"
              >
                <div className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2.5">
                  {/* Compact 1-line Order Recap Strip */}
                  <div className="rounded-xl border border-[#DFD4C3] bg-[#F3ECE1] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-[#233345] truncate">
                      {cart.map((i) => `${i.qty}× ${i.product.nombre}`).join(' · ')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setCartStep('cart')}
                      className="text-[11px] font-bold text-[#5A738E] hover:text-[#233345] hover:underline whitespace-nowrap shrink-0"
                    >
                      Editar ({formatCOP(cartTotal)})
                    </button>
                  </div>

                  {/* Section 1: Delivery & Buyer Data */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#556577]">
                        1. Entrega y datos
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDeliveryType('Envío a domicilio')}
                        className={`min-h-[36px] px-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                          deliveryType === 'Envío a domicilio'
                            ? 'border-[#233345] bg-[#E7EEF6] text-[#233345]'
                            : 'border-[#DFD4C3] bg-[#F7F3EC] text-[#556577]'
                        }`}
                      >
                        <Truck className="w-3.5 h-3.5 shrink-0" />
                        Envío / Domicilio
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeliveryType('Recoger en tienda física')}
                        className={`min-h-[36px] px-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                          deliveryType === 'Recoger en tienda física'
                            ? 'border-[#2E6F56] bg-[#2E6F56]/12 text-[#2E6F56]'
                            : 'border-[#DFD4C3] bg-[#F7F3EC] text-[#556577]'
                        }`}
                      >
                        <Store className="w-3.5 h-3.5 shrink-0" />
                        Recoger en tienda
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Nombre completo *"
                        className="w-full h-9 px-2.5 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs sm:text-[13px] text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
                      />
                      <input
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => {
                          setCustomerPhone(e.target.value);
                          if (appliedCouponCode && shippingCfg.cuponSoloPrimeraCompra !== false) {
                            setAppliedCouponCode(null);
                            setCouponFeedback(null);
                          }
                        }}
                        placeholder="Celular / WhatsApp *"
                        className="w-full h-9 px-2.5 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs sm:text-[13px] text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={customerDocId}
                        onChange={(e) => setCustomerDocId(e.target.value)}
                        placeholder="Cédula o NIT (opcional)"
                        aria-label="Cédula o NIT para factura o guía de envío"
                        className="w-full h-9 px-2.5 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs sm:text-[13px] text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none font-mono tabular-nums"
                      />
                      <input
                        type="email"
                        value={customerEmail}
                        onChange={(e) => {
                          setCustomerEmail(e.target.value);
                          if (appliedCouponCode && shippingCfg.cuponSoloPrimeraCompra !== false) {
                            setAppliedCouponCode(null);
                            setCouponFeedback(null);
                          }
                        }}
                        placeholder="Correo (opcional, recibo)"
                        aria-label="Correo electrónico opcional para comprobante"
                        className="w-full h-9 px-2.5 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs sm:text-[13px] text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
                      />
                    </div>

                    {deliveryType === 'Envío a domicilio' ? (
                      <div className="space-y-1.5">
                        <div className="grid grid-cols-2 gap-1.5">
                          <select
                            value={deliveryDepartment}
                            aria-label="Departamento de entrega"
                            onChange={(e) => {
                              const nextDept = e.target.value;
                              setDeliveryDepartment(nextDept);
                              const cities = getCitiesByDepartment(nextDept);
                              setDeliveryCity(cities[0]?.ciudad || '__otra__');
                              setCustomCity('');
                            }}
                            className="w-full h-9 px-2 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
                          >
                            {COLOMBIA_DEPARTMENTS.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                          </select>
                          <select
                            value={deliveryCity}
                            aria-label="Ciudad o municipio de entrega"
                            onChange={(e) => setDeliveryCity(e.target.value)}
                            className="w-full h-9 px-2 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
                          >
                            {deptCities.map((c) => (
                              <option key={`${c.departamento}-${c.ciudad}`} value={c.ciudad}>
                                {c.ciudad}
                              </option>
                            ))}
                            <option value="__otra__">Otro municipio</option>
                          </select>
                        </div>
                        {deliveryCity === '__otra__' && (
                          <input
                            type="text"
                            required
                            value={customCity}
                            onChange={(e) => setCustomCity(e.target.value)}
                            placeholder={`Escribe el municipio de ${deliveryDepartment}`}
                            className="w-full h-9 px-2.5 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs sm:text-[13px] text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
                          />
                        )}
                        <input
                          type="text"
                          required
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Dirección de entrega, barrio y referencias *"
                          className="w-full h-9 px-2.5 rounded-lg border border-[#DFD4C3] bg-[#F7F3EC] text-xs sm:text-[13px] text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
                        />
                        <div className="rounded-lg border border-[#DFD4C3] bg-[#E7EEF6]/65 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#233345]">{shippingQuote.etiqueta}</span>
                          <span className="font-mono tabular-nums font-bold text-[#233345] shrink-0">
                            {shippingQuote.alCobro
                              ? 'Al cobro'
                              : shippingQuote.costoEnvio === 0
                              ? 'Gratis'
                              : formatCOP(shippingQuote.costoEnvio)}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] leading-snug text-[#2E6F56] bg-[#2E6F56]/10 border border-[#2E6F56]/25 rounded-lg px-2.5 py-1.5">
                        Retiro sin costo ($0 envío) en tienda: {displayAddress}.
                      </p>
                    )}
                  </div>

                  {/* Section 2: Compact First-purchase web coupon */}
                  {shippingCfg.cuponActivo && couponPct > 0 && (
                    <div className="rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] px-2.5 py-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] font-semibold text-[#233345] inline-flex items-center gap-1">
                          <Tag className="w-3 h-3 text-[#5A738E]" />
                          Cupón {shippingCfg.cuponSoloPrimeraCompra !== false ? '1ra compra' : 'descuento'}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-[#556577]">
                          {shippingCfg.cuponCodigo || 'BIENVENIDO10'} · {couponPct}%{couponMin > 0 ? ` (mín. ${formatCOP(couponMin)})` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                          placeholder={`Código (${shippingCfg.cuponCodigo || 'BIENVENIDO10'})`}
                          disabled={Boolean(appliedCouponCode)}
                          className="flex-1 h-8 px-2.5 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] font-mono text-xs uppercase text-[#233345] disabled:opacity-70"
                        />
                        {appliedCouponCode ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedCouponCode(null);
                              setCouponFeedback(null);
                              setBenefitChoice('auto');
                            }}
                            className="h-8 px-2.5 rounded-full border border-rose-500/35 bg-rose-500/10 text-rose-600 text-[11px] font-semibold shrink-0"
                          >
                            Quitar
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={couponChecking}
                            onClick={handleApplyCoupon}
                            className="h-8 px-3 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-[11px] font-semibold shrink-0 disabled:opacity-60"
                          >
                            {couponChecking ? 'Validando…' : 'Aplicar'}
                          </button>
                        )}
                      </div>
                      {couponFeedback && (
                        <p
                          className={`text-[11px] font-medium ${
                            couponFeedback.tone === 'success' ? 'text-[#2E6F56]' : 'text-rose-600'
                          }`}
                        >
                          {couponFeedback.text}
                        </p>
                      )}
                      {appliedCouponCode && !couponValidByAmount && (
                        <p className="text-[11px] text-amber-700">
                          Te faltan {formatCOP(Math.max(0, couponMin - cartTotal))} en productos para activar este cupón.
                        </p>
                      )}
                      {conflictBothEligible && (
                        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2 space-y-1">
                          <p className="text-[11px] font-semibold text-amber-900">
                            Elige un beneficio para este pedido:
                          </p>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setBenefitChoice('coupon')}
                              className={`min-h-[32px] px-2 rounded-full border text-[11px] font-semibold transition-colors ${
                                resolvedBenefit === 'coupon'
                                  ? 'border-[#233345] bg-[#233345] text-[#FBF8F3]'
                                  : 'border-[#DFD4C3] bg-[#FBF8F3] text-[#233345]'
                              }`}
                            >
                              Cupón -{formatCOP(couponSavings)}
                            </button>
                            <button
                              type="button"
                              onClick={() => setBenefitChoice('free_shipping')}
                              className={`min-h-[32px] px-2 rounded-full border text-[11px] font-semibold transition-colors ${
                                resolvedBenefit === 'free_shipping'
                                  ? 'border-[#2E6F56] bg-[#2E6F56] text-[#FBF8F3]'
                                  : 'border-[#DFD4C3] bg-[#FBF8F3] text-[#233345]'
                              }`}
                            >
                              Envío gratis (-{formatCOP(shippingSavings)})
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Section 3: Compact 2-Column Payment Method Selector */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#556577]">
                        2. Forma de pago
                      </label>
                      <span className="text-[10px] font-semibold text-[#5A738E]">
                        Pago previo · Ticket para envío
                      </span>
                    </div>
                    <div
                      role="radiogroup"
                      aria-label="Seleccionar método de pago"
                      className="grid grid-cols-2 gap-1.5"
                    >
                      {availablePaymentOptions.map((opt, idx) => {
                        const selected = effectivePaymentMethod === opt.value;
                        const spanFull =
                          availablePaymentOptions.length % 2 === 1 &&
                          idx === availablePaymentOptions.length - 1;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setPaymentMethod(opt.value)}
                            className={`${
                              spanFull ? 'col-span-2' : ''
                            } px-2.5 py-2 rounded-xl border text-left flex flex-col justify-between gap-1 transition-colors ${
                              selected
                                ? 'border-[#233345] bg-[#E7EEF6] shadow-xs'
                                : 'border-[#DFD4C3] bg-[#F7F3EC] hover:border-[#8AA1B8]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 w-full">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                                    selected
                                      ? 'bg-[#233345] text-[#FBF8F3]'
                                      : 'bg-[#F3ECE1] text-[#556577]'
                                  }`}
                                >
                                  {opt.kind === 'online' ? (
                                    <CreditCard className="w-3.5 h-3.5" />
                                  ) : opt.kind === 'transfer' ? (
                                    <Smartphone className="w-3.5 h-3.5" />
                                  ) : (
                                    <Banknote className="w-3.5 h-3.5" />
                                  )}
                                </span>
                                <span className="text-xs font-bold text-[#233345] leading-tight">
                                  {opt.label}
                                </span>
                              </div>
                              <span
                                className={`text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                                  selected ? 'text-[#233345]' : 'text-[#556577]'
                                }`}
                              >
                                {opt.badge}
                              </span>
                            </div>
                            <p className="text-[11px] leading-snug text-[#556577]">
                              {opt.hint}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {effectivePaymentMethod === 'Nequi' &&
                      (empresa.nequiNumero || empresa.llaveBreB) && (
                        <div className="rounded-xl border border-[#DFD4C3] bg-[#F3ECE1] p-2 text-[11px] text-[#233345] space-y-1">
                          {empresa.nequiNumero && (
                            <div className="flex items-center justify-between gap-2">
                              <span>
                                <strong>Nequi:</strong> {empresa.nequiNumero}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(empresa.nequiNumero || '');
                                    onNotify('Nequi copiado', 'success');
                                  } catch {
                                    onNotify(empresa.nequiNumero || '', 'info');
                                  }
                                }}
                                className="px-2 py-0.5 rounded-full bg-[#FBF8F3] border border-[#DFD4C3] text-[10px] font-semibold shrink-0"
                              >
                                Copiar
                              </button>
                            </div>
                          )}
                          {empresa.llaveBreB && (
                            <div className="flex items-center justify-between gap-2">
                              <span>
                                <strong>Llave Bre-B:</strong> {empresa.llaveBreB}
                              </span>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await navigator.clipboard.writeText(empresa.llaveBreB || '');
                                    onNotify('Llave copiada', 'success');
                                  } catch {
                                    onNotify(empresa.llaveBreB || '', 'info');
                                  }
                                }}
                                className="px-2 py-0.5 rounded-full bg-[#FBF8F3] border border-[#DFD4C3] text-[10px] font-semibold shrink-0"
                              >
                                Copiar
                              </button>
                            </div>
                          )}
                          <p className="text-[10px] leading-snug text-[#B06000] font-medium">
                            Para despachar tu envío, realiza el pago y envía tu ticket por WhatsApp al confirmar.
                          </p>
                        </div>
                      )}
                    {effectivePaymentMethod === 'Nequi' &&
                      !empresa.nequiNumero &&
                      !empresa.llaveBreB && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] leading-snug text-amber-900">
                          Pago previo requerido: confirma tu pedido o continúa por WhatsApp para recibir el Nequi y enviar tu ticket de pago antes del despacho.
                        </div>
                      )}
                    {effectivePaymentMethod === 'Transferencia' && (
                      <div className="rounded-xl border border-[#DFD4C3] bg-[#F3ECE1] p-2 text-[11px] text-[#233345] space-y-1">
                        {empresa.bancoInfo && (
                          <div className="flex items-center justify-between gap-2">
                            <span>
                              <strong>Cuenta:</strong> {empresa.bancoInfo}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(empresa.bancoInfo || '');
                                  onNotify('Cuenta copiada', 'success');
                                } catch {
                                  onNotify(empresa.bancoInfo || '', 'info');
                                }
                              }}
                              className="px-2 py-0.5 rounded-full bg-[#FBF8F3] border border-[#DFD4C3] text-[10px] font-semibold shrink-0"
                            >
                              Copiar
                            </button>
                          </div>
                        )}
                        {empresa.llaveBreB && (
                          <div className="flex items-center justify-between gap-2">
                            <span>
                              <strong>Llave Bre-B:</strong> {empresa.llaveBreB}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await navigator.clipboard.writeText(empresa.llaveBreB || '');
                                  onNotify('Llave Bre-B copiada', 'success');
                                } catch {
                                  onNotify(empresa.llaveBreB || '', 'info');
                                }
                              }}
                              className="px-2 py-0.5 rounded-full bg-[#FBF8F3] border border-[#DFD4C3] text-[10px] font-semibold shrink-0"
                            >
                              Copiar
                            </button>
                          </div>
                        )}
                        <p className="text-[10px] leading-snug text-[#B06000] font-medium">
                          Para despachar tu envío, transfiere y envía el ticket de pago por WhatsApp.
                        </p>
                      </div>
                    )}
                    {(effectivePaymentMethod === 'Bold' ||
                      effectivePaymentMethod === 'MercadoPago' ||
                      effectivePaymentMethod === 'Wompi' ||
                      effectivePaymentMethod === 'Tarjeta') && (
                      <div>
                        {hasWompiCheckout && effectivePaymentMethod === 'Wompi' ? (
                          <p className="text-[11px] text-[#2E6F56] px-1 font-medium">
                            Serás dirigido a la pasarela segura Wompi para pagar en línea y activar tu despacho.
                          </p>
                        ) : safePayLink ? (
                          <p className="text-[11px] text-[#5A738E] px-1 font-medium">
                            Al confirmar verás tu comprobante con el enlace de pago en línea y WhatsApp para enviar tu ticket.
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact Sticky Final Checkout Footer */}
                <div className="px-3.5 py-2.5 border-t border-[#DFD4C3] bg-[#F7F3EC] space-y-1.5 shrink-0 pb-safe">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-[#556577]">
                    <span>
                      Productos <strong className="font-mono tabular-nums text-[#233345]">{formatCOP(cartTotal)}</strong>
                      {effectiveDiscount > 0 && effectiveCouponCode ? (
                        <span className="text-[#2E6F56] font-semibold">
                          {' '}· {effectiveCouponCode} -{formatCOP(effectiveDiscount)}
                        </span>
                      ) : null}
                      <span>
                        {' '}·{' '}
                        {deliveryType === 'Recoger en tienda física'
                          ? 'Tienda $0'
                          : shippingQuote.alCobro
                          ? 'Envío al cobro'
                          : shippingQuote.costoEnvio === 0
                          ? 'Envío $0'
                          : `Envío ${formatCOP(shippingQuote.costoEnvio)}`}
                      </span>
                    </span>
                    <span className="text-base font-bold font-mono tabular-nums text-[#233345] ml-auto">
                      Total {formatCOP(orderTotal)}
                    </span>
                  </div>

                  {/* Ley 1581 de 2012 Informed Consent Checkbox (Unchecked by default) */}
                  <label
                    htmlFor="storefront-privacy-consent"
                    className="flex items-start gap-2 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] px-2.5 py-1.5 cursor-pointer"
                  >
                    <input
                      id="storefront-privacy-consent"
                      type="checkbox"
                      checked={privacyAccepted}
                      onChange={(e) => setPrivacyAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#DFD4C3] text-[#233345] focus:ring-[#8AA1B8] shrink-0"
                    />
                    <span className="text-[11px] leading-snug text-[#556577]">
                      Autorizo a <strong className="text-[#233345]">{displayStoreName}</strong> el tratamiento de mis datos personales para gestionar mi pedido, pago y envío conforme a la{' '}
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.preventDefault();
                          setPolicyModal('privacidad');
                        }}
                        className="font-semibold text-[#233345] hover:underline"
                      >
                        Política de Datos (Ley 1581 de 2012)
                      </button>
                      .
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting || !privacyAccepted}
                    className="w-full min-h-[42px] px-4 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-[13px] sm:text-sm font-semibold transition-colors shadow-sm disabled:opacity-55 whitespace-nowrap"
                  >
                    {submitting
                      ? 'Confirmando pedido…'
                      : hasWompiCheckout && effectivePaymentMethod === 'Wompi'
                      ? `Confirmar e ir a Wompi (${formatCOP(orderTotal)})`
                      : effectivePaymentMethod === 'Nequi' || effectivePaymentMethod === 'Transferencia'
                      ? `Confirmar y enviar ticket (${formatCOP(orderTotal)})`
                      : `Confirmar pedido (${formatCOP(orderTotal)})`}
                  </button>

                  {checkoutWaUrl && (
                    <a
                      href={checkoutWaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[38px] px-4 rounded-full border border-[#2E6F56]/45 bg-[#2E6F56]/10 hover:bg-[#2E6F56]/18 text-[#2E6F56] text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                      Terminar compra por WhatsApp
                    </a>
                  )}
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Customer Support Modal */}
      {supportOpen && onSendCustomerSupport && (
        <div
          onClick={() => setSupportOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/50 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[#5A738E]" />
                <h3 className="font-display text-base font-bold text-[#233345]">
                  Atención al Cliente · {displayStoreName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSupportSubmit} className="p-5 space-y-3 pb-safe">
              <p className="text-xs text-[#556577]">
                Envíanos dudas sobre productos, envíos, garantías o pedidos. También puedes escribirnos directo por WhatsApp.
              </p>
              <input
                required
                type="text"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="Tu nombre completo"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
              />
              <input
                required
                type="text"
                value={supContact}
                onChange={(e) => setSupContact(e.target.value)}
                placeholder="Tu WhatsApp o correo electrónico"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
              />
              <input
                type="text"
                value={supSubject}
                onChange={(e) => setSupSubject(e.target.value)}
                placeholder="Asunto (ej. Consulta de envío o producto)"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none"
              />
              <textarea
                required
                rows={3}
                value={supMsg}
                onChange={(e) => setSupMsg(e.target.value)}
                placeholder="Escribe tu mensaje aquí…"
                className="w-full p-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] focus:bg-[#FBF8F3] focus:border-[#8AA1B8] outline-none resize-none"
              />
              <p className="text-[11px] text-[#556577] leading-snug">
                Al enviar esta consulta autorizas el uso de tus datos de contacto para responder tu solicitud según nuestra{' '}
                <button
                  type="button"
                  onClick={() => setPolicyModal('privacidad')}
                  className="font-semibold text-[#233345] hover:underline"
                >
                  Política de Tratamiento de Datos
                </button>
                .
              </p>
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                {generalWaUrl && (
                  <a
                    href={generalWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] px-4 rounded-full border border-[#2E6F56]/40 bg-[#2E6F56]/10 text-[#2E6F56] text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Ir a WhatsApp
                  </a>
                )}
                <button
                  type="submit"
                  disabled={sendingSupport}
                  className="flex-1 min-h-[46px] rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  {sendingSupport ? 'Enviando…' : 'Enviar consulta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Policies / Terms / Shipping Info Modal (z-[60] so it can open above Cart or Support) */}
      {policyModal && (
        <div
          onClick={() => setPolicyModal(null)}
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#233345]/55 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xl max-h-[88vh] bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1] flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="font-display text-base font-bold text-[#233345]">
                  {policyModal === 'privacidad'
                    ? 'Política de Tratamiento de Datos Personales'
                    : policyModal === 'terminos'
                    ? 'Términos y condiciones de compra'
                    : 'Política de envíos, garantías y devoluciones'}
                </h3>
                {policyModal === 'privacidad' && (
                  <p className="text-[11px] font-medium text-[#5A738E] mt-0.5">
                    Cumplimiento Ley 1581 de 2012 y Decreto 1377 de 2013 · Colombia
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                aria-label="Cerrar política"
                className="min-h-[40px] min-w-[40px] rounded-full border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs sm:text-[13px] text-[#233345] leading-relaxed overflow-y-auto pb-safe">
              {policyModal === 'privacidad' && (
                <>
                  <div className="rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] p-3 space-y-1">
                    <p className="font-bold text-[#233345]">1. Responsable del tratamiento</p>
                    <p className="text-[#556577]">
                      <strong className="text-[#233345]">{displayStoreName}</strong>
                      {empresa.nit ? ` (NIT ${empresa.nit})` : ''}, con sede en{' '}
                      <strong className="text-[#233345]">{displayAddress}</strong>. Canal oficial de atención de datos: correo{' '}
                      <strong className="text-[#233345]">{displayEmail}</strong> y WhatsApp <strong className="text-[#233345]">{displayPhone}</strong>.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#233345]">2. Datos recolectados</p>
                    <p className="text-[#556577]">
                      Solo solicitamos datos necesarios para tu compra o consulta: nombre completo, número de documento o NIT (opcional, para comprobante/guía), celular o WhatsApp, correo electrónico (opcional), departamento, ciudad, dirección de entrega y referencia o ticket de pago enviado por WhatsApp o Wompi. <strong className="text-[#233345]">Nunca almacenamos números de tarjetas de crédito/débito ni códigos CVV.</strong>
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#233345]">3. Finalidades del tratamiento</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#556577]">
                      <li>Procesar pedidos, validar tickets/comprobantes de pago previo y emitir recibos.</li>
                      <li>Coordinar despachos con transportadoras nacionales o entrega en tienda física.</li>
                      <li>Permitir la consulta de estado en «Seguir pedido», gestionar garantías, cambios y soporte al cliente.</li>
                      <li>Cumplir obligaciones contables, tributarias y de seguridad contra fraude.</li>
                    </ul>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#233345]">4. Transferencia a terceros indispensables</p>
                    <p className="text-[#556577]">
                      No vendemos ni cedemos tus datos a terceros con fines comerciales externos. Únicamente transmitimos la información estrictamente necesaria a empresas transportadoras para entregar tu envío, pasarelas de pago autorizadas (p. ej. Wompi) y el canal de WhatsApp cuando decides enviar tu comprobante o solicitar asesoría.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#233345]">5. Derechos del titular (ARCO) y plazos</p>
                    <p className="text-[#556577]">
                      De acuerdo con el artículo 8 de la Ley 1581 de 2012, puedes <strong className="text-[#233345]">conocer, actualizar, rectificar y suprimir</strong> tus datos personales, solicitar prueba de tu autorización, revocar el consentimiento cuando no exista deber legal o contractual que lo impida y presentar quejas ante la <strong className="text-[#233345]">Superintendencia de Industria y Comercio (SIC)</strong>. Atendemos consultas en máximo 10 días hábiles y reclamos en máximo 15 días hábiles escribiendo a <strong className="text-[#233345]">{displayEmail}</strong> o al WhatsApp <strong className="text-[#233345]">{displayPhone}</strong>.
                    </p>
                  </div>
                </>
              )}
              {policyModal === 'terminos' && (
                <>
                  <p className="text-[#556577]">
                    Los precios publicados en <strong className="text-[#233345]">{displayStoreName}</strong> corresponden a pesos colombianos (COP) y están sujetos a disponibilidad real de inventario sincronizado en tiempo real.
                  </p>
                  <p className="text-[#556577]">
                    Todos los pedidos requieren confirmación de pago previo (Wompi, Nequi, Bre-B o transferencia bancaria) y envío del ticket de pago por WhatsApp para programar el despacho desde <strong className="text-[#233345]">{displayAddress}</strong>.
                  </p>
                </>
              )}
              {policyModal === 'envios' && (
                <>
                  <p className="text-[#556577]">
                    Ofrecemos domicilio local en {shippingCfg.ciudadBase}, envío nacional calculado por departamento y ciudad de destino, y recogida sin costo ($0) en nuestra sede física ({displayAddress}).
                  </p>
                  <p className="text-[#556577]">
                    En caso de novedad de calidad, defecto de fábrica o error de despacho, gestionamos cambios, garantía o devoluciones directamente con el código de orden y comprobante de tu pedido.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Order Tracking ("Seguir pedido") Modal */}
      {trackOpen && (
        <div
          onClick={() => setTrackOpen(false)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/50 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[90vh] bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#233345] text-[#FBF8F3] flex items-center justify-center shrink-0">
                  <PackageCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-base font-bold text-[#233345] truncate">
                    Seguimiento de pedido
                  </h3>
                  <p className="text-[11px] text-[#556577] truncate">
                    Consulta el estado y guía de despacho · {displayStoreName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrackOpen(false)}
                aria-label="Cerrar seguimiento"
                className="min-h-[40px] min-w-[40px] rounded-full border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5 pb-safe">
              {/* Lookup form by order number + phone last 4 digits */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const cleanOrder = trackOrderInput.trim().toUpperCase();
                  const cleanLast4 = trackLast4Input.replace(/\D/g, '').slice(-4);
                  if (!cleanOrder || cleanLast4.length !== 4) {
                    setTrackLookupError(
                      'Ingresa el número de orden (ej. ORD-1024) y los últimos 4 dígitos de tu celular.'
                    );
                    return;
                  }
                  setTrackSearching(true);
                  setTrackLookupError(null);
                  try {
                    const res = await lookupPublicOrderStatus({
                      empresaId: empresa.id,
                      orden: cleanOrder,
                      phoneLast4: cleanLast4,
                    });
                    if (res.ok) {
                      setTrackLookupResult(res.order);
                      setTrackedOrders((prev) => {
                        const next = [
                          res.order,
                          ...prev.filter((o) => o.id !== res.order.id),
                        ].slice(0, 15);
                        try {
                          localStorage.setItem(
                            `yabi_storefront_orders_v1_${empresa.id}`,
                            JSON.stringify(next)
                          );
                        } catch {
                          // ignore
                        }
                        return next;
                      });
                    } else {
                      const localMatch = trackedOrders.find(
                        (o) => o.orden.toUpperCase() === cleanOrder
                      );
                      if (localMatch && res.unavailable) {
                        setTrackLookupResult(localMatch);
                        setTrackLookupError(
                          'Mostrando último estado guardado localmente. Escríbenos por WhatsApp para confirmación en vivo.'
                        );
                      } else {
                        setTrackLookupResult(null);
                        setTrackLookupError(res.error);
                      }
                    }
                  } finally {
                    setTrackSearching(false);
                  }
                }}
                className="rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC] p-3.5 space-y-2.5"
              >
                <p className="text-xs font-bold text-[#233345]">
                  Consultar por código de orden
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={trackOrderInput}
                    onChange={(e) => setTrackOrderInput(e.target.value.toUpperCase())}
                    placeholder="Ej. ORD-1024"
                    aria-label="Número de orden"
                    className="sm:col-span-5 h-10 px-3 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] font-mono text-xs uppercase text-[#233345] outline-none focus:border-[#8AA1B8]"
                  />
                  <input
                    type="tel"
                    maxLength={4}
                    value={trackLast4Input}
                    onChange={(e) => setTrackLast4Input(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="Últimos 4 cel"
                    aria-label="Últimos 4 dígitos del celular"
                    className="sm:col-span-4 h-10 px-3 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] font-mono text-xs text-[#233345] outline-none focus:border-[#8AA1B8]"
                  />
                  <button
                    type="submit"
                    disabled={trackSearching}
                    className="sm:col-span-3 h-10 px-3 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-xs font-semibold transition-colors disabled:opacity-60"
                  >
                    {trackSearching ? 'Buscando…' : 'Consultar'}
                  </button>
                </div>
                {trackLookupError && (
                  <p className="text-[11px] font-medium text-[#BA1A1A]">{trackLookupError}</p>
                )}
              </form>

              {/* Single Order Card Renderer */}
              {[
                ...(trackLookupResult ? [trackLookupResult] : []),
                ...trackedOrders.filter((o) => o.id !== trackLookupResult?.id),
              ].length === 0 ? (
                <div className="rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC] p-6 text-center space-y-2">
                  <Clock className="w-6 h-6 text-[#5A738E] mx-auto" />
                  <p className="text-sm font-semibold text-[#233345]">
                    Aún no tienes pedidos guardados en este dispositivo
                  </p>
                  <p className="text-xs text-[#556577] max-w-sm mx-auto">
                    Cuando completes un pedido aquí aparecerá automáticamente su línea de seguimiento, o ingresa arriba tu código de orden.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-[#233345]">
                    {trackLookupResult ? 'Resultado y pedidos recientes' : 'Tus pedidos en este dispositivo'}
                  </p>
                  {[
                    ...(trackLookupResult ? [trackLookupResult] : []),
                    ...trackedOrders.filter((o) => o.id !== trackLookupResult?.id),
                  ].map((ord) => {
                    const isPaid = ord.estado === 'Pagada';
                    const isClosedErr = ord.estado === 'Cancelada' || ord.estado === 'Devuelta';
                    const hasGuide = Boolean(ord.guia || (ord.transportadora && ord.transportadora !== 'Recoger en tienda'));
                    const isPickup = ord.entregaTipo === 'tienda' || ord.transportadora === 'Recoger en tienda';
                    const waTrackHref = buildWhatsAppUrl(
                      waPhone,
                      `Hola ${displayStoreName}, consulto el seguimiento de mi pedido ${ord.orden} (${formatCOP(ord.total)}).`
                    );

                    const step2Done = isPaid;
                    const step3Done = isPaid && (hasGuide || isPickup);

                    return (
                      <div
                        key={ord.id}
                        className="rounded-2xl border border-[#DFD4C3] bg-[#F7F3EC] p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-bold text-[#233345] tabular-nums">
                                {ord.orden}
                              </span>
                              <span
                                className={`text-[11px] font-bold ${
                                  isPaid
                                    ? 'text-[#2E6F56]'
                                    : isClosedErr
                                    ? 'text-[#BA1A1A]'
                                    : 'text-[#B06000]'
                                }`}
                              >
                                · {ord.estado}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#556577] font-mono tabular-nums mt-0.5">
                              {ord.fecha} {ord.hora ? `· ${ord.hora}` : ''} · {ord.pago}
                            </p>
                          </div>
                          <span className="font-mono text-sm font-bold text-[#233345] tabular-nums shrink-0">
                            {formatCOP(ord.total)}
                          </span>
                        </div>

                        {/* 4-Step Visual Progress */}
                        {!isClosedErr ? (
                          <div className="grid grid-cols-4 gap-1.5 pt-1 text-[10px] font-semibold">
                            <div className="space-y-1">
                              <div className="h-1.5 rounded-full bg-[#2E6F56]" />
                              <span className="block text-[#2E6F56] truncate">Recibido</span>
                            </div>
                            <div className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full ${
                                  step2Done ? 'bg-[#2E6F56]' : 'bg-[#233345]'
                                }`}
                              />
                              <span
                                className={`block truncate ${
                                  step2Done ? 'text-[#2E6F56]' : 'text-[#233345]'
                                }`}
                              >
                                {step2Done ? 'Pagado' : 'Validando pago'}
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full ${
                                  step3Done ? 'bg-[#2E6F56]' : step2Done ? 'bg-[#8AA1B8]' : 'bg-[#E8DEC9]'
                                }`}
                              />
                              <span
                                className={`block truncate ${
                                  step3Done ? 'text-[#2E6F56]' : step2Done ? 'text-[#233345]' : 'text-[#556577]'
                                }`}
                              >
                                {isPickup ? 'Listo sede' : hasGuide ? 'Despachado' : 'Preparando'}
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full ${
                                  step3Done ? 'bg-[#2E6F56]' : 'bg-[#E8DEC9]'
                                }`}
                              />
                              <span
                                className={`block truncate ${
                                  step3Done ? 'text-[#2E6F56]' : 'text-[#556577]'
                                }`}
                              >
                                {step3Done ? 'En ruta' : 'Entrega'}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs font-semibold text-[#BA1A1A] bg-[#FFDAD6]/40 rounded-lg px-3 py-1.5">
                            Este pedido figura como {ord.estado.toLowerCase()}. Escríbenos por WhatsApp si necesitas ayuda.
                          </p>
                        )}

                        {(ord.transportadora || ord.guia || ord.ciudadDestino) && (
                          <div className="rounded-xl bg-[#E7EEF6] px-3 py-2 text-[11px] text-[#233345] flex flex-wrap items-center justify-between gap-2">
                            <span>
                              {ord.ciudadDestino ? `Destino: ${ord.ciudadDestino}` : 'Entrega coordinada'}
                            </span>
                            {(ord.transportadora || ord.guia) && (
                              <span className="font-mono font-semibold text-[#233345]">
                                {ord.transportadora || ''} {ord.guia ? `· Guía ${ord.guia}` : ''}
                              </span>
                            )}
                          </div>
                        )}

                        {ord.items && ord.items.length > 0 && (
                          <p className="text-[11px] text-[#556577] truncate">
                            {ord.items.map((it) => `${it.qty}× ${it.nombre}`).join(', ')}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={refreshingOrderId === ord.id}
                            onClick={async () => {
                              setRefreshingOrderId(ord.id);
                              try {
                                const res = await lookupPublicOrderStatus({
                                  empresaId: empresa.id,
                                  saleId: ord.id,
                                  orden: ord.orden,
                                });
                                if (res.ok) {
                                  setTrackedOrders((prev) => {
                                    const next = prev.map((x) =>
                                      x.id === res.order.id ? res.order : x
                                    );
                                    try {
                                      localStorage.setItem(
                                        `yabi_storefront_orders_v1_${empresa.id}`,
                                        JSON.stringify(next)
                                      );
                                    } catch {
                                      // ignore
                                    }
                                    return next;
                                  });
                                  onNotify(`Estado de ${ord.orden}: ${res.order.estado}`, 'success');
                                } else {
                                  onNotify(res.error, 'info');
                                }
                              } finally {
                                setRefreshingOrderId(null);
                              }
                            }}
                            className="min-h-[34px] px-3.5 rounded-full border border-[#DFD4C3] bg-[#FBF8F3] hover:border-[#8AA1B8] text-[11px] font-semibold text-[#233345] inline-flex items-center gap-1.5 disabled:opacity-60"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${refreshingOrderId === ord.id ? 'animate-spin' : ''}`}
                            />
                            Actualizar estado
                          </button>

                          {waTrackHref && (
                            <a
                              href={waTrackHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[34px] px-3.5 rounded-full bg-[#2E6F56] hover:bg-[#245844] text-[#FBF8F3] text-[11px] font-semibold inline-flex items-center gap-1.5"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              WhatsApp
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Storefront AI Sales Assistant */}
      <AiAgentWidget
        mode="storefront"
        storeTheme={activeTheme}
        empresaNombre={displayStoreName}
        storefrontContext={storefrontAiContext}
        products={activeCatalogProducts}
        onAddToCart={(prod) => addToCart(prod, 1)}
        onNotify={onNotify}
        hasFloatingWhatsapp={Boolean(generalWaUrl)}
        hasMobileBottomBar
        hidden={cartOpen || trackOpen || supportOpen || Boolean(detailProduct) || Boolean(policyModal)}
      />

      {/* Floating WhatsApp Button for Storefront Visitors */}
      {generalWaUrl && (
        <a
          href={generalWaUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Chatear por WhatsApp"
          aria-label={`Chatear por WhatsApp con ${displayStoreName}`}
          className="fixed right-3.5 bottom-20 lg:bottom-5 z-30 w-11 h-11 rounded-full bg-[#2E6F56] hover:bg-[#245844] text-[#FBF8F3] shadow-lg shadow-[#233345]/20 flex items-center justify-center active:scale-95 transition-transform"
        >
          <MessageCircle className="w-5 h-5" />
        </a>
      )}

      {/* Mobile Fixed Shopper Bottom Navigation Bar (only when admin bar is not rendered) */}
      {!hasAdminBottomBar &&
        !cartOpen &&
        !trackOpen &&
        !supportOpen &&
        !detailProduct &&
        !policyModal && (
          <nav
            aria-label="Navegación rápida de tienda móvil"
            className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[#DFD4C3] bg-[#FBF8F3]/95 backdrop-blur-md pb-safe shadow-[0_-6px_20px_-10px_rgba(35,51,69,0.14)]"
          >
            <div className="grid grid-cols-4 min-h-[54px] px-1">
              <button
                type="button"
                onClick={() => handleSelectDepartment('all')}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                  departmentFilter === 'all' && category === 'Todas'
                    ? 'text-[#233345]'
                    : 'text-[#556577]'
                }`}
              >
                <Store className="w-4 h-4" />
                <span>Tienda</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('web-catalogo')}
                className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[#556577] hover:text-[#233345] transition-colors"
              >
                <Search className="w-4 h-4" />
                <span>Catálogo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  recordStorefrontUxEvent(empresa.id, 'click', 'cart');
                  setCartOpen(true);
                }}
                className="relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[#233345]"
              >
                <div className="relative">
                  <ShoppingCart className="w-4 h-4" />
                  {cartCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#233345] text-[#FBF8F3] text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                      {cartCount}
                    </span>
                  )}
                </div>
                <span>Carrito</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrackLookupError(null);
                  setTrackOpen(true);
                }}
                className="relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[#556577] hover:text-[#233345] transition-colors"
              >
                <div className="relative">
                  <PackageCheck className="w-4 h-4" />
                  {trackedOrders.length > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#2E6F56] text-[#FBF8F3] text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
                      {trackedOrders.length}
                    </span>
                  )}
                </div>
                <span>Seguir</span>
              </button>
            </div>
          </nav>
        )}
    </div>
  );
};
