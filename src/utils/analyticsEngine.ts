import type {
  AiAlert,
  Customer,
  EmpresaConfig,
  Product,
  Purchase,
  Sale,
  StoreReview,
  SupportTicket,
} from '../types/yabi';
import {todayISO} from './format';
import {resolveShippingConfig} from './shippingColombia';

export interface ProductMarginSnapshot {
  id: string;
  nombre: string;
  sku: string;
  cat: string;
  precio: number;
  costo: number;
  stock: number;
  minStock: number;
  marginPct: number;
  unitsSold30d: number;
  revenue30d: number;
  lastSoldDate: string | null;
  suggestedReorderQty: number;
}

export interface EcosystemBusinessSnapshot {
  empresaId: string;
  empresaNombre: string;
  ciudad: string;
  plan: string;
  todayDate: string;
  monthKey: string;
  todayRevenueCOP: number;
  todayOrdersCount: number;
  monthRevenueCOP: number;
  monthOrdersCount: number;
  posRevenueCOP: number;
  webRevenueCOP: number;
  grossProfitCOP: number;
  grossMarginPct: number;
  purchasesTotalCOP: number;
  operatingExpensesCOP: number;
  netOperatingProfitCOP: number;
  netCashFlowCOP: number;
  netMarginPct: number;
  pendingOrders: Array<{
    id: string;
    orden: string;
    cliente: string;
    total: number;
    pago: string;
    fecha: string;
    hoursPending: number;
    ciudadDestino?: string;
    guia?: string;
    transportadora?: string;
  }>;
  returnedOrCanceledCount: number;
  outOfStockProducts: ProductMarginSnapshot[];
  lowStockProducts: ProductMarginSnapshot[];
  slowMovingProducts: ProductMarginSnapshot[];
  topSellingProducts: ProductMarginSnapshot[];
  highMarginProducts: ProductMarginSnapshot[];
  lowMarginProducts: ProductMarginSnapshot[];
  recurringCustomers: Array<{
    nombre: string;
    orders: number;
    totalCOP: number;
    lastDate: string;
  }>;
  topClient: {
    nombre: string;
    orders: number;
    totalCOP: number;
    sharePct: number;
  } | null;
  highestSale: {
    orden: string;
    cliente: string;
    producto: string;
    totalCOP: number;
    fecha: string;
  } | null;
  highDiscountSalesCount: number;
  openTicketsCount: number;
  pendingReviewsCount: number;
  detectedAlerts: AiAlert[];
}

function diffDays(fromIso: string, toIso: string): number {
  const fromTs = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const toTs = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(fromTs) || !Number.isFinite(toTs)) return 0;
  return Math.max(0, Math.round((toTs - fromTs) / (1000 * 60 * 60 * 24)));
}

function addDaysISO(baseIso: string, deltaDays: number): string {
  const d = new Date(`${baseIso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return baseIso;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export function computeEcosystemBusinessSnapshot(params: {
  empresa: EmpresaConfig;
  products: Product[];
  sales: Sale[];
  purchases: Purchase[];
  customers: Customer[];
  tickets: SupportTicket[];
  reviews: StoreReview[];
}): EcosystemBusinessSnapshot {
  const {empresa, products, sales, purchases, customers, tickets, reviews} = params;
  const today = todayISO();
  const monthKey = today.slice(0, 7);
  const cutoff30d = addDaysISO(today, -30);

  const validSales = sales.filter(
    (s) => s.estado !== 'Cancelada' && s.estado !== 'Devuelta'
  );
  const returnedOrCanceledCount = sales.filter(
    (s) => s.estado === 'Cancelada' || s.estado === 'Devuelta'
  ).length;

  const todaySales = validSales.filter((s) => (s.fecha || '').slice(0, 10) === today);
  const todayRevenueCOP = todaySales.reduce((acc, s) => acc + Number(s.total || 0), 0);

  const monthSales = validSales.filter((s) => (s.fecha || '').startsWith(monthKey));
  const monthRevenueCOP = monthSales.reduce((acc, s) => acc + Number(s.total || 0), 0);
  const posRevenueCOP = monthSales
    .filter((s) => (s.origen || 'POS') === 'POS')
    .reduce((acc, s) => acc + Number(s.total || 0), 0);
  const webRevenueCOP = monthSales
    .filter((s) => (s.origen || 'POS') === 'Tienda Online')
    .reduce((acc, s) => acc + Number(s.total || 0), 0);

  const productLookup = new Map<string, Product>();
  for (const p of products) productLookup.set(p.id, p);

  const monthShippingTotal = monthSales.reduce(
    (acc, s) => acc + Number(s.envio || 0),
    0
  );
  const monthCogs = monthSales.reduce((acc, s) => {
    if (typeof s.costoTotal === 'number' && s.costoTotal > 0) {
      return acc + s.costoTotal;
    }
    if (Array.isArray(s.items) && s.items.length > 0) {
      return (
        acc +
        s.items.reduce((itemSum, it) => {
          const p = productLookup.get(it.productoId);
          const unitCost = Number(it.costo || p?.costo || 0);
          return itemSum + unitCost * Number(it.qty || 1);
        }, 0)
      );
    }
    const p = productLookup.get(s.productoId);
    const netSale = Math.max(0, Number(s.total || 0) - Number(s.envio || 0));
    return acc + (p ? Number(p.costo || 0) * Number(s.qty || 1) : Math.round(netSale * 0.55));
  }, 0);

  const productRevenue = Math.max(0, monthRevenueCOP - monthShippingTotal);
  const grossProfitCOP = productRevenue - monthCogs;
  const grossMarginPct =
    productRevenue > 0 ? (grossProfitCOP / productRevenue) * 100 : 0;

  const monthPurchases = purchases.filter((p) => (p.fecha || '').startsWith(monthKey));
  const purchasesTotalCOP = monthPurchases.reduce(
    (acc, p) => acc + Number(p.total || 0),
    0
  );

  const shippingCfg = resolveShippingConfig(empresa);
  const operatingExpensesCOP = (shippingCfg.gastosOperativos || [])
    .filter((g) => (g.fecha || '').startsWith(monthKey))
    .reduce((acc, g) => acc + Number(g.monto || 0), 0);

  const netOperatingProfitCOP = grossProfitCOP - operatingExpensesCOP;
  const netCashFlowCOP = monthRevenueCOP - (purchasesTotalCOP + operatingExpensesCOP);
  const netMarginPct =
    monthRevenueCOP > 0
      ? (netCashFlowCOP / monthRevenueCOP) * 100
      : purchasesTotalCOP + operatingExpensesCOP > 0
      ? -100
      : 0;

  // Product rotation & margin stats (last 30d + lifetime lastSoldDate)
  const units30Map = new Map<string, number>();
  const rev30Map = new Map<string, number>();
  const lastSoldMap = new Map<string, string>();

  for (const s of validSales) {
    const saleDate = (s.fecha || '').slice(0, 10);
    const inLast30 = saleDate >= cutoff30d;
    if (Array.isArray(s.items) && s.items.length > 0) {
      for (const it of s.items) {
        const pid = it.productoId;
        if (!pid) continue;
        const prevDate = lastSoldMap.get(pid);
        if (!prevDate || saleDate > prevDate) lastSoldMap.set(pid, saleDate);
        if (inLast30) {
          units30Map.set(pid, (units30Map.get(pid) || 0) + Number(it.qty || 1));
          rev30Map.set(
            pid,
            (rev30Map.get(pid) || 0) + Number(it.precio || 0) * Number(it.qty || 1)
          );
        }
      }
    } else if (s.productoId) {
      const pid = s.productoId;
      const prevDate = lastSoldMap.get(pid);
      if (!prevDate || saleDate > prevDate) lastSoldMap.set(pid, saleDate);
      if (inLast30) {
        units30Map.set(pid, (units30Map.get(pid) || 0) + Number(s.qty || 1));
        rev30Map.set(pid, (rev30Map.get(pid) || 0) + Number(s.total || 0));
      }
    }
  }

  const activeProducts = products.filter(
    (p) => (p.estado || 'Activo').trim().toLowerCase() !== 'inactivo'
  );

  const productSnapshots: ProductMarginSnapshot[] = activeProducts.map((p) => {
    const precio = Number(p.precio || 0);
    const costo = Number(p.costo || 0);
    const marginPct = precio > 0 ? ((precio - costo) / precio) * 100 : 0;
    const unitsSold30d = units30Map.get(p.id) || 0;
    const revenue30d = rev30Map.get(p.id) || 0;
    const targetStock = Math.max(p.minStock * 2, Math.ceil(unitsSold30d * 0.5), p.minStock + 3);
    const suggestedReorderQty =
      p.stock <= p.minStock ? Math.max(1, targetStock - p.stock) : 0;
    return {
      id: p.id,
      nombre: p.nombre,
      sku: p.sku,
      cat: p.cat,
      precio,
      costo,
      stock: p.stock,
      minStock: p.minStock,
      marginPct,
      unitsSold30d,
      revenue30d,
      lastSoldDate: lastSoldMap.get(p.id) || null,
      suggestedReorderQty,
    };
  });

  const outOfStockProducts = productSnapshots.filter((p) => p.stock <= 0);
  const lowStockProducts = productSnapshots
    .filter((p) => p.stock > 0 && p.stock <= p.minStock)
    .sort((a, b) => a.stock - b.stock);
  const slowMovingProducts = productSnapshots
    .filter((p) => p.stock > 0 && p.unitsSold30d === 0)
    .sort((a, b) => b.stock * b.costo - a.stock * a.costo);
  const topSellingProducts = [...productSnapshots]
    .filter((p) => p.unitsSold30d > 0)
    .sort((a, b) => b.unitsSold30d - a.unitsSold30d || b.revenue30d - a.revenue30d);
  const highMarginProducts = [...productSnapshots]
    .filter((p) => p.precio > 0)
    .sort((a, b) => b.marginPct - a.marginPct);
  const lowMarginProducts = [...productSnapshots]
    .filter((p) => p.precio > 0 && p.marginPct < 20)
    .sort((a, b) => a.marginPct - b.marginPct);

  const pendingOrders = sales
    .filter((s) => s.estado === 'Pendiente')
    .map((s) => {
      const days = diffDays(s.fecha || today, today);
      return {
        id: s.id,
        orden: s.orden,
        cliente: s.cliente,
        total: Number(s.total || 0),
        pago: s.pago,
        fecha: s.fecha,
        hoursPending: days * 24,
        ciudadDestino: s.ciudadDestino,
        guia: s.guia,
        transportadora: s.transportadora,
      };
    })
    .sort((a, b) => b.hoursPending - a.hoursPending);

  const clientMap = new Map<
    string,
    {nombre: string; orders: number; totalCOP: number; lastDate: string}
  >();
  for (const s of validSales) {
    const rawName = (s.cliente || 'Cliente Mostrador').trim();
    const matched = s.clienteId
      ? customers.find((c) => c.id === s.clienteId)
      : customers.find((c) => c.nombre.trim().toLowerCase() === rawName.toLowerCase());
    const key = matched ? `cid:${matched.id}` : `name:${rawName.toLowerCase()}`;
    const cur = clientMap.get(key) || {
      nombre: matched ? matched.nombre : rawName,
      orders: 0,
      totalCOP: 0,
      lastDate: s.fecha || today,
    };
    cur.orders += 1;
    cur.totalCOP += Number(s.total || 0);
    if ((s.fecha || '') > cur.lastDate) cur.lastDate = s.fecha;
    clientMap.set(key, cur);
  }

  const allClientsSorted = Array.from(clientMap.values()).sort(
    (a, b) => b.orders - a.orders || b.totalCOP - a.totalCOP
  );
  const recurringCustomers = allClientsSorted.filter((c) => c.orders >= 2);
  const totalAllValidRev = validSales.reduce((acc, s) => acc + Number(s.total || 0), 0);
  const topClientRaw = allClientsSorted[0] || null;
  const topClient = topClientRaw
    ? {
        nombre: topClientRaw.nombre,
        orders: topClientRaw.orders,
        totalCOP: topClientRaw.totalCOP,
        sharePct: totalAllValidRev > 0 ? (topClientRaw.totalCOP / totalAllValidRev) * 100 : 0,
      }
    : null;

  const highestSaleRaw =
    [...validSales].sort((a, b) => Number(b.total || 0) - Number(a.total || 0))[0] || null;
  const highestSale = highestSaleRaw
    ? {
        orden: highestSaleRaw.orden,
        cliente: highestSaleRaw.cliente,
        producto: highestSaleRaw.producto,
        totalCOP: Number(highestSaleRaw.total || 0),
        fecha: highestSaleRaw.fecha,
      }
    : null;

  const highDiscountSales = validSales.filter((s) => {
    const gross = Number(s.total || 0) + Number(s.desc || 0);
    return gross > 0 && Number(s.desc || 0) / gross > 0.25;
  });

  const openTicketsCount = tickets.filter(
    (t) => t.estado === 'Abierto' || t.estado === 'En Proceso'
  ).length;
  const pendingReviewsCount = reviews.filter((r) => r.estado === 'Pendiente').length;

  // Alerts across all specialized agents
  const detectedAlerts: AiAlert[] = [];
  const nowIso = new Date().toISOString();

  if (outOfStockProducts.length > 0) {
    detectedAlerts.push({
      id: `alt-oos-${empresa.id}`,
      empresaId: empresa.id,
      agentId: 'inventario',
      severity: 'alta',
      category: 'inventario',
      title: `${outOfStockProducts.length} producto(s) agotado(s) en catálogo activo`,
      detail: outOfStockProducts
        .slice(0, 4)
        .map((p) => `${p.nombre} (${p.sku})`)
        .join(', '),
      metricValue: `${outOfStockProducts.length} ag.`,
      createdAt: nowIso,
    });
  }

  if (lowStockProducts.length > 0) {
    detectedAlerts.push({
      id: `alt-low-${empresa.id}`,
      empresaId: empresa.id,
      agentId: 'inventario',
      severity: 'media',
      category: 'inventario',
      title: `${lowStockProducts.length} referencia(s) en stock mínimo`,
      detail: lowStockProducts
        .slice(0, 4)
        .map((p) => `${p.nombre} (${p.stock}/${p.minStock})`)
        .join(', '),
      metricValue: `${lowStockProducts.length} ref.`,
      createdAt: nowIso,
    });
  }

  const delayedOrders = pendingOrders.filter((o) => o.hoursPending >= 24);
  if (delayedOrders.length > 0) {
    detectedAlerts.push({
      id: `alt-ord-delay-${empresa.id}`,
      empresaId: empresa.id,
      agentId: 'pedidos',
      severity: 'alta',
      category: 'pedidos',
      title: `${delayedOrders.length} pedido(s) pendiente(s) con más de 24h sin gestión`,
      detail: delayedOrders
        .slice(0, 3)
        .map((o) => `${o.orden} (${o.cliente})`)
        .join(', '),
      metricValue: `${delayedOrders.length} ped.`,
      createdAt: nowIso,
    });
  } else if (pendingOrders.length > 0) {
    detectedAlerts.push({
      id: `alt-ord-pend-${empresa.id}`,
      empresaId: empresa.id,
      agentId: 'pedidos',
      severity: 'baja',
      category: 'pedidos',
      title: `${pendingOrders.length} pedido(s) online por validar pago o despacho`,
      detail: pendingOrders
        .slice(0, 3)
        .map((o) => `${o.orden} · ${o.pago}`)
        .join(', '),
      metricValue: `${pendingOrders.length}`,
      createdAt: nowIso,
    });
  }

  if (slowMovingProducts.length >= 2) {
    detectedAlerts.push({
      id: `alt-slow-${empresa.id}`,
      empresaId: empresa.id,
      agentId: 'marketing',
      severity: 'baja',
      category: 'marketing',
      title: `${slowMovingProducts.length} producto(s) sin ventas en los últimos 30 días`,
      detail: `Oportunidad de campaña promocional para ${slowMovingProducts
        .slice(0, 3)
        .map((p) => p.nombre)
        .join(', ')}`,
      metricValue: `${slowMovingProducts.length} ref.`,
      createdAt: nowIso,
    });
  }

  if (highDiscountSales.length > 0) {
    detectedAlerts.push({
      id: `alt-sec-disc-${empresa.id}`,
      empresaId: empresa.id,
      agentId: 'seguridad',
      severity: 'alta',
      category: 'seguridad',
      title: `${highDiscountSales.length} venta(s) con descuento superior al 25%`,
      detail: highDiscountSales
        .slice(0, 3)
        .map((s) => `${s.orden} (-$${Math.round(s.desc).toLocaleString('es-CO')})`)
        .join(', '),
      metricValue: `${highDiscountSales.length}`,
      createdAt: nowIso,
    });
  }

  const badPriceProducts = activeProducts.filter(
    (p) => Number(p.precio || 0) <= 0 || Number(p.precio || 0) < Number(p.costo || 0)
  );
  if (badPriceProducts.length > 0) {
    detectedAlerts.push({
      id: `alt-sec-price-${empresa.id}`,
      empresaId: empresa.id,
      agentId: 'seguridad',
      severity: 'alta',
      category: 'seguridad',
      title: `${badPriceProducts.length} producto(s) activo(s) con precio <= costo o $0`,
      detail: badPriceProducts
        .slice(0, 3)
        .map((p) => p.nombre)
        .join(', '),
      metricValue: `${badPriceProducts.length}`,
      createdAt: nowIso,
    });
  }

  if (netCashFlowCOP < 0) {
    detectedAlerts.push({
      id: `alt-com-flow-${empresa.id}`,
      empresaId: empresa.id,
      agentId: 'comercial',
      severity: 'media',
      category: 'comercial',
      title: 'Flujo de caja operativo mensual negativo',
      detail: `Egresos (compras + gastos internos) superan los ingresos del mes actual.`,
      metricValue: `-$${Math.round(Math.abs(netCashFlowCOP)).toLocaleString('es-CO')}`,
      createdAt: nowIso,
    });
  }

  return {
    empresaId: empresa.id,
    empresaNombre: empresa.nombre,
    ciudad: empresa.ciudad || 'Colombia',
    plan: empresa.plan || 'Pro',
    todayDate: today,
    monthKey,
    todayRevenueCOP,
    todayOrdersCount: todaySales.length,
    monthRevenueCOP,
    monthOrdersCount: monthSales.length,
    posRevenueCOP,
    webRevenueCOP,
    grossProfitCOP,
    grossMarginPct,
    purchasesTotalCOP,
    operatingExpensesCOP,
    netOperatingProfitCOP,
    netCashFlowCOP,
    netMarginPct,
    pendingOrders,
    returnedOrCanceledCount,
    outOfStockProducts,
    lowStockProducts,
    slowMovingProducts,
    topSellingProducts,
    highMarginProducts,
    lowMarginProducts,
    recurringCustomers,
    topClient,
    highestSale,
    highDiscountSalesCount: highDiscountSales.length,
    openTicketsCount,
    pendingReviewsCount,
    detectedAlerts,
  };
}
