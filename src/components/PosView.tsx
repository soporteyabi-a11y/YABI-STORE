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
    <div className="flex flex-col flex-1 min-h-0 overflow-y-auto lg:overflow-hidden bg-white">
      {/* Customer selector */}
      <div className="shrink-0 px-3.5 py-2.5 border-b border-[#DCE5F0] flex items-center gap-2 bg-white">
        <UserCheck className="w-4 h-4 text-[#1266C5] shrink-0" />
        <select
          value={selectedCustomerId}
          onChange={(e) => setSelectedCustomerId(e.target.value)}
          aria-label="Seleccionar cliente"
          className="flex-1 bg-transparent text-sm font-medium text-[#073568] focus:outline-none truncate"
        >
          <option value="" className="bg-white text-[#073568]">
            Mostrador / Cliente General
          </option>
          {customers.map((c) => (
            <option key={c.id} value={c.id} className="bg-white text-[#073568]">
              {c.nombre}
            </option>
          ))}
        </select>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={() => setCart([])}
            className="text-xs font-medium text-[#556E8A] hover:text-rose-600 px-2 py-1 rounded-md transition-colors whitespace-nowrap"
          >
            Vaciar
          </button>
        )}
      </div>

      {/* Cart Items */}
      <div className="flex-1 overflow-y-auto px-3.5 py-1.5 space-y-1 min-h-[96px] max-h-[240px] lg:min-h-[60px] lg:max-h-[220px] bg-white">
        {cart.length === 0 ? (
          <div className="h-full min-h-[96px] lg:min-h-[72px] flex flex-col items-center justify-center text-center px-3">
            <div className="w-10 h-10 rounded-xl bg-[#F3F7FC] border border-[#DCE5F0] flex items-center justify-center mb-2">
              <ShoppingBag className="w-5 h-5 text-[#1266C5]" />
            </div>
            <p className="text-xs font-semibold text-[#073568]">Ticket vacío</p>
            <p className="text-[11px] text-[#556E8A] mt-0.5">
              Toca un producto o busca por SKU para iniciar la venta
            </p>
          </div>
        ) : (
          cart.map((item) => (
            <div
              key={item.product.id}
              className="flex items-center justify-between gap-2 py-2 border-b border-[#DCE5F0]/75 last:border-0"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-semibold text-[#073568] truncate">
                  {item.product.nombre}
                </p>
                <p className="text-[11px] text-[#556E8A] font-mono tabular-nums">
                  {formatCOP(item.product.precio)} c/u · {item.product.sku}
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => changeQty(item.product.id, -1)}
                  className="min-h-[32px] min-w-[32px] rounded-lg border border-[#DCE5F0] bg-[#F3F7FC]/70 flex items-center justify-center text-[#073568] hover:border-[#1266C5] hover:bg-[#E9F2FC] transition-colors"
                  aria-label="Disminuir cantidad"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-6 text-center text-xs sm:text-sm font-semibold font-mono tabular-nums text-[#073568]">
                  {item.qty}
                </span>
                <button
                  type="button"
                  onClick={() => changeQty(item.product.id, 1)}
                  className="min-h-[32px] min-w-[32px] rounded-lg border border-[#DCE5F0] bg-[#F3F7FC]/70 flex items-center justify-center text-[#073568] hover:border-[#1266C5] hover:bg-[#E9F2FC] transition-colors"
                  aria-label="Aumentar cantidad"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => changeQty(item.product.id, -item.qty)}
                  className="min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-[#556E8A] hover:text-rose-600 ml-0.5 transition-colors"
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
      <div className="shrink-0 p-2.5 sm:p-3 border-t border-[#DCE5F0] bg-[#F3F7FC] space-y-2">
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
                    ? 'bg-[#1266C5] border-[#1266C5] text-white shadow-sm'
                    : 'bg-white border-[#DCE5F0] text-[#073568] hover:border-[#1266C5]/60'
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
            <label className="block text-[11px] font-medium text-[#556E8A] mb-0.5">
              Descuento (COP)
            </label>
            <input
              type="number"
              min={0}
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
              placeholder="0"
              className="w-full h-9 px-2.5 rounded-xl border border-[#DCE5F0] bg-white text-sm font-mono tabular-nums text-[#073568] focus:outline-none focus:border-[#1266C5] focus:ring-2 focus:ring-[#1266C5]/20"
            />
          </div>
          {paymentMethod === 'Efectivo' ? (
            <div>
              <label
                htmlFor="pos-cash-received-input"
                className="block text-[11px] font-semibold text-[#073568] mb-0.5"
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
                  className="w-full h-9 pl-2.5 pr-7 rounded-xl border border-[#1266C5]/40 bg-white text-sm font-mono font-semibold tabular-nums text-[#073568] focus:outline-none focus:border-[#1266C5] focus:ring-2 focus:ring-[#1266C5]/20"
                />
                {cashInput !== '' && (
                  <button
                    type="button"
                    onClick={() => setCashInput('')}
                    aria-label="Limpiar efectivo recibido"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md flex items-center justify-center text-[#556E8A] hover:text-[#073568] hover:bg-[#F3F7FC]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col justify-end">
              <span className="text-[11px] font-medium text-[#556E8A] mb-0.5">
                Confirmación digital
              </span>
              <div className="h-9 px-2.5 rounded-xl border border-[#DCE5F0] bg-white flex items-center text-xs font-medium text-[#073568]">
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
                  className="min-h-[32px] rounded-lg border border-[#DCE5F0] bg-white text-[11px] sm:text-xs font-mono font-semibold tabular-nums text-[#073568] hover:border-[#1266C5]/60 hover:bg-[#E9F2FC]/45 transition-colors"
                >
                  ${bill / 1000}k
                </button>
              ))}
              <button
                type="button"
                onClick={() => setCashInput(String(total))}
                className="min-h-[32px] rounded-lg border border-[#1266C5]/30 bg-white text-[11px] sm:text-xs font-semibold text-[#1266C5] hover:bg-[#E9F2FC] transition-colors"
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
                  className="min-h-[32px] rounded-lg bg-white border border-[#DCE5F0] text-sm font-mono font-semibold text-[#073568] hover:border-[#1266C5]/50 hover:bg-[#E9F2FC]/35 active:scale-[0.97] transition-all"
                >
                  {key}
                </button>
              ))}
              <button
                type="button"
                onClick={backspaceCash}
                aria-label="Borrar dígito"
                className="min-h-[32px] rounded-lg bg-white border border-[#DCE5F0] flex items-center justify-center text-[#556E8A] hover:text-[#073568] hover:border-[#1266C5]/50 active:scale-[0.97] transition-all"
              >
                <Delete className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Totals Summary */}
        <div className="space-y-1.5 pt-0.5 text-sm">
          <div className="flex justify-between text-[#556E8A] text-xs">
            <span>Subtotal ({totalUnits} ítems)</span>
            <span className="font-mono tabular-nums text-[#073568]">{formatCOP(subtotal)}</span>
          </div>
          {discount > 0 && (
            <div className="flex justify-between text-[#22A875] text-xs font-semibold">
              <span>Descuento</span>
              <span className="font-mono tabular-nums">-{formatCOP(discount)}</span>
            </div>
          )}
          {total > 0 &&
            (ivaRate > 0 ? (
              <div className="flex justify-between text-[#556E8A] text-xs">
                <span>IVA incluido ({ivaRate}%)</span>
                <span className="font-mono tabular-nums">
                  Base {formatCOP(baseGravable)} · IVA {formatCOP(ivaValor)}
                </span>
              </div>
            ) : (
              <div className="flex justify-between text-[#556E8A] text-xs">
                <span>Régimen fiscal</span>
                <span className="font-semibold text-[#22A875]">
                  No responsable de IVA (0%)
                </span>
              </div>
            ))}
          <div className="flex justify-between items-baseline pt-1 border-t border-[#DCE5F0]/80">
            <span className="text-sm font-semibold text-[#073568]">Total a cobrar</span>
            <span className="text-xl font-bold font-mono tabular-nums text-[#073568]">
              {formatCOP(total)}
            </span>
          </div>

          {paymentMethod === 'Efectivo' && (
            <div
              data-testid="pos-cash-change-box"
              className={`rounded-xl px-3 py-2 border flex items-center justify-between gap-2 transition-colors ${
                total > 0 && cashReceived > 0 && cashReceived < total
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : total > 0 && change > 0
                  ? 'bg-[#22A875]/12 border-[#22A875]/35 text-[#147A53]'
                  : 'bg-white border-[#DCE5F0] text-[#556E8A]'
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
          className="w-full min-h-[44px] rounded-xl bg-[#1266C5] hover:bg-[#1684E8] disabled:bg-[#DCE5F0] disabled:text-[#556E8A] text-white font-semibold text-sm shadow-sm transition-colors active:scale-[0.99]"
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
        className={`rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 transition-colors duration-200 ${
          isAzul
            ? 'bg-gradient-to-r from-[#073568] via-[#1266C5] to-[#1684E8] text-white shadow-[0_12px_28px_-14px_rgba(7,53,104,0.45)]'
            : 'yabi-store-card border border-[#DCE5F0] text-[#073568]'
        }`}
      >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/assets/aistudio/image_090fd411.png"
            alt="YA'BI Store"
            className={`h-10 sm:h-11 w-auto rounded-xl bg-white px-2.5 py-1 object-contain shrink-0 brightness-[1.03] contrast-[1.02] ${
              isAzul
                ? 'border border-white/80 shadow-sm'
                : 'border border-[#DCE5F0] shadow-sm'
            }`}
          />
          <div className="min-w-0">
            <h2
              className={`font-display text-sm sm:text-base font-bold tracking-tight truncate ${
                isAzul ? 'text-white' : 'text-[#073568]'
              }`}
            >
              Punto de Venta YA’BI STORE
            </h2>
            <p
              className={`text-[11px] font-medium truncate ${
                isAzul ? 'text-blue-100' : 'text-[#22A875]'
              }`}
            >
              Compra Fácil, Vive Mejor · Caja rápida y facturación
            </p>
          </div>
        </div>

        {/* Dual Theme Switcher (Azul Moderno / Gris Claro) */}
        <div
          role="group"
          aria-label="Selector de tema visual del POS"
          className={`inline-flex items-center p-0.5 rounded-xl border ${
            isAzul ? 'bg-white/12 border-white/25' : 'bg-[#F3F7FC] border-[#DCE5F0]'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSelectTheme('azul')}
            aria-pressed={isAzul}
            title="Tema 1: Azul Moderno Premium"
            className={`min-h-[34px] px-2.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
              isAzul
                ? 'bg-white text-[#073568] shadow-sm'
                : 'text-[#556E8A] hover:text-[#073568]'
            }`}
          >
            <Moon className="w-3.5 h-3.5 text-[#1266C5] shrink-0" />
            <span>Azul</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelectTheme('gris')}
            aria-pressed={!isAzul}
            title="Tema 2: Gris Claro Premium"
            className={`min-h-[34px] px-2.5 rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
              !isAzul
                ? 'bg-white text-[#073568] border border-[#DCE5F0] shadow-sm'
                : 'text-blue-100 hover:text-white'
            }`}
          >
            <Sun className="w-3.5 h-3.5 text-[#1684E8] shrink-0" />
            <span>Gris Claro</span>
          </button>
        </div>
      </div>

      <div className="lg:grid lg:grid-cols-12 lg:gap-6 items-start">
        {/* Left Column: Product Grid & Quick Search */}
        <div className="lg:col-span-7 space-y-4 pb-36 lg:pb-6">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#556E8A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar producto o SKU…"
                className={`w-full h-11 pl-10 pr-4 rounded-xl border bg-white text-sm text-[#073568] placeholder:text-[#647890] focus:outline-none focus:border-[#1266C5] focus:ring-2 focus:ring-[#1266C5]/20 shadow-sm ${
                  isAzul ? 'border-[#9ED8FB]' : 'border-[#DCE5F0]'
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
              className={`min-h-[42px] px-3.5 rounded-xl border bg-white text-sm font-medium text-[#073568] hover:border-[#1266C5] flex items-center gap-2 shrink-0 whitespace-nowrap transition-colors shadow-sm ${
                isAzul
                  ? 'border-[#9ED8FB] hover:bg-[#EAF7FF]'
                  : 'border-[#DCE5F0] hover:bg-[#F3F7FC]'
              }`}
            >
              <QrCode className="w-4 h-4 text-[#1266C5]" />
              <span className="hidden sm:inline">Código / SKU</span>
            </button>
          </div>

          {/* Product Grid */}
          {filteredProducts.length === 0 ? (
            <div className="yabi-store-card border rounded-2xl p-10 text-center">
              <p className="text-sm font-semibold text-[#073568]">
                No hay productos que coincidan con tu búsqueda
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory('Todas');
                }}
                className="mt-3 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1266C5] hover:bg-[#1684E8] text-white transition-colors"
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
                    className="yabi-store-card group text-left border rounded-2xl overflow-hidden hover:-translate-y-0.5 active:scale-[0.99] disabled:opacity-55 flex flex-col touch-manipulation"
                  >
                    <div
                      className={`relative aspect-[4/3] w-full overflow-hidden border-b ${
                        isAzul
                          ? 'bg-[#EAF7FF]/75 border-[#D8F1FF]'
                          : 'bg-[#F3F7FC]/75 border-[#DCE5F0]/60'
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
                        <span className="absolute top-2 right-2 min-w-[26px] h-[26px] px-1.5 rounded-lg bg-[#1266C5] text-white text-xs font-mono font-bold flex items-center justify-center shadow-sm">
                          {inCart}
                        </span>
                      )}
                    </div>
                    <div className="p-3 flex-1 flex flex-col justify-between gap-2 bg-white">
                      <div>
                        <p className="text-[11px] text-[#556E8A] font-mono truncate">
                          {product.sku} · {product.cat}
                        </p>
                        <h3 className="text-sm font-semibold text-[#073568] line-clamp-2 mt-0.5 leading-snug">
                          {product.nombre}
                        </h3>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 pt-1">
                        <span className="text-sm font-bold font-mono tabular-nums text-[#073568]">
                          {formatCOP(product.precio)}
                        </span>
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            product.stock <= 0
                              ? 'text-rose-600 font-semibold'
                              : lowStock
                              ? 'text-amber-600 font-semibold'
                              : 'text-[#22A875] font-medium'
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
        <div className="yabi-store-card hidden lg:flex lg:flex-col lg:col-span-5 sticky top-[68px] max-h-[calc(100dvh-84px)] border rounded-2xl overflow-hidden">
          <div
            className={`shrink-0 px-4 py-3 flex items-center justify-between ${
              isAzul
                ? 'bg-gradient-to-r from-[#073568] via-[#1266C5] to-[#1684E8] text-white'
                : 'bg-[#F3F7FC] border-b border-[#DCE5F0] text-[#073568]'
            }`}
          >
            <h2
              className={`text-sm font-display font-bold ${
                isAzul ? 'text-white' : 'text-[#073568]'
              }`}
            >
              Ticket de venta
            </h2>
            <span
              className={`text-xs font-mono tabular-nums px-2 py-0.5 rounded-md ${
                isAzul
                  ? 'bg-white/15 text-white'
                  : 'bg-white border border-[#DCE5F0] text-[#556E8A]'
              }`}
            >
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
          className={`w-full min-h-[52px] px-4 rounded-2xl shadow-xl flex items-center justify-between gap-3 active:scale-[0.99] transition-transform ${
            isAzul
              ? 'bg-gradient-to-r from-[#073568] via-[#1266C5] to-[#1684E8] text-white'
              : 'bg-white border border-[#DCE5F0] text-[#073568]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <ShoppingBag
              className={`w-5 h-5 shrink-0 ${isAzul ? 'text-white' : 'text-[#1266C5]'}`}
            />
            <span className="text-sm font-semibold truncate">
              {totalUnits === 0
                ? 'Ticket vacío'
                : `Ver Ticket · ${totalUnits} ${totalUnits === 1 ? 'ítem' : 'ítems'}`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`text-sm font-bold font-mono tabular-nums ${
                isAzul ? 'text-white' : 'text-[#1266C5]'
              }`}
            >
              {formatCOP(total)}
            </span>
            <ChevronUp className="w-4 h-4 opacity-80" />
          </div>
        </button>
      </div>

      {/* Mobile Bottom Sheet Ticket Drawer */}
      {mobileSheetOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-[#073568]/45 backdrop-blur-sm">
          <div className="bg-white rounded-t-3xl border-t border-[#DCE5F0] max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="pt-2.5 pb-1 flex justify-center">
              <div className="w-10 h-1.5 rounded-full bg-[#DCE5F0]" />
            </div>
            <div
              className={`px-4 py-2.5 border-b flex items-center justify-between ${
                isAzul
                  ? 'border-[#073568]/15 bg-gradient-to-r from-[#073568] via-[#1266C5] to-[#1684E8] text-white'
                  : 'border-[#DCE5F0] bg-[#F3F7FC] text-[#073568]'
              }`}
            >
              <h3 className="text-base font-display font-bold">Ticket de venta</h3>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl ${
                  isAzul ? 'text-white hover:bg-white/15' : 'text-[#556E8A] hover:text-[#073568]'
                }`}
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
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#073568]/45 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-sm bg-white border border-[#DCE5F0] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div
              className={`px-5 py-4 border-b flex items-center justify-between ${
                isAzul
                  ? 'border-[#073568]/15 bg-gradient-to-r from-[#073568] via-[#1266C5] to-[#1684E8] text-white'
                  : 'border-[#DCE5F0] bg-[#F3F7FC] text-[#073568]'
              }`}
            >
              <h3 className="text-base font-display font-bold">Escáner / Ingreso por SKU</h3>
              <button
                type="button"
                onClick={() => setSkuModalOpen(false)}
                aria-label="Cerrar escáner"
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl ${
                  isAzul ? 'text-white hover:bg-white/15' : 'text-[#556E8A] hover:text-[#073568]'
                }`}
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
              <p className="text-xs text-[#556E8A]">
                También puedes escribir o usar lector láser USB/Bluetooth (ej.{' '}
                <span className="font-mono text-[#073568] font-medium">ROP-001</span>).
              </p>
              <input
                type="text"
                autoFocus
                value={skuCode}
                onChange={(e) => setSkuCode(e.target.value)}
                placeholder="Ej. ROP-001"
                className="w-full h-12 px-4 rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] font-mono text-base text-[#073568] focus:outline-none focus:bg-white focus:border-[#1266C5] focus:ring-2 focus:ring-[#1266C5]/25"
              />
              <button
                type="submit"
                className="w-full min-h-[46px] rounded-xl bg-[#1266C5] hover:bg-[#1684E8] text-white text-sm font-semibold transition-colors"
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
