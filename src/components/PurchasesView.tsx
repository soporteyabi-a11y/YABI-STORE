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
        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-4 shadow-xs">
          <p className="text-xs text-[#556577]">Órdenes registradas</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#233345] mt-1">
            {metrics.totalCount}
          </p>
        </div>
        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-4 shadow-xs">
          <p className="text-xs text-[#556577]">Por recibir</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#9A6B26] mt-1">
            {metrics.pendingCount}
          </p>
        </div>
        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-4 shadow-xs">
          <p className="text-xs text-[#556577]">Recibidas en bodega</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#2E6F56] mt-1">
            {metrics.receivedCount}
          </p>
        </div>
        <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl p-4 shadow-xs">
          <p className="text-xs text-[#556577]">Total en compras</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#233345] mt-1 truncate">
            {formatCOP(metrics.totalInvested)}
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#556577] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar orden, producto o proveedor…"
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          <div className="flex items-center p-1 bg-[#F3ECE1] border border-[#DFD4C3] rounded-xl">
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
                    ? 'bg-[#233345] text-[#FBF8F3] shadow-xs font-semibold'
                    : 'text-[#556577] hover:text-[#233345]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openModal}
            className="min-h-[44px] px-4 rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nueva compra
          </button>
        </div>
      </div>

      {/* Purchase Orders List */}
      <div className="bg-[#F7F3EC] border border-[#DFD4C3] rounded-2xl overflow-hidden shadow-xs">
        <div className="divide-y divide-[#DFD4C3]/75">
          {filtered.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#556577]">
              No hay órdenes de compra en esta vista.
            </p>
          ) : (
            filtered.map((c) => {
              const isPending = c.estado === 'Pendiente';
              return (
                <div
                  key={c.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F3ECE1]/55 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-[#556577]">
                      <span className="font-mono font-semibold text-[#233345]">
                        {c.orden}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{c.fecha}</span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          isPending ? 'text-[#9A6B26]' : 'text-[#2E6F56]'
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
                    <p className="text-sm font-semibold text-[#233345] truncate">
                      {c.qty}x {c.producto}
                    </p>
                    <p className="text-xs text-[#556577] truncate">
                      Proveedor: {c.proveedor}
                      {c.notas ? ` · ${c.notas}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                    <div className="text-left sm:text-right">
                      <p className="text-sm font-bold font-mono tabular-nums text-[#233345]">
                        {formatCOP(c.total)}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-[#556577]">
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
                        className="min-h-[42px] px-3.5 rounded-xl bg-[#2E6F56] hover:opacity-90 disabled:opacity-60 text-[#FBF8F3] text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <PackageCheck className="w-4 h-4" />
                        {receivingId === c.id ? 'Recibiendo…' : 'Recibir stock'}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setPrintPurchase(c)}
                      title={`Ver / Imprimir orden ${c.orden}`}
                      className="min-h-[38px] px-2.5 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-medium text-[#233345] hover:border-[#8AA1B8] inline-flex items-center gap-1.5"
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
                            className="min-h-[38px] px-2.5 rounded-lg bg-[#BA1A1A] text-[#FBF8F3] text-xs font-bold"
                          >
                            {deletingId === c.id ? '…' : 'Borrar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[38px] px-2 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-xs text-[#556577]"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(c.id)}
                          aria-label={`Eliminar orden ${c.orden}`}
                          className="min-h-[38px] min-w-[38px] rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] flex items-center justify-center text-[#556577] hover:text-[#BA1A1A] hover:border-[#BA1A1A]/40"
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
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/45 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1]/60 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#233345]">
                Nueva orden de compra
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-3.5 pb-safe">
              <div>
                <label className="block text-xs font-medium text-[#556577] mb-1">
                  Producto a reponer
                </label>
                {products.length === 0 ? (
                  <p className="rounded-xl border border-[#9A6B26]/30 bg-[#9A6B26]/10 px-3 py-2.5 text-xs text-[#9A6B26]">
                    Primero registra al menos un producto en Inventario para crear órdenes de compra.
                  </p>
                ) : (
                  <select
                    value={selectedProductId}
                    onChange={(e) => handleProductChange(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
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
                  <label className="block text-xs font-medium text-[#556577]">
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
                      className="text-[11px] font-medium text-[#5A738E] hover:underline"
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
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                  />
                ) : (
                  <select
                    value={supplierOptions.includes(selectedSupplier) ? selectedSupplier : supplierOptions[0]}
                    onChange={(e) => setSelectedSupplier(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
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
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    Cantidad
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={qty}
                    onChange={(e) => setQty(Number(e.target.value))}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] font-mono text-sm text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#556577] mb-1">
                    Costo unitario (COP)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={costoUnit}
                    onChange={(e) => setCostoUnit(Number(e.target.value))}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] font-mono text-sm text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#556577] mb-1">
                  Notas
                </label>
                <input
                  type="text"
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  placeholder="Ej. Entrega en bodega principal"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                />
              </div>

              <div className="flex items-center justify-between pt-1 text-sm">
                <span className="text-[#556577]">Total orden</span>
                <span className="font-bold font-mono tabular-nums text-[#233345]">
                  {formatCOP((Number(qty) || 0) * (Number(costoUnit) || 0))}
                </span>
              </div>

              <button
                type="submit"
                disabled={saving || products.length === 0 || !selectedProductId}
                className="w-full min-h-[46px] rounded-xl bg-[#233345] hover:bg-[#5A738E] disabled:opacity-50 text-[#FBF8F3] text-sm font-semibold transition-colors"
              >
                {saving ? 'Creando orden…' : 'Guardar orden de compra'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Printable Purchase Order Document Modal */}
      {printPurchase && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/45 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1]/60 flex items-center justify-between">
              <h3 className="text-base font-bold text-[#233345]">
                Documento Orden {printPurchase.orden}
              </h3>
              <button
                type="button"
                onClick={() => setPrintPurchase(null)}
                aria-label="Cerrar orden imprimible"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div
                id="yabi-print-target"
                className="rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] p-4 space-y-3 text-xs text-[#233345]"
              >
                <div className="text-center border-b border-dashed border-[#DFD4C3] pb-3">
                  {storeLogo && (
                    <div className="w-20 h-20 mx-auto mb-2.5 rounded-full border-2 border-[#8AA1B8]/50 bg-[#FBF8F3] shadow-xs overflow-hidden flex items-center justify-center">
                      <img
                        src={storeLogo}
                        alt={`Logo ${empresa?.nombre || "DIGITAL YA'BI"}`}
                        className="w-full h-full object-cover scale-[1.06]"
                      />
                    </div>
                  )}
                  <p className="text-sm font-bold text-[#233345]">{empresa?.nombre || "DIGITAL YA'BI"}</p>
                  {empresa?.nit && <p className="text-[#556577]">NIT {empresa.nit}</p>}
                  {empresa?.direccion && <p className="text-[#556577]">{empresa.direccion}</p>}
                  {empresa?.telefono && <p className="text-[#556577]">Tel {empresa.telefono}</p>}
                  <p className="font-mono font-bold mt-1.5 text-[#5A738E]">
                    ORDEN DE COMPRA · {printPurchase.orden}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#556577]">Fecha</span>
                    <span className="font-mono font-semibold">{printPurchase.fecha}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#556577]">Proveedor</span>
                    <span className="font-semibold text-right">{printPurchase.proveedor}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#556577]">Estado</span>
                    <span className="font-semibold">{printPurchase.estado}</span>
                  </div>
                </div>

                <div className="border-t border-dashed border-[#DFD4C3] pt-3 space-y-1.5">
                  <div className="flex justify-between gap-2 font-semibold">
                    <span>
                      {printPurchase.qty}x {printPurchase.producto}
                    </span>
                    <span className="font-mono">{formatCOP(printPurchase.total)}</span>
                  </div>
                  <p className="text-[11px] text-[#556577] font-mono">
                    Costo unitario: {formatCOP(printPurchase.costo)}
                  </p>
                  {printPurchase.notas && (
                    <p className="text-[11px] text-[#556577]">Notas: {printPurchase.notas}</p>
                  )}
                </div>

                <div className="border-t border-dashed border-[#DFD4C3] pt-3 flex justify-between text-sm font-bold">
                  <span>TOTAL ORDEN</span>
                  <span className="font-mono">{formatCOP(printPurchase.total)}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={handlePrintDoc}
                className="w-full min-h-[44px] rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-bold flex items-center justify-center gap-2 transition-colors"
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
