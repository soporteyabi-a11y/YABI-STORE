import React, {useMemo, useState} from 'react';
import {
  Banknote,
  ChevronUp,
  CreditCard,
  Delete,
  Minus,
  Moon,
  Plus,
  QrCode,
  Search,
  ShoppingBag,
  Smartphone,
  Sun,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type {CartItem, Customer, PaymentMethod, Product} from '../types/yabi';
import {formatCOP} from '../utils/format';
import {CameraBarcodeScanner} from './CameraBarcodeScanner';
import {CategoryDropdown, type CategoryOption} from './CategoryDropdown';
import {ProductImage} from './ProductImage';

interface PosViewProps {
  products: Product[];
  customers: Customer[];
  ivaRate?: number;
  storeTheme?: 'azul' | 'gris';
  onToggleStoreTheme?: () => void;
  onCompleteSale: (payload: {
    items: CartItem[];
    customer: Customer | null;
    discount: number;
    paymentMethod: PaymentMethod;
    cashReceived: number;
  }) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const PAYMENT_METHODS: {
  id: PaymentMethod;
  label: string;
  icon: React.ComponentType<{className?: string}>;
}[] = [
  {id: 'Efectivo', label: 'Efectivo', icon: Banknote},
  {id: 'Nequi', label: 'Nequi', icon: Smartphone},
  {id: 'Tarjeta', label: 'Tarjeta', icon: CreditCard},
  {id: 'Transferencia', label: 'Transfer.', icon: QrCode},
];

export const PosView: React.FC<PosViewProps> = ({
  products,
  customers,
  ivaRate = 0,
  storeTheme,
  onToggleStoreTheme,
  onCompleteSale,
  onNotify,
}) => {
  const [localTheme, setLocalTheme] = useState<'azul' | 'gris'>('azul');
  const activeTheme = storeTheme ?? localTheme;
  const isAzul = activeTheme === 'azul';

  const handleSelectTheme = (target: 'azul' | 'gris') => {
    if (activeTheme === target) return;
    if (onToggleStoreTheme) {
      onToggleStoreTheme();
    } else {
      setLocalTheme(target);
    }
  };

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('Todas');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Efectivo');
  const [discountInput, setDiscountInput] = useState('');
  const [cashInput, setCashInput] = useState('');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [skuModalOpen, setSkuModalOpen] = useState(false);
  const [skuCode, setSkuCode] = useState('');
  const [processing, setProcessing] = useState(false);

  const categoryOptions = useMemo<CategoryOption[]>(() => {
    const active = products.filter((p) => p.estado === 'Activo');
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

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (p.estado !== 'Activo') return false;
      const catName = (p.cat || 'General').trim() || 'General';
      if (category !== 'Todas' && catName !== category) return false;
      if (!q) return true;
      return (
        p.nombre.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        catName.toLowerCase().includes(q)
      );
    });
  }, [products, category, search]);

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.precio * item.qty, 0),
    [cart]
  );
  const discount = Math.min(subtotal, Math.max(0, Number(discountInput) || 0));
  const total = Math.max(0, subtotal - discount);
  const baseGravable = ivaRate > 0 ? Math.round(total / (1 + ivaRate / 100)) : total;
  const ivaValor = ivaRate > 0 ? Math.max(0, total - baseGravable) : 0;
  const cashReceived = Number(cashInput) || 0;
  const change = paymentMethod === 'Efectivo' && cashReceived > total ? cashReceived - total : 0;
  const totalUnits = cart.reduce((sum, i) => sum + i.qty, 0);

  const addToCart = (product: Product) => {
    if (product.stock <= 0) {
      onNotify(`${product.nombre} no tiene stock disponible`, 'error');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.qty >= product.stock) {
          onNotify(`Stock máximo alcanzado para ${product.nombre}`, 'info');
          return prev;
        }
        return prev.map((i) => (i.product.id === product.id ? {...i, qty: i.qty + 1} : i));
      }
      return [...prev, {product, qty: 1}];
    });
  };

  const changeQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product.id !== productId) return item;
          const next = item.qty + delta;
          if (next > item.product.stock) {
            onNotify(`Solo hay ${item.product.stock} unidades disponibles`, 'info');
            return item;
          }
          return {...item, qty: next};
        })
        .filter((item) => item.qty > 0)
    );
  };

  const handleQuickSkuAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const code = skuCode.trim().toLowerCase();
    if (!code) return;
    const match = products.find(
      (p) =>
        p.sku.toLowerCase() === code ||
        p.id.toLowerCase() === code ||
        p.nombre.toLowerCase().includes(code)
    );
    if (!match) {
      onNotify(`No se encontró ningún producto con código "${skuCode}"`, 'error');
      return;
    }
    addToCart(match);
    setSkuCode('');
    setSkuModalOpen(false);
    onNotify(`Agregado: ${match.nombre}`, 'success');
  };

  const appendCashDigit = (val: string) => {
    setCashInput((prev) => {
      const next = (prev === '0' ? '' : prev) + val;
      return next.slice(0, 9);
    });
  };

  const backspaceCash = () => {
    setCashInput((prev) => prev.slice(0, -1));
  };

  const handleCheckout = async () => {
    if (cart.length === 0) {
      onNotify('Agrega al menos un producto al ticket', 'info');
      return;
    }
    if (paymentMethod === 'Efectivo' && cashReceived > 0 && cashReceived < total) {
      onNotify('El efectivo recibido es menor al total a cobrar', 'error');
      return;
    }
    setProcessing(true);
    try {
      const customer = customers.find((c) => c.id === selectedCustomerId) || null;
      await onCompleteSale({
        items: cart,
        customer,
        discount,
        paymentMethod,
        cashReceived: paymentMethod === 'Efectivo' ? cashReceived || total : total,
      });
      setCart([]);
      setDiscountInput('');
      setCashInput('');
      setMobileSheetOpen(false);
    } finally {
      setProcessing(false);
    }
  };

  const renderTicketContent = () => (
    <div className="flex flex-col flex-1 min-h-0 overflow-y-auto lg:overflow-hidden bg-[#FBF8F3]">
      {/* Customer selector */}
      <div className="shrink-0 px-3.5 py-2.5 border-b border-[#DFD4C3] flex items-center gap-2 bg-[#F7F3EC]">
        <UserCheck className="w-4 h-4 text-[#5A738E] shrink-0" />
        <select
          value={selectedCustomerId}
          onChange={(e) => setSelectedCustomerId(e.target.value)}
          aria-label="Seleccionar cliente"
          className="flex-1 bg-transparent text-sm font-medium text-[#233345] focus:outline-none truncate"
        >
          <option value="" className="bg-[#FBF8F3] text-[#233345]">
            Mostrador / Cliente General
          </option>
          {customers.map((c) => (
            <option key={c.id} value={c.id} className="bg-[#FBF8F3] text-[#233345]">
              {c.nombre}
            </option>
          ))}
        </select>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={() => setCart([])}
            className="text-xs font-medium text-[#556577] hover:text-[#BA1A1A] px-2 py-1 rounded-md transition-colors whitespace-nowrap"
          >
            Vaciar
          </button>
        )}
      </div>

      {/* Cart Items */}
      <div className="flex-1 overflow-y-auto px-3.5 py-1.5 space-y-1 min-h-[96px] max-h-[240px] lg:min-h-[60px] lg:max-h-[220px] bg-[#FBF8F3]">
        {cart.length === 0 ? (
          <div className="h-full min-h-[96px] lg:min-h-[72px] flex flex-col items-center justify-center text-center px-3">
            <div className="w-10 h-10 rounded-xl bg-[#E7EEF6] border border-[#DFD4C3] flex items-center justify-center mb-2">
              <ShoppingBag className="w-5 h-5 text-[#5A738E]" />
            </div>
            <p className="text-xs font-semibold text-[#233345]">Ticket vacío</p>
            <p className="text-[11px] text-[#556577] mt-0.5">
              Toca un producto o busca por SKU para iniciar la venta
            </p>
          </div>
        ) : (
          cart.map((item) => (
            <div
              key={item.product.id}
              className="flex items-center justify-between gap-2 py-2 border-b border-[#DFD4C3]/75 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-semibold text-[#233345] truncate">
                  {item.product.nombre}
                </p>
                <p className="text-[11px] text-[#556577] font-mono tabular-nums">
                  {formatCOP(item.product.precio)} c/u · {item.product.sku}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => changeQty(item.product.id, -1)}
                  className="min-h-[32px] min-w-[32px] rounded-lg border border-[#DFD4C3] bg-[#F3ECE1] flex items-center justify-center text-[#233345] hover:border-[#8AA1B8] hover:bg-[#E7EEF6] transition-colors"
                  aria-label="Disminuir cantidad"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-6 text-center text-xs sm:text-sm font-semibold font-mono tabular-nums text-[#233345]">
                  {item.qty}
                </span>
                <button
                  type="button"
                  onClick={() => changeQty(item.product.id, 1)}
                  className="min-h-[32px] min-w-[32px] rounded-lg border border-[#DFD4C3] bg-[#F3ECE1] flex items-center justify-center text-[#233345] hover:border-[#8AA1B8] hover:bg-[#E7EEF6] transition-colors"
                  aria-label="Aumentar cantidad"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => changeQty(item.product.id, -item.qty)}
                  className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-[#556577] hover:text-[#BA1A1A] ml-0.5 transition-colors"
                  aria-label="Quitar producto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Payment & Totals */}
      <div className="shrink-0 p-2.5 sm:p-3 border-t border-[#DFD4C3] bg-[#F3ECE1] space-y-2">
        {/* Payment Method Segmented Control */}
        <div className="grid grid-cols-4 gap-1.5">
          {PAYMENT_METHODS.map((pm) => {
            const Icon = pm.icon;
            const active = paymentMethod === pm.id;
            return (
              <button
                key={pm.id}
                type="button"
                onClick={() => setPaymentMethod(pm.id)}
                className={`min-h-[40px] px-1.5 py-1 rounded-xl text-xs font-semibold flex flex-col items-center justify-center gap-0.5 border transition-colors ${
                  active
                    ? 'bg-[#233345] border-[#233345] text-[#FBF8F3] shadow-sm'
                    : 'bg-[#FBF8F3] border-[#DFD4C3] text-[#233345] hover:border-[#8AA1B8]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span className="truncate">{pm.label}</span>
              </button>
            );
          })}
        </div>

        {/* Discount & Cash Quick Controls */}
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] font-medium text-[#556577] mb-0.5">
              Descuento (COP)
            </label>
            <input
              type="number"
              min={0}
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              placeholder="0"
              className="w-full h-9 px-2.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm font-mono tabular-nums text-[#233345] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
            />
          </div>
          {paymentMethod === 'Efectivo' ? (
            <div>
              <label
                htmlFor="pos-cash-received-input"
                className="block text-[11px] font-semibold text-[#233345] mb-0.5"
              >
                Con cuánto paga (COP)
              </label>
              <div className="relative">
                <input
                  id="pos-cash-received-input"
                  type="number"
                  min={0}
                  value={cashInput}
                  onChange={(e) => setCashInput(e.target.value)}
                  placeholder={total > 0 ? String(total) : 'Ej. 20000'}
                  className="w-full h-9 pl-2.5 pr-7 rounded-xl border border-[#8AA1B8] bg-[#FBF8F3] text-sm font-mono font-semibold tabular-nums text-[#233345] focus:outline-none focus:border-[#5A738E] focus:ring-2 focus:ring-[#E7EEF6]"
                />
                {cashInput !== '' && (
                  <button
                    type="button"
                    onClick={() => setCashInput('')}
                    aria-label="Limpiar efectivo recibido"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md flex items-center justify-center text-[#556577] hover:text-[#233345] hover:bg-[#F3ECE1]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col justify-end">
              <span className="text-[11px] font-medium text-[#556577] mb-0.5">
                Confirmación digital
              </span>
              <div className="h-9 px-2.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] flex items-center text-xs font-medium text-[#233345]">
                Cobro exacto {paymentMethod}
              </div>
            </div>
          )}
        </div>

        {/* Tactile Numpad & Denominations for Cash */}
        {paymentMethod === 'Efectivo' && (
          <div className="space-y-1.5">
            <div className="grid grid-cols-5 gap-1.5">
              {[10000, 20000, 50000, 100000].map((bill) => (
                <button
                  key={bill}
                  type="button"
                  onClick={() => setCashInput(String(bill))}
                  className="min-h-[32px] rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-[11px] sm:text-xs font-mono font-semibold tabular-nums text-[#233345] hover:border-[#8AA1B8] hover:bg-[#E7EEF6]/60 transition-colors"
                >
                  ${bill / 1000}k
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCashInput(String(total))}
                className="min-h-[32px] rounded-lg border border-[#8AA1B8]/60 bg-[#E7EEF6] text-[11px] sm:text-xs font-semibold text-[#233345] hover:bg-[#D5E2F0] transition-colors"
              >
                Exacto
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '00'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => appendCashDigit(key)}
                  className="min-h-[32px] rounded-lg bg-[#FBF8F3] border border-[#DFD4C3] text-sm font-mono font-semibold text-[#233345] hover:border-[#8AA1B8] hover:bg-[#E7EEF6]/45 active:scale-[0.97] transition-all"
                >
                  {key}
                </button>
              ))}
              <button
                type="button"
                onClick={backspaceCash}
                aria-label="Borrar dígito"
                className="min-h-[32px] rounded-lg bg-[#FBF8F3] border border-[#DFD4C3] flex items-center justify-center text-[#556577] hover:text-[#233345] hover:border-[#8AA1B8] active:scale-[0.97] transition-all"
              >
                <Delete className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Totals Summary */}
        <div className="space-y-1.5 pt-0.5 text-sm">
          <div className="flex justify-between text-[#556577] text-xs">
            <span>Subtotal ({totalUnits} ítems)</span>
            <span className="font-mono tabular-nums text-[#233345]">{formatCOP(subtotal)}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-[#2E6F56] text-xs font-semibold">
              <span>Descuento</span>
              <span className="font-mono tabular-nums">-{formatCOP(discount)}</span>
            </div>
          )}
          {total > 0 &&
            (ivaRate > 0 ? (
              <div className="flex justify-between text-[#556577] text-xs">
                <span>IVA incluido ({ivaRate}%)</span>
                <span className="font-mono tabular-nums">
                  Base {formatCOP(baseGravable)} · IVA {formatCOP(ivaValor)}
                </span>
              </div>
            ) : (
              <div className="flex justify-between text-[#556577] text-xs">
                <span>Régimen fiscal</span>
                <span className="font-semibold text-[#2E6F56]">
                  No responsable de IVA (0%)
                </span>
              </div>
            ))}
          <div className="flex justify-between items-baseline pt-1 border-t border-[#DFD4C3]">
            <span className="text-sm font-semibold text-[#233345]">Total a cobrar</span>
            <span className="text-xl font-bold font-mono tabular-nums text-[#233345]">
              {formatCOP(total)}
            </span>
          </div>

          {paymentMethod === 'Efectivo' && (
            <div
              data-testid="pos-cash-change-box"
              className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 transition-colors ${
                total > 0 && cashReceived > 0 && cashReceived < total
                  ? 'bg-[#BA1A1A]/8 border-[#BA1A1A]/25 text-[#BA1A1A]'
                  : total > 0 && change > 0
                  ? 'bg-[#2E6F56]/12 border-[#2E6F56]/30 text-[#2E6F56]'
                  : 'bg-[#FBF8F3] border-[#DFD4C3] text-[#556577]'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-bold leading-tight">
                  {total > 0 && cashReceived > 0 && cashReceived < total
                    ? 'Falta por pagar'
                    : 'Valor a devolver (Cambio)'}
                </p>
                <p className="text-[11px] opacity-85 truncate">
                  {total === 0
                    ? 'Agrega productos e ingresa el billete'
                    : cashReceived === 0
                    ? 'Ingresa con cuánto paga el cliente'
                    : cashReceived < total
                    ? `Paga con ${formatCOP(cashReceived)}`
                    : cashReceived === total
                    ? `Pago exacto (${formatCOP(cashReceived)})`
                    : `Paga con ${formatCOP(cashReceived)}`}
                </p>
              </div>
              <span
                data-testid="pos-cash-change-amount"
                className="text-base sm:text-lg font-extrabold font-mono tabular-nums shrink-0"
              >
                {total > 0 && cashReceived > 0 && cashReceived < total
                  ? formatCOP(total - cashReceived)
                  : formatCOP(change)}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          disabled={cart.length === 0 || processing}
          onClick={handleCheckout}
          className="w-full min-h-[44px] rounded-xl bg-[#233345] hover:bg-[#5A738E] disabled:bg-[#E8DEC9] disabled:text-[#556577] text-[#FBF8F3] font-semibold text-sm shadow-sm transition-colors active:scale-[0.99]"
        >
          {processing ? 'Registrando venta…' : `Cobrar ${formatCOP(total)}`}
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Compact YA'BI POS Commercial Header Strip */}
      <div
        className={`rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 border transition-colors duration-200 ${
          isAzul
            ? 'bg-gradient-to-r from-[#E7EEF6] via-[#F7F3EC] to-[#F3ECE1] border-[#8AA1B8]/40 text-[#233345]'
            : 'bg-gradient-to-r from-[#F3ECE1] to-[#E8DEC9]/75 border-[#DFD4C3] text-[#233345]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/aistudio/image_090fd411.png"
            alt="YA'BI Store"
            className="h-10 sm:h-11 w-auto rounded-xl bg-[#FBF8F3] px-2.5 py-1 object-contain shrink-0 border border-[#DFD4C3] shadow-xs"
          />
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold tracking-tight truncate text-[#233345]">
              Punto de Venta YA’BI STORE
            </h2>
            <p className="text-[11px] font-medium truncate text-[#5A738E]">
              Compra Fácil, Vive Mejor · Caja rápida y facturación
            </p>
          </div>
        </div>

        {/* Dual Theme Switcher (Crema Azul / Beige) */}
        <div
          role="group"
          aria-label="Selector de tema visual del POS"
          className="inline-flex items-center p-0.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3]"
        >
          <button
            type="button"
            onClick={() => handleSelectTheme('azul')}
            aria-pressed={isAzul}
            title="Tema 1: Crema Azul"
            className={`min-h-[34px] px-2.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
              isAzul
                ? 'bg-[#233345] text-[#FBF8F3] shadow-xs'
                : 'text-[#556577] hover:text-[#233345]'
            }`}
          >
            <Moon className={`w-3.5 h-3.5 shrink-0 ${isAzul ? 'text-[#E7EEF6]' : 'text-[#5A738E]'}`} />
            <span>Crema Azul</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTheme('gris')}
            aria-pressed={!isAzul}
            title="Tema 2: Beige Cálido"
            className={`min-h-[34px] px-2.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
              !isAzul
                ? 'bg-[#233345] text-[#FBF8F3] shadow-xs'
                : 'text-[#556577] hover:text-[#233345]'
            }`}
          >
            <Sun className={`w-3.5 h-3.5 shrink-0 ${!isAzul ? 'text-[#E8DEC9]' : 'text-[#5A738E]'}`} />
            <span>Beige</span>
          </button>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-12 lg:gap-6 items-start">
        {/* Left Column: Product Grid & Quick Search */}
        <div className="lg:col-span-7 space-y-4 pb-36 lg:pb-6">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#556577] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar producto o SKU…"
                className={`w-full h-11 pl-10 pr-4 rounded-xl border bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6] shadow-xs ${
                  isAzul ? 'border-[#8AA1B8]/50' : 'border-[#DFD4C3]'
                }`}
              />
            </div>
            <CategoryDropdown
              value={category}
              options={categoryOptions}
              onChange={setCategory}
              align="right"
              storeTheme={activeTheme}
              className="flex-1 sm:flex-initial"
            />
            <button
              type="button"
              onClick={() => setSkuModalOpen(true)}
              className={`min-h-[42px] px-3.5 rounded-xl border bg-[#FBF8F3] text-sm font-medium text-[#233345] hover:border-[#8AA1B8] flex items-center gap-2 shrink-0 whitespace-nowrap transition-colors shadow-xs ${
                isAzul
                  ? 'border-[#8AA1B8]/50 hover:bg-[#E7EEF6]'
                  : 'border-[#DFD4C3] hover:bg-[#F3ECE1]'
              }`}
            >
              <QrCode className="w-4 h-4 text-[#5A738E]" />
              <span className="hidden sm:inline">Código / SKU</span>
            </button>
          </div>

          {/* Product Grid */}
          {filteredProducts.length === 0 ? (
            <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-10 text-center">
              <p className="text-sm font-semibold text-[#233345]">
                No hay productos que coincidan con tu búsqueda
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory('Todas');
                }}
                className="mt-3 px-4 py-2 rounded-xl text-xs font-semibold bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] transition-colors"
              >
                Limpiar filtros
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
              {filteredProducts.map((product) => {
                const inCart = cart.find((i) => i.product.id === product.id)?.qty || 0;
                const lowStock = product.stock <= product.minStock;
                return (
                  <button
                    key={product.id}
                    type="button"
                    onClick={() => addToCart(product)}
                    disabled={product.stock <= 0}
                    className="yabi-store-card group text-left border border-[#DFD4C3] rounded-2xl overflow-hidden hover:-translate-y-0.5 hover:border-[#8AA1B8] active:scale-[0.99] disabled:opacity-55 flex flex-col touch-manipulation transition-all"
                  >
                    <div
                      className={`relative aspect-[4/3] w-full overflow-hidden border-b border-[#DFD4C3] ${
                        isAzul ? 'bg-[#E7EEF6]/60' : 'bg-[#F3ECE1]'
                      }`}
                    >
                      <ProductImage
                        src={product.img}
                        alt={product.nombre}
                        category={product.cat}
                        fit="contain"
                        tone="studio"
                        className="w-full h-full"
                        imgClassName="group-hover:scale-[1.05] transition-transform duration-200"
                      />
                      {inCart > 0 && (
                        <span className="absolute top-2 right-2 min-w-[26px] h-[26px] px-1.5 rounded-lg bg-[#233345] text-[#FBF8F3] text-xs font-mono font-bold flex items-center justify-center shadow-xs">
                          {inCart}
                        </span>
                      )}
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2 bg-[#F7F3EC]">
                      <div>
                        <p className="text-[11px] text-[#556577] font-mono truncate">
                          {product.sku} · {product.cat}
                        </p>
                        <h3 className="text-sm font-semibold text-[#233345] line-clamp-2 mt-0.5 leading-snug">
                          {product.nombre}
                        </h3>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 pt-1">
                        <span className="text-sm font-bold font-mono tabular-nums text-[#233345]">
                          {formatCOP(product.precio)}
                        </span>
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            product.stock <= 0
                              ? 'text-[#BA1A1A] font-semibold'
                              : lowStock
                              ? 'text-[#9A6B26] font-semibold'
                              : 'text-[#2E6F56] font-medium'
                          }`}
                        >
                          {product.stock <= 0 ? 'Agotado' : `${product.stock} disp.`}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Desktop Sticky Ticket */}
        <div className="hidden lg:flex lg:flex-col lg:col-span-5 sticky top-[68px] max-h-[calc(100dvh-84px)] bg-[#FBF8F3] border border-[#DFD4C3] rounded-2xl overflow-hidden shadow-xs">
          <div
            className={`shrink-0 px-4 py-3 flex items-center justify-between border-b border-[#DFD4C3] ${
              isAzul ? 'bg-[#E7EEF6]' : 'bg-[#F3ECE1]'
            } text-[#233345]`}
          >
            <h2 className="text-sm font-display font-bold text-[#233345]">Ticket de venta</h2>
            <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded-md bg-[#FBF8F3] border border-[#DFD4C3] text-[#556577]">
              {totalUnits} {totalUnits === 1 ? 'unidad' : 'unidades'}
            </span>
          </div>
          {renderTicketContent()}
        </div>
      </div>

      {/* Mobile Floating Ticket Bar above Bottom Nav */}
      <div className="lg:hidden fixed left-3 right-3 bottom-[72px] z-30 pb-safe">
        <button
          type="button"
          onClick={() => setMobileSheetOpen(true)}
          className="w-full min-h-[52px] px-4 rounded-2xl shadow-lg bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] flex items-center justify-between gap-3 active:scale-[0.99] transition-all"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingBag className="w-5 h-5 shrink-0 text-[#E7EEF6]" />
            <span className="text-sm font-semibold truncate">
              {totalUnits === 0
                ? 'Ticket vacío'
                : `Ver Ticket · ${totalUnits} ${totalUnits === 1 ? 'ítem' : 'ítems'}`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-sm font-bold font-mono tabular-nums text-[#FBF8F3]">
              {formatCOP(total)}
            </span>
            <ChevronUp className="w-4 h-4 opacity-80" />
          </div>
        </button>
      </div>

      {/* Mobile Bottom Sheet Ticket Drawer */}
      {mobileSheetOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-[#233345]/45 backdrop-blur-sm">
          <div className="bg-[#FBF8F3] rounded-t-3xl border-t border-[#DFD4C3] max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="pt-2.5 pb-1 flex justify-center">
              <div className="w-10 h-1.5 rounded-full bg-[#DFD4C3]" />
            </div>
            <div
              className={`px-4 py-2.5 border-b border-[#DFD4C3] flex items-center justify-between ${
                isAzul ? 'bg-[#E7EEF6]' : 'bg-[#F3ECE1]'
              } text-[#233345]`}
            >
              <h3 className="text-base font-display font-bold">Ticket de venta</h3>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#556577] hover:text-[#233345]"
                aria-label="Cerrar ticket"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto flex-1">{renderTicketContent()}</div>
          </div>
        </div>
      )}

      {/* Quick SKU / Barcode Modal */}
      {skuModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/45 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-sm bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div
              className={`px-5 py-4 border-b border-[#DFD4C3] flex items-center justify-between ${
                isAzul ? 'bg-[#E7EEF6]' : 'bg-[#F3ECE1]'
              } text-[#233345]`}
            >
              <h3 className="text-base font-display font-bold">Escáner / Ingreso por SKU</h3>
              <button
                type="button"
                onClick={() => setSkuModalOpen(false)}
                aria-label="Cerrar escáner"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleQuickSkuAdd} className="p-5 space-y-4 pb-safe">
              <CameraBarcodeScanner
                onDetected={(scanned) => {
                  const match = products.find(
                    (p) =>
                      p.sku.toLowerCase() === scanned.toLowerCase() ||
                      p.id.toLowerCase() === scanned.toLowerCase()
                  );
                  if (match) {
                    addToCart(match);
                    setSkuModalOpen(false);
                    onNotify(`Escaneado y agregado: ${match.nombre}`, 'success');
                  } else {
                    setSkuCode(scanned);
                    onNotify(`Código leído (${scanned}); confirma o busca manualmente`, 'info');
                  }
                }}
              />
              <p className="text-xs text-[#556577]">
                También puedes escribir o usar lector láser USB/Bluetooth (ej.{' '}
                <span className="font-mono text-[#233345] font-medium">ROP-001</span>).
              </p>
              <input
                type="text"
                autoFocus
                value={skuCode}
                onChange={(e) => setSkuCode(e.target.value)}
                placeholder="Ej. ROP-001"
                className="w-full h-12 px-4 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] font-mono text-base text-[#233345] focus:outline-none focus:bg-[#FBF8F3] focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
              />
              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-semibold transition-colors"
              >
                Agregar al ticket
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
