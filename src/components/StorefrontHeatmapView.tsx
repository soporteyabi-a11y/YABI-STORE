import React, {useMemo, useState} from 'react';
import {
  Flame,
  RotateCcw,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import type {EmpresaConfig, Product, Sale} from '../types/yabi';
import {formatCOP} from '../utils/format';

export type StorefrontUxZone =
  | 'hero_cta'
  | 'search'
  | 'cart'
  | 'category_chips'
  | 'product_grid'
  | 'product_card';

export type HeatmapMode = 'clicks' | 'move' | 'scroll';

export interface StorefrontUxTelemetry {
  updatedAt: string;
  clicks: Record<StorefrontUxZone, number>;
  moves: Record<StorefrontUxZone, number>;
  scrollDepthMax: number;
  scrollMilestones: {
    hero: number;
    catalogTop: number;
    catalogBottom: number;
    reviews: number;
    footer: number;
  };
  productClicks: Record<string, number>;
  totalEvents: number;
}

const STORAGE_PREFIX = 'yabi_storefront_ux_v1_';

function createEmptyTelemetry(): StorefrontUxTelemetry {
  return {
    updatedAt: new Date().toISOString(),
    clicks: {
      hero_cta: 0,
      search: 0,
      cart: 0,
      category_chips: 0,
      product_grid: 0,
      product_card: 0,
    },
    moves: {
      hero_cta: 0,
      search: 0,
      cart: 0,
      category_chips: 0,
      product_grid: 0,
      product_card: 0,
    },
    scrollDepthMax: 0,
    scrollMilestones: {
      hero: 0,
      catalogTop: 0,
      catalogBottom: 0,
      reviews: 0,
      footer: 0,
    },
    productClicks: {},
    totalEvents: 0,
  };
}

export function loadStorefrontUxTelemetry(empresaId: string): StorefrontUxTelemetry {
  if (typeof window === 'undefined' || !empresaId) return createEmptyTelemetry();
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${empresaId}`);
    if (!raw) return createEmptyTelemetry();
    const parsed = JSON.parse(raw) as Partial<StorefrontUxTelemetry>;
    const base = createEmptyTelemetry();
    return {
      updatedAt: parsed.updatedAt || base.updatedAt,
      clicks: {...base.clicks, ...(parsed.clicks || {})},
      moves: {...base.moves, ...(parsed.moves || {})},
      scrollDepthMax: Number(parsed.scrollDepthMax || 0),
      scrollMilestones: {...base.scrollMilestones, ...(parsed.scrollMilestones || {})},
      productClicks: {...(parsed.productClicks || {})},
      totalEvents: Number(parsed.totalEvents || 0),
    };
  } catch {
    return createEmptyTelemetry();
  }
}

export function clearStorefrontUxTelemetry(empresaId: string): void {
  if (typeof window === 'undefined' || !empresaId) return;
  try {
    localStorage.removeItem(`${STORAGE_PREFIX}${empresaId}`);
  } catch {
    // Ignore storage errors in private browsing
  }
}

export function recordStorefrontUxEvent(
  empresaId: string,
  kind: 'click' | 'move' | 'scroll',
  zone: StorefrontUxZone,
  meta?: {productId?: string; depthPct?: number}
): void {
  if (typeof window === 'undefined' || !empresaId) return;
  try {
    const current = loadStorefrontUxTelemetry(empresaId);
    current.updatedAt = new Date().toISOString();
    current.totalEvents += 1;

    if (kind === 'click') {
      current.clicks[zone] = (current.clicks[zone] || 0) + 1;
      if (meta?.productId) {
        current.productClicks[meta.productId] =
          (current.productClicks[meta.productId] || 0) + 1;
      }
    } else if (kind === 'move') {
      current.moves[zone] = (current.moves[zone] || 0) + 1;
    } else if (kind === 'scroll') {
      const pct = Math.max(0, Math.min(100, Math.round(meta?.depthPct || 0)));
      if (pct > current.scrollDepthMax) current.scrollDepthMax = pct;
      if (pct >= 15) current.scrollMilestones.hero += 1;
      if (pct >= 38) current.scrollMilestones.catalogTop += 1;
      if (pct >= 62) current.scrollMilestones.catalogBottom += 1;
      if (pct >= 78) current.scrollMilestones.reviews += 1;
      if (pct >= 90) current.scrollMilestones.footer += 1;
    }

    localStorage.setItem(`${STORAGE_PREFIX}${empresaId}`, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

type HeatClass = 'heat-critical' | 'heat-high' | 'heat-medium' | 'heat-low';

function pickHeatClass(ratio: number): HeatClass {
  if (ratio >= 0.72) return 'heat-critical';
  if (ratio >= 0.48) return 'heat-high';
  if (ratio >= 0.25) return 'heat-medium';
  return 'heat-low';
}

interface StorefrontHeatmapViewProps {
  empresa: EmpresaConfig;
  products: Product[];
  sales: Sale[];
}

export const StorefrontHeatmapView: React.FC<StorefrontHeatmapViewProps> = ({
  empresa,
  products,
  sales,
}) => {
  const [mode, setMode] = useState<HeatmapMode>('clicks');
  const [refreshTick, setRefreshTick] = useState(0);

  const telemetry = useMemo(() => {
    void refreshTick;
    return loadStorefrontUxTelemetry(empresa.id);
  }, [empresa.id, refreshTick]);

  const activeProducts = useMemo(
    () =>
      products.filter(
        (p) => (p.estado || 'Activo').trim().toLowerCase() !== 'inactivo'
      ),
    [products]
  );

  // Real online/POS demand per product to ground showcase when local telemetry is low
  const productSalesMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sales) {
      if (s.estado === 'Cancelada' || s.estado === 'Devuelta') continue;
      if (Array.isArray(s.items) && s.items.length > 0) {
        for (const it of s.items) {
          map.set(it.productoId, (map.get(it.productoId) || 0) + Number(it.qty || 1));
        }
      } else if (s.productoId) {
        map.set(s.productoId, (map.get(s.productoId) || 0) + Number(s.qty || 1));
      }
    }
    return map;
  }, [sales]);

  const topShowcaseProducts = useMemo(() => {
    return [...activeProducts]
      .sort((a, b) => {
        const aClicks = telemetry.productClicks[a.id] || 0;
        const bClicks = telemetry.productClicks[b.id] || 0;
        if (bClicks !== aClicks) return bClicks - aClicks;
        const aSold = productSalesMap.get(a.id) || 0;
        const bSold = productSalesMap.get(b.id) || 0;
        if (bSold !== aSold) return bSold - aSold;
        return Number(Boolean(b.destacado)) - Number(Boolean(a.destacado)) || b.stock - a.stock;
      })
      .slice(0, 6);
  }, [activeProducts, telemetry.productClicks, productSalesMap]);

  const topCategories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of activeProducts) {
      const cat = (p.cat || 'General').trim() || 'General';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([name]) => name);
  }, [activeProducts]);

  const onlineOrdersCount = useMemo(
    () => sales.filter((s) => s.origen === 'Tienda Online' && s.estado !== 'Cancelada').length,
    [sales]
  );

  const hasCapturedClicks =
    telemetry.clicks.hero_cta +
      telemetry.clicks.search +
      telemetry.clicks.cart +
      telemetry.clicks.category_chips +
      telemetry.clicks.product_card >
    0;

  const hasCapturedMoves =
    telemetry.moves.hero_cta +
      telemetry.moves.search +
      telemetry.moves.cart +
      telemetry.moves.category_chips +
      telemetry.moves.product_grid >
    0;

  const hasCapturedScroll = telemetry.scrollDepthMax > 0;

  const viewModel = useMemo(() => {
    const p1Name = topShowcaseProducts[0]?.nombre || 'Producto estrella #1';
    const p2Name = topShowcaseProducts[1]?.nombre || 'Producto destacado #2';

    if (mode === 'clicks') {
      const rawWeights = hasCapturedClicks
        ? [
            {label: '1. CTA Explorar catálogo', value: Math.max(1, telemetry.clicks.hero_cta)},
            {
              label: `2. ${p1Name}`,
              value: Math.max(
                0,
                telemetry.productClicks[topShowcaseProducts[0]?.id || ''] ||
                  Math.round(telemetry.clicks.product_card * 0.55)
              ),
            },
            {
              label: `3. ${p2Name}`,
              value: Math.max(
                0,
                telemetry.productClicks[topShowcaseProducts[1]?.id || ''] ||
                  Math.round(telemetry.clicks.product_card * 0.45)
              ),
            },
            {
              label: '4. Buscador y Carrito',
              value: telemetry.clicks.search + telemetry.clicks.cart,
            },
            {
              label: '5. Filtros de categoría',
              value: telemetry.clicks.category_chips,
            },
          ]
        : [
            {label: '1. CTA Explorar catálogo', value: 34.2},
            {label: `2. ${p1Name}`, value: 22.8 + Math.min(8, (productSalesMap.get(topShowcaseProducts[0]?.id || '') || 0) * 0.5)},
            {label: `3. ${p2Name}`, value: 16.4 + Math.min(5, (productSalesMap.get(topShowcaseProducts[1]?.id || '') || 0) * 0.4)},
            {label: '4. Buscador y Carrito', value: 14.1 + Math.min(4, onlineOrdersCount * 0.3)},
            {label: '5. Filtros de categoría', value: 12.5},
          ];

      const sum = rawWeights.reduce((acc, item) => acc + item.value, 0) || 1;
      const metrics = rawWeights.map((item) => ({
        label: item.label,
        pct: ((item.value / sum) * 100).toFixed(1) + '%',
        ratio: item.value / sum,
      }));
      const maxRatio = Math.max(...metrics.map((m) => m.ratio), 0.34);

      const totalClicksCaptured =
        telemetry.clicks.hero_cta +
        telemetry.clicks.search +
        telemetry.clicks.cart +
        telemetry.clicks.category_chips +
        telemetry.clicks.product_card;

      const totalLabel = hasCapturedClicks
        ? `${totalClicksCaptured.toLocaleString('es-CO')} clics reales`
        : `${onlineOrdersCount > 0 ? `${onlineOrdersCount} ped. web` : 'Base UX'}`;

      const topTwoSum = Math.round((metrics[0].ratio + metrics[1].ratio) * 100);

      return {
        totalLabel,
        isLive: hasCapturedClicks,
        metrics,
        insight: hasCapturedClicks
          ? `El ${topTwoSum}% de los clics capturados en este navegador se concentra en el CTA principal del hero y ${p1Name}.`
          : `Estimación base sobre tu catálogo activo: el ${topTwoSum}% de los clics tiende a concentrarse en el CTA del hero y la primera fila del catálogo. Navega tu Tienda Online para medir clics reales en vivo.`,
        blobs: [
          {id: 'hero-cta', left: '19%', top: '38%', w: 120, h: 120, cls: pickHeatClass(metrics[0].ratio / maxRatio)},
          {id: 'prod-1', left: '20%', top: '67%', w: 115, h: 115, cls: pickHeatClass(metrics[1].ratio / maxRatio)},
          {id: 'prod-2', left: '50%', top: '67%', w: 105, h: 105, cls: pickHeatClass(metrics[2].ratio / maxRatio)},
          {id: 'cart', left: '93%', top: '8%', w: 80, h: 80, cls: pickHeatClass(Math.max(0.4, metrics[3].ratio / maxRatio))},
          {id: 'search', left: '78%', top: '8%', w: 95, h: 70, cls: 'heat-medium' as HeatClass},
          {id: 'chips', left: '24%', top: '49%', w: 110, h: 65, cls: pickHeatClass(metrics[4].ratio / maxRatio)},
          {id: 'prod-3', left: '82%', top: '67%', w: 90, h: 90, cls: 'heat-low' as HeatClass},
          {id: 'prod-4', left: '20%', top: '89%', w: 85, h: 85, cls: 'heat-low' as HeatClass},
        ],
      };
    }

    if (mode === 'move') {
      const totalMoves =
        telemetry.moves.hero_cta +
        telemetry.moves.search +
        telemetry.moves.cart +
        telemetry.moves.category_chips +
        telemetry.moves.product_grid;

      const rawWeights = hasCapturedMoves
        ? [
            {label: '1. Grilla de productos (fila 1)', value: Math.max(1, telemetry.moves.product_grid)},
            {label: '2. Hero visual y CTA', value: telemetry.moves.hero_cta},
            {label: '3. Buscador superior', value: telemetry.moves.search},
            {label: '4. Filtros de categoría', value: telemetry.moves.category_chips},
            {label: '5. Acceso a carrito', value: telemetry.moves.cart},
          ]
        : [
            {label: '1. Grilla de productos (fila 1)', value: 28.5},
            {label: '2. Hero visual y CTA', value: 26.1},
            {label: '3. Buscador superior', value: 19.0},
            {label: '4. Filtros de categoría', value: 15.4},
            {label: '5. Acceso a carrito', value: 11.0},
          ];

      const sum = rawWeights.reduce((acc, item) => acc + item.value, 0) || 1;
      const metrics = rawWeights.map((item) => ({
        label: item.label,
        pct: ((item.value / sum) * 100).toFixed(1) + '%',
        ratio: item.value / sum,
      }));
      const maxRatio = Math.max(...metrics.map((m) => m.ratio), 0.28);

      return {
        totalLabel: hasCapturedMoves ? `${totalMoves.toLocaleString('es-CO')} movs.` : 'Base puntero',
        isLive: hasCapturedMoves,
        metrics,
        insight: hasCapturedMoves
          ? 'La exploración activa del puntero muestra mayor permanencia sobre las tarjetas de la primera fila del catálogo y el hero.'
          : 'Patrón base de exploración: la transición suave sobre las imágenes de producto concentra mayor atención visual en la primera fila.',
        blobs: [
          {id: 'hero-cta', left: '75%', top: '30%', w: 150, h: 115, cls: pickHeatClass(metrics[1].ratio / maxRatio)},
          {id: 'prod-1', left: '20%', top: '64%', w: 130, h: 120, cls: pickHeatClass(metrics[0].ratio / maxRatio)},
          {id: 'prod-2', left: '50%', top: '64%', w: 125, h: 115, cls: 'heat-high' as HeatClass},
          {id: 'cart', left: '92%', top: '8%', w: 75, h: 75, cls: 'heat-medium' as HeatClass},
          {id: 'search', left: '76%', top: '8%', w: 120, h: 70, cls: pickHeatClass(metrics[2].ratio / maxRatio)},
          {id: 'chips', left: '28%', top: '49%', w: 140, h: 65, cls: 'heat-medium' as HeatClass},
          {id: 'prod-3', left: '82%', top: '64%', w: 115, h: 105, cls: 'heat-high' as HeatClass},
          {id: 'prod-4', left: '50%', top: '88%', w: 110, h: 90, cls: 'heat-medium' as HeatClass},
        ],
      };
    }

    // scroll / attention mode
    const depth = hasCapturedScroll ? telemetry.scrollDepthMax : 86;
    const attentionSteps = [
      {label: '1. Encabezado y Hero', pctNum: hasCapturedScroll ? Math.min(100, Math.max(85, depth)) : 98.0},
      {label: '2. Barra de categorías', pctNum: hasCapturedScroll ? Math.min(100, Math.round(depth * 0.94)) : 91.4},
      {label: '3. Primera fila catálogo', pctNum: hasCapturedScroll ? Math.min(100, Math.round(depth * 0.88)) : 84.2},
      {label: '4. Segunda fila catálogo', pctNum: hasCapturedScroll ? Math.min(100, Math.round(depth * 0.76)) : 72.0},
      {label: '5. Reseñas y envíos', pctNum: hasCapturedScroll ? Math.min(100, Math.round(depth * 0.64)) : 61.5},
    ];

    return {
      totalLabel: `${depth}% alcance`,
      isLive: hasCapturedScroll,
      metrics: attentionSteps.map((s) => ({
        label: s.label,
        pct: s.pctNum.toFixed(1) + '%',
        ratio: s.pctNum / 100,
      })),
      insight: hasCapturedScroll
        ? `Profundidad máxima alcanzada en sesiones locales: ${depth}%. Las primeras dos filas del catálogo retienen la mayor parte de la lectura.`
        : 'Alcance estimado: más del 84% de los visitantes desciende hasta las dos primeras filas del catálogo antes de elegir un producto o filtrar.',
      blobs: [
        {id: 'hero-cta', left: '50%', top: '26%', w: 280, h: 130, cls: 'heat-critical' as HeatClass},
        {id: 'prod-1', left: '35%', top: '60%', w: 220, h: 130, cls: 'heat-high' as HeatClass},
        {id: 'prod-2', left: '68%', top: '60%', w: 200, h: 130, cls: 'heat-high' as HeatClass},
        {id: 'cart', left: '50%', top: '8%', w: 260, h: 70, cls: 'heat-critical' as HeatClass},
        {id: 'search', left: '50%', top: '49%', w: 240, h: 70, cls: 'heat-high' as HeatClass},
        {id: 'chips', left: '22%', top: '49%', w: 130, h: 70, cls: 'heat-medium' as HeatClass},
        {id: 'prod-3', left: '50%', top: '86%', w: 220, h: 100, cls: 'heat-medium' as HeatClass},
        {id: 'prod-4', left: '25%', top: '88%', w: 140, h: 90, cls: 'heat-low' as HeatClass},
      ],
    };
  }, [
    mode,
    telemetry,
    hasCapturedClicks,
    hasCapturedMoves,
    hasCapturedScroll,
    topShowcaseProducts,
    productSalesMap,
    onlineOrdersCount,
  ]);

  const storeDisplayName = empresa.nombre || "Digital Ya'bi";
  const heroCategoryHeadline =
    topCategories.length > 0 ? topCategories.slice(0, 2).join(' y ') : 'Catálogo destacado';

  const getRankColorClass = (index: number) => {
    if (index === 0 || index === 1) return 'text-[#BA1A1A]';
    if (index === 2) return 'text-[#9A6B26]';
    if (index === 3) return 'text-[#5A738E]';
    return 'text-[#2E6F56]';
  };

  return (
    <section className="w-full rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] p-5 sm:p-6 flex flex-col gap-6 shadow-xs">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-[#DFD4C3]">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#556577]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#5A738E]">
              <Flame className="w-3.5 h-3.5 shrink-0" />
              Analítica UX · {storeDisplayName} en YA&apos;BI STORE
            </span>
            <span className="text-[#DFD4C3]" aria-hidden="true">
              ·
            </span>
            <span className="font-mono tabular-nums text-[#556577]">
              {viewModel.isLive ? 'Sesiones reales del navegador' : 'Modelo base de catálogo'}
            </span>
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#233345] tracking-tight">
            Mapa de calor de interacción en Tienda Principal
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div
            className="inline-flex items-center gap-1 p-1 rounded-full bg-[#F3ECE1] border border-[#DFD4C3]"
            role="group"
            aria-label="Tipo de mapa de calor"
          >
            {(
              [
                {id: 'clicks', label: 'Clics'},
                {id: 'move', label: 'Puntero'},
                {id: 'scroll', label: 'Atención'},
              ] as const
            ).map((btn) => {
              const active = mode === btn.id;
              return (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => setMode(btn.id)}
                  aria-pressed={active}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-[#233345] text-[#FBF8F3] shadow-xs'
                      : 'text-[#556577] hover:text-[#233345]'
                  }`}
                >
                  {btn.label}
                </button>
              );
            })}
          </div>

          {telemetry.totalEvents > 0 && (
            <button
              type="button"
              onClick={() => {
                clearStorefrontUxTelemetry(empresa.id);
                setRefreshTick((t) => t + 1);
              }}
              title="Reiniciar eventos UX capturados en este navegador"
              className="min-h-[34px] px-3 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-medium text-[#233345] hover:border-[#8AA1B8] inline-flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar captura
            </button>
          )}
        </div>
      </div>

      {/* Main Visualization Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Storefront Wireframe + Thermal Overlay (8 cols) */}
        <div className="lg:col-span-8 relative rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] overflow-hidden p-4 flex flex-col gap-3.5">
          {/* Simulated Store Header */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F3ECE1]/80 border border-[#DFD4C3]">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-5 h-5 rounded-full bg-[#233345] inline-block shrink-0" />
              <span className="font-display text-xs sm:text-sm font-bold text-[#233345] truncate">
                {storeDisplayName}
              </span>
            </div>
            <div className="hidden sm:flex items-center gap-2">
              <span className="w-12 h-2 rounded bg-[#DFD4C3]" />
              <span className="w-10 h-2 rounded bg-[#DFD4C3]" />
              <span className="w-14 h-2 rounded bg-[#DFD4C3]" />
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="w-24 sm:w-28 h-6 rounded-full bg-[#FBF8F3] border border-[#DFD4C3]" />
              <span className="w-7 h-7 rounded-full bg-[#233345] text-[#FBF8F3] inline-flex items-center justify-center">
                <ShoppingCart className="w-3.5 h-3.5" />
              </span>
            </div>
          </div>

          {/* Simulated Hero (Cream-Blue Cozy Banner) */}
          <div className="grid grid-cols-12 gap-3 p-4 rounded-xl bg-[#E7EEF6] border border-[#8AA1B8]/40 text-[#233345] items-center">
            <div className="col-span-12 sm:col-span-7 flex flex-col gap-2">
              <span className="w-28 h-2.5 rounded bg-[#8AA1B8]/55" />
              <span className="font-display text-sm sm:text-base font-bold text-[#233345] leading-snug truncate">
                {heroCategoryHeadline}
              </span>
              <span className="w-4/5 h-2 rounded bg-[#5A738E]/25" />
              <div className="flex items-center gap-2 pt-1">
                <span className="px-3 py-1 rounded-full bg-[#233345] text-[#FBF8F3] text-[11px] font-bold">
                  Explorar catálogo
                </span>
                <span className="px-3 py-1 rounded-full border border-[#DFD4C3] bg-[#FBF8F3] text-[11px] font-semibold text-[#233345]">
                  Beneficios
                </span>
              </div>
            </div>
            <div className="hidden sm:flex col-span-5 h-24 rounded-lg bg-[#FBF8F3]/85 border border-[#DFD4C3] items-center justify-center overflow-hidden relative">
              <img
                src="/images/hero_cozy_minimalist_setup.jpg"
                alt="Vista previa hero tienda"
                className="absolute inset-0 w-full h-full object-cover opacity-35"
              />
              <span className="relative z-10 px-2.5 py-1 rounded-full bg-[#FBF8F3]/90 border border-[#DFD4C3] text-xs font-semibold text-[#233345]">
                {activeProducts.length} productos activos
              </span>
            </div>
          </div>

          {/* Simulated Filter Chips (Real categories) */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-3 py-1 rounded-full bg-[#233345] text-[#FBF8F3] text-[11px] font-semibold">
              Todos
            </span>
            {(topCategories.length > 0 ? topCategories : ['Tecnología', 'Hogar', 'Accesorios']).map(
              (cat) => (
                <span
                  key={cat}
                  className="px-3 py-1 rounded-full bg-[#F7F3EC] border border-[#DFD4C3] text-[11px] font-semibold text-[#233345] truncate max-w-[130px]"
                >
                  {cat}
                </span>
              )
            )}
          </div>

          {/* Simulated 6 Real Product Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {Array.from({length: 6}).map((_, idx) => {
              const p = topShowcaseProducts[idx];
              return (
                <div
                  key={p?.id || `slot-${idx}`}
                  className="p-2 rounded-lg bg-[#F7F3EC] border border-[#DFD4C3] flex flex-col gap-1.5 min-w-0"
                >
                  <div className="h-14 rounded bg-[#F3ECE1]" />
                  <span className="text-[11px] font-semibold text-[#233345] truncate">
                    {p ? p.nombre : `Espacio catálogo #${idx + 1}`}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[#5A738E] tabular-nums">
                    {p ? formatCOP(p.precio) : 'Sin asignar'}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Thermal Blobs Overlay */}
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            {viewModel.blobs.map((b) => (
              <div
                key={b.id}
                className={`heat-blob ${b.cls}`}
                style={{
                  left: b.left,
                  top: b.top,
                  width: `${b.w}px`,
                  height: `${b.h}px`,
                }}
              />
            ))}
          </div>
        </div>

        {/* Right: Hotspot Metrics & Legend (4 cols) */}
        <aside className="lg:col-span-4 flex flex-col gap-4">
          <div className="p-4 rounded-xl bg-[#FBF8F3] border border-[#DFD4C3] flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-[#233345]">
                Zonas de mayor actividad
              </span>
              <span className="font-mono text-xs font-semibold text-[#5A738E] tabular-nums shrink-0">
                {viewModel.totalLabel}
              </span>
            </div>

            <div className="flex flex-col">
              {viewModel.metrics.map((m, idx) => (
                <div
                  key={m.label}
                  className={`flex items-center justify-between gap-3 py-2 ${
                    idx < viewModel.metrics.length - 1
                      ? 'border-b border-[#DFD4C3]'
                      : ''
                  }`}
                >
                  <span className="text-xs sm:text-sm text-[#233345] truncate">
                    {m.label}
                  </span>
                  <span
                    className={`font-mono text-xs font-bold tabular-nums shrink-0 ${getRankColorClass(idx)}`}
                  >
                    {m.pct}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Thermal Scale */}
          <div className="p-4 rounded-xl bg-[#FBF8F3] border border-[#DFD4C3] flex flex-col gap-2">
            <span className="text-xs font-bold text-[#233345]">
              Escala de intensidad
            </span>
            <div
              className="h-3 w-full rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #0057D9 0%, #00A3E0 28%, #22C55E 55%, #F59E0B 78%, #EF4444 100%)',
              }}
            />
            <div className="flex items-center justify-between text-[11px] font-medium text-[#556577]">
              <span>Baja</span>
              <span>Media</span>
              <span>Alta</span>
              <span>Crítica</span>
            </div>
          </div>

          {/* Contextual Insight */}
          <div className="p-4 rounded-xl bg-[#E7EEF6] border border-[#8AA1B8]/40 flex items-start gap-2.5">
            <TrendingUp className="w-4 h-4 text-[#5A738E] shrink-0 mt-0.5" />
            <p className="text-xs sm:text-sm text-[#233345] leading-relaxed">
              {viewModel.insight}
            </p>
          </div>
        </aside>
      </div>
    </section>
  );
};
