import React, {useMemo, useState} from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Award,
  Calendar,
  Download,
  Plus,
  Receipt,
  Repeat,
  Trash2,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  Customer,
  EmpresaConfig,
  OperatingExpense,
  Product,
  Purchase,
  Sale,
} from '../types/yabi';
import {downloadCSV, formatCOP, genId, todayISO} from '../utils/format';
import {resolveShippingConfig} from '../utils/shippingColombia';

interface FlowTrendAnalyticsViewProps {
  empresa: EmpresaConfig;
  sales: Sale[];
  purchases: Purchase[];
  products: Product[];
  customers: Customer[];
  onInspectSale?: (sale: Sale) => void;
  onSaveEmpresa?: (empresa: EmpresaConfig) => Promise<void>;
  onNotify?: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

type TrendGranularity = 'daily' | 'weekly' | 'cumulative';
type ChannelFilter = 'all' | 'POS' | 'Tienda Online';

interface ChartPoint {
  key: string;
  label: string;
  shortLabel: string;
  sales: number;
  purchases: number;
  expenses: number;
  outflows: number;
  net: number;
}

interface ClientRegularityRow {
  key: string;
  nombre: string;
  orders: number;
  total: number;
  sharePct: number;
  avgTicket: number;
  avgDaysBetween: number | null;
  lastDate: string;
  daysSinceLast: number;
  preferredChannel: 'POS' | 'Tienda Online' | 'Mixto';
  tier: 'Frecuente' | 'Recurrente' | 'Primera compra';
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const EXPENSE_CATEGORIES: OperatingExpense['categoria'][] = [
  'Arriendo',
  'Servicios',
  'Nómina',
  'Envíos y Logística',
  'Marketing',
  'Otro',
];

function formatMonthLabel(ym: string): string {
  if (ym === 'all') return 'Todo el historial';
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m || m < 1 || m > 12) return ym;
  return `${MONTH_NAMES_ES[m - 1]} de ${y}`;
}

function getPreviousMonthKey(ym: string): string | null {
  if (ym === 'all') return null;
  const [yStr, mStr] = ym.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!y || !m) return null;
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatCompactMoney(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (abs >= 1_000) {
    return `${sign}$${Math.round(abs / 1_000)}k`;
  }
  return `${sign}$${Math.round(abs)}`;
}

function daysBetweenISO(a: string, b: string): number {
  const da = new Date(`${a}T12:00:00`).getTime();
  const db = new Date(`${b}T12:00:00`).getTime();
  if (Number.isNaN(da) || Number.isNaN(db)) return 0;
  return Math.max(0, Math.round(Math.abs(db - da) / 86_400_000));
}

function buildSmoothPath(points: {x: number; y: number}[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export const FlowTrendAnalyticsView: React.FC<FlowTrendAnalyticsViewProps> = ({
  empresa,
  sales,
  purchases,
  products,
  customers,
  onInspectSale,
  onSaveEmpresa,
  onNotify,
}) => {
  const currentMonthKey = todayISO().slice(0, 7);
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [channelFilter, setChannelFilter] = useState<ChannelFilter>('all');
  const [granularity, setGranularity] = useState<TrendGranularity>('weekly');
  const [showSalesSeries, setShowSalesSeries] = useState(true);
  const [showOutflowSeries, setShowOutflowSeries] = useState(true);
  const [showNetSeries, setShowNetSeries] = useState(true);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const [showExpenseForm, setShowExpenseForm] = useState(false);
  const [expConcepto, setExpConcepto] = useState('');
  const [expCategoria, setExpCategoria] = useState<OperatingExpense['categoria']>('Servicios');
  const [expMonto, setExpMonto] = useState('');
  const [expFecha, setExpFecha] = useState(todayISO());
  const [savingExpense, setSavingExpense] = useState(false);

  const shippingCfg = useMemo(() => resolveShippingConfig(empresa), [empresa]);
  const operatingExpenses = useMemo(
    () => shippingCfg.gastosOperativos || [],
    [shippingCfg.gastosOperativos]
  );

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey]);
    for (const s of sales) {
      if (s.fecha && s.fecha.length >= 7) set.add(s.fecha.slice(0, 7));
    }
    for (const p of purchases) {
      if (p.fecha && p.fecha.length >= 7) set.add(p.fecha.slice(0, 7));
    }
    for (const g of operatingExpenses) {
      if (g.fecha && g.fecha.length >= 7) set.add(g.fecha.slice(0, 7));
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [sales, purchases, operatingExpenses, currentMonthKey]);

  const validSalesAll = useMemo(
    () =>
      sales.filter((s) => {
        if (s.estado === 'Cancelada' || s.estado === 'Devuelta') return false;
        if (channelFilter !== 'all' && (s.origen || 'POS') !== channelFilter) return false;
        return true;
      }),
    [sales, channelFilter]
  );

  const periodSales = useMemo(() => {
    if (selectedMonth === 'all') return validSalesAll;
    return validSalesAll.filter((s) => (s.fecha || '').startsWith(selectedMonth));
  }, [validSalesAll, selectedMonth]);

  const periodPurchases = useMemo(() => {
    if (selectedMonth === 'all') return purchases;
    return purchases.filter((p) => (p.fecha || '').startsWith(selectedMonth));
  }, [purchases, selectedMonth]);

  const periodExpenses = useMemo(() => {
    if (selectedMonth === 'all') return operatingExpenses;
    return operatingExpenses.filter((g) => (g.fecha || '').startsWith(selectedMonth));
  }, [operatingExpenses, selectedMonth]);

  const prevMonthStats = useMemo(() => {
    const prevKey = getPreviousMonthKey(selectedMonth);
    if (!prevKey) return {revenue: 0, outflows: 0};
    const prevSales = validSalesAll.filter((s) => (s.fecha || '').startsWith(prevKey));
    const prevPur = purchases.filter((p) => (p.fecha || '').startsWith(prevKey));
    const prevExp = operatingExpenses.filter((g) => (g.fecha || '').startsWith(prevKey));
    return {
      revenue: prevSales.reduce((sum, s) => sum + Number(s.total || 0), 0),
      outflows:
        prevPur.reduce((sum, p) => sum + Number(p.total || 0), 0) +
        prevExp.reduce((sum, g) => sum + Number(g.monto || 0), 0),
    };
  }, [selectedMonth, validSalesAll, purchases, operatingExpenses]);

  const summary = useMemo(() => {
    const revenue = periodSales.reduce((sum, s) => sum + Number(s.total || 0), 0);
    const posRevenue = periodSales
      .filter((s) => (s.origen || 'POS') === 'POS')
      .reduce((sum, s) => sum + Number(s.total || 0), 0);
    const webRevenue = periodSales
      .filter((s) => (s.origen || 'POS') === 'Tienda Online')
      .reduce((sum, s) => sum + Number(s.total || 0), 0);

    const purchasesTotal = periodPurchases.reduce((sum, p) => sum + Number(p.total || 0), 0);
    const expensesTotal = periodExpenses.reduce((sum, g) => sum + Number(g.monto || 0), 0);
    const totalOutflows = purchasesTotal + expensesTotal;
    const netFlow = revenue - totalOutflows;

    const netMarginPct = revenue > 0 ? (netFlow / revenue) * 100 : totalOutflows > 0 ? -100 : 0;
    const outflowRatioPct = revenue > 0 ? (totalOutflows / revenue) * 100 : 0;
    const coverageRatio =
      totalOutflows > 0 ? revenue / totalOutflows : revenue > 0 ? revenue / 1000 : 0;

    const productCostTotal = periodSales.reduce((sum, s) => {
      if (typeof s.costoTotal === 'number' && s.costoTotal > 0) return sum + s.costoTotal;
      const netSale = Math.max(0, Number(s.total || 0) - Number(s.envio || 0));
      if (Array.isArray(s.items) && s.items.length > 0) {
        const itemsCost = s.items.reduce((acc, it) => {
          const itemCosto = Number(it.costo || 0);
          if (itemCosto > 0) return acc + itemCosto * Number(it.qty || 0);
          const matchedProd = products.find((p) => p.id === it.productoId);
          if (matchedProd && matchedProd.costo > 0) {
            return acc + matchedProd.costo * Number(it.qty || 0);
          }
          const lineNet = Number(it.precio || 0) * Number(it.qty || 0);
          return acc + Math.round(lineNet * 0.55);
        }, 0);
        if (itemsCost > 0) return sum + itemsCost;
      }
      const prod = products.find((p) => p.id === s.productoId);
      return sum + (prod && prod.costo > 0 ? prod.costo * s.qty : Math.round(netSale * 0.55));
    }, 0);
    const shippingTotal = periodSales.reduce((sum, s) => sum + Number(s.envio || 0), 0);
    const productRevenue = Math.max(0, revenue - shippingTotal);
    const grossProfit = productRevenue - productCostTotal;
    const grossMarginPct = productRevenue > 0 ? (grossProfit / productRevenue) * 100 : 0;

    const revChangePct =
      prevMonthStats.revenue > 0
        ? ((revenue - prevMonthStats.revenue) / prevMonthStats.revenue) * 100
        : null;

    const avgTicket = periodSales.length > 0 ? Math.round(revenue / periodSales.length) : 0;
    const posPct = revenue > 0 ? (posRevenue / revenue) * 100 : 0;
    const webPct = revenue > 0 ? (webRevenue / revenue) * 100 : 0;

    const sortedByTotal = [...periodSales].sort((a, b) => Number(b.total) - Number(a.total));
    const highestSale = sortedByTotal[0] || null;
    const topSales = sortedByTotal.slice(0, 5);

    const byPayment = new Map<string, {amount: number; count: number}>();
    for (const s of periodSales) {
      const cur = byPayment.get(s.pago) || {amount: 0, count: 0};
      cur.amount += Number(s.total || 0);
      cur.count += 1;
      byPayment.set(s.pago, cur);
    }
    const paymentBreakdown = Array.from(byPayment.entries())
      .map(([method, info]) => ({
        method,
        amount: info.amount,
        count: info.count,
        pct: revenue > 0 ? (info.amount / revenue) * 100 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    return {
      revenue,
      posRevenue,
      webRevenue,
      posPct,
      webPct,
      purchasesTotal,
      expensesTotal,
      totalOutflows,
      netFlow,
      netMarginPct,
      outflowRatioPct,
      coverageRatio,
      grossProfit,
      grossMarginPct,
      revChangePct,
      avgTicket,
      highestSale,
      topSales,
      paymentBreakdown,
    };
  }, [periodSales, periodPurchases, periodExpenses, products, prevMonthStats.revenue]);

  const clientRegularity = useMemo<ClientRegularityRow[]>(() => {
    const today = todayISO();
    const map = new Map<
      string,
      {
        nombre: string;
        orders: number;
        total: number;
        dates: string[];
        posCount: number;
        webCount: number;
      }
    >();

    for (const s of periodSales) {
      const rawName = (s.cliente || 'Cliente Mostrador').trim();
      const matchedCustomer = s.clienteId
        ? customers.find((c) => c.id === s.clienteId)
        : customers.find((c) => c.nombre.trim().toLowerCase() === rawName.toLowerCase());
      const key = matchedCustomer
        ? `cid:${matchedCustomer.id}`
        : `name:${rawName.toLowerCase()}`;
      const displayName = matchedCustomer ? matchedCustomer.nombre : rawName;
      const cur = map.get(key) || {
        nombre: displayName,
        orders: 0,
        total: 0,
        dates: [],
        posCount: 0,
        webCount: 0,
      };
      cur.orders += 1;
      cur.total += Number(s.total || 0);
      if (s.fecha) cur.dates.push(s.fecha);
      if ((s.origen || 'POS') === 'Tienda Online') cur.webCount += 1;
      else cur.posCount += 1;
      map.set(key, cur);
    }

    const totalRevenue = periodSales.reduce((sum, s) => sum + Number(s.total || 0), 0);

    return Array.from(map.entries())
      .map(([key, row]) => {
        const sortedDates = [...row.dates].sort((a, b) => a.localeCompare(b));
        const firstDate = sortedDates[0] || today;
        const lastDate = sortedDates[sortedDates.length - 1] || today;
        const avgDaysBetween =
          sortedDates.length >= 2
            ? Math.max(1, Math.round(daysBetweenISO(firstDate, lastDate) / (sortedDates.length - 1)))
            : null;
        const daysSinceLast = daysBetweenISO(lastDate, today);
        const preferredChannel: ClientRegularityRow['preferredChannel'] =
          row.posCount > 0 && row.webCount > 0
            ? 'Mixto'
            : row.webCount > 0
            ? 'Tienda Online'
            : 'POS';
        const tier: ClientRegularityRow['tier'] =
          row.orders >= 3 ? 'Frecuente' : row.orders === 2 ? 'Recurrente' : 'Primera compra';
        return {
          key,
          nombre: row.nombre,
          orders: row.orders,
          total: row.total,
          sharePct: totalRevenue > 0 ? (row.total / totalRevenue) * 100 : 0,
          avgTicket: Math.round(row.total / Math.max(1, row.orders)),
          avgDaysBetween,
          lastDate,
          daysSinceLast,
          preferredChannel,
          tier,
        };
      })
      .sort((a, b) => {
        if (b.total !== a.total) return b.total - a.total;
        return b.orders - a.orders;
      });
  }, [periodSales, customers]);

  const topClient = clientRegularity[0] || null;

  const chartSeries = useMemo<ChartPoint[]>(() => {
    if (selectedMonth === 'all') {
      const byMonth = new Map<
        string,
        {sales: number; purchases: number; expenses: number}
      >();
      const ensure = (m: string) => {
        if (!byMonth.has(m)) byMonth.set(m, {sales: 0, purchases: 0, expenses: 0});
        return byMonth.get(m)!;
      };
      for (const s of periodSales) {
        if (s.fecha) ensure(s.fecha.slice(0, 7)).sales += Number(s.total || 0);
      }
      for (const p of periodPurchases) {
        if (p.fecha) ensure(p.fecha.slice(0, 7)).purchases += Number(p.total || 0);
      }
      for (const g of periodExpenses) {
        if (g.fecha) ensure(g.fecha.slice(0, 7)).expenses += Number(g.monto || 0);
      }
      const keys = Array.from(byMonth.keys()).sort((a, b) => a.localeCompare(b));
      let accSales = 0;
      let accOut = 0;
      return keys.map((k) => {
        const item = byMonth.get(k)!;
        const outflows = item.purchases + item.expenses;
        if (granularity === 'cumulative') {
          accSales += item.sales;
          accOut += outflows;
          return {
            key: k,
            label: formatMonthLabel(k),
            shortLabel: k,
            sales: accSales,
            purchases: item.purchases,
            expenses: item.expenses,
            outflows: accOut,
            net: accSales - accOut,
          };
        }
        return {
          key: k,
          label: formatMonthLabel(k),
          shortLabel: k,
          sales: item.sales,
          purchases: item.purchases,
          expenses: item.expenses,
          outflows,
          net: item.sales - outflows,
        };
      });
    }

    const [yStr, mStr] = selectedMonth.split('-');
    const year = Number(yStr) || new Date().getFullYear();
    const monthIdx = (Number(mStr) || 1) - 1;
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();

    const dailyBuckets: ChartPoint[] = Array.from({length: daysInMonth}, (_, idx) => {
      const dayNum = idx + 1;
      const iso = `${selectedMonth}-${String(dayNum).padStart(2, '0')}`;
      return {
        key: iso,
        label: `Día ${dayNum} · ${iso}`,
        shortLabel: String(dayNum),
        sales: 0,
        purchases: 0,
        expenses: 0,
        outflows: 0,
        net: 0,
      };
    });

    for (const s of periodSales) {
      const d = Number((s.fecha || '').slice(8, 10));
      if (d >= 1 && d <= daysInMonth) {
        dailyBuckets[d - 1].sales += Number(s.total || 0);
      }
    }
    for (const p of periodPurchases) {
      const d = Number((p.fecha || '').slice(8, 10));
      if (d >= 1 && d <= daysInMonth) {
        dailyBuckets[d - 1].purchases += Number(p.total || 0);
      }
    }
    for (const g of periodExpenses) {
      const d = Number((g.fecha || '').slice(8, 10));
      if (d >= 1 && d <= daysInMonth) {
        dailyBuckets[d - 1].expenses += Number(g.monto || 0);
      }
    }

    for (const b of dailyBuckets) {
      b.outflows = b.purchases + b.expenses;
      b.net = b.sales - b.outflows;
    }

    if (granularity === 'weekly') {
      const weeks = [
        {label: 'Semana 1 (1–7)', shortLabel: 'Semana 1', start: 0, end: 7},
        {label: 'Semana 2 (8–14)', shortLabel: 'Semana 2', start: 7, end: 14},
        {label: 'Semana 3 (15–21)', shortLabel: 'Semana 3', start: 14, end: 21},
        {label: `Semana 4 (22–${daysInMonth})`, shortLabel: 'Semana 4', start: 21, end: daysInMonth},
      ];
      return weeks.map((w, idx) => {
        const slice = dailyBuckets.slice(w.start, w.end);
        const sSum = slice.reduce((a, b) => a + b.sales, 0);
        const pSum = slice.reduce((a, b) => a + b.purchases, 0);
        const eSum = slice.reduce((a, b) => a + b.expenses, 0);
        const outSum = pSum + eSum;
        return {
          key: `W${idx + 1}`,
          label: w.label,
          shortLabel: w.shortLabel,
          sales: sSum,
          purchases: pSum,
          expenses: eSum,
          outflows: outSum,
          net: sSum - outSum,
        };
      });
    }

    if (granularity === 'cumulative') {
      let accSales = 0;
      let accPur = 0;
      let accExp = 0;
      return dailyBuckets.map((b) => {
        accSales += b.sales;
        accPur += b.purchases;
        accExp += b.expenses;
        const accOut = accPur + accExp;
        return {
          ...b,
          sales: accSales,
          purchases: accPur,
          expenses: accExp,
          outflows: accOut,
          net: accSales - accOut,
        };
      });
    }

    return dailyBuckets;
  }, [selectedMonth, granularity, periodSales, periodPurchases, periodExpenses]);

  const svgLayout = useMemo(() => {
    const W = 820;
    const H = 260;
    const padL = 62;
    const padR = 22;
    const padT = 20;
    const padB = 34;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const vals: number[] = [0];
    for (const pt of chartSeries) {
      if (showSalesSeries) vals.push(pt.sales);
      if (showOutflowSeries) vals.push(pt.outflows);
      if (showNetSeries) vals.push(pt.net);
    }
    let minVal = Math.min(...vals);
    let maxVal = Math.max(...vals);
    if (minVal === maxVal) {
      maxVal = minVal + 100_000;
    } else {
      const span = maxVal - minVal;
      maxVal += span * 0.12;
      if (minVal < 0) minVal -= span * 0.08;
    }
    const range = Math.max(1, maxVal - minVal);
    const toX = (idx: number) =>
      chartSeries.length <= 1
        ? padL + plotW / 2
        : padL + (idx / (chartSeries.length - 1)) * plotW;
    const toY = (v: number) => padT + ((maxVal - v) / range) * plotH;

    const salesPts = chartSeries.map((pt, idx) => ({x: toX(idx), y: toY(pt.sales)}));
    const outflowPts = chartSeries.map((pt, idx) => ({x: toX(idx), y: toY(pt.outflows)}));
    const netPts = chartSeries.map((pt, idx) => ({x: toX(idx), y: toY(pt.net)}));

    const ticksCount = 4;
    const yTicks = Array.from({length: ticksCount + 1}, (_, i) => {
      const val = minVal + (range * i) / ticksCount;
      return {val, y: toY(val)};
    });

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      zeroY: toY(0),
      yTicks,
      salesPts,
      outflowPts,
      netPts,
      salesPath: buildSmoothPath(salesPts),
      outflowPath: buildSmoothPath(outflowPts),
      netPath: buildSmoothPath(netPts),
    };
  }, [chartSeries, showSalesSeries, showOutflowSeries, showNetSeries]);

  const activePointIdx =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < chartSeries.length
      ? hoveredIdx
      : null;
  const activePoint = activePointIdx !== null ? chartSeries[activePointIdx] : null;

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Math.max(0, Math.round(Number(expMonto)));
    if (!expConcepto.trim() || numeric <= 0) {
      onNotify?.('Ingresa un concepto y monto válido en pesos.', 'error');
      return;
    }
    if (!onSaveEmpresa) return;
    setSavingExpense(true);
    try {
      const nextExpense: OperatingExpense = {
        id: genId('GX'),
        concepto: expConcepto.trim(),
        categoria: expCategoria,
        monto: numeric,
        fecha: expFecha || todayISO(),
      };
      const updatedList = [nextExpense, ...operatingExpenses];
      await onSaveEmpresa({
        ...empresa,
        shippingConfig: {
          ...shippingCfg,
          gastosOperativos: updatedList,
        },
      });
      setExpConcepto('');
      setExpMonto('');
      setShowExpenseForm(false);
      onNotify?.('Gasto operativo interno registrado en el flujo', 'success');
    } finally {
      setSavingExpense(false);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!onSaveEmpresa) return;
    const updatedList = operatingExpenses.filter((g) => g.id !== expenseId);
    await onSaveEmpresa({
      ...empresa,
      shippingConfig: {
        ...shippingCfg,
        gastosOperativos: updatedList,
      },
    });
    onNotify?.('Gasto interno eliminado', 'info');
  };

  const handleExportFlowCsv = () => {
    downloadCSV(
      `yabi-flujo-operativo-${selectedMonth}-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'Tramo',
        'Ventas COP',
        'Compras Inventario COP',
        'Gastos Internos COP',
        'Total Egresos COP',
        'Flujo Neto COP',
        'Margen Caja %',
      ],
      chartSeries.map((pt) => {
        const margin = pt.sales > 0 ? (((pt.net / pt.sales) * 100)).toFixed(1) : '0.0';
        return [
          pt.label,
          pt.sales,
          pt.purchases,
          pt.expenses,
          pt.outflows,
          pt.net,
          `${margin}%`,
        ];
      })
    );
    onNotify?.('Reporte detallado de tendencia y flujo exportado a CSV', 'success');
  };

  return (
    <div className="space-y-5">
      {/* Main Analytics Header & Trend Card */}
      <div className="rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] p-5 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-200/70 dark:border-[#0D1E35] pb-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <TrendingUp className="w-5 h-5 text-sky-600 dark:text-[#00C8FF] shrink-0" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Tendencia de Facturación, Gastos y Flujo
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{formatMonthLabel(selectedMonth)}</span>
              <span aria-hidden="true">·</span>
              <span>Control interno operativo (no DIAN)</span>
              <span aria-hidden="true">·</span>
              <span>Pesos COP y porcentajes</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Seleccionar período"
              value={selectedMonth}
              onChange={(e) => {
                setSelectedMonth(e.target.value);
                setHoveredIdx(null);
              }}
              className="h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/75 dark:bg-[#070E1A]/60 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {formatMonthLabel(m)}
                </option>
              ))}
              <option value="all">Todo el historial</option>
            </select>

            <div className="flex items-center p-1 bg-slate-100/80 dark:bg-[#070E1A]/70 border border-slate-200/80 dark:border-[#0D1E35] rounded-xl">
              {(
                [
                  {id: 'daily', label: 'Día a Día'},
                  {id: 'weekly', label: 'Por Semanas'},
                  {id: 'cumulative', label: 'Acumulado'},
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setGranularity(mode.id);
                    setHoveredIdx(null);
                  }}
                  className={`min-h-[32px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    granularity === mode.id
                      ? 'bg-white dark:bg-[#0F1E34] text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>

            {onSaveEmpresa && (
              <button
                type="button"
                onClick={() => setShowExpenseForm((v) => !v)}
                className="min-h-[40px] px-3.5 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                Gasto interno
              </button>
            )}

            <button
              type="button"
              onClick={handleExportFlowCsv}
              className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white/80 dark:bg-[#070E1A]/60 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#0E1A2E] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Download className="w-4 h-4 text-sky-600 dark:text-[#00C8FF]" />
              Exportar CSV
            </button>
          </div>
        </div>

        {/* Channel Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100/75 dark:bg-[#070E1A]/60 border border-slate-200/80 dark:border-[#0D1E35] rounded-xl">
            {(
              [
                {id: 'all', label: 'Todos los canales'},
                {id: 'POS', label: 'Caja POS'},
                {id: 'Tienda Online', label: 'Tienda Online'},
              ] as const
            ).map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setChannelFilter(ch.id)}
                className={`min-h-[32px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  channelFilter === ch.id
                    ? 'bg-white dark:bg-[#0F1E34] text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {ch.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSalesSeries((v) => !v)}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                showSalesSeries
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-[#00C8FF]'
                  : 'border-slate-200 dark:border-[#0D1E35] text-slate-400'
              }`}
            >
              Facturación (Ventas)
            </button>
            <button
              type="button"
              onClick={() => setShowOutflowSeries((v) => !v)}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                showOutflowSeries
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                  : 'border-slate-200 dark:border-[#0D1E35] text-slate-400'
              }`}
            >
              Compras y Gastos
            </button>
            <button
              type="button"
              onClick={() => setShowNetSeries((v) => !v)}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors ${
                showNetSeries
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-[#00E87C]'
                  : 'border-slate-200 dark:border-[#0D1E35] text-slate-400'
              }`}
            >
              Flujo Neto
            </button>
          </div>
        </div>

        {/* Inline Operating Expense Form */}
        {showExpenseForm && onSaveEmpresa && (
          <form
            onSubmit={handleAddExpense}
            className="p-4 rounded-xl border border-rose-500/30 bg-rose-500/5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Registrar gasto operativo interno
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Suma egresos reales (arriendo, servicios, pauta o fletes) al cálculo de flujo neto.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowExpenseForm(false)}
                aria-label="Cerrar formulario de gasto"
                className="w-8 h-8 rounded-lg border border-slate-200 dark:border-[#0D1E35] flex items-center justify-center text-slate-500 hover:text-slate-800 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              <input
                required
                value={expConcepto}
                onChange={(e) => setExpConcepto(e.target.value)}
                placeholder="Ej. Arriendo local o guías"
                className="lg:col-span-2 h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A] text-sm text-slate-900 dark:text-white"
              />
              <select
                value={expCategoria}
                onChange={(e) => setExpCategoria(e.target.value as OperatingExpense['categoria'])}
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A] text-xs font-medium text-slate-900 dark:text-white"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <input
                required
                type="number"
                min={100}
                step={500}
                value={expMonto}
                onChange={(e) => setExpMonto(e.target.value)}
                placeholder="Valor $ COP"
                className="h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A] font-mono text-sm text-slate-900 dark:text-white"
              />
              <div className="flex gap-2">
                <input
                  type="date"
                  value={expFecha}
                  onChange={(e) => setExpFecha(e.target.value)}
                  className="flex-1 min-w-0 h-10 px-2.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A] text-xs text-slate-900 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={savingExpense}
                  className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  {savingExpense ? 'Guardando…' : 'Guardar'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* 4 KPI Cards (Both COP & %) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200/80 dark:border-[#11243E] bg-slate-900 text-white p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-sky-300">
              <span className="font-semibold">Facturación del período</span>
              <span className="font-mono tabular-nums text-[11px]">
                {periodSales.length} {periodSales.length === 1 ? 'venta' : 'ventas'}
              </span>
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums tracking-tight">
              {formatCOP(summary.revenue)}
            </p>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-300 font-mono tabular-nums">
              {summary.revChangePct !== null ? (
                <>
                  {summary.revChangePct >= 0 ? (
                    <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  )}
                  <span
                    className={
                      summary.revChangePct >= 0 ? 'text-emerald-400 font-semibold' : 'text-rose-400 font-semibold'
                    }
                  >
                    {summary.revChangePct >= 0 ? '+' : ''}
                    {summary.revChangePct.toFixed(1)}% vs mes anterior
                  </span>
                </>
              ) : (
                <span>
                  POS {summary.posPct.toFixed(0)}% · Web {summary.webPct.toFixed(0)}%
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-rose-500/30 bg-slate-900 text-white p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-rose-300">
              <span className="font-semibold">Compras y Gastos</span>
              <span className="font-mono tabular-nums text-[11px]">
                {summary.outflowRatioPct.toFixed(1)}% s/ ventas
              </span>
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums tracking-tight">
              {formatCOP(summary.totalOutflows)}
            </p>
            <p className="text-[11px] text-slate-300 font-mono tabular-nums truncate">
              Compras {formatCompactMoney(summary.purchasesTotal)} · Gastos {formatCompactMoney(summary.expensesTotal)}
            </p>
          </div>

          <div
            className={`rounded-xl border bg-slate-900 text-white p-4 space-y-1.5 ${
              summary.netFlow >= 0 ? 'border-emerald-500/40' : 'border-rose-500/40'
            }`}
          >
            <div className="flex items-center justify-between text-xs">
              <span className={summary.netFlow >= 0 ? 'font-semibold text-emerald-300' : 'font-semibold text-rose-300'}>
                Flujo Operativo Neto
              </span>
              <span
                className={`font-mono tabular-nums text-[11px] font-bold ${
                  summary.netFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {summary.netMarginPct >= 0 ? '+' : ''}
                {summary.netMarginPct.toFixed(1)}%
              </span>
            </div>
            <p
              className={`text-2xl font-bold font-mono tabular-nums tracking-tight ${
                summary.netFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {summary.netFlow >= 0 ? '+' : '-'}
              {formatCOP(Math.abs(summary.netFlow))}
            </p>
            <p className="text-[11px] text-slate-300">
              {summary.netFlow >= 0 ? 'Superávit operativo del período' : 'Egresos superan ingresos del período'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-[#11243E] bg-slate-900 text-white p-4 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="font-semibold">Cobertura y Margen</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  summary.grossMarginPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                Margen {summary.grossMarginPct.toFixed(1)}%
              </span>
            </div>
            <p className="text-2xl font-bold font-mono tabular-nums tracking-tight text-sky-400">
              {summary.coverageRatio.toFixed(1)}x
            </p>
            <p
              className={`text-[11px] font-mono tabular-nums truncate ${
                summary.grossProfit >= 0 ? 'text-slate-300' : 'text-rose-300'
              }`}
            >
              Utilidad prod. {summary.grossProfit < 0 ? '-' : ''}
              {formatCOP(Math.abs(summary.grossProfit))}
            </p>
          </div>
        </div>

        {/* Interactive Smooth Flow Chart */}
        <div className="space-y-3 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>
              {activePoint
                ? `${activePoint.label} — Ventas ${formatCOP(activePoint.sales)} (${
                    summary.revenue > 0 ? ((activePoint.sales / summary.revenue) * 100).toFixed(1) : '0.0'
                  }%) · Egresos ${formatCOP(activePoint.outflows)} · Flujo ${
                    activePoint.net >= 0 ? '+' : '-'
                  }${formatCOP(Math.abs(activePoint.net))} (${
                    activePoint.sales > 0 ? ((activePoint.net / activePoint.sales) * 100).toFixed(1) : '0.0'
                  }%)`
                : 'Pasa el cursor o toca un punto de la gráfica para inspeccionar el tramo en $ y %'}
            </span>
            <span className="font-mono text-[11px]">Línea base: $0 COP (Punto de Equilibrio)</span>
          </div>

          <div className="relative w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgLayout.W} ${svgLayout.H}`}
              className="w-full min-w-[540px] h-64 select-none"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Horizontal Grid Lines & Y-Axis Labels */}
              {svgLayout.yTicks.map((t, i) => (
                <g key={i}>
                  <line
                    x1={svgLayout.padL}
                    x2={svgLayout.W - svgLayout.padR}
                    y1={t.y}
                    y2={t.y}
                    stroke="currentColor"
                    strokeOpacity={0.09}
                    strokeDasharray="3 4"
                  />
                  <text
                    x={svgLayout.padL - 8}
                    y={t.y + 4}
                    textAnchor="end"
                    className="fill-slate-400 text-[10px] font-mono"
                  >
                    {formatCompactMoney(t.val)}
                  </text>
                </g>
              ))}

              {/* Zero Reference Line */}
              <line
                x1={svgLayout.padL}
                x2={svgLayout.W - svgLayout.padR}
                y1={svgLayout.zeroY}
                y2={svgLayout.zeroY}
                stroke="#94a3b8"
                strokeOpacity={0.45}
                strokeDasharray="4 4"
              />

              {/* Hover Crosshair */}
              {activePointIdx !== null && svgLayout.salesPts[activePointIdx] && (
                <line
                  x1={svgLayout.salesPts[activePointIdx].x}
                  x2={svgLayout.salesPts[activePointIdx].x}
                  y1={svgLayout.padT}
                  y2={svgLayout.H - svgLayout.padB}
                  stroke="#00C8FF"
                  strokeOpacity={0.35}
                  strokeWidth={1.5}
                />
              )}

              {/* Sales Series */}
              {showSalesSeries && svgLayout.salesPath && (
                <>
                  <path
                    d={svgLayout.salesPath}
                    fill="none"
                    stroke="#0ea5e9"
                    strokeWidth={2.75}
                    strokeLinecap="round"
                  />
                  {svgLayout.salesPts.map((pt, idx) => (
                    <circle
                      key={`s-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={activePointIdx === idx ? 5.5 : chartSeries.length <= 12 ? 3.5 : 2.2}
                      fill="#0ea5e9"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                  ))}
                </>
              )}

              {/* Outflows Series */}
              {showOutflowSeries && svgLayout.outflowPath && (
                <>
                  <path
                    d={svgLayout.outflowPath}
                    fill="none"
                    stroke="#f43f5e"
                    strokeWidth={2.25}
                    strokeDasharray="5 4"
                    strokeLinecap="round"
                  />
                  {svgLayout.outflowPts.map((pt, idx) => (
                    <circle
                      key={`o-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={activePointIdx === idx ? 5 : chartSeries.length <= 12 ? 3 : 2}
                      fill="#f43f5e"
                      stroke="#ffffff"
                      strokeWidth={1.2}
                    />
                  ))}
                </>
              )}

              {/* Net Flow Series */}
              {showNetSeries && svgLayout.netPath && (
                <>
                  <path
                    d={svgLayout.netPath}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth={2.75}
                    strokeLinecap="round"
                  />
                  {svgLayout.netPts.map((pt, idx) => (
                    <circle
                      key={`n-${idx}`}
                      cx={pt.x}
                      cy={pt.y}
                      r={activePointIdx === idx ? 5.5 : chartSeries.length <= 12 ? 3.5 : 2.2}
                      fill="#10b981"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                  ))}
                </>
              )}

              {/* X-Axis Labels */}
              {chartSeries.map((pt, idx) => {
                const showLabel =
                  chartSeries.length <= 10 ||
                  idx === 0 ||
                  idx === chartSeries.length - 1 ||
                  idx % 3 === 0;
                if (!showLabel) return null;
                const x = svgLayout.salesPts[idx]?.x || svgLayout.padL;
                return (
                  <text
                    key={`x-${pt.key}`}
                    x={x}
                    y={svgLayout.H - 10}
                    textAnchor="middle"
                    className="fill-slate-500 dark:fill-slate-400 text-[10px] font-mono"
                  >
                    {pt.shortLabel}
                  </text>
                );
              })}

              {/* Invisible Hit Columns for Smooth Hover / Touch */}
              {chartSeries.map((pt, idx) => {
                const colW = Math.max(
                  14,
                  (svgLayout.W - svgLayout.padL - svgLayout.padR) / Math.max(1, chartSeries.length)
                );
                const x = (svgLayout.salesPts[idx]?.x || svgLayout.padL) - colW / 2;
                return (
                  <rect
                    key={`hit-${pt.key}`}
                    x={x}
                    y={svgLayout.padT}
                    width={colW}
                    height={svgLayout.H - svgLayout.padT - svgLayout.padB}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onClick={() => setHoveredIdx(idx)}
                  />
                );
              })}
            </svg>
          </div>
        </div>
      </div>

      {/* Row 2: Client Regularity & Highest Sale */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Left: Client Regularity & Top Buyer */}
        <div className="rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] p-5 space-y-4 flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-sky-600 dark:text-[#00C8FF]" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Regularidad de clientes y mayor compra
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Frecuencia de recompra, participación en % y monto acumulado en $ COP.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              {clientRegularity.length} {clientRegularity.length === 1 ? 'cliente' : 'clientes'}
            </span>
          </div>

          {topClient ? (
            <div className="p-3.5 rounded-xl border border-sky-500/25 bg-sky-500/10 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-700 dark:text-[#00C8FF]">
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  <span>Cliente con más compra del período</span>
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
                  {topClient.nombre}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  {topClient.orders} {topClient.orders === 1 ? 'compra' : 'compras'} ·{' '}
                  {topClient.avgDaysBetween
                    ? `cada ${topClient.avgDaysBetween} días`
                    : 'Compra única'}{' '}
                  · {topClient.preferredChannel}
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatCOP(topClient.total)}
                </p>
                <p className="text-xs font-mono tabular-nums font-semibold text-sky-700 dark:text-[#00C8FF]">
                  {topClient.sharePct.toFixed(1)}% del total vendido
                </p>
              </div>
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] text-xs text-slate-500 dark:text-slate-400">
              Aún no hay ventas registradas en este período para medir regularidad.
            </div>
          )}

          {clientRegularity.length > 0 && (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-[#0D1E35] text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3">Cliente</th>
                    <th className="py-2 px-2 text-right">Compras</th>
                    <th className="py-2 px-2">Regularidad</th>
                    <th className="py-2 pl-2 text-right">Total ($ y %)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#0D1E35]/80 text-xs">
                  {clientRegularity.slice(0, 7).map((c) => (
                    <tr key={c.key} className="hover:bg-slate-50/60 dark:hover:bg-[#0E1A2E]/35">
                      <td className="py-2.5 pr-3">
                        <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[160px]">
                          {c.nombre}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Última: {c.lastDate}
                        </p>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200">
                        {c.orders}
                      </td>
                      <td className="py-2.5 px-2">
                        <p
                          className={`font-semibold ${
                            c.tier === 'Frecuente'
                              ? 'text-emerald-600 dark:text-[#00E87C]'
                              : c.tier === 'Recurrente'
                              ? 'text-sky-600 dark:text-[#00C8FF]'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {c.tier}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums flex items-center gap-1">
                          <Repeat className="w-3 h-3 shrink-0" />
                          {c.avgDaysBetween ? `Cada ${c.avgDaysBetween} d` : '1 pedido'}
                        </p>
                      </td>
                      <td className="py-2.5 pl-2 text-right font-mono tabular-nums">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {formatCOP(c.total)}
                        </p>
                        <p className="text-[11px] text-sky-600 dark:text-[#00C8FF] font-semibold">
                          {c.sharePct.toFixed(1)}% · Prom {formatCompactMoney(c.avgTicket)}
                        </p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Right: Highest Sale & Top Orders + Payment/Channel Weight */}
        <div className="rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] p-5 space-y-4 flex flex-col">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-600 dark:text-[#00E87C]" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Venta más alta y peso por canal
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Orden récord del período, Top 5 en $ y %, y distribución por método de pago.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
              Ticket prom. {formatCOP(summary.avgTicket)}
            </span>
          </div>

          {summary.highestSale ? (
            (() => {
              const hs = summary.highestSale;
              const shareOfTotal =
                summary.revenue > 0 ? (Number(hs.total) / summary.revenue) * 100 : 0;
              const vsAvgPct =
                summary.avgTicket > 0
                  ? ((Number(hs.total) - summary.avgTicket) / summary.avgTicket) * 100
                  : 0;
              return (
                <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-[#00E87C]">
                      <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                      <span>Venta más alta ({hs.orden})</span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate mt-0.5">
                      {hs.producto} — {hs.cliente}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                      {hs.fecha} · {hs.origen || 'POS'} · {hs.pago}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="text-right">
                      <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatCOP(hs.total)}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums font-semibold text-emerald-700 dark:text-[#00E87C]">
                        {shareOfTotal.toFixed(1)}% del mes
                        {vsAvgPct > 0 ? ` · +${vsAvgPct.toFixed(0)}% vs prom.` : ''}
                      </p>
                    </div>
                    {onInspectSale && (
                      <button
                        type="button"
                        onClick={() => onInspectSale(hs)}
                        className="min-h-[38px] min-w-[38px] rounded-xl border border-emerald-500/35 bg-white/80 dark:bg-[#0B1525] flex items-center justify-center text-emerald-700 dark:text-[#00E87C] hover:bg-white dark:hover:bg-[#0E1A2E]"
                        aria-label="Ver recibo de la venta más alta"
                      >
                        <Receipt className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })()
          ) : (
            <div className="p-4 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] text-xs text-slate-500 dark:text-slate-400">
              No hay ventas en este filtro todavía.
            </div>
          )}

          {/* Top 5 Highest Sales */}
          {summary.topSales.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Top ventas más altas del período
              </p>
              <div className="divide-y divide-slate-100 dark:divide-[#0D1E35]/80">
                {summary.topSales.map((s) => {
                  const pct = summary.revenue > 0 ? (Number(s.total) / summary.revenue) * 100 : 0;
                  return (
                    <div
                      key={s.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-white truncate">
                          <span className="font-mono font-semibold">{s.orden}</span> · {s.cliente}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {s.producto} · {s.fecha} · {s.origen || 'POS'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <p className="font-bold text-slate-900 dark:text-white">
                            {formatCOP(s.total)}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {pct.toFixed(1)}%
                          </p>
                        </div>
                        {onInspectSale && (
                          <button
                            type="button"
                            onClick={() => onInspectSale(s)}
                            aria-label={`Ver recibo ${s.orden}`}
                            className="w-8 h-8 rounded-lg border border-slate-200 dark:border-[#0D1E35] flex items-center justify-center text-slate-500 hover:text-sky-600 dark:hover:text-[#00C8FF]"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Channel & Payment Breakdown ($ + %) */}
          {summary.revenue > 0 && (
            <div className="pt-2 border-t border-slate-200/70 dark:border-[#0D1E35] space-y-2.5">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Distribución POS vs Web y medios de pago ($ y %)
              </p>
              <div className="space-y-2">
                <div className="flex justify-between text-xs font-mono tabular-nums">
                  <span className="text-slate-600 dark:text-slate-300">
                    POS: {formatCOP(summary.posRevenue)} ({summary.posPct.toFixed(1)}%)
                  </span>
                  <span className="text-sky-600 dark:text-[#00C8FF]">
                    Web: {formatCOP(summary.webRevenue)} ({summary.webPct.toFixed(1)}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-[#0D1E35] overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500"
                    style={{width: `${summary.posPct}%`}}
                  />
                  <div
                    className="h-full bg-sky-500"
                    style={{width: `${summary.webPct}%`}}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {summary.paymentBreakdown.slice(0, 4).map((pm) => (
                    <div
                      key={pm.method}
                      className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300"
                    >
                      <span className="truncate pr-1">{pm.method}</span>
                      <span className="font-semibold text-slate-900 dark:text-white shrink-0">
                        {formatCompactMoney(pm.amount)} ({pm.pct.toFixed(0)}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Operating Expenses Ledger (when any exist) */}
      {periodExpenses.length > 0 && (
        <div className="rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-[#0D1E35] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-rose-500" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Gastos operativos internos del período ({periodExpenses.length})
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-rose-600 dark:text-rose-400">
              Total: {formatCOP(summary.expensesTotal)} (
              {summary.revenue > 0
                ? ((summary.expensesTotal / summary.revenue) * 100).toFixed(1)
                : '0.0'}
              % s/ ventas)
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-[#0D1E35]">
            {periodExpenses.map((g) => (
              <div
                key={g.id}
                className="px-5 py-3 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-white truncate">
                    {g.concepto}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                    {g.fecha} · {g.categoria}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono tabular-nums font-bold text-rose-600 dark:text-rose-400">
                    -{formatCOP(g.monto)}
                  </span>
                  {onSaveEmpresa && (
                    <button
                      type="button"
                      onClick={() => handleDeleteExpense(g.id)}
                      aria-label="Eliminar gasto interno"
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-[#0D1E35] flex items-center justify-center text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
