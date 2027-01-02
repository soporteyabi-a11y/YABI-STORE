import React from 'react';
import {AlertTriangle, Check, Clock, Crown, MessageCircle} from 'lucide-react';
import type {EmpresaConfig} from '../types/yabi';
import {formatCOP} from '../utils/format';
import {sanitizePaymentUrl} from '../services/wompiCheckout';
import {
  buildSubscriptionPaymentWhatsAppUrl,
  evaluateSubscriptionStatus,
  formatShortDateEs,
} from '../utils/subscriptionTrial';

interface SubscriptionViewProps {
  empresa: EmpresaConfig;
  platformOwner?: EmpresaConfig;
  productsCount: number;
  employeesCount: number;
  isOwner?: boolean;
  unlinkedAccount?: boolean;
  onClaimOwner?: () => Promise<void>;
  onChangePlan: (plan: NonNullable<EmpresaConfig['plan']>) => Promise<void>;
}

const PLANS: {
  id: NonNullable<EmpresaConfig['plan']>;
  price: number;
  desc: string;
  features: string[];
}[] = [
  {
    id: 'Básico',
    price: 49000,
    desc: 'Ideal para emprendedores y puntos de venta únicos.',
    features: ['Hasta 150 productos', '1 usuario / caja', 'Recibos térmicos 80mm', 'Exportación CSV'],
  },
  {
    id: 'Plata',
    price: 89000,
    desc: 'Para comercios en crecimiento con tienda online.',
    features: ['Hasta 600 productos', '3 empleados', 'Tienda Online + Banners', 'Órdenes de compra'],
  },
  {
    id: 'Pro',
    price: 149000,
    desc: 'Sincronización multidispositivo PC + Móvil Nativo.',
    features: [
      'Productos ilimitados',
      'Hasta 10 empleados',
      'App móvil PWA + React Native',
      'Soporte prioritario WhatsApp',
    ],
  },
  {
    id: 'Oro',
    price: 249000,
    desc: 'Operación multi-bodega y respaldo avanzado.',
    features: [
      'Todo lo del plan Pro',
      'Empleados ilimitados',
      'Respaldo JSON para Supabase/Render',
      'Acompañamiento técnico dedicado',
    ],
  },
];

export const SubscriptionView: React.FC<SubscriptionViewProps> = ({
  empresa,
  platformOwner,
  productsCount,
  employeesCount,
  isOwner = false,
  unlinkedAccount = false,
  onClaimOwner,
  onChangePlan,
}) => {
  const [claiming, setClaiming] = React.useState(false);
  const activePlan = empresa.plan || 'Oro';
  const currentPrice = isOwner ? 0 : PLANS.find((p) => p.id === activePlan)?.price || 249000;
  const subEval = evaluateSubscriptionStatus(empresa, {isOwnerEmpresa: isOwner});
  const waPayUrl = !isOwner ? buildSubscriptionPaymentWhatsAppUrl(platformOwner, empresa) : null;

  return (
    <div className="space-y-6 pb-24 lg:pb-8 max-w-6xl">
      {unlinkedAccount && onClaimOwner && (
        <div className="rounded-2xl bg-[#9A6B26]/10 border border-[#9A6B26]/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-[#233345] space-y-1">
            <p className="font-bold text-[#9A6B26]">Tu cuenta aún no está vinculada en la tabla usuarios de Supabase</p>
            <p className="text-[#556577]">
              Si ya ejecutaste el SQL de <strong className="text-[#233345]">Configuración → Copiar Solo Tablas (20 KB)</strong>, pulsa este botón para activar <strong className="text-[#233345]">DIGITAL YA&apos;BI</strong> como Propietario con <strong className="text-[#233345]">Plan Oro ($0/mes)</strong>.
            </p>
          </div>
          <button
            type="button"
            disabled={claiming}
            onClick={async () => {
              setClaiming(true);
              try {
                await onClaimOwner();
              } finally {
                setClaiming(false);
              }
            }}
            className="min-h-[40px] px-4 rounded-xl bg-[#9A6B26] hover:opacity-90 disabled:opacity-50 text-[#FBF8F3] text-xs font-bold shrink-0 whitespace-nowrap transition-opacity"
          >
            {claiming ? 'Activando…' : 'Activar Plan Oro Dueño ($0)'}
          </button>
        </div>
      )}

      {!isOwner && (
        <div
          className={`rounded-2xl border p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
            subEval.isBlocked
              ? 'bg-[#BA1A1A]/10 border-[#BA1A1A]/35'
              : subEval.status === 'trial'
              ? 'bg-[#9A6B26]/10 border-[#9A6B26]/35'
              : 'bg-[#2E6F56]/10 border-[#2E6F56]/30'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                subEval.isBlocked
                  ? 'bg-[#BA1A1A]/15 text-[#BA1A1A]'
                  : subEval.status === 'trial'
                  ? 'bg-[#9A6B26]/15 text-[#9A6B26]'
                  : 'bg-[#2E6F56]/15 text-[#2E6F56]'
              }`}
            >
              {subEval.isBlocked ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <Clock className="w-5 h-5" />
              )}
            </div>
            <div className="space-y-1 text-xs">
              <p className="font-bold text-[#233345] text-sm">
                {subEval.label}
              </p>
              <p className="text-[#556577]">{subEval.detail}</p>
              {subEval.endsAtIso && !subEval.isBlocked && subEval.status === 'trial' && (
                <p className="text-[#556577]">
                  Para evitar que tu tienda se pause el{' '}
                  <strong className="text-[#233345]">{formatShortDateEs(subEval.endsAtIso)}</strong>, reporta el pago de{' '}
                  <strong className="font-mono text-[#233345]">{formatCOP(currentPrice)}</strong> antes de vencer el período de prueba.
                </p>
              )}
              {(platformOwner?.nequiNumero || platformOwner?.llaveBreB || platformOwner?.bancoInfo) && (
                <p className="text-[11px] font-mono text-[#556577] pt-0.5">
                  {[
                    platformOwner?.nequiNumero ? `Nequi: ${platformOwner.nequiNumero}` : '',
                    platformOwner?.llaveBreB ? `Bre-B: ${platformOwner.llaveBreB}` : '',
                    platformOwner?.bancoInfo ? `Banco: ${platformOwner.bancoInfo}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(() => {
              const safePayLink = sanitizePaymentUrl(platformOwner?.wompiLink);
              if (!safePayLink) return null;
              return (
                <a
                  href={safePayLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-4 rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-xs font-bold inline-flex items-center justify-center whitespace-nowrap transition-colors"
                >
                  Pagar en línea
                </a>
              );
            })()}
            {waPayUrl && (
              <a
                href={waPayUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-4 rounded-xl bg-[#2E6F56] hover:opacity-90 text-[#FBF8F3] text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-opacity"
              >
                <MessageCircle className="w-4 h-4" />
                Reportar pago por WhatsApp
              </a>
            )}
          </div>
        </div>
      )}

      {/* Current Plan Summary */}
      <div className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] border-t-2 border-t-[#5A738E] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#E7EEF6] border border-[#8AA1B8]/40 text-[#233345] flex items-center justify-center shrink-0">
            <Crown className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-mono text-[#556577]">
              {empresa.nombre} · ID {empresa.id}
            </p>
            <h2 className="font-display text-lg font-bold text-[#233345]">
              Plan actual: <span className="text-[#5A738E]">{activePlan.toUpperCase()}</span>
            </h2>
            <p className="text-xs text-[#556577] mt-0.5">
              Uso actual: {productsCount} productos en catálogo · {employeesCount} usuarios activos
              {isOwner ? ' · Cuenta Propietario (exenta de cobro)' : ''}
            </p>
          </div>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-xs text-[#556577]">
            {isOwner ? 'Licencia de Propietario' : 'Facturación mensual'}
          </p>
          <p className="text-lg font-bold font-mono tabular-nums text-[#2E6F56]">
            {formatCOP(currentPrice)} / mes
          </p>
        </div>
      </div>

      {/* Plans Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {PLANS.map((plan) => {
          const isCurrent = plan.id === activePlan;
          const displayPrice = isOwner ? 0 : plan.price;
          return (
            <div
              key={plan.id}
              className={`rounded-2xl bg-[#F7F3EC] border p-5 flex flex-col justify-between gap-5 shadow-xs ${
                isCurrent
                  ? 'border-[#5A738E] ring-1 ring-[#8AA1B8]/40 bg-[#E7EEF6]/45'
                  : 'border-[#DFD4C3]'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-[#233345]">
                    {plan.id}
                  </h3>
                  {isCurrent && (
                    <span className="px-2 py-0.5 rounded-full bg-[#E7EEF6] border border-[#8AA1B8]/40 text-[11px] font-bold uppercase tracking-wider text-[#233345]">
                      Activo
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-2 flex-wrap">
                  <p className="text-2xl font-bold font-mono tabular-nums text-[#233345]">
                    {formatCOP(displayPrice)}
                    <span className="text-xs font-sans font-normal text-[#556577]"> /mes</span>
                  </p>
                  {isOwner && (
                    <span className="text-[11px] font-mono line-through text-[#556577]">
                      {formatCOP(plan.price)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#556577]">{plan.desc}</p>
                <ul className="space-y-2 pt-2 border-t border-[#DFD4C3]">
                  {plan.features.map((feat) => (
                    <li
                      key={feat}
                      className="text-xs text-[#233345] flex items-start gap-2"
                    >
                      <Check className="w-3.5 h-3.5 text-[#2E6F56] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {isCurrent ? (
                <button
                  type="button"
                  disabled
                  className="w-full min-h-[42px] rounded-xl text-xs font-semibold bg-[#E8DEC9] text-[#556577] cursor-default"
                >
                  Plan activo
                </button>
              ) : isOwner ? (
                <button
                  type="button"
                  onClick={() => onChangePlan(plan.id)}
                  className="w-full min-h-[42px] rounded-xl text-xs font-semibold transition-colors bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3]"
                >
                  {`Activar ${plan.id} ($0)`}
                </button>
              ) : (
                <a
                  href={
                    buildSubscriptionPaymentWhatsAppUrl(platformOwner, {
                      ...empresa,
                      plan: plan.id,
                    }) || '#'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    const targetUrl = buildSubscriptionPaymentWhatsAppUrl(platformOwner, {
                      ...empresa,
                      plan: plan.id,
                    });
                    if (!targetUrl) {
                      e.preventDefault();
                      onChangePlan(plan.id);
                    }
                  }}
                  className="w-full min-h-[42px] rounded-xl text-xs font-semibold transition-colors bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] inline-flex items-center justify-center"
                >
                  {`Solicitar ${plan.id}`}
                </a>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
