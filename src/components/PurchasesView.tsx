import React, {useMemo, useState} from 'react';
import {CheckCircle2, Clock, PackageCheck, Plus, Printer, Search, Trash2, X} from 'lucide-react';
import type {EmpresaConfig, Product, Purchase, Supplier} from '../types/yabi';
import {formatCOP, genId, todayISO} from '../utils/format';
import {resolveEmpresaLogo} from '../utils/storeLogo';

interface PurchasesViewProps {
  empresa?: EmpresaConfig;
  purchases: Purchase[];
  products: Product[];
  suppliers: Supplier[];
  onCreatePurchase: (purchase: Purchase) => Promise<void>;
  onReceivePurchase: (purchase: Purchase) => Promise<void>;
  onDeletePurchase?: (purchaseId: string) => Promise<void>;
}

export const PurchasesView: React.FC<PurchasesViewProps> = ({
  empresa,
  purchases,
  products,
  suppliers,
  onCreatePurchase,
  onReceivePurchase,
  onDeletePurchase,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Pendiente' | 'Recibida'>('all');
  const [modalOpen, setModalOpen] = useState(false);

  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id || '');
  const [selectedSupplier, setSelectedSupplier] = useState(suppliers[0]?.empresa || '');
  const [customSupplierMode, setCustomSupplierMode] = useState(false);
  const [qty, setQty] = useState(10);
  const [costoUnit, setCostoUnit] = useState(products[0]?.costo || 0);
  const [notas, setNotas] = useState('');
  const [saving, setSaving] = useState(false);
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [printPurchase, setPrintPurchase] = useState<Purchase | null>(null);
  const storeLogo = resolveEmpresaLogo(empresa);

  const handlePrintDoc = () => {
    document.body.classList.add('yabi-printing-doc');
    const cleanup = () => {
      document.body.classList.remove('yabi-printing-doc');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  };

  const supplierOptions = useMemo(() => {
    const names = suppliers.map((s) => s.empresa.trim()).filter(Boolean);
    return Array.from(new Set(names));
  }, [suppliers]);

  const metrics = useMemo(() => {
    const pending = purchases.filter((p) => p.estado === 'Pendiente');
    const received = purchases.filter((p) => p.estado === 'Recibida');
    const totalInvested = purchases.reduce((sum, p) => sum + p.total, 0);
    return {
      totalCount: purchases.length,
      pendingCount: pending.length,
      receivedCount: received.length,
      totalInvested,
    };
  }, [purchases]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchases.filter((p) => {
      if (statusFilter !== 'all' && p.estado !== statusFilter) return false;
      if (!q) return true;
      return (
        p.orden.toLowerCase().includes(q) ||
        p.producto.toLowerCase().includes(q) ||
        p.proveedor.toLowerCase().includes(q)
      );
    });
  }, [purchases, search, statusFilter]);

  const openModal = () => {
    const firstProd = products[0];
    const defaultSupplier = firstProd?.proveedor?.trim() || supplierOptions[0] || '';
    setSelectedProductId(firstProd?.id || '');
    setCostoUnit(firstProd?.costo || 0);
    setSelectedSupplier(defaultSupplier);
    setCustomSupplierMode(
      supplierOptions.length === 0 ||
        (Boolean(defaultSupplier) && !supplierOptions.includes(defaultSupplier))
    );
    setQty(10);
    setNotas('');
    setModalOpen(true);
  };

  const handleProductChange = (pid: string) => {
    setSelectedProductId(pid);
    const prod = products.find((p) => p.id === pid);
    if (prod) {
      setCostoUnit(prod.costo);
      const prov = (prod.proveedor || '').trim();
      if (prov) {
        setSelectedSupplier(prov);
        setCustomSupplierMode(supplierOptions.length === 0 || !supplierOptions.includes(prov));
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const prod = products.find((p) => p.id === selectedProductId);
    if (!prod || qty <= 0) return;
    setSaving(true);
    try {
      const maxSeq = purchases.reduce((max, p) => {
        const m = /^OC-(\d+)$/i.exec((p.orden || '').trim());
        return m ? Math.max(max, Number(m[1])) : max;
      }, 0);
      const ordenNum = `OC-${String(maxSeq + 1).padStart(3, '0')}`;
      const purchase: Purchase = {
        id: genId('OC'),
        orden: ordenNum,
        proveedor: selectedSupplier.trim() || 'Proveedor General',
        productoId: prod.id,
        producto: prod.nombre,
        qty: Math.max(1, Number(qty)),
        costo: Math.max(0, Number(costoUnit)),
        total: Math.max(1, Number(qty)) * Math.max(0, Number(costoUnit)),
        fecha: todayISO(),
        estado: 'Pendiente',
        notas: notas.trim(),
      };
      await onCreatePurchase(purchase);
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-8">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Órdenes registradas</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1">
            {metrics.totalCount}
          </p>
        </div>
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Por recibir</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400 mt-1">
            {metrics.pendingCount}
          </p>
        </div>
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Recibidas en bodega</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
            {metrics.receivedCount}
          </p>
        </div>
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total en compras</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 truncate">
            {formatCOP(metrics.totalInvested)}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar orden, producto o proveedor…"
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/45 text-sm text-slate-900 dark:text-white"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          <div className="flex items-center p-1 bg-slate-100/70 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-xl">
            {(
              [
                {id: 'all', label: 'Todas'},
                {id: 'Pendiente', label: 'Pendientes'},
                {id: 'Recibida', label: 'Recibidas'},
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-white/90 dark:bg-[#0F1E34]/80 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openModal}
            className="min-h-[44px] px-4 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Nueva compra
          </button>
        </div>
      </div>

      {/* Purchase Orders List */}
      <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden">
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              No hay órdenes de compra en esta vista.
            </p>
          ) : (
            filtered.map((c) => {
              const isPending = c.estado === 'Pendiente';
              return (
                <div
                  key={c.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-[#0E1A2E]/40"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {c.orden}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{c.fecha}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          isPending
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {isPending ? (
                          <Clock className="w-3.5 h-3.5" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        {c.estado}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {c.qty}x {c.producto}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Proveedor: {c.proveedor}
                      {c.notas ? ` · ${c.notas}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-left sm:text-right">
                      <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatCOP(c.total)}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-400">
                        {formatCOP(c.costo)} c/u
                      </p>
                    </div>

                    {isPending && (
                      <button
                        type="button"
                        disabled={receivingId === c.id}
                        onClick={async () => {
                          if (receivingId) return;
                          setReceivingId(c.id);
                          try {
                            await onReceivePurchase(c);
                          } finally {
                            setReceivingId(null);
                          }
                        }}
                        className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <PackageCheck className="w-4 h-4" />
                        {receivingId === c.id ? 'Recibiendo…' : 'Recibir stock'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setPrintPurchase(c)}
                      title={`Ver / Imprimir orden ${c.orden}`}
                      className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 dark:border-[#0D1E35] text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-[#1266C5] hover:text-[#1266C5] inline-flex items-center gap-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Doc
                    </button>

                    {onDeletePurchase &&
                      (confirmDeleteId === c.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === c.id}
                            onClick={async () => {
                              setDeletingId(c.id);
                              try {
                                await onDeletePurchase(c.id);
                                setConfirmDeleteId(null);
                              } finally {
                                setDeletingId(null);
                              }
                            }}
                            className="min-h-[38px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-bold"
                          >
                            {deletingId === c.id ? '…' : 'Borrar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] px-2 rounded-lg border border-slate-200 dark:border-[#0D1E35] text-xs text-slate-500"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(c.id)}
                          aria-label={`Eliminar orden ${c.orden}`}
                          className="min-h-[38px] min-w-[38px] rounded-lg border border-slate-200 dark:border-[#0D1E35] flex items-center justify-center text-slate-400 hover:text-rose-500 hover:border-rose-500/40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Create Purchase Order Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#0B1525] border border-slate-200 dark:border-[#0D1E35] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Nueva orden de compra
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5 pb-safe">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Producto a reponer
                </label>
                {products.length === 0 ? (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-700 dark:text-amber-300">
                    Primero registra al menos un producto en Inventario para crear órdenes de compra.
                  </p>
                ) : (
                  <select
                    value={selectedProductId}
                    onChange={(e) => handleProductChange(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nombre} (Stock: {p.stock})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Proveedor
                  </label>
                  {supplierOptions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (customSupplierMode) {
                          setCustomSupplierMode(false);
                          setSelectedSupplier(supplierOptions[0] || '');
                        } else {
                          setCustomSupplierMode(true);
                        }
                      }}
                      className="text-[11px] font-medium text-sky-600 dark:text-[#00C8FF] hover:underline"
                    >
                      {customSupplierMode ? 'Elegir de lista' : 'Escribir otro'}
                    </button>
                  )}
                </div>
                {customSupplierMode || supplierOptions.length === 0 ? (
                  <input
                    type="text"
                    value={selectedSupplier}
                    onChange={(e) => setSelectedSupplier(e.target.value)}
                    placeholder="Nombre del proveedor (o Proveedor General)"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  />
                ) : (
                  <select
                    value={supplierOptions.includes(selectedSupplier) ? selectedSupplier : supplierOptions[0]}
                    onChange={(e) => setSelectedSupplier(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                  >
                    {supplierOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cantidad
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={qty}
                    onChange={(e) => setQty(Number(e.target.value))}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Costo unitario (COP)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={costoUnit}
                    onChange={(e) => setCostoUnit(Number(e.target.value))}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Notas
                </label>
                <input
                  type="text"
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Ej. Entrega en bodega principal"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-between pt-1 text-sm">
                <span className="text-slate-500">Total orden</span>
                <span className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatCOP((Number(qty) || 0) * (Number(costoUnit) || 0))}
                </span>
              </div>

              <button
                type="submit"
                disabled={saving || products.length === 0 || !selectedProductId}
                className="w-full min-h-[46px] rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white text-sm font-semibold"
              >
                {saving ? 'Creando orden…' : 'Guardar orden de compra'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Printable Purchase Order Document Modal */}
      {printPurchase && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-white dark:bg-[#0B1525] border border-slate-200 dark:border-[#0D1E35] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#0D1E35] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#073568] dark:text-white">
                Documento Orden {printPurchase.orden}
              </h3>
              <button
                type="button"
                onClick={() => setPrintPurchase(null)}
                aria-label="Cerrar orden imprimible"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div
                id="yabi-print-target"
                className="rounded-xl border border-[#DCE5F0] bg-[#F3F7FC] p-4 space-y-3 text-xs text-[#073568]"
              >
                <div className="text-center border-b border-dashed border-[#DCE5F0] pb-3">
                  {storeLogo && (
                    <div className="w-20 h-20 mx-auto mb-2.5 rounded-full border-2 border-[#BCE3FA] bg-white shadow-sm overflow-hidden flex items-center justify-center">
                      <img
                        src={storeLogo}
                        alt={`Logo ${empresa?.nombre || "DIGITAL YA'BI"}`}
                        className="w-full h-full object-cover scale-[1.06]"
                      />
                    </div>
                  )}
                  <p className="text-sm font-bold">{empresa?.nombre || "DIGITAL YA'BI"}</p>
                  {empresa?.nit && <p className="text-[#556E8A]">NIT {empresa.nit}</p>}
                  {empresa?.direccion && <p className="text-[#556E8A]">{empresa.direccion}</p>}
                  {empresa?.telefono && <p className="text-[#556E8A]">Tel {empresa.telefono}</p>}
                  <p className="font-mono font-bold mt-1.5 text-[#1266C5]">
                    ORDEN DE COMPRA · {printPurchase.orden}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#556E8A]">Fecha</span>
                    <span className="font-mono font-semibold">{printPurchase.fecha}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#556E8A]">Proveedor</span>
                    <span className="font-semibold text-right">{printPurchase.proveedor}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#556E8A]">Estado</span>
                    <span className="font-semibold">{printPurchase.estado}</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-[#DCE5F0] pt-3 space-y-1.5">
                  <div className="flex justify-between gap-2 font-semibold">
                    <span>
                      {printPurchase.qty}x {printPurchase.producto}
                    </span>
                    <span className="font-mono">{formatCOP(printPurchase.total)}</span>
                  </div>
                  <p className="text-[11px] text-[#556E8A] font-mono">
                    Costo unitario: {formatCOP(printPurchase.costo)}
                  </p>
                  {printPurchase.notas && (
                    <p className="text-[11px] text-[#556E8A]">Notas: {printPurchase.notas}</p>
                  )}
                </div>

                <div className="border-t border-dashed border-[#DCE5F0] pt-3 flex justify-between text-sm font-bold">
                  <span>TOTAL ORDEN</span>
                  <span className="font-mono">{formatCOP(printPurchase.total)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handlePrintDoc}
                className="w-full min-h-[44px] rounded-xl bg-[#1266C5] hover:bg-[#1684E8] text-white text-sm font-bold flex items-center justify-center gap-2"
              >
                <Printer className="w-4 h-4" />
                Imprimir / Guardar PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
