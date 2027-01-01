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
import heroCommerceImg from '../assets/images/hero_yabi_commerce_1797220439768.jpg';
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
      className="yabi-store-canvas min-h-screen w-full text-[#1E3A5F] transition-colors duration-200"
    >
      {/* Unified Commercial Header */}
      <header className="sticky top-0 z-30">
        {/* Top Utility & Brand Strip */}
        <div
          className={
            isAzul
              ? 'bg-gradient-to-r from-[#001848] via-[#003584] to-[#0041A7] text-white shadow-[0_6px_22px_-8px_rgba(0,24,72,0.45)]'
              : 'bg-white text-[#001848] border-b border-[#C3C6D7] shadow-[0_4px_18px_-10px_rgba(0,24,72,0.10)]'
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
                <div
                  className={`w-10 h-10 sm:w-11 sm:h-11 rounded-full overflow-hidden shrink-0 transition-transform duration-200 group-hover:scale-[1.04] bg-white ${
                    isAzul
                      ? 'border-2 border-white/80 shadow-md'
                      : 'border-2 border-[#C3C6D7] shadow-sm'
                  }`}
                >
                  <img
                    src={resolveEmpresaLogo(empresa)!}
                    alt={`Logo ${displayStoreName}`}
                    className="w-full h-full object-cover scale-[1.06]"
                  />
                </div>
              ) : (
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center font-display font-bold text-base tracking-tight shrink-0 transition-transform duration-200 group-hover:scale-[1.03] ${
                    isAzul
                      ? 'bg-white/15 border border-white/25 text-white shadow-inner'
                      : 'bg-gradient-to-br from-[#001848] to-[#0041A7] text-white shadow-sm'
                  }`}
                >
                  DY
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`font-display text-lg sm:text-xl font-bold tracking-tight whitespace-nowrap ${
                      isAzul ? 'text-white' : 'text-[#001848]'
                    }`}
                  >
                    {isYabiMainStore ? "Digital Ya'bi" : displayStoreName}
                  </span>
                </div>
                <p
                  className={`text-[11px] font-medium tracking-wide leading-tight whitespace-nowrap ${
                    isAzul ? 'text-[#81CFFF]' : 'text-[#0041A7]'
                  }`}
                >
                  Alegría que se Expande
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
              <Search
                className={`w-4 h-4 absolute left-3.5 pointer-events-none ${
                  isAzul ? 'text-[#0041A7]' : 'text-[#424654]'
                }`}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar tecnología, hogar, limpieza o productos…"
                aria-label="Buscar productos en la tienda"
                className={`w-full h-11 pl-10 pr-24 rounded-full text-sm outline-none transition-all ${
                  isAzul
                    ? 'bg-white text-[#191B23] placeholder:text-[#424654] border border-white/85 focus:ring-2 focus:ring-[#41BEFD]/60 shadow-sm'
                    : 'bg-[#F2F3FE] text-[#191B23] placeholder:text-[#424654] border border-[#C3C6D7] focus:bg-white focus:border-[#0041A7] focus:ring-2 focus:ring-[#0041A7]/15'
                }`}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-[82px] p-1 text-[#424654] hover:text-[#001848]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                className="absolute right-1.5 h-8 px-3.5 rounded-full bg-[#0041A7] hover:bg-[#0057D9] text-white text-xs font-semibold transition-colors whitespace-nowrap"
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
                className={`inline-flex items-center p-0.5 rounded-xl border ${
                  isAzul
                    ? 'bg-white/12 border-white/25'
                    : 'bg-[#F2F3FE] border-[#C3C6D7]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleThemeSwitch('azul')}
                  aria-pressed={isAzul}
                  title="Tema 1: Azul Moderno Premium"
                  className={`min-h-[34px] px-2.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
                    isAzul
                      ? 'bg-white text-[#073568] shadow-sm'
                      : 'text-[#556E8A] hover:text-[#073568]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5 text-[#1266C5] shrink-0" />
                  <span className="hidden xl:inline">Azul</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleThemeSwitch('gris')}
                  aria-pressed={!isAzul}
                  title="Tema 2: Gris Claro Premium"
                  className={`min-h-[34px] px-2.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
                    !isAzul
                      ? 'bg-white text-[#073568] border border-[#DCE5F0] shadow-sm'
                      : 'text-blue-100 hover:text-white'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5 text-[#1684E8] shrink-0" />
                  <span className="hidden xl:inline">Gris Claro</span>
                </button>
              </div>

              {/* WhatsApp Quick Access */}
              {generalWaUrl && (
                <a
                  href={generalWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Asesoría rápida por WhatsApp"
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    isAzul
                      ? 'bg-[#22A875] hover:bg-[#1C9164] text-white shadow-sm'
                      : 'bg-[#22A875]/12 hover:bg-[#22A875]/20 border border-[#22A875]/35 text-[#187A55]'
                  }`}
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
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                    isAzul
                      ? 'bg-white/14 hover:bg-white/22 border border-white/25 text-white'
                      : 'bg-[#F3F7FC] hover:bg-[#E7F0FA] border border-[#DCE5F0] text-[#073568]'
                  }`}
                >
                  {userProfile ? (
                    <UserCheck className="w-4 h-4 shrink-0 text-[#22A875]" />
                  ) : (
                    <User className="w-4 h-4 shrink-0" />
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
                className={`min-h-[40px] px-3.5 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-all active:scale-[0.98] ${
                  isAzul
                    ? 'bg-[#41BEFD] text-[#001848] hover:bg-[#6CD0FF] shadow-sm'
                    : 'bg-[#0041A7] hover:bg-[#0057D9] text-white shadow-sm'
                }`}
              >
                <ShoppingCart className="w-4 h-4 shrink-0" />
                <span>Carrito ({cartCount})</span>
                {cartTotal > 0 && (
                  <span
                    className={`hidden sm:inline font-mono tabular-nums text-xs ${
                      isAzul ? 'text-[#001848]' : 'text-[#D1DBFF]'
                    }`}
                  >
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
              <Search
                className={`w-4 h-4 absolute left-3.5 pointer-events-none ${
                  isAzul ? 'text-[#0041A7]' : 'text-[#424654]'
                }`}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Buscar en ${displayStoreName}…`}
                aria-label="Buscar productos"
                className={`w-full h-10 pl-10 pr-20 rounded-full text-sm outline-none ${
                  isAzul
                    ? 'bg-white text-[#191B23] placeholder:text-[#424654]'
                    : 'bg-[#F2F3FE] text-[#191B23] placeholder:text-[#424654] border border-[#C3C6D7]'
                }`}
              />
              <button
                type="submit"
                className="absolute right-1.5 h-7 px-3 rounded-full bg-[#0041A7] text-white text-xs font-semibold"
              >
                Ir
              </button>
            </form>
          </div>
        </div>

        {/* Navigation Menu Bar */}
        <nav
          aria-label="Menú principal de la tienda"
          className={
            isAzul
              ? 'bg-white/95 backdrop-blur-md border-b border-[#C3C6D7]'
              : 'bg-white border-b border-[#C3C6D7]'
          }
        >
          <div className="max-w-[1380px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-4 min-h-[46px] overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm font-semibold">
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
                        ? 'bg-[#0041A7] text-white shadow-xs'
                        : 'text-[#191B23] hover:text-[#0041A7] hover:bg-[#F2F3FE]'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}

              {/* Dynamic Categories Dropdown (Preserves all custom tenant categories) */}
              <div ref={navCatRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={navCatOpen}
                  onClick={() => setNavCatOpen((prev) => !prev)}
                  className={`min-h-[36px] px-3 rounded-lg whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors ${
                    isAzul
                      ? category !== 'Todas' || navCatOpen
                        ? 'bg-[#1266C5] text-white shadow-sm'
                        : 'text-[#073568] hover:bg-[#8DD8FF]/40'
                      : category !== 'Todas' || navCatOpen
                      ? 'bg-[#1266C5]/10 text-[#1266C5]'
                      : 'text-[#073568]/80 hover:text-[#1266C5] hover:bg-[#F3F7FC]'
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
                    className={`fixed sm:absolute left-4 sm:left-0 top-[110px] sm:top-full mt-1.5 z-50 min-w-[230px] w-64 max-h-80 overflow-y-auto rounded-2xl border bg-white shadow-xl p-1.5 space-y-0.5 ${
                      isAzul ? 'border-[#9ED8FB]' : 'border-[#DCE5F0]'
                    }`}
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
                              ? 'bg-[#1266C5]/10 text-[#1266C5] font-semibold'
                              : isAzul
                              ? 'text-[#073568] hover:bg-[#EAF7FF]'
                              : 'text-[#073568] hover:bg-[#F3F7FC]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Check
                              className={`w-3.5 h-3.5 shrink-0 ${
                                selected ? 'opacity-100' : 'opacity-0'
                              }`}
                            />
                            <span className="truncate">
                              {opt.name === 'Todas' ? 'Todas las categorías' : opt.name}
                            </span>
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-[#556E8A] shrink-0">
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
                className="min-h-[34px] px-3.5 rounded-full whitespace-nowrap shrink-0 text-[#191B23] hover:text-[#0041A7] hover:bg-[#F2F3FE] transition-colors"
              >
                Contacto
              </button>

              <button
                type="button"
                onClick={() => {
                  setTrackLookupError(null);
                  setTrackOpen(true);
                }}
                className="min-h-[34px] px-3.5 rounded-full whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 text-[#0041A7] bg-[#F2F3FE] hover:bg-[#E1E6FA] border border-[#C3C6D7] transition-colors"
              >
                <PackageCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Seguir pedido</span>
                {trackedOrders.length > 0 && (
                  <span className="font-mono text-[11px] font-bold tabular-nums">
                    ({trackedOrders.length})
                  </span>
                )}
              </button>
            </div>

            {/* Subtle right indicator */}
            <div className="hidden lg:flex items-center gap-3 text-xs shrink-0 text-[#424654]">
              {!isOnline && (
                <span className="text-amber-700 font-semibold">Modo offline activo</span>
              )}
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Truck className="w-3.5 h-3.5 text-[#0041A7]" />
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
          <div
            className={`rounded-xl border bg-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
              isAzul
                ? 'border-[#9ED8FB] shadow-[0_8px_22px_-12px_rgba(7,53,104,0.18)]'
                : 'border-[#DCE5F0] shadow-xs'
            }`}
          >
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[#073568]">
              {shippingCfg.cuponActivo && couponPct > 0 && (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Tag className="w-3.5 h-3.5 text-[#1266C5] shrink-0" />
                  <span>
                    Cupón{' '}
                    <strong className="font-mono text-[#1266C5]">
                      {shippingCfg.cuponCodigo || 'BIENVENIDO10'}
                    </strong>
                    : {couponPct}% en tu {shippingCfg.cuponSoloPrimeraCompra !== false ? '1ª compra web' : 'compra'}
                    {couponMin > 0 ? ` desde ${formatCOP(couponMin)}` : ''}
                  </span>
                </span>
              )}
              {(shippingCfg.envioGratisDesde || 0) > 0 && (
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Truck className="w-3.5 h-3.5 text-[#22A875] shrink-0" />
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
                  <span className="text-[11px] text-[#556E8A]">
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
                className="min-h-[30px] px-3 rounded-lg border border-[#1266C5]/30 bg-[#1266C5]/8 text-[#1266C5] font-mono text-[11px] font-bold hover:bg-[#1266C5]/15 transition-colors shrink-0"
              >
                Copiar {shippingCfg.cuponCodigo || 'BIENVENIDO10'}
              </button>
            )}
          </div>
        )}

        {/* Hero Section (#001848 Stitch Brand Navy Anchor) */}
        <section id="web-inicio" className="scroll-mt-28 space-y-5">
          <div
            style={{background: 'var(--yb-hero-bg)'}}
            onMouseEnter={() => trackZoneHover('hero_cta')}
            className="border border-[#003584]/60 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch text-white shadow-[0_20px_44px_-20px_rgba(0,24,72,0.52)]"
          >
            {/* Left Commercial Copy */}
            <div className="lg:col-span-6 p-6 sm:p-9 lg:p-11 flex flex-col justify-center gap-6">
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="text-[#41BEFD] inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    {activeBanner ? activeBanner.titulo : "Digital Ya'bi · Alegría que se Expande"}
                  </span>
                  <span className="text-white/30" aria-hidden="true">·</span>
                  <span className="text-[#D1DBFF]">{displayStoreName}</span>
                </div>

                <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold text-white tracking-tight leading-[1.1] [text-wrap:balance]">
                  Todo lo que necesitas, en un solo lugar
                </h1>

                <p className="text-sm sm:text-base text-[#D1DBFF] leading-relaxed max-w-[54ch]">
                  {activeBanner?.subtitulo
                    ? activeBanner.subtitulo
                    : 'Descubre productos para tu tecnología, tu hogar y tu día a día.'}
                </p>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-xs text-[#B2C5FF]">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#41BEFD]" />
                    {displayAddress}
                  </span>
                  <a
                    href={`tel:${displayPhone.replace(/[^+\d]/g, '')}`}
                    className="inline-flex items-center gap-1.5 font-mono tabular-nums hover:text-white transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#81CFFF]" />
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
                  className="min-h-[46px] px-6 rounded-full bg-[#41BEFD] hover:bg-[#6CD0FF] text-[#001848] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-[0_12px_26px_-10px_rgba(65,190,253,0.6)] transition-all active:scale-[0.98]"
                >
                  <span>{activeBanner?.cta || 'Explorar catálogo'}</span>
                  <ArrowDownRight className="w-4 h-4" />
                </button>

                {generalWaUrl && (
                  <a
                    href={generalWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] px-4 rounded-full bg-white/10 hover:bg-white/18 border border-white/25 text-white text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 text-[#41BEFD]" />
                    WhatsApp Directo
                  </a>
                )}

                <button
                  type="button"
                  onClick={() => handleCopyShareLink()}
                  className="min-h-[46px] px-4 rounded-full border border-white/25 bg-transparent hover:bg-white/10 text-[#D1DBFF] hover:text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Share2 className="w-3.5 h-3.5 text-[#41BEFD]" />
                  Compartir tienda
                </button>
              </div>
            </div>

            {/* Right Visual Showcase */}
            <div className="lg:col-span-6 relative flex flex-col justify-between bg-[#00276B]/65 border-t lg:border-t-0 lg:border-l border-white/15 overflow-hidden">
              {activeBanner && sanitizeImageSrc(activeBanner.img) ? (
                <div className="flex flex-col w-full h-full justify-between">
                  <div className="relative w-full aspect-video bg-[#001848] overflow-hidden">
                    <img
                      src={sanitizeImageSrc(activeBanner.img) || ''}
                      alt={activeBanner.titulo || displayStoreName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center"
                    />
                  </div>
                  <div className="px-5 py-3 border-t border-white/15 bg-[#001848]/90 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[#41BEFD] shrink-0">
                        Destacado
                      </span>
                      <span className="text-white/30" aria-hidden="true">·</span>
                      <span className="font-semibold text-white truncate">
                        {activeBanner.titulo}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        recordStorefrontUxEvent(empresa.id, 'click', 'hero_cta');
                        scrollToSection('web-catalogo');
                      }}
                      className="text-xs font-bold text-[#41BEFD] hover:text-white whitespace-nowrap shrink-0"
                    >
                      Ver productos →
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col w-full h-full justify-between">
                  <div className="relative w-full aspect-[16/10] bg-[#00205C] overflow-hidden">
                    <img
                      src={heroCommerceImg}
                      alt="Colección YA’BI — Tecnología, hogar y estilo de vida"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-center"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#001848]/75 via-transparent to-transparent pointer-events-none" />
                    <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-3 text-white">
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#81CFFF]">
                          Catálogo sincronizado en tiempo real
                        </p>
                        <p className="text-sm sm:text-base font-bold leading-snug">
                          {activeCatalogProducts.length} productos listos para despacho
                        </p>
                      </div>
                    </div>
                  </div>
                  {featuredProduct && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalImgPressed(false);
                        openDetailModal(featuredProduct);
                      }}
                      className="w-full px-5 py-3 border-t border-white/15 bg-[#001848]/95 hover:bg-[#00276B] flex items-center justify-between gap-3 text-left transition-colors"
                    >
                      <div className="min-w-0 flex items-center gap-3">
                        <div className="w-11 h-11 rounded-lg overflow-hidden border border-white/20 shrink-0 bg-white">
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
                          <p className="text-[11px] font-semibold text-[#41BEFD]">
                            Producto recomendado
                          </p>
                          <p className="text-xs sm:text-sm font-bold text-white truncate">
                            {featuredProduct.nombre}
                          </p>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold font-mono tabular-nums text-[#41BEFD]">
                          {formatCOP(featuredProduct.precio)}
                        </p>
                        <span className="text-[11px] font-semibold text-[#D1DBFF]">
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
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#C3C6D7] rounded-2xl bg-white divide-y lg:divide-y-0 lg:divide-x divide-[#E7E7F2] shadow-xs">
            <div className="p-4 space-y-1">
              <p className="text-xs text-[#424654] flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#0041A7] shrink-0" />
                <span>Domicilio en {shippingCfg.ciudadBase}</span>
              </p>
              <p className="text-sm font-bold font-mono tabular-nums text-[#001848]">
                {formatCOP(shippingCfg.domicilioLocal)}
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs text-[#424654] flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#0041A7] shrink-0" />
                <span>Envíos nacionales</span>
              </p>
              <p className="text-sm font-semibold text-[#001848]">
                Cálculo automático por ciudad
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs text-[#424654] flex items-center gap-1.5">
                <Store className="w-3.5 h-3.5 text-[#137333] shrink-0" />
                <span>Recogida en sede física</span>
              </p>
              <p className="text-sm font-semibold text-[#001848]">
                Sin costo adicional ($0)
              </p>
            </div>
            <div className="p-4 space-y-1">
              <p className="text-xs text-[#424654] flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#137333] shrink-0" />
                <span>Pagos disponibles</span>
              </p>
              <p className="text-sm font-semibold text-[#001848] truncate">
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
            {inventoryHighlightCards.map((card, idx) =>
              card.variant === 'split' ? (
                <button
                  key={card.id}
                  type="button"
                  onClick={card.onClick}
                  className="yabi-store-card rounded-2xl border border-[#DCE5F0] overflow-hidden text-left group grid grid-cols-5 items-stretch"
                >
                  <div className="col-span-3 p-5 flex flex-col justify-center space-y-1.5 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider ${
                        idx === 0 ? 'text-[#1266C5]' : 'text-[#22A875]'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{card.kicker}</span>
                    </span>
                    <h2 className="font-display text-base sm:text-lg font-bold text-[#073568] truncate">
                      {card.title}
                    </h2>
                    <p className="text-xs text-[#556E8A] line-clamp-2 leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                  <div className="col-span-2 h-full min-h-[124px] overflow-hidden bg-[#F3F7FC] border-l border-[#DCE5F0]/60">
                    <ProductImage
                      src={card.imageSrc}
                      alt={card.imageAlt || card.title}
                      category={card.imageCategory || card.title}
                      fit="contain"
                      tone="studio"
                      flush
                      className="w-full h-full"
                      imgClassName="group-hover:scale-105 transition-transform duration-200"
                    />
                  </div>
                </button>
              ) : (
                <button
                  key={card.id}
                  type="button"
                  onClick={card.onClick}
                  className="yabi-store-card rounded-2xl border border-[#DCE5F0] overflow-hidden text-left group p-5 flex flex-col justify-between bg-gradient-to-br from-[#073568] to-[#1266C5] text-white"
                >
                  <div className="space-y-1.5 min-w-0">
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#22A875] bg-white/12 px-2 py-0.5 rounded-md">
                      <Tag className="w-3 h-3 shrink-0" />
                      <span>{card.kicker}</span>
                    </span>
                    <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
                      {card.title}
                    </h2>
                    <p className="text-xs text-blue-100 line-clamp-2 leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                  <span className="text-xs font-bold text-white inline-flex items-center gap-1 pt-3 group-hover:translate-x-0.5 transition-transform">
                    {card.ctaLabel || 'Ver selección'} <ArrowDownRight className="w-3.5 h-3.5" />
                  </span>
                </button>
              )
            )}
          </section>
        )}

        {/* Catalog Section */}
        <section id="web-catalogo" className="scroll-mt-28 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#0041A7]">
                {departmentFilter !== 'all'
                  ? departmentLabelMap[departmentFilter]
                  : 'Catálogo completo'}
              </p>
              <h2 className="font-display text-2xl font-bold text-[#001848]">
                Productos disponibles
              </h2>
              <p className="text-xs text-[#424654] mt-0.5">
                {visibleProducts.length} producto{visibleProducts.length === 1 ? '' : 's'} mostrado
                {visibleProducts.length === 1 ? '' : 's'} · Inventario verificado en tiempo real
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
                className="self-start sm:self-auto min-h-[36px] px-3.5 rounded-full border border-[#C3C6D7] bg-white hover:border-[#0041A7] text-xs font-semibold text-[#001848] transition-colors"
              >
                Limpiar filtros
              </button>
            )}
          </div>

          {/* Interactive Category Chips (Stitch-aligned) */}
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
                    className={`min-h-[36px] px-4 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                      isSelected
                        ? 'bg-[#0041A7] text-white shadow-xs'
                        : 'bg-white border border-[#C3C6D7] text-[#191B23] hover:border-[#0041A7] hover:text-[#0041A7]'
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
              <Search className="w-4 h-4 text-[#424654] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onFocus={() => trackZoneHover('search')}
                placeholder="Filtrar por nombre, categoría o descripción…"
                className="w-full h-11 pl-10 pr-4 rounded-full border border-[#C3C6D7] bg-white text-sm text-[#191B23] placeholder:text-[#424654] focus:border-[#0041A7] outline-none"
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
                    ? 'bg-rose-500/10 border-rose-500/40 text-rose-600'
                    : 'bg-white border-[#C3C6D7] text-[#191B23] hover:border-[#0041A7]'
                }`}
              >
                <Heart className={`w-3.5 h-3.5 ${onlyWishlist ? 'fill-current' : 'text-rose-500'}`} />
                Favoritos ({wishlist.length})
              </button>
            </div>
          </div>

          {/* Product Cards Grid */}
          {visibleProducts.length === 0 ? (
            <div className="rounded-2xl border border-[#C3C6D7] bg-white p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-[#001848]">
                No hay productos que coincidan con este filtro en este momento.
              </p>
              <p className="text-xs text-[#424654] max-w-md mx-auto">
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
                className="min-h-[42px] px-5 rounded-full bg-[#0041A7] hover:bg-[#0057D9] text-white text-xs font-bold transition-colors"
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
                      isPressed ? '-translate-y-1 border-[#0057D9]' : 'hover:-translate-y-1'
                    }`}
                  >
                    {/* 4:3 Studio Product Image */}
                    <div
                      className={`relative aspect-[4/3] overflow-hidden group border-b ${
                        isAzul
                          ? 'bg-[#F2F3FE] border-[#E7E7F2]'
                          : 'bg-[#F2F3FE] border-[#E7E7F2]'
                      }`}
                    >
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
                          imgClassName="group-hover/card:scale-[1.03] transition-transform duration-200"
                        />
                      </button>

                      {/* Wishlist Button */}
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(product.id)}
                        aria-label={`Guardar ${product.nombre} en favoritos`}
                        className="absolute top-2.5 right-2.5 z-20 min-h-[38px] min-w-[38px] rounded-xl bg-white/95 border border-[#DCE5F0] flex items-center justify-center text-[#556E8A] hover:text-rose-500 shadow-xs transition-colors"
                      >
                        <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`} />
                      </button>

                      {/* Real Promo / Featured Indicator (Only if backed by real product fields) */}
                      {promoPrice ? (
                        <span className="absolute top-2.5 left-2.5 z-20 px-2.5 py-1 rounded-lg bg-[#22A875] text-white text-[11px] font-bold shadow-xs">
                          Oferta
                        </span>
                      ) : product.destacado ? (
                        <span className="absolute top-2.5 left-2.5 z-20 px-2.5 py-1 rounded-lg bg-[#1266C5] text-white text-[11px] font-bold shadow-xs">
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
                            className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#073568]/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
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
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-[#073568]/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                          <div className="absolute bottom-2 inset-x-0 flex items-center justify-center gap-1 pointer-events-none">
                            {gallery.map((_, idx) => (
                              <span
                                key={idx}
                                className={`h-1.5 rounded-full transition-all ${
                                  idx === activeIdx ? 'w-4 bg-[#1266C5]' : 'w-1.5 bg-[#073568]/25'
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
                          <span className="font-semibold text-[#0041A7] truncate">
                            {product.cat || 'General'}
                          </span>
                          <span
                            className={`font-semibold shrink-0 ${
                              inStock ? 'text-[#137333]' : 'text-[#BA1A1A]'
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
                          <h3 className="text-sm font-bold text-[#191B23] hover:text-[#0041A7] transition-colors line-clamp-2 leading-snug">
                            {product.nombre}
                          </h3>
                        </button>

                        {prodRating && (
                          <p className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-[#424654]">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            <span className="font-semibold text-[#191B23]">
                              {prodRating.avg.toFixed(1)}
                            </span>
                            <span>({prodRating.count})</span>
                          </p>
                        )}
                      </div>

                      <div className="space-y-2.5 pt-2 border-t border-[#E7E7F2]">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex items-baseline gap-2 min-w-0">
                            <span className="text-lg font-bold font-mono tabular-nums text-[#0041A7]">
                              {formatCOP(displayPrice)}
                            </span>
                            {promoPrice && (
                              <span className="text-xs font-mono tabular-nums text-[#424654] line-through">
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
                            className="text-xs font-semibold text-[#0041A7] hover:text-[#0057D9] hover:underline whitespace-nowrap shrink-0"
                          >
                            Ver detalle
                          </button>
                        </div>

                        {cartQty > 0 ? (
                          <div className="w-full min-h-[42px] px-2 rounded-xl border border-[#0041A7]/35 bg-[#F2F3FE] flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => changeQty(product.id, -1)}
                              aria-label="Quitar una unidad"
                              className="w-8 h-8 rounded-lg bg-white border border-[#C3C6D7] flex items-center justify-center text-[#001848] hover:border-[#0041A7]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-xs font-bold text-[#001848] font-mono tabular-nums">
                              {cartQty} en carrito
                            </span>
                            <button
                              type="button"
                              onClick={() => addToCart(product)}
                              disabled={cartQty >= product.stock}
                              aria-label="Agregar otra unidad"
                              className="w-8 h-8 rounded-lg bg-[#0041A7] hover:bg-[#0057D9] text-white flex items-center justify-center disabled:opacity-40"
                            >
                              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(product)}
                            disabled={!inStock}
                            className="w-full min-h-[42px] px-3 rounded-xl bg-[#0041A7] hover:bg-[#0057D9] disabled:bg-[#E7E7F2] disabled:text-[#424654] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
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
          className={`scroll-mt-28 pt-8 border-t space-y-6 ${
            isAzul ? 'border-[#8DD8FF]/70' : 'border-[#DCE5F0]'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#1266C5]">
                Opiniones verificadas
              </p>
              <h2 className="font-display text-xl sm:text-2xl font-bold text-[#073568] [text-wrap:balance]">
                Lo que opinan nuestros clientes
              </h2>
            </div>
            {storeRatingSummary.count > 0 && (
              <div className="flex items-center gap-2 text-sm font-mono tabular-nums text-[#073568]">
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-4 h-4 ${
                        s <= Math.round(storeRatingSummary.avg)
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-[#DCE5F0]'
                      }`}
                    />
                  ))}
                </div>
                <span className="font-bold">{storeRatingSummary.avg.toFixed(1)}</span>
                <span className="text-xs text-[#556E8A]">
                  · {storeRatingSummary.count} reseña{storeRatingSummary.count === 1 ? '' : 's'}
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-3">
              {approvedReviews.length === 0 ? (
                <div className="rounded-2xl border border-[#DCE5F0] bg-white p-6 space-y-1.5">
                  <p className="text-sm font-bold text-[#073568]">
                    Aún no hay reseñas publicadas
                  </p>
                  <p className="text-xs text-[#556E8A] max-w-[55ch]">
                    Sé el primero en compartir tu experiencia con {displayStoreName}. Las opiniones se publican tras una breve verificación.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {approvedReviews.slice(0, 8).map((rev) => (
                    <article
                      key={rev.id}
                      className="rounded-2xl border border-[#DCE5F0] bg-white p-4 flex flex-col justify-between gap-3 shadow-xs"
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
                                    : 'text-[#DCE5F0]'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-[#556E8A]">
                            {rev.fecha}
                          </span>
                        </div>
                        <p className="text-sm text-[#1E3A5F] leading-relaxed">
                          {rev.comentario}
                        </p>
                      </div>
                      <div className="space-y-1.5 pt-2 border-t border-[#DCE5F0]/70">
                        <p className="text-xs font-bold text-[#073568]">
                          {rev.clienteNombre}
                        </p>
                        {rev.productoNombre && (
                          <p className="text-[11px] text-[#1266C5] truncate">
                            Producto: {rev.productoNombre}
                          </p>
                        )}
                        {rev.respuestaAdmin && (
                          <p className="text-[11px] text-[#556E8A] leading-snug pt-1">
                            <span className="font-semibold text-[#073568]">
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
              className="lg:col-span-5 rounded-2xl border border-[#DCE5F0] bg-white p-5 space-y-3.5 shadow-xs"
            >
              <div>
                <h3 className="text-base font-bold text-[#073568]">
                  Dejar mi reseña
                </h3>
                <p className="text-xs text-[#556E8A] mt-0.5">
                  Tu opinión ayuda a otros compradores. Se revisa antes de publicarse.
                </p>
              </div>

              {reviewSentNotice && (
                <div className="rounded-xl border border-[#22A875]/35 bg-[#22A875]/10 px-3.5 py-2.5 text-xs font-medium text-[#177853]">
                  ¡Gracias! Recibimos tu reseña y será publicada en cuanto el equipo la apruebe.
                </div>
              )}

              <div className="space-y-1">
                <span className="text-xs font-semibold text-[#073568]">
                  Calificación
                </span>
                <div className="flex items-center gap-1.5">
                  {([1, 2, 3, 4, 5] as const).map((starVal) => (
                    <button
                      key={starVal}
                      type="button"
                      onClick={() => setReviewRating(starVal)}
                      aria-label={`${starVal} estrella${starVal === 1 ? '' : 's'}`}
                      className="w-10 h-10 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] flex items-center justify-center hover:border-amber-400 transition-colors"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          starVal <= reviewRating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-[#DCE5F0]'
                        }`}
                      />
                    </button>
                  ))}
                  <span className="ml-2 text-xs font-mono tabular-nums font-bold text-[#073568]">
                    {reviewRating} / 5
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#073568]">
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
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] text-sm text-[#073568] focus:bg-white focus:border-[#1266C5] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-[#073568]">
                  ¿Sobre qué opinas? (opcional)
                </label>
                <select
                  value={reviewProductId}
                  onChange={(e) => setReviewProductId(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] text-sm text-[#073568] focus:bg-white focus:border-[#1266C5] outline-none"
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
                <label className="text-xs font-semibold text-[#073568]">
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
                  className="w-full px-3 py-2 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] text-sm text-[#073568] focus:bg-white focus:border-[#1266C5] outline-none"
                />
              </div>

              <p className="text-[11px] text-[#424654] leading-snug">
                Al enviar tu reseña autorizas su publicación y el tratamiento de tu nombre conforme a nuestra{' '}
                <button
                  type="button"
                  onClick={() => setPolicyModal('privacidad')}
                  className="font-semibold text-[#0041A7] hover:underline"
                >
                  Política de Tratamiento de Datos
                </button>
                .
              </p>

              <button
                type="submit"
                disabled={submittingReview || !onSubmitReview}
                className="w-full min-h-[42px] rounded-xl bg-[#1266C5] hover:bg-[#1684E8] text-white text-sm font-bold disabled:opacity-50 transition-colors"
              >
                {submittingReview ? 'Enviando reseña…' : 'Enviar reseña'}
              </button>
            </form>
          </div>
        </section>

        {/* Nosotros & Envíos y Garantías */}
        <section
          className={`pt-8 border-t grid grid-cols-1 lg:grid-cols-2 gap-8 ${
            isAzul ? 'border-[#8DD8FF]/70' : 'border-[#DCE5F0]'
          }`}
        >
          <div
            id="web-nosotros"
            className={`scroll-mt-28 rounded-2xl border bg-white p-6 space-y-4 ${
              isAzul
                ? 'border-[#B5E1FA] shadow-[0_10px_28px_-14px_rgba(7,53,104,0.16)]'
                : 'border-[#DCE5F0]'
            }`}
          >
            <p className="text-xs font-semibold text-[#1266C5]">Sobre nosotros</p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#073568] [text-wrap:balance]">
              Compra directa con respaldo {displayStoreName}
            </h2>
            <p className="text-sm text-[#1E3A5F] leading-relaxed">
              Somos un comercio formal ubicado en {empresa.ciudad || 'Cali, Colombia'} con atención presencial y despacho en línea. Cada artículo publicado refleja nuestro inventario real para que compres con tranquilidad y respaldo directo.
            </p>
            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-[#DCE5F0] text-xs">
              <div>
                <p className="text-[#556E8A]">Sede física</p>
                <p className="font-semibold text-[#073568] mt-0.5">{displayAddress}</p>
              </div>
              <div>
                <p className="text-[#556E8A]">Catálogo activo</p>
                <p className="font-semibold font-mono tabular-nums text-[#073568] mt-0.5">
                  {activeCatalogProducts.length} referencias · {Math.max(0, categoryOptions.length - 1)} categorías
                </p>
              </div>
              {empresa.nit && (
                <div>
                  <p className="text-[#556E8A]">Identificación comercial</p>
                  <p className="font-semibold font-mono tabular-nums text-[#073568] mt-0.5">
                    NIT {empresa.nit}
                  </p>
                </div>
              )}
              <div>
                <p className="text-[#556E8A]">Soporte al cliente</p>
                <p className="font-semibold text-[#073568] mt-0.5">
                  WhatsApp y atención web directa
                </p>
              </div>
            </div>
          </div>

          <div
            id="web-envios"
            className={`scroll-mt-28 rounded-2xl border bg-white p-6 space-y-4 ${
              isAzul
                ? 'border-[#B5E1FA] shadow-[0_10px_28px_-14px_rgba(7,53,104,0.16)]'
                : 'border-[#DCE5F0]'
            }`}
          >
            <p className="text-xs font-semibold text-[#1266C5]">Envíos y garantías</p>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-[#073568] [text-wrap:balance]">
              Tarifas claras y devoluciones transparentes
            </h2>
            <div className="divide-y divide-[#DCE5F0] border-y border-[#DCE5F0] text-sm">
              <div className="py-3 flex items-start gap-3">
                <Truck className="w-4 h-4 text-[#1266C5] mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#073568]">
                    Domicilio local en {shippingCfg.ciudadBase}:{' '}
                    <span className="font-mono tabular-nums">{formatCOP(shippingCfg.domicilioLocal)}</span>
                  </p>
                  <p className="text-xs text-[#556E8A]">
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
                <RotateCcw className="w-4 h-4 text-[#1266C5] mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#073568]">Cambios y devoluciones</p>
                  <p className="text-xs text-[#556E8A]">
                    Si el producto presenta novedad de calidad o error en el pedido, gestionamos tu cambio o devolución con trazabilidad desde tu comprobante.
                  </p>
                </div>
              </div>
              <div className="py-3 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[#22A875] mt-0.5 shrink-0" />
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#073568]">Confirmación de pago segura</p>
                  <p className="text-xs text-[#556E8A]">
                    Pagos verificados con Wompi, transferencia bancaria o Nequi / Bre-B enviando tu ticket de pago por WhatsApp para despachar tu envío.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Professional YA'BI Footer */}
      <footer
        id="web-contacto"
        style={{background: 'var(--yb-footer-bg)'}}
        className={`scroll-mt-24 border-t ${
          isAzul
            ? 'border-[#073568] text-white'
            : 'border-[#DCE5F0] text-[#073568]'
        }`}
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
                  <h3 className={`font-display text-lg font-bold ${isAzul ? 'text-white' : 'text-[#073568]'}`}>
                    {displayStoreName} – Alegría que se Expande
                  </h3>
                </div>
              </div>
              <div className={`space-y-1.5 text-xs ${isAzul ? 'text-blue-100/90' : 'text-[#556E8A]'}`}>
                <p className="flex items-start gap-2">
                  <MapPin className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${isAzul ? 'text-[#22A875]' : 'text-[#1266C5]'}`} />
                  <span>{displayAddress}</span>
                </p>
                <p className="flex items-center gap-2 font-mono tabular-nums">
                  <Phone className={`w-3.5 h-3.5 shrink-0 text-[#22A875]`} />
                  <span>WhatsApp: {displayPhone}</span>
                </p>
                <p className="flex items-center gap-2">
                  <Mail className={`w-3.5 h-3.5 shrink-0 ${isAzul ? 'text-blue-200' : 'text-[#1266C5]'}`} />
                  <a href={`mailto:${displayEmail}`} className="hover:underline">
                    Correo: {displayEmail}
                  </a>
                </p>
              </div>
            </div>

            {/* Departments & Navigation */}
            <div className="space-y-3">
              <p className={`text-xs font-bold uppercase tracking-wider ${isAzul ? 'text-blue-200' : 'text-[#073568]'}`}>
                Tienda y categorías
              </p>
              <div className={`grid grid-cols-2 gap-x-4 gap-y-2 text-xs ${isAzul ? 'text-blue-100' : 'text-[#556E8A]'}`}>
                <button type="button" onClick={() => handleSelectDepartment('all')} className="text-left hover:underline">
                  Inicio
                </button>
                <button type="button" onClick={() => handleSelectDepartment('tecnologia')} className="text-left hover:underline">
                  Tecnología
                </button>
                <button type="button" onClick={() => handleSelectDepartment('hogar')} className="text-left hover:underline">
                  Hogar
                </button>
                <button type="button" onClick={() => handleSelectDepartment('limpieza')} className="text-left hover:underline">
                  Limpieza
                </button>
                <button type="button" onClick={() => handleSelectDepartment('ofertas')} className="text-left hover:underline">
                  Ofertas
                </button>
                <button type="button" onClick={() => setCartOpen(true)} className="text-left font-semibold hover:underline">
                  Carrito ({cartCount})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTrackLookupError(null);
                    setTrackOpen(true);
                  }}
                  className="text-left font-semibold hover:underline col-span-2"
                >
                  Seguir pedido
                </button>
              </div>
            </div>

            {/* Policies & Support */}
            <div className="space-y-3">
              <p className={`text-xs font-bold uppercase tracking-wider ${isAzul ? 'text-blue-200' : 'text-[#073568]'}`}>
                Políticas e información
              </p>
              <div className={`flex flex-col items-start gap-2 text-xs ${isAzul ? 'text-blue-100' : 'text-[#556E8A]'}`}>
                <button type="button" onClick={() => setPolicyModal('privacidad')} className="hover:underline">
                  Tratamiento de datos y privacidad
                </button>
                <button type="button" onClick={() => setPolicyModal('terminos')} className="hover:underline">
                  Términos y condiciones
                </button>
                <button type="button" onClick={() => setPolicyModal('envios')} className="hover:underline">
                  Envíos y devoluciones
                </button>
                {onSendCustomerSupport && (
                  <button
                    type="button"
                    onClick={() => setSupportOpen(true)}
                    className="inline-flex items-center gap-1.5 font-semibold hover:underline"
                  >
                    <Headphones className="w-3.5 h-3.5 text-[#22A875]" />
                    Soporte y Atención al Cliente
                  </button>
                )}
              </div>
            </div>

            {/* Channels & Social */}
            <div className="space-y-3">
              <p className={`text-xs font-bold uppercase tracking-wider ${isAzul ? 'text-blue-200' : 'text-[#073568]'}`}>
                Canales y redes
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {generalWaUrl && (
                  <a
                    href={generalWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#22A875] hover:bg-[#1C9164] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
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
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                      isAzul
                        ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                        : 'border-[#DCE5F0] bg-[#F3F7FC] text-[#073568] hover:border-[#1266C5]'
                    }`}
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
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                      isAzul
                        ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                        : 'border-[#DCE5F0] bg-[#F3F7FC] text-[#073568] hover:border-[#1266C5]'
                    }`}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Facebook
                  </a>
                )}
                {isInstallable && !isInstalled && onInstallPWA && (
                  <button
                    type="button"
                    onClick={() => onInstallPWA()}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors ${
                      isAzul
                        ? 'border-white/25 bg-white/10 text-white hover:bg-white/20'
                        : 'border-[#DCE5F0] bg-[#F3F7FC] text-[#073568] hover:border-[#1266C5]'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    Instalar App
                  </button>
                )}
              </div>
            </div>
          </div>

          <div
            className={`pt-5 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
              isAzul ? 'border-white/15 text-blue-200' : 'border-[#DCE5F0] text-[#556E8A]'
            }`}
          >
            <span>
              © {new Date().getFullYear()} {displayStoreName} – Alegría que se Expande. Todos los derechos reservados.
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div className="inline-flex items-center gap-2">
                <img
                  src="/assets/aistudio/image_090fd411.png"
                  alt="YA'BI Store"
                  className="h-7 w-auto rounded-md bg-white px-1.5 py-0.5 object-contain border border-white/50 brightness-[1.03] contrast-[1.02]"
                />
                <span className="font-semibold">Software POS YA’BI STORE</span>
              </div>
              {onOpenSubscribe && (
                <button
                  type="button"
                  onClick={onOpenSubscribe}
                  className="hover:underline font-medium"
                >
                  ¿Tienes un negocio? Crear tienda / Suscripción
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopyShareLink()}
                className="hover:underline font-semibold"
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
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#073568]/55 backdrop-blur-sm p-0 sm:p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-3xl max-h-[92vh] overflow-y-auto bg-white border border-[#DCE5F0] rounded-t-3xl sm:rounded-2xl shadow-2xl"
            >
              <div className="grid grid-cols-1 md:grid-cols-12">
                {/* Left Gallery */}
                <div className="md:col-span-6 bg-[#F7FAFE] border-b md:border-b-0 md:border-r border-[#DCE5F0] flex flex-col justify-between">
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
                      className="md:hidden absolute top-3 right-3 z-20 min-h-[42px] min-w-[42px] rounded-xl bg-white/95 border border-[#DCE5F0] shadow-md flex items-center justify-center text-[#073568]"
                    >
                      <X className="w-5 h-5" />
                    </button>
                    {gallery.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setDetailImgIdx((safeIdx - 1 + gallery.length) % gallery.length)}
                          aria-label="Imagen anterior"
                          className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#073568]/75 text-white flex items-center justify-center hover:bg-[#073568]"
                        >
                          <ChevronLeft className="w-5 h-5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDetailImgIdx((safeIdx + 1) % gallery.length)}
                          aria-label="Siguiente imagen"
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-[#073568]/75 text-white flex items-center justify-center hover:bg-[#073568]"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                        <span className="absolute bottom-2.5 right-3 px-2 py-0.5 rounded-md bg-[#073568]/80 text-[11px] font-mono text-white">
                          {safeIdx + 1} / {gallery.length}
                        </span>
                      </>
                    )}
                  </div>

                  {gallery.length > 1 && (
                    <div className="p-3 border-t border-[#DCE5F0] bg-white flex items-center gap-2 overflow-x-auto">
                      {gallery.map((url, idx) => (
                        <button
                          key={url + idx}
                          type="button"
                          onClick={() => setDetailImgIdx(idx)}
                          className={`w-16 aspect-[4/3] rounded-lg overflow-hidden border-2 shrink-0 transition-all ${
                            idx === safeIdx
                              ? 'border-[#1266C5] ring-2 ring-[#1266C5]/25'
                              : 'border-[#DCE5F0] opacity-75 hover:opacity-100'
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
                <div className="md:col-span-6 p-5 sm:p-6 flex flex-col justify-between gap-4 pb-safe">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-xs font-mono text-[#556E8A]">
                        {detailProduct.sku} · {detailProduct.cat}
                      </p>
                      <button
                        type="button"
                        onClick={() => setDetailProduct(null)}
                        aria-label="Cerrar detalle"
                        className="hidden md:flex min-h-[36px] min-w-[36px] rounded-lg border border-[#DCE5F0] items-center justify-center text-[#556E8A] hover:text-[#073568]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <h3 className="font-display text-xl font-bold text-[#073568] leading-snug">
                      {detailProduct.nombre}
                    </h3>

                    <div className="flex flex-wrap items-center gap-3">
                      <span className="text-2xl font-bold font-mono tabular-nums text-[#073568]">
                        {formatCOP(unitPrice)}
                      </span>
                      {promoPrice && (
                        <span className="text-sm font-mono tabular-nums text-[#556E8A] line-through">
                          {formatCOP(detailProduct.precio)}
                        </span>
                      )}
                      <span
                        className={`text-xs font-semibold ${
                          inStock ? 'text-[#22A875]' : 'text-rose-600'
                        }`}
                      >
                        {inStock ? `${detailProduct.stock} disponibles` : 'Agotado'}
                      </span>
                    </div>

                    <p className="text-sm text-[#1E3A5F] leading-relaxed">
                      {detailProduct.desc ||
                        'Disponible para compra en línea con envío nacional o recogida inmediata en tienda física.'}
                    </p>

                    {/* Real Product & Fulfillment Specs */}
                    <div className="rounded-xl border border-[#C3C6D7] bg-[#FAF8FF] p-3 grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                      <div>
                        <span className="block text-[#424654]">SKU / Ref.</span>
                        <span className="font-mono font-semibold text-[#001848]">{detailProduct.sku}</span>
                      </div>
                      <div>
                        <span className="block text-[#424654]">Categoría</span>
                        <span className="font-semibold text-[#001848]">{detailProduct.cat || 'General'}</span>
                      </div>
                      <div>
                        <span className="block text-[#424654]">Despacho / Retiro</span>
                        <span className="font-semibold text-[#001848]">
                          Desde {shippingCfg.ciudadBase} · Sede $0
                        </span>
                      </div>
                      <div>
                        <span className="block text-[#424654]">Respaldo</span>
                        <span className="font-semibold text-[#137333]">
                          Vendido por {displayStoreName}
                        </span>
                      </div>
                    </div>

                    {/* Quantity Selector */}
                    {inStock && (
                      <div className="flex items-center gap-3 pt-1">
                        <span className="text-xs font-semibold text-[#556E8A]">Cantidad:</span>
                        <div className="inline-flex items-center gap-1 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] p-1">
                          <button
                            type="button"
                            onClick={() => setDetailQty((q) => Math.max(1, q - 1))}
                            aria-label="Reducir cantidad"
                            className="w-8 h-8 rounded-lg bg-white border border-[#DCE5F0] flex items-center justify-center text-[#073568]"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-sm font-mono font-bold text-[#073568]">
                            {detailQty}
                          </span>
                          <button
                            type="button"
                            onClick={() => setDetailQty((q) => Math.min(detailProduct.stock, q + 1))}
                            aria-label="Aumentar cantidad"
                            className="w-8 h-8 rounded-lg bg-white border border-[#DCE5F0] flex items-center justify-center text-[#073568]"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5 pt-2 border-t border-[#DCE5F0]">
                    <button
                      type="button"
                      disabled={!inStock}
                      onClick={() => {
                        addToCart(detailProduct, detailQty);
                        setDetailProduct(null);
                      }}
                      className="w-full min-h-[46px] px-4 rounded-xl bg-[#1266C5] hover:bg-[#1684E8] disabled:bg-[#DCE5F0] disabled:text-[#556E8A] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <ShoppingCart className="w-4 h-4" />
                      {inStock ? `Agregar al carrito (${formatCOP(unitPrice * detailQty)})` : 'Sin stock'}
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyShareLink(detailProduct)}
                        className="min-h-[40px] px-3 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] hover:border-[#1266C5] text-[#073568] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <Share2 className="w-3.5 h-3.5 text-[#1266C5]" />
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
                          className="min-h-[40px] px-3 rounded-xl bg-[#22A875] hover:bg-[#1C9164] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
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
                <div className="p-5 border-t border-[#C3C6D7] bg-[#FAF8FF] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-[#001848]">
                      Complementa tu equipo
                    </h4>
                    <span className="text-[11px] text-[#424654]">Inventario disponible</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {relatedDetailProducts.map((rel) => {
                      const relPrice = getPromoPrice(rel) ?? rel.precio;
                      return (
                        <div
                          key={rel.id}
                          className="rounded-xl border border-[#C3C6D7] bg-white p-2.5 flex items-center justify-between gap-2.5"
                        >
                          <button
                            type="button"
                            onClick={() => openDetailModal(rel)}
                            className="flex items-center gap-2.5 min-w-0 text-left flex-1 group"
                          >
                            <div className="w-11 h-11 rounded-lg overflow-hidden border border-[#C3C6D7] bg-[#F2F3FE] shrink-0">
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
                              <p className="text-xs font-semibold text-[#001848] group-hover:text-[#0041A7] truncate">
                                {rel.nombre}
                              </p>
                              <p className="text-[11px] font-mono tabular-nums font-bold text-[#0041A7]">
                                {formatCOP(relPrice)}
                              </p>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => addToCart(rel, 1)}
                            aria-label={`Agregar ${rel.nombre} al carrito`}
                            className="w-8 h-8 rounded-lg bg-[#0041A7] hover:bg-[#0057D9] text-white flex items-center justify-center shrink-0"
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
              <div className="p-5 border-t border-[#DCE5F0] bg-[#F8FBFF] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                    {detailRating ? (
                      <span className="font-mono tabular-nums font-semibold text-[#073568]">
                        {detailRating.avg.toFixed(1)} · {detailRating.count} reseña
                        {detailRating.count === 1 ? '' : 's'}
                      </span>
                    ) : (
                      <span className="text-[#556E8A]">Sin reseñas aprobadas aún</span>
                    )}
                  </div>
                  {onSubmitReview && (
                    <button
                      type="button"
                      onClick={() => {
                        setModalReviewSent(false);
                        setModalReviewOpen((o) => !o);
                      }}
                      className="text-xs font-semibold text-[#1266C5] hover:underline"
                    >
                      {modalReviewOpen ? 'Cancelar' : 'Escribir reseña'}
                    </button>
                  )}
                </div>

                {modalReviewSent && (
                  <p className="rounded-xl border border-[#22A875]/35 bg-[#22A875]/10 px-3 py-2 text-xs text-[#177853]">
                    Reseña enviada para revisión. Se publicará al ser aprobada.
                  </p>
                )}

                {modalReviewOpen && (
                  <form
                    onSubmit={handleModalReviewSubmit}
                    className="rounded-xl border border-[#DCE5F0] bg-white p-3.5 space-y-2.5"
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
                                : 'text-[#DCE5F0]'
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
                      className="w-full h-9 px-3 rounded-lg border border-[#DCE5F0] bg-[#F3F7FC] text-xs text-[#073568]"
                    />
                    <textarea
                      required
                      rows={2}
                      value={modalReviewComment}
                      onChange={(e) => setModalReviewComment(e.target.value)}
                      placeholder={`¿Qué te pareció ${detailProduct.nombre}?`}
                      className="w-full px-3 py-1.5 rounded-lg border border-[#DCE5F0] bg-[#F3F7FC] text-xs text-[#073568]"
                    />
                    <button
                      type="submit"
                      disabled={submittingModalReview}
                      className="w-full min-h-[36px] rounded-lg bg-[#1266C5] text-white text-xs font-bold disabled:opacity-50"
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
                        className="rounded-xl border border-[#DCE5F0] bg-white p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#073568]">
                            {rev.clienteNombre}
                          </span>
                          <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-amber-500">
                            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                            {rev.calificacion}
                          </span>
                        </div>
                        <p className="text-xs text-[#1E3A5F] leading-relaxed">
                          {rev.comentario}
                        </p>
                        {rev.respuestaAdmin && (
                          <p className="text-[11px] text-[#556E8A] pt-1">
                            <span className="font-semibold text-[#073568]">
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
          className="fixed inset-0 z-50 flex justify-end bg-[#001848]/55 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white h-full flex flex-col border-l border-[#C3C6D7] shadow-2xl"
          >
            {/* Drawer Header */}
            <div className="px-4 py-3 border-b border-[#C3C6D7] bg-[#F2F3FE] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                {cart.length > 0 && cartStep === 'checkout' ? (
                  <button
                    type="button"
                    onClick={() => setCartStep('cart')}
                    aria-label="Volver al carrito"
                    className="w-9 h-9 rounded-xl border border-[#C3C6D7] bg-white text-[#001848] hover:border-[#0041A7] flex items-center justify-center shrink-0 transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="w-9 h-9 rounded-xl bg-[#0041A7] text-white flex items-center justify-center shrink-0">
                    <ShoppingCart className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#001848] truncate">
                    {cart.length > 0 && cartStep === 'checkout'
                      ? 'Finalizar compra'
                      : 'Tu carrito de compras'}
                  </h3>
                  <p className="text-[11px] text-[#424654] truncate">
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
                    className="min-h-[36px] px-2.5 rounded-lg border border-[#C3C6D7] bg-white text-[11px] font-semibold text-[#424654] hover:text-[#BA1A1A] hover:border-rose-300 inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Vaciar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  aria-label="Cerrar carrito"
                  className="min-h-[40px] min-w-[40px] rounded-xl border border-[#C3C6D7] bg-white flex items-center justify-center text-[#424654] hover:text-[#001848] shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Visual 3-Step Purchase Progress Bar */}
            {cart.length > 0 && (
              <div className="px-4 py-2 border-b border-[#C3C6D7] bg-white grid grid-cols-3 gap-1.5 text-[11px] font-semibold shrink-0">
                <button
                  type="button"
                  onClick={() => setCartStep('cart')}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg transition-colors text-left ${
                    cartStep === 'cart'
                      ? 'bg-[#F2F3FE] text-[#0041A7]'
                      : 'text-[#137333] hover:bg-[#FAF8FF]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                      cartStep === 'cart'
                        ? 'bg-[#0041A7] text-white'
                        : 'bg-[#137333] text-white'
                    }`}
                  >
                    {cartStep === 'checkout' ? '✓' : '1'}
                  </span>
                  <span className="truncate">Carrito</span>
                </button>
                <div
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-lg ${
                    cartStep === 'checkout' ? 'bg-[#F2F3FE] text-[#0041A7]' : 'text-[#424654]'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-mono font-bold flex items-center justify-center shrink-0 ${
                      cartStep === 'checkout'
                        ? 'bg-[#0041A7] text-white'
                        : 'bg-[#E7E7F2] text-[#424654]'
                    }`}
                  >
                    2
                  </span>
                  <span className="truncate">Envío y pago</span>
                </div>
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[#424654]">
                  <span className="w-4 h-4 rounded-full text-[10px] font-mono font-bold flex items-center justify-center bg-[#E7E7F2] text-[#424654] shrink-0">
                    3
                  </span>
                  <span className="truncate">Ticket / Guía</span>
                </div>
              </div>
            )}

            {cart.length === 0 ? (
              <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-[#F2F3FE] border border-[#C3C6D7] flex items-center justify-center text-[#0041A7]">
                  <ShoppingCart className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-[#001848]">
                  Tu carrito está vacío
                </p>
                <p className="text-xs text-[#424654] max-w-xs">
                  Agrega productos del catálogo para cotizar envío nacional o confirmar tu pedido.
                </p>
                {trackedOrders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCartOpen(false);
                      setTrackOpen(true);
                    }}
                    className="min-h-[40px] px-4 rounded-full border border-[#C3C6D7] bg-[#F2F3FE] text-xs font-semibold text-[#0041A7] hover:border-[#0041A7] inline-flex items-center gap-1.5 whitespace-nowrap"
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
                      className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#C3C6D7] bg-[#FAF8FF]"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-14 h-14 rounded-lg overflow-hidden border border-[#C3C6D7] bg-white shrink-0">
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
                          <p className="text-xs sm:text-sm font-semibold text-[#191B23] truncate">
                            {item.product.nombre}
                          </p>
                          <p className="text-[11px] text-[#424654] font-mono tabular-nums">
                            {formatCOP(item.product.precio)} c/u
                            {item.qty >= item.product.stock ? ` · Máx. stock (${item.product.stock})` : ''}
                          </p>
                          <p className="text-xs font-mono tabular-nums font-bold text-[#0041A7]">
                            {formatCOP(item.product.precio * item.qty)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => changeQty(item.product.id, -1)}
                          aria-label={item.qty === 1 ? 'Quitar producto' : 'Disminuir cantidad'}
                          className="w-9 h-9 rounded-lg border border-[#C3C6D7] bg-white flex items-center justify-center text-[#001848] hover:border-[#0041A7]"
                        >
                          {item.qty === 1 ? (
                            <Trash2 className="w-3.5 h-3.5 text-[#BA1A1A]" />
                          ) : (
                            <Minus className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <span className="w-7 text-center text-xs font-mono font-bold text-[#001848] tabular-nums">
                          {item.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => changeQty(item.product.id, 1)}
                          disabled={item.qty >= item.product.stock}
                          aria-label="Aumentar cantidad"
                          className="w-9 h-9 rounded-lg bg-[#0041A7] text-white flex items-center justify-center disabled:opacity-40"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {(shippingCfg.envioGratisDesde || 0) > 0 && (
                    <div className="rounded-xl border border-[#22A875]/30 bg-[#22A875]/8 px-3.5 py-2.5 space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-medium text-[#177853]">
                          {cartTotal >= (shippingCfg.envioGratisDesde || 0)
                            ? 'Tu carrito ya alcanza el mínimo para envío gratis en zona habilitada'
                            : `Te faltan ${formatCOP((shippingCfg.envioGratisDesde || 0) - cartTotal)} para envío gratis`}
                        </span>
                        <span className="font-mono tabular-nums text-[10px] text-[#424654]">
                          {Math.min(
                            100,
                            Math.round((cartTotal / (shippingCfg.envioGratisDesde || 1)) * 100)
                          )}
                          %
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#DCE5F0] overflow-hidden">
                        <div
                          className="h-full bg-[#22A875] transition-all duration-300"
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
                    <p className="text-[11px] text-[#424654] px-1">
                      Cupón disponible: <span className="font-mono font-semibold text-[#0041A7]">{shippingCfg.cuponCodigo || 'BIENVENIDO10'}</span> ({couponPct}% dto.) — podrás aplicarlo al finalizar compra.
                    </p>
                  )}

                  {/* Cross-Sell Block: Real Inventory Complements */}
                  {cartUpsellProducts.length > 0 && (
                    <div className="pt-2 border-t border-[#E7E7F2] space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#001848]">
                        Completa tu pedido
                      </p>
                      <div className="space-y-2">
                        {cartUpsellProducts.map((upsell) => {
                          const upsellPrice = getPromoPrice(upsell) ?? upsell.precio;
                          return (
                            <div
                              key={upsell.id}
                              className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-[#C3C6D7] bg-white"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <div className="w-10 h-10 rounded-lg overflow-hidden border border-[#C3C6D7] bg-[#F2F3FE] shrink-0">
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
                                  <p className="text-xs font-semibold text-[#001848] truncate">
                                    {upsell.nombre}
                                  </p>
                                  <p className="text-[11px] font-mono tabular-nums font-bold text-[#0041A7]">
                                    {formatCOP(upsellPrice)}
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => addToCart(upsell, 1)}
                                className="min-h-[32px] px-2.5 rounded-lg border border-[#0041A7]/30 bg-[#F2F3FE] hover:bg-[#0041A7] hover:text-white text-[#0041A7] text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 whitespace-nowrap"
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
                <div className="p-4 border-t border-[#C3C6D7] bg-white space-y-3 shrink-0 pb-safe">
                  <div className="space-y-1">
                    <div className="flex justify-between items-baseline text-xs text-[#424654]">
                      <span>Subtotal ({cartCount} {cartCount === 1 ? 'artículo' : 'artículos'})</span>
                      <span className="font-mono tabular-nums font-semibold text-[#001848]">
                        {formatCOP(cartTotal)}
                      </span>
                    </div>
                    <div className="flex justify-between items-baseline text-[11px] text-[#424654]">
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
                    className="w-full min-h-[46px] px-5 rounded-full bg-[#0041A7] hover:bg-[#0057D9] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors shadow-sm whitespace-nowrap"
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
                className="flex-1 flex flex-col min-h-0 bg-white"
              >
                <div className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2.5">
                  {/* Compact 1-line Order Recap Strip */}
                  <div className="rounded-lg border border-[#C3C6D7] bg-[#F2F3FE] px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-[#001848] truncate">
                      {cart.map((i) => `${i.qty}× ${i.product.nombre}`).join(' · ')}
                    </p>
                    <button
                      type="button"
                      onClick={() => setCartStep('cart')}
                      className="text-[11px] font-bold text-[#0041A7] hover:underline whitespace-nowrap shrink-0"
                    >
                      Editar ({formatCOP(cartTotal)})
                    </button>
                  </div>

                  {/* Section 1: Delivery & Buyer Data */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#424654]">
                        1. Entrega y datos
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDeliveryType('Envío a domicilio')}
                        className={`min-h-[36px] px-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                          deliveryType === 'Envío a domicilio'
                            ? 'border-[#0041A7] bg-[#F2F3FE] text-[#0041A7]'
                            : 'border-[#C3C6D7] bg-white text-[#424654]'
                        }`}
                      >
                        <Truck className="w-3.5 h-3.5 shrink-0" />
                        Envío / Domicilio
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeliveryType('Recoger en tienda física')}
                        className={`min-h-[36px] px-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                          deliveryType === 'Recoger en tienda física'
                            ? 'border-[#22A875] bg-[#22A875]/10 text-[#177853]'
                            : 'border-[#C3C6D7] bg-white text-[#424654]'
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
                        className="w-full h-9 px-2.5 rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] text-xs sm:text-[13px] text-[#001848] focus:bg-white focus:border-[#0041A7] outline-none"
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
                        className="w-full h-9 px-2.5 rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] text-xs sm:text-[13px] text-[#001848] focus:bg-white focus:border-[#0041A7] outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={customerDocId}
                        onChange={(e) => setCustomerDocId(e.target.value)}
                        placeholder="Cédula o NIT (opcional)"
                        aria-label="Cédula o NIT para factura o guía de envío"
                        className="w-full h-9 px-2.5 rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] text-xs sm:text-[13px] text-[#001848] focus:bg-white focus:border-[#0041A7] outline-none font-mono tabular-nums"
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
                        className="w-full h-9 px-2.5 rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] text-xs sm:text-[13px] text-[#001848] focus:bg-white focus:border-[#0041A7] outline-none"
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
                            className="w-full h-9 px-2 rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] text-xs text-[#001848] focus:bg-white focus:border-[#0041A7] outline-none"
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
                            className="w-full h-9 px-2 rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] text-xs text-[#001848] focus:bg-white focus:border-[#0041A7] outline-none"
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
                            className="w-full h-9 px-2.5 rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] text-xs sm:text-[13px] text-[#001848] focus:bg-white focus:border-[#0041A7] outline-none"
                          />
                        )}
                        <input
                          type="text"
                          required
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Dirección de entrega, barrio y referencias *"
                          className="w-full h-9 px-2.5 rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] text-xs sm:text-[13px] text-[#001848] focus:bg-white focus:border-[#0041A7] outline-none"
                        />
                        <div className="rounded-lg border border-[#C3C6D7] bg-[#F2F3FE] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-[#001848]">{shippingQuote.etiqueta}</span>
                          <span className="font-mono tabular-nums font-bold text-[#0041A7] shrink-0">
                            {shippingQuote.alCobro
                              ? 'Al cobro'
                              : shippingQuote.costoEnvio === 0
                              ? 'Gratis'
                              : formatCOP(shippingQuote.costoEnvio)}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] leading-snug text-[#177853] bg-[#22A875]/8 border border-[#22A875]/25 rounded-lg px-2.5 py-1.5">
                        Retiro sin costo ($0 envío) en tienda: {displayAddress}.
                      </p>
                    )}
                  </div>

                  {/* Section 2: Compact First-purchase web coupon */}
                  {shippingCfg.cuponActivo && couponPct > 0 && (
                    <div className="rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] px-2.5 py-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-[11px] font-semibold text-[#001848] inline-flex items-center gap-1">
                          <Tag className="w-3 h-3 text-[#0041A7]" />
                          Cupón {shippingCfg.cuponSoloPrimeraCompra !== false ? '1ra compra' : 'descuento'}
                        </span>
                        <span className="text-[10px] font-mono tabular-nums text-[#424654]">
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
                          className="flex-1 h-8 px-2.5 rounded-lg border border-[#C3C6D7] bg-white font-mono text-xs uppercase text-[#001848] disabled:opacity-70"
                        />
                        {appliedCouponCode ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAppliedCouponCode(null);
                              setCouponFeedback(null);
                              setBenefitChoice('auto');
                            }}
                            className="h-8 px-2.5 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-600 text-[11px] font-semibold shrink-0"
                          >
                            Quitar
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={couponChecking}
                            onClick={handleApplyCoupon}
                            className="h-8 px-3 rounded-lg bg-[#0041A7] text-white text-[11px] font-bold shrink-0 disabled:opacity-60"
                          >
                            {couponChecking ? 'Validando…' : 'Aplicar'}
                          </button>
                        )}
                      </div>
                      {couponFeedback && (
                        <p
                          className={`text-[11px] font-medium ${
                            couponFeedback.tone === 'success' ? 'text-[#177853]' : 'text-rose-600'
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
                              className={`min-h-[32px] px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                                resolvedBenefit === 'coupon'
                                  ? 'border-[#0041A7] bg-[#0041A7] text-white'
                                  : 'border-[#C3C6D7] bg-white text-[#001848]'
                              }`}
                            >
                              Cupón -{formatCOP(couponSavings)}
                            </button>
                            <button
                              type="button"
                              onClick={() => setBenefitChoice('free_shipping')}
                              className={`min-h-[32px] px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                                resolvedBenefit === 'free_shipping'
                                  ? 'border-[#22A875] bg-[#22A875] text-white'
                                  : 'border-[#C3C6D7] bg-white text-[#001848]'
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
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-[#424654]">
                        2. Forma de pago
                      </label>
                      <span className="text-[10px] font-semibold text-[#0041A7]">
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
                                ? 'border-[#0041A7] bg-[#F2F3FE] shadow-xs'
                                : 'border-[#C3C6D7] bg-white hover:border-[#0041A7]/50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5 w-full">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 ${
                                    selected
                                      ? 'bg-[#0041A7] text-white'
                                      : 'bg-[#F2F3FE] text-[#424654]'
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
                                <span className="text-xs font-bold text-[#001848] leading-tight">
                                  {opt.label}
                                </span>
                              </div>
                              <span
                                className={`text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                                  selected ? 'text-[#0041A7]' : 'text-[#424654]'
                                }`}
                              >
                                {opt.badge}
                              </span>
                            </div>
                            <p className="text-[11px] leading-snug text-[#424654]">
                              {opt.hint}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {effectivePaymentMethod === 'Nequi' &&
                      (empresa.nequiNumero || empresa.llaveBreB) && (
                        <div className="rounded-lg border border-[#C3C6D7] bg-[#F2F3FE] p-2 text-[11px] text-[#001848] space-y-1">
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
                                className="px-2 py-0.5 rounded bg-white border border-[#C3C6D7] text-[10px] font-semibold shrink-0"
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
                                className="px-2 py-0.5 rounded bg-white border border-[#C3C6D7] text-[10px] font-semibold shrink-0"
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
                        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] leading-snug text-amber-900">
                          Pago previo requerido: confirma tu pedido o continúa por WhatsApp para recibir el Nequi y enviar tu ticket de pago antes del despacho.
                        </div>
                      )}
                    {effectivePaymentMethod === 'Transferencia' && (
                      <div className="rounded-lg border border-[#C3C6D7] bg-[#F2F3FE] p-2 text-[11px] text-[#001848] space-y-1">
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
                              className="px-2 py-0.5 rounded bg-white border border-[#C3C6D7] text-[10px] font-semibold shrink-0"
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
                              className="px-2 py-0.5 rounded bg-white border border-[#C3C6D7] text-[10px] font-semibold shrink-0"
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
                          <p className="text-[11px] text-[#137333] px-1 font-medium">
                            Serás dirigido a la pasarela segura Wompi para pagar en línea y activar tu despacho.
                          </p>
                        ) : safePayLink ? (
                          <p className="text-[11px] text-[#0041A7] px-1 font-medium">
                            Al confirmar verás tu comprobante con el enlace de pago en línea y WhatsApp para enviar tu ticket.
                          </p>
                        ) : null}
                      </div>
                    )}
                  </div>
                </div>

                {/* Compact Sticky Final Checkout Footer */}
                <div className="px-3.5 py-2.5 border-t border-[#C3C6D7] bg-white space-y-1.5 shrink-0 pb-safe">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-[#424654]">
                    <span>
                      Productos <strong className="font-mono tabular-nums text-[#001848]">{formatCOP(cartTotal)}</strong>
                      {effectiveDiscount > 0 && effectiveCouponCode ? (
                        <span className="text-[#137333] font-semibold">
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
                    <span className="text-base font-bold font-mono tabular-nums text-[#0041A7] ml-auto">
                      Total {formatCOP(orderTotal)}
                    </span>
                  </div>

                  {/* Ley 1581 de 2012 Informed Consent Checkbox (Unchecked by default) */}
                  <label
                    htmlFor="storefront-privacy-consent"
                    className="flex items-start gap-2 rounded-lg border border-[#C3C6D7] bg-[#FAF8FF] px-2.5 py-1.5 cursor-pointer"
                  >
                    <input
                      id="storefront-privacy-consent"
                      type="checkbox"
                      checked={privacyAccepted}
                      onChange={(e) => setPrivacyAccepted(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-[#C3C6D7] text-[#0041A7] focus:ring-[#0041A7] shrink-0"
                    />
                    <span className="text-[11px] leading-snug text-[#424654]">
                      Autorizo a <strong className="text-[#001848]">{displayStoreName}</strong> el tratamiento de mis datos personales para gestionar mi pedido, pago y envío conforme a la{' '}
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.preventDefault();
                          setPolicyModal('privacidad');
                        }}
                        className="font-semibold text-[#0041A7] hover:underline"
                      >
                        Política de Datos (Ley 1581 de 2012)
                      </button>
                      .
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting || !privacyAccepted}
                    className="w-full min-h-[42px] px-4 rounded-full bg-[#0041A7] hover:bg-[#0057D9] text-white text-[13px] sm:text-sm font-bold transition-colors shadow-sm disabled:opacity-55 whitespace-nowrap"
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
                      className="w-full min-h-[38px] px-4 rounded-full border border-[#22A875]/45 bg-[#22A875]/10 hover:bg-[#22A875]/18 text-[#177853] text-xs font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#073568]/55 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md bg-white border border-[#DCE5F0] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 border-b border-[#DCE5F0] bg-[#F3F7FC] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[#1266C5]" />
                <h3 className="text-base font-bold text-[#073568]">
                  Atención al Cliente · {displayStoreName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#556E8A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSupportSubmit} className="p-5 space-y-3 pb-safe">
              <p className="text-xs text-[#556E8A]">
                Envíanos dudas sobre productos, envíos, garantías o pedidos. También puedes escribirnos directo por WhatsApp.
              </p>
              <input
                required
                type="text"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="Tu nombre completo"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] text-sm text-[#073568]"
              />
              <input
                required
                type="text"
                value={supContact}
                onChange={(e) => setSupContact(e.target.value)}
                placeholder="Tu WhatsApp o correo electrónico"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] text-sm text-[#073568]"
              />
              <input
                type="text"
                value={supSubject}
                onChange={(e) => setSupSubject(e.target.value)}
                placeholder="Asunto (ej. Consulta de envío o producto)"
                className="w-full h-11 px-3.5 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] text-sm text-[#073568]"
              />
              <textarea
                required
                rows={3}
                value={supMsg}
                onChange={(e) => setSupMsg(e.target.value)}
                placeholder="Escribe tu mensaje aquí…"
                className="w-full p-3.5 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] text-sm text-[#073568] resize-none"
              />
              <p className="text-[11px] text-[#424654] leading-snug">
                Al enviar esta consulta autorizas el uso de tus datos de contacto para responder tu solicitud según nuestra{' '}
                <button
                  type="button"
                  onClick={() => setPolicyModal('privacidad')}
                  className="font-semibold text-[#0041A7] hover:underline"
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
                    className="min-h-[46px] px-4 rounded-xl border border-[#22A875]/40 bg-[#22A875]/10 text-[#177853] text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Ir a WhatsApp
                  </a>
                )}
                <button
                  type="submit"
                  disabled={sendingSupport}
                  className="flex-1 min-h-[46px] rounded-xl bg-[#1266C5] hover:bg-[#1684E8] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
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
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-[#001848]/60 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xl max-h-[88vh] bg-white border border-[#C3C6D7] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#C3C6D7] bg-[#F2F3FE] flex items-center justify-between gap-2 shrink-0">
              <div>
                <h3 className="text-base font-bold text-[#001848]">
                  {policyModal === 'privacidad'
                    ? 'Política de Tratamiento de Datos Personales'
                    : policyModal === 'terminos'
                    ? 'Términos y condiciones de compra'
                    : 'Política de envíos, garantías y devoluciones'}
                </h3>
                {policyModal === 'privacidad' && (
                  <p className="text-[11px] font-medium text-[#0041A7] mt-0.5">
                    Cumplimiento Ley 1581 de 2012 y Decreto 1377 de 2013 · Colombia
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                aria-label="Cerrar política"
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#C3C6D7] bg-white flex items-center justify-center text-[#424654] hover:text-[#001848]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs sm:text-[13px] text-[#191B23] leading-relaxed overflow-y-auto pb-safe">
              {policyModal === 'privacidad' && (
                <>
                  <div className="rounded-xl border border-[#C3C6D7] bg-[#FAF8FF] p-3 space-y-1">
                    <p className="font-bold text-[#001848]">1. Responsable del tratamiento</p>
                    <p className="text-[#424654]">
                      <strong className="text-[#001848]">{displayStoreName}</strong>
                      {empresa.nit ? ` (NIT ${empresa.nit})` : ''}, con sede en{' '}
                      <strong>{displayAddress}</strong>. Canal oficial de atención de datos: correo{' '}
                      <strong>{displayEmail}</strong> y WhatsApp <strong>{displayPhone}</strong>.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#001848]">2. Datos recolectados</p>
                    <p className="text-[#424654]">
                      Solo solicitamos datos necesarios para tu compra o consulta: nombre completo, número de documento o NIT (opcional, para comprobante/guía), celular o WhatsApp, correo electrónico (opcional), departamento, ciudad, dirección de entrega y referencia o ticket de pago enviado por WhatsApp o Wompi. <strong>Nunca almacenamos números de tarjetas de crédito/débito ni códigos CVV.</strong>
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#001848]">3. Finalidades del tratamiento</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#424654]">
                      <li>Procesar pedidos, validar tickets/comprobantes de pago previo y emitir recibos.</li>
                      <li>Coordinar despachos con transportadoras nacionales o entrega en tienda física.</li>
                      <li>Permitir la consulta de estado en «Seguir pedido», gestionar garantías, cambios y soporte al cliente.</li>
                      <li>Cumplir obligaciones contables, tributarias y de seguridad contra fraude.</li>
                    </ul>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#001848]">4. Transferencia a terceros indispensables</p>
                    <p className="text-[#424654]">
                      No vendemos ni cedemos tus datos a terceros con fines comerciales externos. Únicamente transmitimos la información estrictamente necesaria a empresas transportadoras para entregar tu envío, pasarelas de pago autorizadas (p. ej. Wompi) y el canal de WhatsApp cuando decides enviar tu comprobante o solicitar asesoría.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#001848]">5. Derechos del titular (ARCO) y plazos</p>
                    <p className="text-[#424654]">
                      De acuerdo con el artículo 8 de la Ley 1581 de 2012, puedes <strong>conocer, actualizar, rectificar y suprimir</strong> tus datos personales, solicitar prueba de tu autorización, revocar el consentimiento cuando no exista deber legal o contractual que lo impida y presentar quejas ante la <strong>Superintendencia de Industria y Comercio (SIC)</strong>. Atendemos consultas en máximo 10 días hábiles y reclamos en máximo 15 días hábiles escribiendo a <strong>{displayEmail}</strong> o al WhatsApp <strong>{displayPhone}</strong>.
                    </p>
                  </div>
                </>
              )}
              {policyModal === 'terminos' && (
                <>
                  <p className="text-[#424654]">
                    Los precios publicados en <strong>{displayStoreName}</strong> corresponden a pesos colombianos (COP) y están sujetos a disponibilidad real de inventario sincronizado en tiempo real.
                  </p>
                  <p className="text-[#424654]">
                    Todos los pedidos requieren confirmación de pago previo (Wompi, Nequi, Bre-B o transferencia bancaria) y envío del ticket de pago por WhatsApp para programar el despacho desde <strong>{displayAddress}</strong>.
                  </p>
                </>
              )}
              {policyModal === 'envios' && (
                <>
                  <p className="text-[#424654]">
                    Ofrecemos domicilio local en {shippingCfg.ciudadBase}, envío nacional calculado por departamento y ciudad de destino, y recogida sin costo ($0) en nuestra sede física ({displayAddress}).
                  </p>
                  <p className="text-[#424654]">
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#001848]/55 backdrop-blur-sm p-0 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg max-h-[90vh] bg-white border border-[#C3C6D7] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl flex flex-col"
          >
            <div className="px-5 py-4 border-b border-[#C3C6D7] bg-[#F2F3FE] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[#0041A7] text-white flex items-center justify-center shrink-0">
                  <PackageCheck className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[#001848] truncate">
                    Seguimiento de pedido
                  </h3>
                  <p className="text-[11px] text-[#424654] truncate">
                    Consulta el estado y guía de despacho · {displayStoreName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrackOpen(false)}
                aria-label="Cerrar seguimiento"
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#C3C6D7] bg-white flex items-center justify-center text-[#424654] hover:text-[#001848]"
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
                className="rounded-xl border border-[#C3C6D7] bg-[#FAF8FF] p-3.5 space-y-2.5"
              >
                <p className="text-xs font-bold text-[#001848]">
                  Consultar por código de orden
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    value={trackOrderInput}
                    onChange={(e) => setTrackOrderInput(e.target.value.toUpperCase())}
                    placeholder="Ej. ORD-1024"
                    aria-label="Número de orden"
                    className="sm:col-span-5 h-10 px-3 rounded-lg border border-[#C3C6D7] bg-white font-mono text-xs uppercase text-[#191B23] outline-none focus:border-[#0041A7]"
                  />
                  <input
                    type="tel"
                    maxLength={4}
                    value={trackLast4Input}
                    onChange={(e) => setTrackLast4Input(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="Últimos 4 cel"
                    aria-label="Últimos 4 dígitos del celular"
                    className="sm:col-span-4 h-10 px-3 rounded-lg border border-[#C3C6D7] bg-white font-mono text-xs text-[#191B23] outline-none focus:border-[#0041A7]"
                  />
                  <button
                    type="submit"
                    disabled={trackSearching}
                    className="sm:col-span-3 h-10 px-3 rounded-lg bg-[#0041A7] hover:bg-[#0057D9] text-white text-xs font-bold transition-colors disabled:opacity-60"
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
                <div className="rounded-xl border border-[#C3C6D7] bg-white p-6 text-center space-y-2">
                  <Clock className="w-6 h-6 text-[#0041A7] mx-auto" />
                  <p className="text-sm font-semibold text-[#001848]">
                    Aún no tienes pedidos guardados en este dispositivo
                  </p>
                  <p className="text-xs text-[#424654] max-w-sm mx-auto">
                    Cuando completes un pedido aquí aparecerá automáticamente su línea de seguimiento, o ingresa arriba tu código de orden.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs font-bold text-[#001848]">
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
                        className="rounded-xl border border-[#C3C6D7] bg-white p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-bold text-[#001848] tabular-nums">
                                {ord.orden}
                              </span>
                              <span
                                className={`text-[11px] font-bold ${
                                  isPaid
                                    ? 'text-[#137333]'
                                    : isClosedErr
                                    ? 'text-[#BA1A1A]'
                                    : 'text-[#B06000]'
                                }`}
                              >
                                · {ord.estado}
                              </span>
                            </div>
                            <p className="text-[11px] text-[#424654] font-mono tabular-nums mt-0.5">
                              {ord.fecha} {ord.hora ? `· ${ord.hora}` : ''} · {ord.pago}
                            </p>
                          </div>
                          <span className="font-mono text-sm font-bold text-[#0041A7] tabular-nums shrink-0">
                            {formatCOP(ord.total)}
                          </span>
                        </div>

                        {/* 4-Step Visual Progress */}
                        {!isClosedErr ? (
                          <div className="grid grid-cols-4 gap-1.5 pt-1 text-[10px] font-semibold">
                            <div className="space-y-1">
                              <div className="h-1.5 rounded-full bg-[#137333]" />
                              <span className="block text-[#137333] truncate">Recibido</span>
                            </div>
                            <div className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full ${
                                  step2Done ? 'bg-[#137333]' : 'bg-[#0041A7]'
                                }`}
                              />
                              <span
                                className={`block truncate ${
                                  step2Done ? 'text-[#137333]' : 'text-[#0041A7]'
                                }`}
                              >
                                {step2Done ? 'Pagado' : 'Validando pago'}
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full ${
                                  step3Done ? 'bg-[#137333]' : step2Done ? 'bg-[#41BEFD]' : 'bg-[#E7E7F2]'
                                }`}
                              />
                              <span
                                className={`block truncate ${
                                  step3Done ? 'text-[#137333]' : step2Done ? 'text-[#0041A7]' : 'text-[#424654]'
                                }`}
                              >
                                {isPickup ? 'Listo sede' : hasGuide ? 'Despachado' : 'Preparando'}
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div
                                className={`h-1.5 rounded-full ${
                                  step3Done ? 'bg-[#137333]' : 'bg-[#E7E7F2]'
                                }`}
                              />
                              <span
                                className={`block truncate ${
                                  step3Done ? 'text-[#137333]' : 'text-[#424654]'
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
                          <div className="rounded-lg bg-[#F2F3FE] px-3 py-2 text-[11px] text-[#001848] flex flex-wrap items-center justify-between gap-2">
                            <span>
                              {ord.ciudadDestino ? `Destino: ${ord.ciudadDestino}` : 'Entrega coordinada'}
                            </span>
                            {(ord.transportadora || ord.guia) && (
                              <span className="font-mono font-semibold text-[#0041A7]">
                                {ord.transportadora || ''} {ord.guia ? `· Guía ${ord.guia}` : ''}
                              </span>
                            )}
                          </div>
                        )}

                        {ord.items && ord.items.length > 0 && (
                          <p className="text-[11px] text-[#424654] truncate">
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
                            className="min-h-[34px] px-3 rounded-lg border border-[#C3C6D7] bg-[#F2F3FE] hover:border-[#0041A7] text-[11px] font-semibold text-[#001848] inline-flex items-center gap-1.5 disabled:opacity-60"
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
                              className="min-h-[34px] px-3 rounded-lg bg-[#22A875] hover:bg-[#1C9164] text-white text-[11px] font-bold inline-flex items-center gap-1.5"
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
          className="fixed right-3.5 bottom-20 lg:bottom-5 z-30 w-11 h-11 rounded-full bg-[#22A875] hover:bg-[#1C9164] text-white shadow-lg shadow-[#073568]/25 flex items-center justify-center active:scale-95 transition-transform"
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
            className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-[#C3C6D7] bg-white/95 backdrop-blur-md pb-safe shadow-[0_-6px_20px_-10px_rgba(0,24,72,0.18)]"
          >
            <div className="grid grid-cols-4 min-h-[54px] px-1">
              <button
                type="button"
                onClick={() => handleSelectDepartment('all')}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                  departmentFilter === 'all' && category === 'Todas'
                    ? 'text-[#0041A7]'
                    : 'text-[#424654]'
                }`}
              >
                <Store className="w-4 h-4" />
                <span>Tienda</span>
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('web-catalogo')}
                className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[#424654] hover:text-[#0041A7] transition-colors"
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
                className="relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[#0041A7]"
              >
                <div className="relative">
                  <ShoppingCart className="w-4 h-4" />
                  {cartCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#0041A7] text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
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
                className="relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold text-[#424654] hover:text-[#0041A7] transition-colors"
              >
                <div className="relative">
                  <PackageCheck className="w-4 h-4" />
                  {trackedOrders.length > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#137333] text-white text-[9px] font-mono font-bold flex items-center justify-center tabular-nums">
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
