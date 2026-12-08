import type {EmpresaConfig} from '../types/yabi';

export const TRIAL_DAYS = 7;

export const PLAN_PRICES_COP: Record<NonNullable<EmpresaConfig['plan']>, number> = {
  Básico: 49000,
  Plata: 89000,
  Pro: 149000,
  Oro: 249000,
};

export type SubscriptionLifecycleStatus =
  | 'owner'
  | 'active'
  | 'trial'
  | 'expired'
  | 'paused';

export interface SubscriptionEvaluation {
  status: SubscriptionLifecycleStatus;
  isBlocked: boolean;
  daysLeft: number | null;
  endsAtIso?: string;
  label: string;
  detail: string;
  planPriceCop: number;
}

export function addDaysIso(days: number, from: Date = new Date()): string {
  const d = new Date(from.getTime());
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString();
}

export function formatShortDateEs(iso?: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  try {
    return new Intl.DateTimeFormat('es-CO', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return iso.slice(0, 10);
  }
}

export function evaluateSubscriptionStatus(
  emp: EmpresaConfig,
  options?: {isOwnerEmpresa?: boolean; now?: Date}
): SubscriptionEvaluation {
  const plan = emp.plan || 'Pro';
  const planPriceCop = PLAN_PRICES_COP[plan] || 149000;
  const nowMs = (options?.now ?? new Date()).getTime();
  const isOwner = Boolean(options?.isOwnerEmpresa) || emp.id === 'EMP001';

  if (isOwner) {
    return {
      status: 'owner',
      isBlocked: false,
      daysLeft: null,
      label: 'Propietario · Exenta ($0)',
      detail: 'Licencia principal de propietario sin cobro de suscripción.',
      planPriceCop: 0,
    };
  }

  if (emp.activa === false || emp.suscripcionEstado === 'pausada') {
    return {
      status: 'paused',
      isBlocked: true,
      daysLeft: 0,
      endsAtIso: emp.pruebaFin || emp.pagadoHasta,
      label: 'Pausada · Pendiente de pago',
      detail: 'Tienda pausada hasta confirmar el pago de la suscripción.',
      planPriceCop,
    };
  }

  if (emp.suscripcionEstado === 'activa') {
    if (emp.pagadoHasta) {
      const paidEndMs = Date.parse(emp.pagadoHasta);
      if (Number.isFinite(paidEndMs)) {
        const diffDays = Math.ceil((paidEndMs - nowMs) / 86_400_000);
        if (diffDays <= 0) {
          return {
            status: 'expired',
            isBlocked: true,
            daysLeft: 0,
            endsAtIso: emp.pagadoHasta,
            label: 'Suscripción vencida',
            detail: `El ciclo mensual venció el ${formatShortDateEs(emp.pagadoHasta)}.`,
            planPriceCop,
          };
        }
        return {
          status: 'active',
          isBlocked: false,
          daysLeft: diffDays,
          endsAtIso: emp.pagadoHasta,
          label: `Activa · ${diffDays} día${diffDays === 1 ? '' : 's'}`,
          detail: `Plan ${plan} pagado y vigente hasta el ${formatShortDateEs(emp.pagadoHasta)}.`,
          planPriceCop,
        };
      }
    }
    return {
      status: 'active',
      isBlocked: false,
      daysLeft: null,
      label: 'Activa · Al día',
      detail: `Plan ${plan} activo.`,
      planPriceCop,
    };
  }

  // Default or 'prueba' lifecycle: 7-day free trial
  const explicitEndMs = emp.pruebaFin ? Date.parse(emp.pruebaFin) : NaN;
  const createdMs = emp.createdAt ? Date.parse(emp.createdAt) : NaN;
  const trialEndMs = Number.isFinite(explicitEndMs)
    ? explicitEndMs
    : Number.isFinite(createdMs)
    ? createdMs + TRIAL_DAYS * 86_400_000
    : nowMs + TRIAL_DAYS * 86_400_000;
  const endsAtIso = new Date(trialEndMs).toISOString();
  const remainingMs = trialEndMs - nowMs;

  if (remainingMs <= 0) {
    return {
      status: 'expired',
      isBlocked: true,
      daysLeft: 0,
      endsAtIso,
      label: 'Prueba vencida · Pausada',
      detail: `La prueba gratis de 7 días venció el ${formatShortDateEs(endsAtIso)}.`,
      planPriceCop,
    };
  }

  const daysLeft = Math.max(1, Math.ceil(remainingMs / 86_400_000));
  return {
    status: 'trial',
    isBlocked: false,
    daysLeft,
    endsAtIso,
    label: `Prueba gratis · ${daysLeft} día${daysLeft === 1 ? '' : 's'}`,
    detail: `Prueba gratuita de 7 días vigente hasta el ${formatShortDateEs(endsAtIso)}.`,
    planPriceCop,
  };
}

export function buildSubscriptionPaymentWhatsAppUrl(
  platformOwner: EmpresaConfig | undefined,
  subscriberEmpresa: EmpresaConfig
): string | null {
  const rawPhone =
    platformOwner?.whatsapp ||
    platformOwner?.telefono ||
    '573168626565';
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return null;
  const normalized = digits.length === 10 && digits.startsWith('3') ? `57${digits}` : digits;
  const plan = subscriberEmpresa.plan || 'Pro';
  const price = PLAN_PRICES_COP[plan] || 149000;
  const msg = `Hola, quiero reportar el pago de mi suscripción en YA'BI Store:\n• Tienda: ${subscriberEmpresa.nombre} (${subscriberEmpresa.id})\n• Plan: ${plan} ($${price.toLocaleString('es-CO')}/mes)\nEnvío el comprobante para activar mi tienda.`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(msg)}`;
}
