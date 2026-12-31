import React, {useMemo, useState} from 'react';
import {BarChart3, Download, Flame, Printer, Receipt, Trash2, TrendingUp, X} from 'lucide-react';
import type {Customer, EmpresaConfig, Product, Purchase, Sale} from '../types/yabi';
import {downloadCSV, formatCOP} from '../utils/format';
import {resolveEmpresaLogo} from '../utils/storeLogo';
import {FlowTrendAnalyticsView} from './FlowTrendAnalyticsView';
import {StorefrontHeatmapView} from './StorefrontHeatmapView';

interface ReportsViewProps {
  empresa?: EmpresaConfig;
  sales: Sale[];
  purchases?: Purchase[];
  products: Product[];
  customers?: Customer[];
  onInspectSale: (sale: Sale) => void;
  onSaveEmpresa?: (empresa: EmpresaConfig) => Promise<void>;
  onClearAllSales?: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  empresa,
  sales,
  purchases = [],
  products,
  customers = [],
  onInspectSale,
  onSaveEmpresa,
  onClearAllSales,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'summary' | 'flow' | 'heatmap'>('summary');
  const [channelFilter, setChannelFilter] = useState<'all' | 'POS' | 'Tienda Online'>('all');
  const [confirmClearReports, setConfirmClearReports] = useState(false);
  const [clearingReports, setClearingReports] = useState(false);
  const [printReportOpen, setPrintReportOpen] = useState(false);

  const filteredSales = useMemo(() => {
    if (channelFilter === 'all') return sales;
    return sales.filter((s) => (s.origen || 'POS') === channelFilter);
  }, [sales, channelFilter]);

  const stats = useMemo(() => {
    const activeSales = filteredSales.filter(
      (s) => s.estado !== 'Cancelada' && s.estado !== 'Devuelta'
    );
    const paidSales = activeSales.filter((s) => s.estado === 'Pagada');
    const pendingSales = activeSales.filter((s) => s.estado === 'Pendiente');
    const returnedOrCanceled = filteredSales.filter(
      (s) => s.estado === 'Cancelada' || s.estado === 'Devuelta'
    );
    const revenue = activeSales.reduce((sum, s) => sum + s.total, 0);
    const totalShipping = activeSales.reduce((sum, s) => sum + Number(s.envio || 0), 0);
    const productRevenue = Math.max(0, revenue - totalShipping);
    const productLookup = new Map<string, Product>();
    for (const p of products) productLookup.set(p.id, p);

    const totalCost = activeSales.reduce((sum, s) => {
      if (typeof s.costoTotal === 'number' && s.costoTotal > 0) return sum + s.costoTotal;
      if (Array.isArray(s.items) && s.items.length > 0) {
        return (
          sum +
          s.items.reduce((itemSum, it) => {
            const p = productLookup.get(it.productoId);
            const unitCost = Number(it.costo || p?.costo || 0);
            return itemSum + unitCost * Number(it.qty || 1);
          }, 0)
        );
      }
      const prod = productLookup.get(s.productoId);
      const netSaleTotal = Math.max(0, s.total - Number(s.envio || 0));
      return sum + (prod ? prod.costo * s.qty : Math.round(netSaleTotal * 0.55));
    }, 0);
    const profit = productRevenue - totalCost;
    const marginPct = productRevenue > 0 ? Math.round((profit / productRevenue) * 100) : 0;
    const avgTicket = activeSales.length > 0 ? Math.round(revenue / activeSales.length) : 0;

    const byPayment = new Map<string, number>();
    for (const s of activeSales) {
      byPayment.set(s.pago, (byPayment.get(s.pago) || 0) + s.total);
    }

    const byProduct = new Map<string, {name: string; qty: number; total: number}>();
    for (const s of activeSales) {
      if (s.items && s.items.length > 0) {
        for (const it of s.items) {
          const cur = byProduct.get(it.nombre) || {name: it.nombre, qty: 0, total: 0};
          cur.qty += it.qty;
          cur.total += it.precio * it.qty;
          byProduct.set(it.nombre, cur);
        }
      } else {
        const cur = byProduct.get(s.producto) || {name: s.producto, qty: 0, total: 0};
        cur.qty += s.qty;
        cur.total += Math.max(0, s.total - Number(s.envio || 0));
        byProduct.set(s.producto, cur);
      }
    }

    const topProducts = Array.from(byProduct.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    const paymentBreakdown = Array.from(byPayment.entries()).sort((a, b) => b[1] - a[1]);

    return {
      revenue,
      totalShipping,
      profit,
      marginPct,
      avgTicket,
      topProducts,
      paymentBreakdown,
      paidSum: paidSales.reduce((sum, s) => sum + s.total, 0),
      pendingSum: pendingSales.reduce((sum, s) => sum + s.total, 0),
      excludedCount: returnedOrCanceled.length,
    };
  }, [filteredSales, products]);

  const handleExportCSV = () => {
    const productLookup = new Map<string, Product>();
    for (const p of products) productLookup.set(p.id, p);
    downloadCSV(
      `yabi-store-ventas-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Orden',
        'Fecha',
        'Hora',
        'Canal',
        'Vendedor',
        'Cliente',
        'Producto',
        'Cantidad',
        'Pago',
        'Descuento COP',
        'Envío COP',
        'Ciudad Destino',
        'Costo COP',
        'Total COP',
        'Estado',
        'Motivo',
      ],
      filteredSales.map((s) => {
        const estimatedCost =
          typeof s.costoTotal === 'number' && s.costoTotal > 0
            ? s.costoTotal
            : Array.isArray(s.items) && s.items.length > 0
            ? s.items.reduce(
                (acc, it) =>
                  acc + Number(it.costo || productLookup.get(it.productoId)?.costo || 0) * Number(it.qty || 1),
                0
              )
            : (productLookup.get(s.productoId)?.costo || 0) * Number(s.qty || 1);
        return [
          s.orden,
          s.fecha,
          s.hora || '',
          s.origen || 'POS',
          s.vendedor || '',
          s.cliente,
          s.producto,
          s.qty,
          s.pago,
          Number(s.desc || 0),
          Number(s.envio || 0),
          s.ciudadDestino || '',
          estimatedCost,
          s.total,
          s.estado,
          s.motivoDevolucion || '',
        ];
      })
    );
    onNotify('Reporte CSV descargado para contabilidad', 'success');
  };

  const resolvedEmpresa: EmpresaConfig = empresa || {
    id: 'EMP001',
    nombre: "YA'BI Store",
    iva: 0,
    plan: 'Pro',
    color: '#00C8FF',
    activa: true,
  };
  const storeLogo = resolveEmpresaLogo(resolvedEmpresa);

  const handlePrintReportDoc = () => {
    document.body.classList.add('yabi-printing-doc');
    const cleanup = () => {
      document.body.classList.remove('yabi-printing-doc');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-8">
      {/* Sub-module Navigation inside Reportes */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setSubTab('summary')}
          className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-colors ${
            subTab === 'summary'
              ? 'bg-white dark:bg-[#0F1E34] border-sky-500/50 dark:border-[#00C8FF]/50 shadow-sm'
              : 'bg-white/55 dark:bg-[#0B1525]/45 border-slate-200/80 dark:border-[#0D1E35] hover:border-slate-300 dark:hover:border-[#1B3357]'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-[#00C8FF] flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Resumen y Ventas ({sales.length})
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Ingresos, utilidad, medios de pago, top productos e historial
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('flow')}
          className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-colors ${
            subTab === 'flow'
              ? 'bg-white dark:bg-[#0F1E34] border-emerald-500/50 dark:border-[#00E87C]/50 shadow-sm'
              : 'bg-white/55 dark:bg-[#0B1525]/45 border-slate-200/80 dark:border-[#0D1E35] hover:border-emerald-500/35 dark:hover:border-[#00E87C]/35'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-[#00E87C] flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Tendencia de Flujo y Clientes
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Control interno (no DIAN) · $ y %, gastos internos, cliente top y venta récord
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('heatmap')}
          className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-colors ${
            subTab === 'heatmap'
              ? 'bg-white dark:bg-[#0F1E34] border-[#0057D9]/55 dark:border-[#41BEFD]/55 shadow-sm'
              : 'bg-white/55 dark:bg-[#0B1525]/45 border-slate-200/80 dark:border-[#0D1E35] hover:border-[#0057D9]/35 dark:hover:border-[#41BEFD]/35'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-[#0057D9]/10 text-[#0041A7] dark:text-[#41BEFD] flex items-center justify-center shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Mapa de calor Tienda
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Analítica UX · Clics, puntero y atención en Tienda Online
            </p>
          </div>
        </button>
      </div>

      {subTab === 'heatmap' ? (
        <StorefrontHeatmapView
          empresa={resolvedEmpresa}
          products={products}
          sales={sales}
        />
      ) : subTab === 'flow' ? (
        <FlowTrendAnalyticsView
          empresa={resolvedEmpresa}
          sales={sales}
          purchases={purchases}
          products={products}
          customers={customers}
          onInspectSale={onInspectSale}
          onSaveEmpresa={onSaveEmpresa}
          onNotify={onNotify}
        />
      ) : (
        <>
      {/* Header Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center p-1 bg-slate-100/70 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-xl w-fit">
          {(
            [
              {id: 'all', label: 'Todos los canales'},
              {id: 'POS', label: 'Caja POS'},
              {id: 'Tienda Online', label: 'Tienda Online'},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setChannelFilter(tab.id)}
              className={`min-h-[38px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                channelFilter === tab.id
                  ? 'bg-white/90 dark:bg-[#0F1E34]/80 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onClearAllSales &&
            (sales.length > 0 || (resolvedEmpresa.shippingConfig?.gastosOperativos?.length || 0) > 0) &&
            !confirmClearReports && (
              <button
                type="button"
                onClick={() => setConfirmClearReports(true)}
                className="min-h-[44px] px-3.5 rounded-xl border border-rose-200 bg-rose-50/90 hover:bg-rose-100 text-rose-700 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                Reiniciar reportes y ventas de prueba
              </button>
            )}
          <button
            type="button"
            onClick={() => setPrintReportOpen(true)}
            className="min-h-[44px] px-4 rounded-xl bg-[#1266C5] hover:bg-[#1684E8] text-white text-sm font-semibold flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            Imprimir / PDF
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200/80 bg-white/80 text-sm font-medium text-[#073568] hover:border-[#1266C5] flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4 text-[#1266C5]" />
            Exportar CSV
          </button>
        </div>
      </div>

      {onClearAllSales && confirmClearReports && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50/95 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-rose-900">
            <strong>¿Eliminar ventas de prueba y reiniciar los reportes a $0?</strong>{' '}
            <span className="text-rose-700">Se borrarán las ventas de prueba y gastos de prueba registrados; tu catálogo e inventario no cambian.</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={clearingReports}
              onClick={async () => {
                setClearingReports(true);
                try {
                  await onClearAllSales();
                  setConfirmClearReports(false);
                } finally {
                  setClearingReports(false);
                }
              }}
              className="min-h-[38px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold whitespace-nowrap disabled:opacity-60"
            >
              {clearingReports ? 'Limpiando…' : 'Confirmar reinicio'}
            </button>
            <button
              type="button"
              disabled={clearingReports}
              onClick={() => setConfirmClearReports(false)}
              className="min-h-[38px] px-3.5 rounded-xl border border-rose-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Ingresos totales</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 truncate">
            {formatCOP(stats.revenue)}
          </p>
          {stats.totalShipping > 0 && (
            <p className="text-[11px] text-sky-600 dark:text-sky-400 mt-0.5 truncate">
              Incluye {formatCOP(stats.totalShipping)} en envíos
            </p>
          )}
        </div>
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Utilidad estimada</p>
          <p
            className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 truncate ${
              stats.profit < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {formatCOP(stats.profit)}
          </p>
        </div>
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Margen bruto</p>
          <p
            className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1 ${
              stats.marginPct < 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-900 dark:text-white'
            }`}
          >
            {stats.marginPct}%
          </p>
        </div>
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Ticket promedio</p>
          <p className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-1 truncate">
            {formatCOP(stats.avgTicket)}
          </p>
        </div>
      </div>

      {/* Breakdown Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Recaudo por método de pago
          </h3>
          {stats.paymentBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500">Sin ventas registradas.</p>
          ) : (
            <div className="space-y-3">
              {stats.paymentBreakdown.map(([method, amount]) => {
                const pct = stats.revenue > 0 ? Math.round((amount / stats.revenue) * 100) : 0;
                return (
                  <div key={method} className="space-y-1.5">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{method}</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatCOP(amount)} · {pct}%
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-600"
                        style={{width: `${pct}%`}}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Productos más vendidos
          </h3>
          {stats.topProducts.length === 0 ? (
            <p className="text-xs text-slate-500">Sin ventas registradas.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {stats.topProducts.map((item) => (
                <div key={item.name} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-white truncate">{item.name}</p>
                    <p className="text-xs text-slate-500 font-mono tabular-nums">{item.qty} uds.</p>
                  </div>
                  <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white shrink-0">
                    {formatCOP(item.total)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Sales Ledger */}
      <div className="bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Historial de ventas ({filteredSales.length})
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Cobradas: {formatCOP(stats.paidSum)} · Pendientes: {formatCOP(stats.pendingSum)}
            {stats.excludedCount > 0 ? ` · ${stats.excludedCount} devueltas/canceladas excluidas` : ''}
          </p>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {filteredSales.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              Aún no hay ventas en este filtro.
            </p>
          ) : (
            filteredSales.map((s) => (
              <div
                key={s.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/60 dark:hover:bg-[#0E1A2E]/40"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                      {s.orden}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{s.fecha}</span>
                    <span aria-hidden="true">·</span>
                    <span>{s.origen || 'POS'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{s.pago}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                        s.estado === 'Pagada'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-[#00E87C]'
                          : s.estado === 'Pendiente'
                          ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                          : s.estado === 'Devuelta'
                          ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                          : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {s.estado}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-slate-900 dark:text-white truncate mt-0.5">
                    {s.producto} — {s.cliente}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatCOP(s.total)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onInspectSale(s)}
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    aria-label="Ver recibo"
                  >
                    <Receipt className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
        </>
      )}

      {/* Printable Commercial Report Document Modal */}
      {printReportOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl bg-white dark:bg-[#0B1525] border border-slate-200 dark:border-[#0D1E35] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl max-h-[90vh] flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-[#0D1E35] flex items-center justify-between">
              <h3 className="text-base font-bold text-[#073568] dark:text-white">
                Documento de Reporte Comercial
              </h3>
              <button
                type="button"
                onClick={() => setPrintReportOpen(false)}
                aria-label="Cerrar documento de reporte"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4">
              <div
                id="yabi-print-target"
                className="rounded-xl border border-[#DCE5F0] bg-white p-5 space-y-4 text-xs text-[#073568]"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#DCE5F0] pb-4">
                  <div className="flex items-center gap-3.5">
                    {storeLogo && (
                      <div className="w-16 h-16 rounded-full border-2 border-[#BCE3FA] bg-white shadow-sm overflow-hidden shrink-0 flex items-center justify-center">
                        <img
                          src={storeLogo}
                          alt={`Logo ${resolvedEmpresa.nombre}`}
                          className="w-full h-full object-cover scale-[1.06]"
                        />
                      </div>
                    )}
                    <div>
                      <p className="text-base font-bold text-[#073568]">{resolvedEmpresa.nombre}</p>
                      {resolvedEmpresa.nit && <p className="text-[#556E8A]">NIT {resolvedEmpresa.nit}</p>}
                      {(resolvedEmpresa.direccion || resolvedEmpresa.ciudad) && (
                        <p className="text-[#556E8A]">
                          {[resolvedEmpresa.direccion, resolvedEmpresa.ciudad].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {resolvedEmpresa.telefono && (
                        <p className="text-[#556E8A]">Tel {resolvedEmpresa.telefono}</p>
                      )}
                    </div>
                  </div>
                  <div className="sm:text-right">
                    <p className="font-bold text-[#1266C5] uppercase tracking-wider">
                      Reporte Comercial
                    </p>
                    <p className="text-[#556E8A]">
                      Canal: {channelFilter === 'all' ? 'Todos los canales' : channelFilter}
                    </p>
                    <p className="font-mono text-[#556E8A]">
                      Fecha: {new Date().toLocaleDateString('es-CO')}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-lg border border-[#DCE5F0] bg-[#F3F7FC] p-2.5">
                    <p className="text-[10px] text-[#556E8A]">Ingresos totales</p>
                    <p className="text-sm font-bold font-mono">{formatCOP(stats.revenue)}</p>
                  </div>
                  <div className="rounded-lg border border-[#DCE5F0] bg-[#F3F7FC] p-2.5">
                    <p className="text-[10px] text-[#556E8A]">Utilidad estimada</p>
                    <p className="text-sm font-bold font-mono text-[#22A875]">
                      {formatCOP(stats.profit)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#DCE5F0] bg-[#F3F7FC] p-2.5">
                    <p className="text-[10px] text-[#556E8A]">Ticket promedio</p>
                    <p className="text-sm font-bold font-mono">{formatCOP(stats.avgTicket)}</p>
                  </div>
                  <div className="rounded-lg border border-[#DCE5F0] bg-[#F3F7FC] p-2.5">
                    <p className="text-[10px] text-[#556E8A]">Órdenes activas</p>
                    <p className="text-sm font-bold font-mono">{filteredSales.length}</p>
                  </div>
                </div>

                {stats.paymentBreakdown.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="font-bold text-[#073568]">Desglose por medio de pago</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {stats.paymentBreakdown.map(([method, amount]) => (
                        <div
                          key={method}
                          className="flex justify-between gap-2 rounded-lg border border-[#DCE5F0] px-2.5 py-1.5"
                        >
                          <span>{method}</span>
                          <span className="font-mono font-semibold">{formatCOP(amount)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <p className="font-bold text-[#073568]">
                    Detalle de movimientos ({filteredSales.slice(0, 25).length})
                  </p>
                  {filteredSales.length === 0 ? (
                    <p className="text-[#556E8A] py-2">No hay ventas registradas en el período.</p>
                  ) : (
                    <div className="border border-[#DCE5F0] rounded-lg overflow-hidden">
                      <div className="divide-y divide-[#DCE5F0]">
                        {filteredSales.slice(0, 25).map((s) => (
                          <div key={s.id} className="px-3 py-1.5 flex items-center justify-between gap-2">
                            <span className="truncate">
                              <strong className="font-mono">{s.orden}</strong> · {s.fecha} · {s.cliente}
                            </span>
                            <span className="font-mono font-bold shrink-0">{formatCOP(s.total)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <div className="px-5 py-4 border-t border-slate-200 dark:border-[#0D1E35] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrintReportOpen(false)}
                className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={handlePrintReportDoc}
                className="min-h-[42px] px-5 rounded-xl bg-[#1266C5] hover:bg-[#1684E8] text-white text-xs font-bold inline-flex items-center gap-2"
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
