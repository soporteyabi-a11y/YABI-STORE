import React, {useMemo, useState} from 'react';
import {CheckCircle2, PackageCheck, Printer, RotateCcw, Search, Trash2, Truck, X} from 'lucide-react';
import type {Sale} from '../types/yabi';
import {formatCOP} from '../utils/format';

interface SalesViewProps {
  sales: Sale[];
  onUpdateSale: (
    sale: Sale,
    options?: {restock?: boolean; motivo?: string}
  ) => Promise<void>;
  onDeleteSale?: (saleId: string) => Promise<void>;
  onClearAllSales?: () => Promise<void>;
  onInspectSale: (sale: Sale) => void;
}

const DEVOLUCION_REASONS = [
  'Cliente insatisfecho',
  'Error en venta / producto',
  'Producto defectuoso / garantía',
  'Cambio de producto / referencia',
  'Otro motivo',
] as const;

const CANCELACION_REASONS = [
  'Pago Nequi / transferencia no recibido',
  'Error al registrar el pedido',
  'Cliente canceló antes del envío',
  'Sin stock disponible',
  'Otro motivo',
] as const;

export const SalesView: React.FC<SalesViewProps> = ({
  sales,
  onUpdateSale,
  onDeleteSale,
  onClearAllSales,
  onInspectSale,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todas' | Sale['estado']>('Todas');
  const [trackingSale, setTrackingSale] = useState<Sale | null>(null);
  const [transportadora, setTransportadora] = useState('');
  const [guia, setGuia] = useState('');
  const [saving, setSaving] = useState(false);

  const [returnSale, setReturnSale] = useState<Sale | null>(null);
  const [returnMode, setReturnMode] = useState<'Devuelta' | 'Cancelada'>('Devuelta');
  const [returnReason, setReturnReason] = useState<string>(DEVOLUCION_REASONS[0]);
  const [returnNote, setReturnNote] = useState('');
  const [returnRestock, setReturnRestock] = useState(true);
  const [savingReturn, setSavingReturn] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const metrics = useMemo(() => {
    const valid = sales.filter(
      (s) => s.estado !== 'Cancelada' && s.estado !== 'Devuelta'
    );
    const totalBilled = valid.reduce((sum, s) => sum + s.total, 0);
    const paid = sales.filter((s) => s.estado === 'Pagada');
    const pending = sales.filter((s) => s.estado === 'Pendiente');
    const returned = sales.filter((s) => s.estado === 'Devuelta');
    const canceled = sales.filter((s) => s.estado === 'Cancelada');
    return {
      totalBilled,
      paidCount: paid.length,
      paidSum: paid.reduce((sum, s) => sum + s.total, 0),
      pendingCount: pending.length,
      pendingSum: pending.reduce((sum, s) => sum + s.total, 0),
      returnedCount: returned.length,
      returnedSum: returned.reduce((sum, s) => sum + s.total, 0),
      canceledCount: canceled.length,
    };
  }, [sales]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((s) => {
      const matchStatus = statusFilter === 'Todas' || s.estado === statusFilter;
      if (!matchStatus) return false;
      if (!q) return true;
      return (
        s.orden.toLowerCase().includes(q) ||
        s.cliente.toLowerCase().includes(q) ||
        s.producto.toLowerCase().includes(q) ||
        (s.guia || '').toLowerCase().includes(q) ||
        (s.motivoDevolucion || '').toLowerCase().includes(q)
      );
    });
  }, [sales, search, statusFilter]);

  const openTrackingModal = (sale: Sale) => {
    setTrackingSale(sale);
    setTransportadora(sale.transportadora || 'Interrapidísimo');
    setGuia(sale.guia || '');
  };

  const openReturnModal = (sale: Sale, mode: 'Devuelta' | 'Cancelada') => {
    setReturnSale(sale);
    setReturnMode(mode);
    setReturnReason(
      mode === 'Cancelada' ? CANCELACION_REASONS[0] : DEVOLUCION_REASONS[0]
    );
    setReturnNote('');
    setReturnRestock(true);
  };

  const handleSwitchReturnMode = (mode: 'Devuelta' | 'Cancelada') => {
    setReturnMode(mode);
    setReturnReason(
      mode === 'Cancelada' ? CANCELACION_REASONS[0] : DEVOLUCION_REASONS[0]
    );
    if (mode === 'Cancelada') {
      setReturnRestock(true);
    }
  };

  const handleSaveTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackingSale) return;
    setSaving(true);
    try {
      await onUpdateSale({
        ...trackingSale,
        transportadora: transportadora.trim() || undefined,
        guia: guia.trim() || undefined,
      });
      setTrackingSale(null);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnSale) return;
    setSavingReturn(true);
    try {
      const cleanNote = returnNote.trim();
      const fullReason = cleanNote ? `${returnReason}: ${cleanNote}` : returnReason;
      const shouldRestock = returnMode === 'Cancelada' ? true : returnRestock;
      await onUpdateSale(
        {
          ...returnSale,
          estado: returnMode,
          motivoDevolucion: fullReason,
          stockReingresado: shouldRestock,
        },
        {
          restock: shouldRestock,
          motivo: fullReason,
        }
      );
      setReturnSale(null);
    } finally {
      setSavingReturn(false);
    }
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-8">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] border-t-2 border-t-[#5A738E] p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#556577]">
            Total facturado
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#233345]">
            {formatCOP(metrics.totalBilled)}
          </p>
        </div>

        <div className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] border-t-2 border-t-[#2E6F56] p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#556577]">
            Pagadas ({metrics.paidCount})
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#2E6F56]">
            {formatCOP(metrics.paidSum)}
          </p>
        </div>

        <div className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] border-t-2 border-t-[#9A6B26] p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#556577]">
            Pendientes ({metrics.pendingCount})
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#9A6B26]">
            {formatCOP(metrics.pendingSum)}
          </p>
        </div>

        <div className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] border-t-2 border-t-[#8AA1B8] p-4 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#556577]">
            Devueltas ({metrics.returnedCount})
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#5A738E]">
            {formatCOP(metrics.returnedSum)}
          </p>
        </div>

        <div className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] border-t-2 border-t-[#BA1A1A] p-4 col-span-2 md:col-span-1 shadow-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#556577]">
            Canceladas
          </p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums text-[#BA1A1A]">
            {metrics.canceledCount}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="w-4 h-4 text-[#556577] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar orden, cliente, producto o guía…"
            className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
            {(['Todas', 'Pagada', 'Pendiente', 'Devuelta', 'Cancelada'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap transition-colors border ${
                  statusFilter === st
                    ? 'bg-[#233345] border-transparent text-[#FBF8F3] font-semibold shadow-xs'
                    : 'bg-[#FBF8F3] border-[#DFD4C3] text-[#556577] hover:text-[#233345] hover:border-[#8AA1B8]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {onClearAllSales && sales.length > 0 && !confirmClearAll && (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="min-h-[38px] px-3 rounded-xl border border-[#BA1A1A]/30 bg-[#BA1A1A]/10 hover:bg-[#BA1A1A]/15 text-[#BA1A1A] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpiar ventas de prueba
            </button>
          )}
        </div>
      </div>

      {onClearAllSales && confirmClearAll && sales.length > 0 && (
        <div className="rounded-2xl border border-[#BA1A1A]/30 bg-[#BA1A1A]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-[#233345]">
            <strong>¿Eliminar todas las ventas de prueba ({sales.length}) y reiniciar reportes en $0?</strong>{' '}
            <span className="text-[#BA1A1A]">Tus productos, inventario, clientes y proveedores se conservarán intactos.</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={clearingAll}
              onClick={async () => {
                setClearingAll(true);
                try {
                  await onClearAllSales();
                  setConfirmClearAll(false);
                } finally {
                  setClearingAll(false);
                }
              }}
              className="min-h-[38px] px-4 rounded-xl bg-[#BA1A1A] hover:opacity-90 text-[#FBF8F3] text-xs font-bold whitespace-nowrap disabled:opacity-60"
            >
              {clearingAll ? 'Eliminando…' : 'Confirmar limpieza'}
            </button>
            <button
              type="button"
              disabled={clearingAll}
              onClick={() => setConfirmClearAll(false)}
              className="min-h-[38px] px-3.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-semibold text-[#233345] hover:border-[#8AA1B8]"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Orders Table */}
      <div className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#DFD4C3] bg-[#F3ECE1]/60 text-[11px] font-semibold uppercase tracking-wider text-[#556577]">
                <th className="px-4 py-3">Orden</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Producto</th>
                <th className="px-3 py-3 text-center">Cant.</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Transporte / Guía</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFD4C3]/70 text-sm">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-12 text-center text-[#556577]">
                    No hay órdenes que coincidan con el filtro.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F3ECE1]/55 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-semibold text-[#5A738E] whitespace-nowrap">
                      {s.orden}
                      <p className="text-[11px] font-sans font-normal text-[#556577]">
                        {s.fecha} {s.hora ? `· ${s.hora}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-[#233345]">{s.cliente}</p>
                      <p className="text-xs text-[#556577]">
                        {s.pago} · {s.origen || 'POS'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-[#233345] max-w-[240px]">
                      <p className="truncate">{s.producto}</p>
                      {(s.estado === 'Devuelta' || s.estado === 'Cancelada') &&
                        (s.motivoDevolucion || s.stockReingresado) && (
                          <p className="text-[11px] text-[#5A738E] truncate mt-0.5">
                            {s.motivoDevolucion || s.estado}
                            {s.stockReingresado ? ' · Stock reingresado' : ''}
                          </p>
                        )}
                    </td>
                    <td className="px-3 py-3.5 text-center font-mono tabular-nums text-[#556577]">
                      {s.qty}
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums font-bold text-[#233345] whitespace-nowrap">
                      {formatCOP(s.total)}
                      {(s.envio || 0) > 0 && (
                        <p className="text-[11px] font-sans font-normal text-[#5A738E]">
                          Envío {formatCOP(s.envio || 0)}
                          {s.ciudadDestino ? ` · ${s.ciudadDestino}` : ''}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => openTrackingModal(s)}
                        className="text-left group"
                      >
                        <p className="text-xs font-medium text-[#233345] group-hover:text-[#5A738E]">
                          {s.transportadora || 'Asignar envío'}
                        </p>
                        <p className="text-[11px] font-mono text-[#556577]">
                          {s.guia || 'Sin guía'}
                        </p>
                      </button>
                    </td>
                    <td className="px-4 py-3.5">
                      <select
                        value={s.estado}
                        aria-label={`Estado de orden ${s.orden}`}
                        onChange={(e) => {
                          const nextState = e.target.value as Sale['estado'];
                          if (nextState === s.estado) return;
                          if (nextState === 'Devuelta' || nextState === 'Cancelada') {
                            openReturnModal(s, nextState);
                            return;
                          }
                          void onUpdateSale({...s, estado: nextState});
                        }}
                        className={`h-8 px-2.5 rounded-lg border text-xs font-semibold bg-[#FBF8F3] ${
                          s.estado === 'Pagada'
                            ? 'border-[#2E6F56]/40 text-[#2E6F56]'
                            : s.estado === 'Pendiente'
                            ? 'border-[#9A6B26]/40 text-[#9A6B26]'
                            : s.estado === 'Devuelta'
                            ? 'border-[#8AA1B8]/50 text-[#5A738E]'
                            : 'border-[#BA1A1A]/40 text-[#BA1A1A]'
                        }`}
                      >
                        <option value="Pagada" className="bg-[#FBF8F3] text-[#233345]">
                          Pagada
                        </option>
                        <option value="Pendiente" className="bg-[#FBF8F3] text-[#233345]">
                          Pendiente
                        </option>
                        <option value="Devuelta" className="bg-[#FBF8F3] text-[#233345]">
                          Devuelta
                        </option>
                        <option value="Cancelada" className="bg-[#FBF8F3] text-[#233345]">
                          Cancelada
                        </option>
                      </select>
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {s.estado === 'Pendiente' && (
                          <button
                            type="button"
                            disabled={approvingId === s.id}
                            onClick={async () => {
                              if (approvingId) return;
                              setApprovingId(s.id);
                              try {
                                await onUpdateSale({...s, estado: 'Pagada'});
                              } finally {
                                setApprovingId(null);
                              }
                            }}
                            title="Confirmar pago recibido y marcar como Pagada"
                            className="min-h-[36px] px-2.5 rounded-lg border border-[#2E6F56]/35 bg-[#2E6F56]/10 text-[#2E6F56] hover:bg-[#2E6F56]/20 disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {approvingId === s.id ? 'Aprobando…' : 'Aprobar'}
                          </button>
                        )}
                        {(s.estado === 'Pagada' || s.estado === 'Pendiente') && (
                          <button
                            type="button"
                            onClick={() => openReturnModal(s, 'Devuelta')}
                            title="Registrar devolución o cancelación y devolver stock"
                            className="min-h-[36px] px-2.5 rounded-lg border border-[#8AA1B8]/40 bg-[#E7EEF6] text-[#233345] hover:bg-[#D5E2F0] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Devolver
                          </button>
                        )}
                        {(s.estado === 'Cancelada' || s.estado === 'Devuelta') &&
                          !s.stockReingresado && (
                            <button
                              type="button"
                              onClick={() => openReturnModal(s, s.estado === 'Cancelada' ? 'Cancelada' : 'Devuelta')}
                              title="Reingresar unidades de esta orden al inventario"
                              className="min-h-[36px] px-2.5 rounded-lg border border-[#2E6F56]/35 bg-[#2E6F56]/10 text-[#2E6F56] hover:bg-[#2E6F56]/20 text-xs font-semibold inline-flex items-center gap-1"
                            >
                              <PackageCheck className="w-3.5 h-3.5" />
                              Reingresar
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => openTrackingModal(s)}
                          title="Editar guía de envío"
                          className="min-h-[36px] min-w-[36px] rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-[#556577] hover:border-[#8AA1B8] hover:text-[#233345] inline-flex items-center justify-center"
                        >
                          <Truck className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectSale(s)}
                          title="Imprimir / Ver recibo"
                          className="min-h-[36px] px-2.5 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-medium text-[#233345] hover:border-[#8AA1B8] inline-flex items-center gap-1.5"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Recibo
                        </button>
                        {onDeleteSale &&
                          (confirmDeleteId === s.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                disabled={deletingId === s.id}
                                onClick={async () => {
                                  setDeletingId(s.id);
                                  try {
                                    await onDeleteSale(s.id);
                                    setConfirmDeleteId(null);
                                  } finally {
                                    setDeletingId(null);
                                  }
                                }}
                                className="min-h-[36px] px-2.5 rounded-lg bg-[#BA1A1A] text-[#FBF8F3] text-xs font-bold"
                              >
                                {deletingId === s.id ? '…' : 'Borrar'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="min-h-[36px] px-2 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-xs text-[#556577]"
                              >
                                No
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(s.id)}
                              title="Eliminar venta permanentemente"
                              aria-label={`Eliminar venta ${s.orden}`}
                              className="min-h-[36px] min-w-[36px] rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-[#556577] hover:text-[#BA1A1A] hover:border-[#BA1A1A]/40 inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Return / Cancel Modal */}
      {returnSale && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/45 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1]/60 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-[#5A738E]" />
                <h3 className="text-base font-semibold text-[#233345]">
                  {returnMode === 'Devuelta' ? 'Registrar devolución' : 'Cancelar orden'} · {returnSale.orden}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReturnSale(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmReturn} className="p-5 space-y-4 pb-safe">
              <div className="rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] p-3 text-xs space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="text-[#556577]">Cliente:</span>
                  <span className="font-semibold text-[#233345] truncate">
                    {returnSale.cliente}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#556577]">Productos ({returnSale.qty} uds):</span>
                  <span className="font-medium text-[#233345] truncate">
                    {returnSale.producto}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[#556577]">Valor orden:</span>
                  <span className="font-mono font-bold text-[#233345]">
                    {formatCOP(returnSale.total)}
                  </span>
                </div>
              </div>

              <div>
                <p className="text-xs font-medium text-[#556577] mb-1.5">
                  Tipo de gestión
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSwitchReturnMode('Devuelta')}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition-colors ${
                      returnMode === 'Devuelta'
                        ? 'border-[#8AA1B8] bg-[#E7EEF6] text-[#233345]'
                        : 'border-[#DFD4C3] bg-[#F7F3EC] text-[#556577]'
                    }`}
                  >
                    Devolución
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSwitchReturnMode('Cancelada')}
                    className={`min-h-[40px] rounded-xl border text-xs font-semibold transition-colors ${
                      returnMode === 'Cancelada'
                        ? 'border-[#BA1A1A]/50 bg-[#BA1A1A]/10 text-[#BA1A1A]'
                        : 'border-[#DFD4C3] bg-[#F7F3EC] text-[#556577]'
                    }`}
                  >
                    Cancelación
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#556577] mb-1.5">
                  Motivo
                </label>
                <div className="space-y-1.5">
                  {(returnMode === 'Cancelada' ? CANCELACION_REASONS : DEVOLUCION_REASONS).map(
                    (reason) => (
                      <label
                        key={reason}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs cursor-pointer transition-colors ${
                          returnReason === reason
                            ? 'border-[#8AA1B8] bg-[#E7EEF6] text-[#233345] font-semibold'
                            : 'border-[#DFD4C3] bg-[#F7F3EC] text-[#556577]'
                        }`}
                      >
                        <input
                          type="radio"
                          name="returnReason"
                          checked={returnReason === reason}
                          onChange={() => setReturnReason(reason)}
                          className="accent-[#233345]"
                        />
                        <span>{reason}</span>
                      </label>
                    )
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#556577] mb-1">
                  Observación adicional (opcional)
                </label>
                <input
                  value={returnNote}
                  onChange={(e) => setReturnNote(e.target.value)}
                  placeholder="Ej. Producto sellado, cambio de referencia o error de cobro…"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#2E6F56]/30 bg-[#2E6F56]/10 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={returnMode === 'Cancelada' ? true : returnRestock}
                  disabled={returnMode === 'Cancelada'}
                  onChange={(e) => setReturnRestock(e.target.checked)}
                  className="mt-0.5 accent-[#2E6F56]"
                />
                <span className="text-[#233345]">
                  <strong className="inline-flex items-center gap-1 text-[#2E6F56]">
                    <PackageCheck className="w-3.5 h-3.5" />
                    Reingresar {returnSale.qty} unidad(es) al inventario
                  </strong>
                  <span className="block text-[11px] text-[#556577] mt-0.5">
                    {returnMode === 'Cancelada'
                      ? 'Al cancelar la compra las unidades reservadas vuelven automáticamente al stock.'
                      : 'Desmarca solo si el producto regresó averiado y no puede volver a venderse.'}
                  </span>
                </span>
              </label>

              <button
                type="submit"
                disabled={savingReturn}
                className={`w-full min-h-[46px] rounded-xl text-sm font-bold text-[#FBF8F3] transition-colors ${
                  returnMode === 'Cancelada'
                    ? 'bg-[#BA1A1A] hover:opacity-90'
                    : 'bg-[#233345] hover:bg-[#5A738E]'
                }`}
              >
                {savingReturn
                  ? 'Procesando…'
                  : returnMode === 'Cancelada'
                  ? 'Confirmar cancelación y reingresar stock'
                  : 'Confirmar devolución'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Tracking / Guía Modal */}
      {trackingSale && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/45 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1]/60 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#233345]">
                Despacho y guía · {trackingSale.orden}
              </h3>
              <button
                type="button"
                onClick={() => setTrackingSale(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#556577] hover:text-[#233345]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTracking} className="p-5 space-y-3 pb-safe">
              <div>
                <label className="block text-xs font-medium text-[#556577] mb-1">
                  Transportadora
                </label>
                <select
                  value={transportadora}
                  onChange={(e) => setTransportadora(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] text-sm text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
                >
                  <option value="Interrapidísimo">Interrapidísimo</option>
                  <option value="Servientrega">Servientrega</option>
                  <option value="Coordinadora">Coordinadora</option>
                  <option value="Envía">Envía</option>
                  <option value="Domicilio propio">Domicilio propio</option>
                  <option value="Recoger en tienda">Recoger en tienda</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#556577] mb-1">
                  Número de guía
                </label>
                <input
                  value={guia}
                  onChange={(e) => setGuia(e.target.value)}
                  placeholder="Ej. SV-992014"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] font-mono text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
                />
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[46px] rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-semibold transition-colors"
              >
                {saving ? 'Guardando…' : 'Guardar envío'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
