import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowDownRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Headphones,
  Heart,
  MapPin,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Send,
  Share2,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
  Tag,
  Truck,
  X,
} from 'lucide-react';
import type {
  CartItem,
  Customer,
  EmpresaConfig,
  PaymentMethod,
  Product,
  Sale,
  StoreBanner,
  StoreReview,
} from '../types/yabi';
import {checkFirstPurchaseCouponCloud} from '../services/yabiDb';
import {isValidWompiPublicKey, sanitizePaymentUrl, startWompiWebCheckout} from '../services/wompiCheckout';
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

interface StorefrontViewProps {
  empresa: EmpresaConfig;
  products: Product[];
  banners: StoreBanner[];
  wishlist: string[];
  initialProductKey?: string | null;
  initialCategory?: string | null;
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

export const StorefrontView: React.FC<StorefrontViewProps> = ({
  empresa,
  products,
  banners,
  wishlist,
  initialProductKey,
  initialCategory,
  onToggleWishlist,
  onPlaceOnlineOrder,
  onSendCustomerSupport,
  reviews = [],
  onSubmitReview,
  onOpenSubscribe,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(initialCategory || 'Todas');
  const [onlyWishlist, setOnlyWishlist] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [deliveryType, setDeliveryType] = useState<'Envío a domicilio' | 'Recoger en tienda física'>(
    'Envío a domicilio'
  );
  const defaultOrigin = resolveCityEntry(
    empresa.shippingConfig?.ciudadBase || empresa.ciudad || 'Cali'
  );
  const [deliveryDepartment, setDeliveryDepartment] = useState(
    defaultOrigin?.departamento || 'Valle del Cauca'
  );
  const [deliveryCity, setDeliveryCity] = useState(
    defaultOrigin?.ciudad || 'Cali'
  );
  const [customCity, setCustomCity] = useState('');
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
  const [cardImgIdx, setCardImgIdx] = useState<Record<string, number>>({});
  const [pressedProductId, setPressedProductId] = useState<string | null>(null);
  const [modalImgPressed, setModalImgPressed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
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

  const waPhone = empresa.whatsapp || empresa.telefono || '';
  const hasWompiCheckout = isValidWompiPublicKey(empresa.wompiPublicKey);
  const safePayLink = sanitizePaymentUrl(empresa.wompiLink);
  const onlineLinkOption: {value: PaymentMethod; label: string} | null = safePayLink
    ? /bold\.co/i.test(safePayLink)
      ? {value: 'Bold', label: 'Bold (Tarjeta / PSE / Nequi)'}
      : /mercadopago|mpago/i.test(safePayLink)
      ? {value: 'MercadoPago', label: 'Mercado Pago (Tarjeta / PSE / Efecty)'}
      : /wompi/i.test(safePayLink)
      ? {value: 'Wompi', label: 'Wompi (Tarjeta / Nequi / PSE)'}
      : {value: 'Tarjeta', label: 'Pago en línea (Tarjeta / PSE)'}
    : hasWompiCheckout
    ? {value: 'Wompi', label: 'Wompi (Tarjeta / Nequi / PSE)'}
    : null;
  const allowContraEntrega =
    deliveryType === 'Recoger en tienda física' || empresa.pagoContraEntrega !== false;
  const availablePaymentOptions: {value: PaymentMethod; label: string}[] = [
    ...(onlineLinkOption ? [onlineLinkOption] : []),
    {value: 'Nequi', label: 'Nequi / Daviplata / Llave Bre-B'},
    {value: 'Transferencia', label: 'Transferencia bancaria'},
    ...(allowContraEntrega
      ? [
          {
            value: 'Efectivo' as PaymentMethod,
            label:
              deliveryType === 'Recoger en tienda física'
                ? 'Pagar al recoger en tienda física'
                : 'Pago contra entrega (Efectivo)',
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
    `Hola ${empresa.nombre}, estoy viendo su tienda online y me gustaría recibir asesoría.`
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
          ? 'Enlace y texto del producto copiado para Facebook / Instagram'
          : 'Enlace directo de tu tienda copiado para Facebook / Instagram',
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
      setDetailProduct(match);
    }
  }, [initialProductKey, products]);

  useEffect(() => {
    if (initialCategory) {
      setCategory(initialCategory);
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

  const openDetailModal = (product: Product) => {
    setDetailImgIdx(cardImgIdx[product.id] || 0);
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
      pagoContraEntrega: empresa.pagoContraEntrega,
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
      cuponActivo: shippingCfg.cuponActivo,
      cuponCodigo: shippingCfg.cuponCodigo,
      cuponPorcentaje: shippingCfg.cuponPorcentaje,
      cuponMinimo: shippingCfg.cuponMinimo,
      cuponSoloPrimeraCompra: shippingCfg.cuponSoloPrimeraCompra,
      acumularCuponYEnvioGratis: shippingCfg.acumularCuponYEnvioGratis,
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

  const visibleProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (!isProductActive(p)) return false;
      if (onlyWishlist && !wishlist.includes(p.id)) return false;
      const catName = (p.cat || 'General').trim() || 'General';
      if (category !== 'Todas' && catName !== category) return false;
      if (!q) return true;
      return p.nombre.toLowerCase().includes(q) || catName.toLowerCase().includes(q);
    });
  }, [products, category, search, onlyWishlist, wishlist]);

  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);
  const cartTotal = cart.reduce((sum, i) => sum + i.product.precio * i.qty, 0);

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

  const addToCart = (product: Product) => {
    if (product.stock <= 0) {
      onNotify('Producto temporalmente agotado', 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) return prev;
        return prev.map((i) => (i.product.id === product.id ? {...i, qty: i.qty + 1} : i));
      }
      return [...prev, {product, qty: 1}];
    });
    onNotify(`${product.nombre} agregado al carrito`, 'success');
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
          ? `Recoger en tienda física (${[empresa.direccion, empresa.ciudad].filter(Boolean).join(', ') || 'Sede principal'})${couponLabel}${phoneLabel}`
          : `Envío: ${[cleanCity, cleanDir].filter(Boolean).join(' · ') || 'Por confirmar'}${shippingLabel}${couponLabel}${phoneLabel}`;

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
      setCart([]);
      setAppliedCouponCode(null);
      setCouponInput('');
      setCouponFeedback(null);
      setBenefitChoice('auto');
      setCustomerName('');
      setCustomerPhone('');
      setCustomerEmail('');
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
          'Pedido reservado como Pendiente. Realiza la transferencia y envía tu comprobante por WhatsApp.',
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

  return (
    <div className="space-y-10 pb-24 lg:pb-12">
      {/* Website Top Navigation Bar (3-zone contract) */}
      <nav
        aria-label="Navegación web de la tienda"
        className="flex flex-col md:flex-row md:items-center justify-between gap-4 md:gap-8 pb-4 border-b border-slate-200/80 dark:border-[#0D1E35]"
      >
        <div className="flex items-center justify-between gap-4">
          <a
            href="#web-inicio"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('web-inicio');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            {empresa.nombre}
          </a>

          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="md:hidden min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold flex items-center gap-2 shrink-0 whitespace-nowrap"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>Carrito ({cartCount})</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm font-medium text-slate-600 dark:text-slate-300">
          <a
            href="#web-inicio"
            onClick={(e) => {
              e.preventDefault();
              scrollToSection('web-inicio');
            }}
            className="py-1.5 whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-[#00C8FF] hover:underline underline-offset-4 transition-colors"
          >
            Inicio
          </a>

          <div ref={navCatRef} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={navCatOpen}
              onClick={() => setNavCatOpen((prev) => !prev)}
              className={`py-1.5 whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-colors hover:text-slate-900 dark:hover:text-[#00C8FF] ${
                category !== 'Todas' || navCatOpen
                  ? 'text-sky-600 dark:text-[#00C8FF] font-semibold'
                  : ''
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
                className="absolute left-0 top-full mt-2 z-50 min-w-[230px] w-max max-w-[calc(100vw-2rem)] sm:w-64 max-h-80 overflow-y-auto rounded-2xl border border-slate-200/90 dark:border-[#122642] bg-white/95 dark:bg-[#081222]/95 backdrop-blur-xl shadow-2xl p-1.5 space-y-0.5"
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
                        setNavCatOpen(false);
                        scrollToSection('web-catalogo');
                      }}
                      className={`w-full min-h-[38px] px-3 py-2 rounded-xl text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors ${
                        selected
                          ? 'bg-sky-500/12 dark:bg-[#00C8FF]/15 text-sky-700 dark:text-[#00C8FF] font-semibold'
                          : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-[#0E1A2E]/75'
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
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500 shrink-0">
                        {opt.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {[
            {id: 'web-resenas', label: 'Reseñas'},
            {id: 'web-envios', label: 'Envíos'},
            {id: 'web-contacto', label: 'Contacto'},
          ].map((navItem) => (
            <a
              key={navItem.id}
              href={`#${navItem.id}`}
              onClick={(e) => {
                e.preventDefault();
                scrollToSection(navItem.id);
              }}
              className="py-1.5 whitespace-nowrap shrink-0 hover:text-slate-900 dark:hover:text-[#00C8FF] hover:underline underline-offset-4 transition-colors"
            >
              {navItem.label}
            </a>
          ))}
        </div>

        <div className="hidden md:flex items-center shrink-0">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-bold flex items-center justify-center gap-2.5 shrink-0 whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>Carrito ({cartCount})</span>
            <span className="font-mono tabular-nums opacity-90">{formatCOP(cartTotal)}</span>
          </button>
        </div>
      </nav>

      {/* Editorial Promo Bar (only when coupon or free shipping is configured) */}
      {(shippingCfg.cuponActivo || (shippingCfg.envioGratisDesde || 0) > 0) && (
        <div className="rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/60 dark:bg-[#0B1525]/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-700 dark:text-slate-200">
            {shippingCfg.cuponActivo && couponPct > 0 && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Tag className="w-3.5 h-3.5 text-sky-600 dark:text-[#00C8FF] shrink-0" />
                <span>
                  <strong className="font-mono">{shippingCfg.cuponCodigo || 'BIENVENIDO10'}</strong>:{' '}
                  {couponPct}% en tu {shippingCfg.cuponSoloPrimeraCompra !== false ? '1ª compra web' : 'compra'}
                  {couponMin > 0 ? ` desde ${formatCOP(couponMin)}` : ''}
                </span>
              </span>
            )}
            {(shippingCfg.envioGratisDesde || 0) > 0 && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Truck className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00E87C] shrink-0" />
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
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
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
              className="min-h-[30px] px-2.5 rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-[#00C8FF] font-mono text-[11px] font-bold hover:bg-sky-500/20 transition-colors shrink-0"
            >
              Copiar {shippingCfg.cuponCodigo || 'BIENVENIDO10'}
            </button>
          )}
        </div>
      )}

      {/* Hero Section */}
      <section id="web-inicio" className="scroll-mt-20 space-y-6">
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 p-6 sm:p-8 lg:p-9 flex flex-col justify-center gap-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-sky-600 dark:text-[#00C8FF]">
                {activeBanner
                  ? activeBanner.titulo
                  : `Tienda Oficial · ${empresa.ciudad || 'Colombia'}`}
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-bold text-slate-900 dark:text-white tracking-tight leading-[1.12] [text-wrap:balance]">
                {empresa.nombre}
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-[60ch]">
                {activeBanner
                  ? activeBanner.subtitulo
                  : 'Compra en línea con stock verificado en tiempo real, domicilio local o envío nacional a toda Colombia y recogida inmediata en nuestra tienda física.'}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#00C8FF]" />
                  {[empresa.direccion, empresa.ciudad].filter(Boolean).join(' · ') || 'Colombia'}
                </span>
                {empresa.telefono && (
                  <a
                    href={`tel:${empresa.telefono.replace(/[^+\d]/g, '')}`}
                    className="inline-flex items-center gap-1.5 font-mono tabular-nums hover:text-[#00E87C] transition-colors"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#00E87C]" />
                    {empresa.telefono}
                  </a>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => scrollToSection('web-catalogo')}
                className="min-h-[44px] px-5 rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-[#00C8FF] dark:hover:bg-[#33D4FF] text-white dark:text-[#050A14] text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
              >
                <span>{activeBanner?.cta || 'Explorar catálogo'}</span>
                <ArrowDownRight className="w-4 h-4" />
              </button>
              {generalWaUrl && (
                <a
                  href={generalWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/35 text-emerald-700 dark:text-[#00E87C] text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp Directo
                </a>
              )}
              <button
                type="button"
                onClick={() => handleCopyShareLink()}
                className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white/70 dark:bg-[#070E1A]/60 hover:border-[#00C8FF] text-slate-600 dark:text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Share2 className="w-3.5 h-3.5 text-sky-600 dark:text-[#00C8FF]" />
                Copiar enlace
              </button>
            </div>
          </div>

          <div className="lg:col-span-6 relative flex flex-col justify-center bg-slate-100/80 dark:bg-[#070E1A]/90 border-t lg:border-t-0 lg:border-l border-slate-200/80 dark:border-[#0D1E35] overflow-hidden">
            {activeBanner && sanitizeImageSrc(activeBanner.img) ? (
              <div className="flex flex-col w-full h-full justify-between">
                <div className="relative w-full aspect-video bg-slate-950/5 dark:bg-[#050A14] overflow-hidden">
                  <img
                    src={sanitizeImageSrc(activeBanner.img) || ''}
                    alt=""
                    aria-hidden="true"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover scale-125 blur-xl opacity-35 dark:opacity-30 pointer-events-none select-none"
                  />
                  <img
                    src={sanitizeImageSrc(activeBanner.img) || ''}
                    alt={activeBanner.titulo || empresa.nombre}
                    referrerPolicy="no-referrer"
                    className="relative z-10 w-full h-full object-contain object-center"
                  />
                </div>
                <div className="px-4 py-2.5 border-t border-slate-200/70 dark:border-[#0D1E35] bg-white/75 dark:bg-[#070E1A]/95 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex items-center gap-2 text-xs">
                    <span className="font-semibold text-sky-600 dark:text-[#00C8FF] shrink-0">
                      Destacado
                    </span>
                    <span className="text-slate-400" aria-hidden="true">·</span>
                    <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                      {activeBanner.titulo}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => scrollToSection('web-catalogo')}
                    className="text-xs font-semibold text-sky-600 dark:text-[#00C8FF] hover:underline whitespace-nowrap shrink-0"
                  >
                    Ver productos →
                  </button>
                </div>
              </div>
            ) : featuredProduct ? (
              <button
                type="button"
                onClick={() => {
                  setModalImgPressed(false);
                  openDetailModal(featuredProduct);
                }}
                className="w-full h-full p-4 sm:p-5 flex flex-col justify-between gap-3 text-left group hover:bg-slate-200/40 dark:hover:bg-[#0B1525]/70 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="truncate">Producto destacado · {featuredProduct.cat}</span>
                  <span className="font-mono tabular-nums font-bold text-slate-900 dark:text-white shrink-0">
                    {formatCOP(featuredProduct.precio)}
                  </span>
                </div>
                <div className="relative w-full aspect-video rounded-xl overflow-hidden">
                  <ProductImage
                    src={getProductGallery(featuredProduct)[0]}
                    alt={featuredProduct.nombre}
                    category={featuredProduct.cat}
                    fit="contain"
                    flush
                    className="w-full h-full"
                    imgClassName="group-hover:scale-[1.03] transition-transform duration-200"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {featuredProduct.nombre}
                  </p>
                  <span className="text-xs font-semibold text-sky-600 dark:text-[#00C8FF] whitespace-nowrap shrink-0">
                    Ver detalle →
                  </span>
                </div>
              </button>
            ) : (
              <div className="w-full h-full p-6 flex flex-col items-center justify-center text-center gap-2 text-slate-500 dark:text-slate-400">
                <Store className="w-8 h-8 text-sky-600 dark:text-[#00C8FF]" />
                <p className="text-sm font-semibold text-slate-800 dark:text-white">
                  {empresa.nombre}
                </p>
                <p className="text-xs max-w-xs">
                  Catálogo en línea sincronizado con tienda física.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* 4-Column Real Service Highlights Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl bg-white/55 dark:bg-[#0B1525]/35 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/70 dark:divide-[#0D1E35]">
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-sky-600 dark:text-[#00C8FF]" />
              <span>Domicilio en {shippingCfg.ciudadBase}</span>
            </p>
            <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatCOP(shippingCfg.domicilioLocal)}
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-sky-600 dark:text-[#00C8FF]" />
              <span>Envíos nacionales</span>
            </p>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Cálculo automático por ciudad
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Store className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00E87C]" />
              <span>Recogida en sede física</span>
            </p>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Sin costo adicional ($0)
            </p>
          </div>
          <div className="p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-[#00E87C]" />
              <span>Pagos disponibles</span>
            </p>
            <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
              {[
                'Nequi',
                'Transferencia',
                hasWompiCheckout ? 'Wompi / PSE' : null,
                empresa.pagoContraEntrega !== false ? 'Contra entrega' : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
      </section>

      {/* Catalog Section */}
      <section id="web-catalogo" className="scroll-mt-20 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Catálogo de productos
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {visibleProducts.length} producto{visibleProducts.length === 1 ? '' : 's'} mostrado
              {visibleProducts.length === 1 ? '' : 's'} · Stock actualizado en tiempo real
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar en catálogo físico y online…"
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/45 text-sm text-slate-900 dark:text-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <CategoryDropdown
              value={category}
              options={categoryOptions}
              onChange={setCategory}
              align="right"
            />
            <button
              type="button"
              onClick={() => setOnlyWishlist((v) => !v)}
              className={`min-h-[42px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1.5 border ${
                onlyWishlist
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-600 dark:text-rose-400'
                  : 'bg-white/65 dark:bg-[#0B1525]/45 border-slate-200/80 dark:border-[#0D1E35] text-slate-600 dark:text-slate-300'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${onlyWishlist ? 'fill-current' : ''}`} />
              Favoritos ({wishlist.length})
            </button>
          </div>
        </div>

        {/* Product Cards */}
        {visibleProducts.length === 0 ? (
          <div className="rounded-2xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/55 dark:bg-[#0B1525]/35 p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              No hay productos que coincidan con tu filtro actual.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategory('Todas');
                setOnlyWishlist(false);
              }}
              className="min-h-[40px] px-4 rounded-xl bg-slate-900 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-semibold"
            >
              Ver todo el catálogo
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {visibleProducts.map((product) => {
          const isFav = wishlist.includes(product.id);
          const gallery = getProductGallery(product);
          const activeIdx = Math.min(cardImgIdx[product.id] || 0, Math.max(0, gallery.length - 1));
          const currentSrc = gallery[activeIdx];
          const cartQty = cart.find((i) => i.product.id === product.id)?.qty || 0;
          const isPressed = pressedProductId === product.id;
          const prodRating = productRatingsMap.get(product.id);
          return (
            <div
              key={product.id}
              onPointerDown={() => setPressedProductId(product.id)}
              onPointerUp={() => setPressedProductId(null)}
              onPointerCancel={() => setPressedProductId(null)}
              onPointerLeave={() => setPressedProductId((cur) => (cur === product.id ? null : cur))}
              onTouchStart={() => setPressedProductId(product.id)}
              onTouchEnd={() => setPressedProductId(null)}
              onTouchCancel={() => setPressedProductId(null)}
              className={`group/card bg-white/75 dark:bg-[#0B1525]/55 border rounded-2xl overflow-hidden flex flex-col transition-all duration-200 ease-out touch-manipulation will-change-transform ${
                isPressed
                  ? '-translate-y-1.5 scale-[1.02] border-sky-500/80 dark:border-[#00C8FF]/80 shadow-[0_22px_40px_-10px_rgba(0,200,255,0.38),0_10px_20px_-6px_rgba(2,6,23,0.45),0_0_0_1px_rgba(0,200,255,0.35)]'
                  : 'border-slate-200/80 dark:border-[#0D1E35] shadow-[0_4px_14px_-4px_rgba(15,23,42,0.12)] hover:-translate-y-1.5 hover:border-sky-500/70 dark:hover:border-[#00C8FF]/70 hover:shadow-[0_20px_38px_-10px_rgba(0,200,255,0.30),0_10px_18px_-6px_rgba(2,6,23,0.35)]'
              }`}
            >
              <div className="relative aspect-video bg-slate-100 dark:bg-[#070E1A] overflow-hidden group">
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
                    flush
                    className="w-full h-full"
                    imgClassName={
                      isPressed
                        ? 'scale-[1.04] -translate-y-0.5 drop-shadow-[0_14px_24px_rgba(0,200,255,0.32)]'
                        : 'group-hover/card:scale-[1.03] group-hover/card:-translate-y-0.5 group-hover/card:drop-shadow-[0_14px_24px_rgba(0,200,255,0.24)]'
                    }
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleWishlist(product.id)}
                  aria-label="Guardar en favoritos"
                  className="absolute top-2.5 right-2.5 z-20 min-h-[38px] min-w-[38px] rounded-xl bg-white/90 dark:bg-[#070E1A]/90 backdrop-blur-sm flex items-center justify-center text-slate-600 dark:text-slate-300 shadow-sm"
                >
                  <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-500 text-rose-500' : ''}`} />
                </button>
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
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-950/55 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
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
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-slate-950/55 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                    <div className="absolute bottom-2 inset-x-0 flex items-center justify-center gap-1 pointer-events-none">
                      {gallery.map((_, idx) => (
                        <span
                          key={idx}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === activeIdx
                              ? 'w-4 bg-[#00C8FF]'
                              : 'w-1.5 bg-white/60'
                          }`}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {product.cat} · {product.stock > 0 ? `${product.stock} disponibles` : 'Agotado'}
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5 line-clamp-2">
                    {product.nombre}
                  </h3>
                  {prodRating && (
                    <p className="mt-1 inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {prodRating.avg.toFixed(1)}
                      </span>
                      <span className="text-slate-400">({prodRating.count})</span>
                    </p>
                  )}
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatCOP(product.precio)}
                  </span>
                  {cartQty > 0 ? (
                    <div className="inline-flex items-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/10 dark:bg-[#00C8FF]/15 p-0.5">
                      <button
                        type="button"
                        onClick={() => changeQty(product.id, -1)}
                        aria-label="Quitar una unidad"
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-sky-700 dark:text-[#00C8FF] hover:bg-sky-500/15"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-5 text-center text-xs font-mono font-bold text-slate-900 dark:text-white">
                        {cartQty}
                      </span>
                      <button
                        type="button"
                        onClick={() => addToCart(product)}
                        disabled={cartQty >= product.stock}
                        aria-label="Agregar otra unidad"
                        className="w-8 h-8 rounded-lg bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] flex items-center justify-center disabled:opacity-40"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => addToCart(product)}
                      disabled={product.stock <= 0}
                      aria-label={`Añadir ${product.nombre} al carrito`}
                      title="Añadir al carrito"
                      className="min-h-[40px] min-w-[44px] px-3 rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-[#00C8FF] dark:hover:bg-[#33D4FF] disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:bg-slate-800 dark:disabled:text-slate-600 text-white dark:text-[#050A14] flex items-center justify-center active:scale-95 transition-transform"
                    >
                      <Plus className="w-5 h-5 stroke-[2.5]" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
          </div>
        )}
      </section>

      {/* Customer Reviews Section (#web-resenas) */}
      <section
        id="web-resenas"
        className="scroll-mt-20 pt-8 border-t border-slate-200/80 dark:border-[#0D1E35] space-y-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-sky-600 dark:text-[#00C8FF]">
              Opiniones verificadas
            </p>
            <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white [text-wrap:balance]">
              Lo que opinan nuestros clientes
            </h3>
          </div>
          {storeRatingSummary.count > 0 && (
            <div className="flex items-center gap-2 text-sm font-mono tabular-nums text-slate-700 dark:text-slate-200">
              <div className="flex items-center gap-0.5">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`w-4 h-4 ${
                      s <= Math.round(storeRatingSummary.avg)
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-300 dark:text-slate-700'
                    }`}
                  />
                ))}
              </div>
              <span className="font-bold text-slate-900 dark:text-white">
                {storeRatingSummary.avg.toFixed(1)}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                · {storeRatingSummary.count} reseña{storeRatingSummary.count === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Approved Reviews List */}
          <div className="lg:col-span-7 space-y-3">
            {approvedReviews.length === 0 ? (
              <div className="rounded-2xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/55 dark:bg-[#0B1525]/35 p-6 space-y-1.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Aún no hay reseñas publicadas
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[55ch]">
                  Sé el primero en compartir tu experiencia con {empresa.nombre}. Las opiniones se publican tras una breve verificación.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {approvedReviews.slice(0, 8).map((rev) => (
                  <article
                    key={rev.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/45 p-4 flex flex-col justify-between gap-3"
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
                                  : 'text-slate-300 dark:text-slate-700'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-slate-400">
                          {rev.fecha}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                        {rev.comentario}
                      </p>
                    </div>
                    <div className="space-y-1.5 pt-2 border-t border-slate-200/60 dark:border-[#0D1E35]/80">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {rev.clienteNombre}
                      </p>
                      {rev.productoNombre && (
                        <p className="text-[11px] text-sky-600 dark:text-[#00C8FF] truncate">
                          Producto: {rev.productoNombre}
                        </p>
                      )}
                      {rev.respuestaAdmin && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug pt-1">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {empresa.nombre}:{' '}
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

          {/* Public Review Submission Form */}
          <form
            onSubmit={handlePublicReviewSubmit}
            className="lg:col-span-5 rounded-2xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/70 dark:bg-[#0B1525]/55 p-5 space-y-3.5"
          >
            <div>
              <h4 className="text-base font-bold text-slate-900 dark:text-white">
                Dejar mi reseña
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Tu opinión ayuda a otros compradores. Se revisa antes de publicarse.
              </p>
            </div>

            {reviewSentNotice && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:text-[#00E87C]">
                ¡Gracias! Recibimos tu reseña y será publicada en cuanto el equipo la apruebe.
              </div>
            )}

            <div className="space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Calificación
              </span>
              <div className="flex items-center gap-1.5">
                {([1, 2, 3, 4, 5] as const).map((starVal) => (
                  <button
                    key={starVal}
                    type="button"
                    onClick={() => setReviewRating(starVal)}
                    aria-label={`${starVal} estrella${starVal === 1 ? '' : 's'}`}
                    className="w-10 h-10 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/60 flex items-center justify-center hover:border-amber-400 transition-colors"
                  >
                    <Star
                      className={`w-5 h-5 ${
                        starVal <= reviewRating
                          ? 'fill-amber-400 text-amber-400'
                          : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                  </button>
                ))}
                <span className="ml-2 text-xs font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                  {reviewRating} / 5
                </span>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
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
                className="w-full h-10 px-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/60 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                ¿Sobre qué opinas? (opcional)
              </label>
              <select
                value={reviewProductId}
                onChange={(e) => setReviewProductId(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/60 text-sm text-slate-900 dark:text-white"
              >
                <option value="">Experiencia general con {empresa.nombre}</option>
                {products
                  .filter((p) => p.estado === 'Activo')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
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
                className="w-full px-3 py-2 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/60 text-sm text-slate-900 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={submittingReview || !onSubmitReview}
              className="w-full min-h-[42px] rounded-xl bg-sky-600 hover:bg-sky-500 dark:bg-[#00C8FF] dark:hover:bg-[#33D4FF] text-white dark:text-[#050A14] text-sm font-bold disabled:opacity-50"
            >
              {submittingReview ? 'Enviando reseña…' : 'Enviar reseña'}
            </button>
          </form>
        </div>
      </section>

      {/* Nosotros & Políticas de Envío (Website Content Sections) */}
      <section className="pt-8 border-t border-slate-200/80 dark:border-[#0D1E35] grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Nosotros */}
        <div id="web-nosotros" className="scroll-mt-20 space-y-4">
          <p className="text-xs font-semibold text-sky-600 dark:text-[#00C8FF]">
            Sobre nosotros
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white [text-wrap:balance]">
            Compra directa en {empresa.nombre}
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-[65ch]">
            Somos un comercio formal ubicado en {empresa.ciudad || 'Colombia'} con atención
            presencial y despacho en línea. Cada artículo publicado refleja nuestro inventario real
            para que compres con tranquilidad y respaldo directo.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-200/70 dark:border-[#0D1E35] text-xs">
            <div>
              <p className="text-slate-500 dark:text-slate-400">Sede física</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                {[empresa.direccion, empresa.ciudad].filter(Boolean).join(', ') || 'Colombia'}
              </p>
            </div>
            <div>
              <p className="text-slate-500 dark:text-slate-400">Catálogo activo</p>
              <p className="font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                {products.filter((p) => p.estado === 'Activo').length} referencias ·{' '}
                {Math.max(0, categoryOptions.length - 1)} categorías
              </p>
            </div>
            {empresa.nit && (
              <div>
                <p className="text-slate-500 dark:text-slate-400">Identificación comercial</p>
                <p className="font-semibold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  NIT {empresa.nit}
                </p>
              </div>
            )}
            <div>
              <p className="text-slate-500 dark:text-slate-400">Soporte al cliente</p>
              <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                Atención directa por WhatsApp y web
              </p>
            </div>
          </div>
        </div>

        {/* Envíos y Garantías */}
        <div id="web-envios" className="scroll-mt-20 space-y-4">
          <p className="text-xs font-semibold text-sky-600 dark:text-[#00C8FF]">
            Envíos y garantías
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white [text-wrap:balance]">
            Tarifas claras y devoluciones transparentes
          </h3>
          <div className="divide-y divide-slate-200/70 dark:divide-[#0D1E35] border-y border-slate-200/70 dark:border-[#0D1E35] text-sm">
            <div className="py-3 flex items-start gap-3">
              <Truck className="w-4 h-4 text-sky-600 dark:text-[#00C8FF] mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Domicilio local en {shippingCfg.ciudadBase}:{' '}
                  <span className="font-mono tabular-nums">{formatCOP(shippingCfg.domicilioLocal)}</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Recogida en tienda física sin costo ($0) y despacho nacional calculado en el carrito según ciudad y distancia.
                  {(shippingCfg.envioGratisDesde || 0) > 0
                    ? ` Envío gratis ${
                        shippingCfg.envioGratisSoloCiudadBase !== false
                          ? `en ${shippingCfg.ciudadBase}`
                          : 'en todo el país'
                      } en pedidos desde ${formatCOP(shippingCfg.envioGratisDesde || 0)}.`
                    : ''}
                  {shippingCfg.cuponActivo && couponPct > 0
                    ? ` Cupón ${shippingCfg.cuponCodigo || 'BIENVENIDO10'} (${couponPct}%${
                        couponMin > 0 ? ` desde ${formatCOP(couponMin)}` : ''
                      }) en primera compra${
                        !shippingCfg.acumularCuponYEnvioGratis ? ' (no acumulable con envío gratis).' : '.'
                      }`
                    : ''}
                </p>
              </div>
            </div>
            <div className="py-3 flex items-start gap-3">
              <RotateCcw className="w-4 h-4 text-sky-600 dark:text-[#00C8FF] mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Cambios y devoluciones
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Si el producto presenta novedad de calidad o error en el pedido, gestionamos tu cambio o devolución con trazabilidad desde tu comprobante.
                </p>
              </div>
            </div>
            <div className="py-3 flex items-start gap-3">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-[#00E87C] mt-0.5 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-900 dark:text-white">
                  Confirmación de pago segura
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Los pagos por Nequi o transferencia quedan reservados mientras verificamos tu recibo por WhatsApp.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Website Contact & Footer */}
      <footer
        id="web-contacto"
        className="scroll-mt-20 pt-8 border-t border-slate-200/80 dark:border-[#0D1E35] space-y-6"
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {empresa.nombre}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {[empresa.direccion, empresa.ciudad].filter(Boolean).join(' · ') || 'Colombia'}
            </p>
            {empresa.telefono && (
              <a
                href={`tel:${empresa.telefono.replace(/[^+\d]/g, '')}`}
                className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-[#00C8FF]"
              >
                <Phone className="w-3.5 h-3.5 text-[#00E87C]" />
                {empresa.telefono}
              </a>
            )}
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Canales de contacto
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {generalWaUrl && (
                <a
                  href={generalWaUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-700 dark:text-[#00E87C] text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  WhatsApp Directo
                </a>
              )}
              {onSendCustomerSupport && (
                <button
                  type="button"
                  onClick={() => setSupportOpen(true)}
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white/70 dark:bg-[#070E1A]/60 hover:border-[#00C8FF] text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Headphones className="w-3.5 h-3.5 text-[#00C8FF]" />
                  Atención al Cliente
                </button>
              )}
              {instagramUrl && (
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[38px] px-3 rounded-xl border border-pink-500/30 bg-pink-500/10 text-pink-600 dark:text-pink-300 text-xs font-semibold inline-flex items-center gap-1.5"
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
                  className="min-h-[38px] px-3 rounded-xl border border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-300 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Facebook
                </a>
              )}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Navegación rápida
            </p>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
              <button type="button" onClick={() => scrollToSection('web-inicio')} className="hover:underline">
                Inicio
              </button>
              <button type="button" onClick={() => scrollToSection('web-catalogo')} className="hover:underline">
                Catálogo
              </button>
              <button type="button" onClick={() => scrollToSection('web-resenas')} className="hover:underline">
                Reseñas
              </button>
              <button type="button" onClick={() => scrollToSection('web-nosotros')} className="hover:underline">
                Nosotros
              </button>
              <button type="button" onClick={() => scrollToSection('web-envios')} className="hover:underline">
                Envíos
              </button>
              <button type="button" onClick={() => setCartOpen(true)} className="text-sky-600 dark:text-[#00C8FF] font-semibold hover:underline">
                Ver carrito ({cartCount})
              </button>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200/70 dark:border-[#0D1E35] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>
            © {new Date().getFullYear()} {empresa.nombre}. Todos los derechos reservados.
          </span>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {onOpenSubscribe && (
              <button
                type="button"
                onClick={onOpenSubscribe}
                className="text-left text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-[#00C8FF] hover:underline font-medium"
              >
                ¿Tienes un negocio? Crear tienda / Suscripción
              </button>
            )}
            <button
              type="button"
              onClick={() => handleCopyShareLink()}
              className="text-left sm:text-right text-sky-600 dark:text-[#00C8FF] hover:underline font-medium"
            >
              Compartir sitio web de {empresa.nombre}
            </button>
          </div>
        </div>
      </footer>

      {/* Product Detail Modal */}
      {detailProduct && (() => {
        const gallery = getProductGallery(detailProduct);
        const safeIdx = Math.min(detailImgIdx, Math.max(0, gallery.length - 1));
        const activeSrc = gallery[safeIdx];
        return (
          <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4">
            <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0B1525] border border-slate-200 dark:border-[#0D1E35] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
              <div
                onPointerDown={() => setModalImgPressed(true)}
                onPointerUp={() => setModalImgPressed(false)}
                onPointerCancel={() => setModalImgPressed(false)}
                onPointerLeave={() => setModalImgPressed(false)}
                onTouchStart={() => setModalImgPressed(true)}
                onTouchEnd={() => setModalImgPressed(false)}
                onTouchCancel={() => setModalImgPressed(false)}
                className="relative aspect-video w-full bg-slate-100 dark:bg-[#070E1A] overflow-hidden group select-none touch-manipulation"
              >
                <ProductImage
                  src={activeSrc}
                  alt={detailProduct.nombre}
                  category={detailProduct.cat}
                  fit="contain"
                  flush
                  className="w-full h-full"
                  imgClassName={
                    modalImgPressed
                      ? 'scale-[1.04] drop-shadow-[0_18px_30px_rgba(0,200,255,0.35)]'
                      : 'group-hover:scale-[1.03] group-hover:drop-shadow-[0_16px_26px_rgba(0,200,255,0.25)]'
                  }
                />
                <button
                  type="button"
                  onClick={() => setDetailProduct(null)}
                  aria-label="Cerrar detalle"
                  className="absolute top-3 right-3 z-20 min-h-[44px] min-w-[44px] rounded-xl bg-white/90 dark:bg-[#070E1A]/90 shadow-md flex items-center justify-center text-slate-700 dark:text-slate-200"
                >
                  <X className="w-5 h-5" />
                </button>
                {gallery.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setDetailImgIdx((safeIdx - 1 + gallery.length) % gallery.length)}
                      aria-label="Imagen anterior"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/60 text-white flex items-center justify-center hover:bg-slate-950/80"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailImgIdx((safeIdx + 1) % gallery.length)}
                      aria-label="Siguiente imagen"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-950/60 text-white flex items-center justify-center hover:bg-slate-950/80"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                    <span className="absolute bottom-2.5 right-3 px-2 py-0.5 rounded-md bg-slate-950/70 text-[11px] font-mono text-white">
                      {safeIdx + 1} / {gallery.length}
                    </span>
                  </>
                )}
              </div>

              {gallery.length > 1 && (
                <div className="px-5 pt-3 flex items-center gap-2 overflow-x-auto">
                  {gallery.map((url, idx) => (
                    <button
                      key={url + idx}
                      type="button"
                      onClick={() => setDetailImgIdx(idx)}
                      className={`w-24 aspect-video rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                        idx === safeIdx
                          ? 'border-[#00C8FF] ring-2 ring-[#00C8FF]/30'
                          : 'border-slate-200 dark:border-slate-800 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <ProductImage
                        src={url}
                        alt={`${detailProduct.nombre} vista ${idx + 1}`}
                        category={detailProduct.cat}
                        fit="contain"
                        flush
                        className="w-full h-full"
                      />
                    </button>
                  ))}
                </div>
              )}

              <div className="p-5 space-y-4 pb-safe">
                <div>
                  <p className="text-xs font-mono text-slate-500 dark:text-slate-400">
                    {detailProduct.sku} · {detailProduct.cat}
                  </p>
                  <h3 className="text-xl font-bold text-slate-900 dark:text-white mt-1">
                    {detailProduct.nombre}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                    {detailProduct.desc ||
                      'Disponible para compra en línea o recogida inmediata en tienda física.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <span className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatCOP(detailProduct.precio)}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyShareLink(detailProduct)}
                      title="Copiar enlace para Facebook o Instagram"
                      className="min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Share2 className="w-4 h-4 text-[#00C8FF]" />
                      Compartir
                    </button>
                    {buildWhatsAppUrl(
                      waPhone,
                      `Hola ${empresa.nombre}, me interesa "${detailProduct.nombre}" (${detailProduct.sku}) por ${formatCOP(detailProduct.precio)}. Link: ${getStoreShareUrl(detailProduct.id)}`
                    ) && (
                      <a
                        href={
                          buildWhatsAppUrl(
                            waPhone,
                            `Hola ${empresa.nombre}, me interesa "${detailProduct.nombre}" (${detailProduct.sku}) por ${formatCOP(detailProduct.precio)}. Link: ${getStoreShareUrl(detailProduct.id)}`
                          )!
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[44px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-4 h-4" />
                        WhatsApp
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={detailProduct.stock <= 0}
                      onClick={() => {
                        addToCart(detailProduct);
                        setDetailProduct(null);
                      }}
                      className="min-h-[44px] px-4 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-bold inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4 stroke-[2.5]" />
                      Añadir
                    </button>
                  </div>
                </div>

                {/* Product Approved Reviews & Quick Form */}
                {(() => {
                  const detailRating = productRatingsMap.get(detailProduct.id);
                  const prodReviews = detailRating?.items || [];
                  return (
                    <div className="pt-4 border-t border-slate-200/80 dark:border-[#0D1E35] space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs">
                          <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                          {detailRating ? (
                            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                              {detailRating.avg.toFixed(1)} · {detailRating.count} reseña
                              {detailRating.count === 1 ? '' : 's'}
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">
                              Sin reseñas aprobadas aún
                            </span>
                          )}
                        </div>
                        {onSubmitReview && (
                          <button
                            type="button"
                            onClick={() => {
                              setModalReviewSent(false);
                              setModalReviewOpen((o) => !o);
                            }}
                            className="text-xs font-semibold text-sky-600 dark:text-[#00C8FF] hover:underline"
                          >
                            {modalReviewOpen ? 'Cancelar' : 'Escribir reseña'}
                          </button>
                        )}
                      </div>

                      {modalReviewSent && (
                        <p className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-[#00E87C]">
                          Reseña enviada para revisión. Se publicará al ser aprobada.
                        </p>
                      )}

                      {modalReviewOpen && (
                        <form
                          onSubmit={handleModalReviewSubmit}
                          className="rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/60 p-3.5 space-y-2.5"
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
                                      : 'text-slate-300 dark:text-slate-600'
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
                            className="w-full h-9 px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs text-slate-900 dark:text-white"
                          />
                          <textarea
                            required
                            rows={2}
                            value={modalReviewComment}
                            onChange={(e) => setModalReviewComment(e.target.value)}
                            placeholder={`¿Qué te pareció ${detailProduct.nombre}?`}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs text-slate-900 dark:text-white"
                          />
                          <button
                            type="submit"
                            disabled={submittingModalReview}
                            className="w-full min-h-[36px] rounded-lg bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold disabled:opacity-50"
                          >
                            {submittingModalReview ? 'Enviando…' : 'Enviar reseña'}
                          </button>
                        </form>
                      )}

                      {prodReviews.length > 0 && (
                        <div className="space-y-2">
                          {prodReviews.slice(0, 3).map((rev) => (
                            <div
                              key={rev.id}
                              className="rounded-xl border border-slate-200/70 dark:border-[#0D1E35] bg-slate-50/60 dark:bg-[#070E1A]/45 p-3 space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-slate-900 dark:text-white">
                                  {rev.clienteNombre}
                                </span>
                                <span className="inline-flex items-center gap-0.5 font-mono tabular-nums text-amber-500">
                                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                  {rev.calificacion}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                {rev.comentario}
                              </p>
                              {rev.respuestaAdmin && (
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                                    {empresa.nombre}:{' '}
                                  </span>
                                  {rev.respuestaAdmin}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        );
      })()}

      {/* Online Store Cart Drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/70 backdrop-blur-sm">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#0B1525] h-full flex flex-col border-l border-slate-200 dark:border-[#0D1E35]">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#0D1E35] flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Carrito tienda online
              </h3>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {cart.length === 0 ? (
                <p className="text-sm text-slate-500 text-center py-12">
                  Tu carrito está vacío.
                </p>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.product.id}
                    className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-[#0D1E35]"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {item.product.nombre}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-slate-500">
                        {formatCOP(item.product.precio * item.qty)}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => changeQty(item.product.id, -1)}
                        className="w-9 h-9 rounded-lg border border-slate-200 dark:border-[#0D1E35] flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-6 text-center text-sm font-mono">{item.qty}</span>
                      <button
                        type="button"
                        onClick={() => changeQty(item.product.id, 1)}
                        className="w-9 h-9 rounded-lg border border-slate-200 dark:border-[#0D1E35] flex items-center justify-center"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <form
                onSubmit={handleCheckout}
                className="p-4 border-t border-slate-200 dark:border-[#0D1E35] space-y-2.5 max-h-[64vh] overflow-y-auto pb-safe"
              >
                {/* Omnichannel delivery toggle */}
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Forma de entrega
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDeliveryType('Envío a domicilio')}
                      className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        deliveryType === 'Envío a domicilio'
                          ? 'border-[#00C8FF] bg-[#00C8FF]/10 text-sky-700 dark:text-[#00C8FF]'
                          : 'border-slate-200 dark:border-[#0D1E35] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5 shrink-0" />
                      Envío nacional / Domicilio
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryType('Recoger en tienda física')}
                      className={`min-h-[40px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        deliveryType === 'Recoger en tienda física'
                          ? 'border-[#00E87C] bg-emerald-500/10 text-emerald-700 dark:text-[#00E87C]'
                          : 'border-slate-200 dark:border-[#0D1E35] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <Store className="w-3.5 h-3.5 shrink-0" />
                      Recoger en tienda
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nombre completo"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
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
                    placeholder="Número de celular / WhatsApp"
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
                  />
                </div>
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
                  placeholder="Correo electrónico (opcional)"
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
                />

                {deliveryType === 'Envío a domicilio' ? (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-xs sm:text-sm text-slate-900 dark:text-white"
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
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-xs sm:text-sm text-slate-900 dark:text-white"
                      >
                        {deptCities.map((c) => (
                          <option key={`${c.departamento}-${c.ciudad}`} value={c.ciudad}>
                            {c.ciudad}
                          </option>
                        ))}
                        <option value="__otra__">Otro municipio de {deliveryDepartment}</option>
                      </select>
                    </div>
                    {deliveryCity === '__otra__' && (
                      <input
                        type="text"
                        required
                        value={customCity}
                        onChange={(e) => setCustomCity(e.target.value)}
                        placeholder={`Escribe el municipio de ${deliveryDepartment}`}
                        className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
                      />
                    )}
                    <input
                      type="text"
                      required
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Dirección de entrega, barrio y referencias"
                      className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
                    />
                    <div className="rounded-lg border border-sky-500/25 bg-sky-500/10 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-700 dark:text-slate-200">
                        {shippingQuote.etiqueta}
                      </span>
                      <span className="font-mono font-bold text-sky-700 dark:text-[#00C8FF] shrink-0">
                        {shippingQuote.alCobro
                          ? 'Al cobro'
                          : shippingQuote.costoEnvio === 0
                          ? 'Gratis'
                          : formatCOP(shippingQuote.costoEnvio)}
                      </span>
                    </div>
                    {(shippingCfg.envioGratisDesde || 0) > 0 &&
                      shippingQuote.envioGratisDisponibleEnZona &&
                      !(effectiveDiscount > 0 && !shippingCfg.acumularCuponYEnvioGratis) && (
                        <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/5 px-3 py-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-medium text-emerald-700 dark:text-[#00E87C]">
                              {cartTotal >= (shippingCfg.envioGratisDesde || 0)
                                ? `Envío gratis desbloqueado en ${shippingQuote.ciudadNormalizada}`
                                : `Te faltan ${formatCOP((shippingCfg.envioGratisDesde || 0) - cartTotal)} para envío gratis en ${shippingQuote.ciudadNormalizada}`}
                            </span>
                            <span className="font-mono tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                              {Math.min(
                                100,
                                Math.round((cartTotal / (shippingCfg.envioGratisDesde || 1)) * 100)
                              )}
                              %
                            </span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-[#0D1E35] overflow-hidden">
                            <div
                              className="h-full bg-emerald-500 dark:bg-[#00E87C] transition-all duration-300"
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
                  </div>
                ) : (
                  <p className="text-xs text-emerald-600 dark:text-[#00E87C] px-1">
                    Retiro sin costo ($0 envío) en tienda física: {[empresa.direccion, empresa.ciudad].filter(Boolean).join(' · ') || 'Sede principal'}.
                  </p>
                )}

                {/* First-purchase web coupon */}
                {shippingCfg.cuponActivo && couponPct > 0 && (
                  <div className="rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/70 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                        <Tag className="w-3.5 h-3.5 text-sky-600 dark:text-[#00C8FF]" />
                        Cupón {shippingCfg.cuponSoloPrimeraCompra !== false ? 'primera compra web' : 'de descuento'}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                        {shippingCfg.cuponCodigo || 'BIENVENIDO10'} · {couponPct}%{couponMin > 0 ? ` (min ${formatCOP(couponMin)})` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        placeholder={`Código (ej. ${shippingCfg.cuponCodigo || 'BIENVENIDO10'})`}
                        disabled={Boolean(appliedCouponCode)}
                        className="flex-1 h-9 px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] font-mono text-xs uppercase text-slate-900 dark:text-white disabled:opacity-70"
                      />
                      {appliedCouponCode ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedCouponCode(null);
                            setCouponFeedback(null);
                            setBenefitChoice('auto');
                          }}
                          className="h-9 px-3 rounded-lg border border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold shrink-0"
                        >
                          Quitar
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={couponChecking}
                          onClick={handleApplyCoupon}
                          className="h-9 px-3.5 rounded-lg bg-slate-900 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs font-bold shrink-0 disabled:opacity-60"
                        >
                          {couponChecking ? 'Validando…' : 'Aplicar'}
                        </button>
                      )}
                    </div>
                    {couponFeedback && (
                      <p
                        className={`text-[11px] font-medium ${
                          couponFeedback.tone === 'success'
                            ? 'text-emerald-600 dark:text-[#00E87C]'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {couponFeedback.text}
                      </p>
                    )}
                    {appliedCouponCode && !couponValidByAmount && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-300">
                        Te faltan {formatCOP(Math.max(0, couponMin - cartTotal))} en productos para activar este cupón.
                      </p>
                    )}
                    {conflictBothEligible && (
                      <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2 space-y-1.5">
                        <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                          Solo aplica un beneficio por pedido (no acumulables). Elige el que prefieras:
                        </p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setBenefitChoice('coupon')}
                            className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                              resolvedBenefit === 'coupon'
                                ? 'border-sky-600 bg-sky-600 text-white dark:border-[#00C8FF] dark:bg-[#00C8FF] dark:text-[#050A14]'
                                : 'border-slate-300 dark:border-[#0D1E35] bg-white/80 dark:bg-[#0B1525] text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            Cupón -{formatCOP(couponSavings)}
                          </button>
                          <button
                            type="button"
                            onClick={() => setBenefitChoice('free_shipping')}
                            className={`min-h-[34px] px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                              resolvedBenefit === 'free_shipping'
                                ? 'border-emerald-600 bg-emerald-600 text-white dark:border-[#00E87C] dark:bg-[#00E87C] dark:text-[#050A14]'
                                : 'border-slate-300 dark:border-[#0D1E35] bg-white/80 dark:bg-[#0B1525] text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            Envío gratis (-{formatCOP(shippingSavings)})
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                    Forma de pago
                  </label>
                  <select
                    value={effectivePaymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
                  >
                    {availablePaymentOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {effectivePaymentMethod === 'Nequi' &&
                    (empresa.nequiNumero || empresa.llaveBreB) && (
                      <div className="mt-1.5 rounded-lg border border-sky-500/25 bg-sky-500/10 p-2.5 text-[11px] text-slate-700 dark:text-slate-200 space-y-1.5">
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
                              className="px-2 py-1 rounded-md bg-white/80 dark:bg-[#0B1525] border border-sky-500/30 text-[10px] font-semibold shrink-0"
                            >
                              Copiar
                            </button>
                          </div>
                        )}
                        {empresa.llaveBreB && (
                          <div className="flex items-center justify-between gap-2">
                            <span>
                              <strong>Llave Nequi / Bre-B:</strong> {empresa.llaveBreB}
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
                              className="px-2 py-1 rounded-md bg-white/80 dark:bg-[#0B1525] border border-sky-500/30 text-[10px] font-semibold shrink-0"
                            >
                              Copiar
                            </button>
                          </div>
                        )}
                        <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-300 font-medium">
                          Pago manual: confirmar solo reserva tu pedido como Pendiente (no descuenta dinero automático de tu Nequi). Transfiere al número o llave y envía el comprobante por WhatsApp.
                        </p>
                      </div>
                    )}
                  {effectivePaymentMethod === 'Nequi' &&
                    !empresa.nequiNumero &&
                    !empresa.llaveBreB && (
                      <div className="mt-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] text-amber-700 dark:text-amber-300">
                        Pago manual: al confirmar se reserva tu pedido como Pendiente. Escríbenos por WhatsApp para recibir el número Nequi y enviar tu comprobante.
                      </div>
                    )}
                  {effectivePaymentMethod === 'Transferencia' && (
                    <div className="mt-1.5 rounded-lg border border-sky-500/25 bg-sky-500/10 p-2.5 text-[11px] text-slate-700 dark:text-slate-200 space-y-1.5">
                      {empresa.bancoInfo && (
                        <div className="flex items-center justify-between gap-2">
                          <span>
                            <strong>Bancolombia / Cuenta:</strong> {empresa.bancoInfo}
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
                            className="px-2 py-1 rounded-md bg-white/80 dark:bg-[#0B1525] border border-sky-500/30 text-[10px] font-semibold shrink-0"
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
                            className="px-2 py-1 rounded-md bg-white/80 dark:bg-[#0B1525] border border-sky-500/30 text-[10px] font-semibold shrink-0"
                          >
                            Copiar
                          </button>
                        </div>
                      )}
                      <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-300 font-medium">
                        Pago manual: al confirmar tu orden queda Pendiente; transfiere y envía el recibo por WhatsApp para validar el pago.
                      </p>
                    </div>
                  )}
                  {(effectivePaymentMethod === 'Bold' ||
                    effectivePaymentMethod === 'MercadoPago' ||
                    effectivePaymentMethod === 'Wompi' ||
                    effectivePaymentMethod === 'Tarjeta') && (
                    <div className="mt-1.5 space-y-1">
                      {hasWompiCheckout && effectivePaymentMethod === 'Wompi' ? (
                        <p className="text-[11px] text-emerald-600 dark:text-[#00E87C] px-1">
                          Pago en línea seguro habilitado con Wompi.
                        </p>
                      ) : safePayLink ? (
                        <p className="text-[11px] text-sky-600 dark:text-[#00C8FF] px-1">
                          Al confirmar verás tu comprobante con el botón directo para pagar en línea.
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="pt-1 space-y-1 border-t border-slate-200/70 dark:border-[#0D1E35]">
                  <div className="flex justify-between items-baseline text-xs text-slate-500 dark:text-slate-400">
                    <span>Subtotal productos</span>
                    <span className="font-mono tabular-nums">{formatCOP(cartTotal)}</span>
                  </div>
                  {effectiveDiscount > 0 && effectiveCouponCode && (
                    <div className="flex justify-between items-baseline text-xs text-emerald-600 dark:text-[#00E87C] font-medium">
                      <span>Cupón {effectiveCouponCode} ({couponPct}%)</span>
                      <span className="font-mono tabular-nums">-{formatCOP(effectiveDiscount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-baseline text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      {deliveryType === 'Recoger en tienda física'
                        ? 'Recogida en tienda'
                        : shippingQuote.zona === 'local'
                        ? `Domicilio (${shippingQuote.ciudadNormalizada})`
                        : `Envío (${shippingQuote.ciudadNormalizada})`}
                    </span>
                    <span className="font-mono tabular-nums">
                      {shippingQuote.alCobro
                        ? 'Al cobro'
                        : shippingQuote.costoEnvio === 0
                        ? '$0'
                        : formatCOP(shippingQuote.costoEnvio)}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline pt-0.5">
                    <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      Total a pagar
                    </span>
                    <span className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatCOP(orderTotal)}
                    </span>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[46px] rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-bold"
                >
                  {submitting ? 'Confirmando pedido…' : 'Confirmar pedido'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Customer Support Modal */}
      {supportOpen && onSendCustomerSupport && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#0B1525] border border-slate-200 dark:border-[#0D1E35] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#0D1E35] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Headphones className="w-4 h-4 text-[#00C8FF]" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Atención al Cliente · {empresa.nombre}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSupportSubmit} className="p-5 space-y-3 pb-safe">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Envíanos dudas sobre tallas, envíos, garantías o pedidos. También puedes escribirnos directo por WhatsApp.
              </p>
              <input
                required
                type="text"
                value={supName}
                onChange={(e) => setSupName(e.target.value)}
                placeholder="Tu nombre completo"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
              />
              <input
                required
                type="text"
                value={supContact}
                onChange={(e) => setSupContact(e.target.value)}
                placeholder="Tu WhatsApp o correo electrónico"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
              />
              <input
                type="text"
                value={supSubject}
                onChange={(e) => setSupSubject(e.target.value)}
                placeholder="Asunto (ej. Consulta de envío o producto)"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
              />
              <textarea
                required
                rows={3}
                value={supMsg}
                onChange={(e) => setSupMsg(e.target.value)}
                placeholder="Escribe tu mensaje aquí…"
                className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50 dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white resize-none"
              />
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                {generalWaUrl && (
                  <a
                    href={generalWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="min-h-[46px] px-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-[#00E87C] text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Ir a WhatsApp
                  </a>
                )}
                <button
                  type="submit"
                  disabled={sendingSupport}
                  className="flex-1 min-h-[46px] rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-bold flex items-center justify-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  {sendingSupport ? 'Enviando…' : 'Enviar consulta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Storefront AI Sales Assistant */}
      <AiAgentWidget
        mode="storefront"
        empresaNombre={empresa.nombre}
        storefrontContext={storefrontAiContext}
        products={activeCatalogProducts}
        onAddToCart={addToCart}
        onNotify={onNotify}
        hasFloatingWhatsapp={Boolean(generalWaUrl)}
        hidden={cartOpen || supportOpen || Boolean(detailProduct)}
      />

      {/* Floating WhatsApp Button for Storefront Visitors */}
      {generalWaUrl && (
        <a
          href={generalWaUrl}
          target="_blank"
          rel="noopener noreferrer"
          title="Chatear por WhatsApp"
          aria-label="Chatear por WhatsApp con la tienda"
          className="fixed right-3.5 bottom-20 lg:bottom-5 z-30 w-9 h-9 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/30 flex items-center justify-center active:scale-95 transition-transform"
        >
          <MessageCircle className="w-4 h-4" />
        </a>
      )}
    </div>
  );
};
