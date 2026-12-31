import {renderApiUrl} from './supabaseClient';

export function sanitizePaymentUrl(raw?: string): string | null {
  const val = (raw || '').trim();
  if (!val) return null;
  try {
    const parsed = new URL(val);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function isValidWompiPublicKey(raw?: string): boolean {
  const val = (raw || '').trim();
  return /^pub_(prod|test)_[A-Za-z0-9]{10,80}$/.test(val);
}

async function fetchWompiEndpoint(pathWithQuery: string, init?: RequestInit): Promise<Response | null> {
  let localResp: Response | null = null;
  let shouldFallback = false;

  try {
    localResp = await fetch(pathWithQuery, init);
    const ct = localResp.headers.get('content-type') || '';
    if (
      !ct.includes('application/json') ||
      localResp.status === 404 ||
      localResp.status === 405 ||
      localResp.status === 502 ||
      localResp.status === 503
    ) {
      shouldFallback = true;
    }
  } catch {
    shouldFallback = true;
  }

  if (shouldFallback && renderApiUrl) {
    try {
      const remoteResp = await fetch(`${renderApiUrl}${pathWithQuery}`, init);
      const remoteCt = remoteResp.headers.get('content-type') || '';
      if (remoteCt.includes('application/json')) {
        return remoteResp;
      }
    } catch {
      // Keep localResp if present
    }
  }

  return localResp;
}

export async function startWompiWebCheckout(params: {
  publicKey: string;
  reference: string;
  amountCOP: number;
  redirectUrl: string;
  customerEmail?: string;
  customerName?: string;
  customerPhone?: string;
}): Promise<{redirected: boolean; reason?: string}> {
  const cleanPubKey = params.publicKey.trim();
  if (!isValidWompiPublicKey(cleanPubKey)) {
    return {redirected: false, reason: 'Llave pública de Wompi con formato inválido'};
  }
  const amountInCents = Math.round(Number(params.amountCOP || 0) * 100);
  if (!Number.isInteger(amountInCents) || amountInCents <= 0) {
    return {redirected: false, reason: 'Monto inválido para Wompi'};
  }

  const isSandbox = cleanPubKey.startsWith('pub_test_');
  try {
    const resp = await fetchWompiEndpoint('/api/wompi/signature', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        reference: params.reference,
        amountInCents,
        currency: 'COP',
        sandbox: isSandbox,
      }),
    });
    if (!resp) {
      return {redirected: false, reason: 'No se pudo conectar con el servidor para firmar el pago'};
    }
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {
        redirected: false,
        reason: renderApiUrl
          ? 'El servidor de firma Wompi respondió con formato inválido'
          : 'Configura VITE_RENDER_API_URL o WOMPI_INTEGRITY_SECRET en el servidor para habilitar pagos Wompi',
      };
    }
    if (!resp.ok) {
      let reason = 'No se pudo generar firma de integridad Wompi';
      try {
        const errJson = (await resp.json()) as {error?: string};
        if (errJson?.error) reason = errJson.error;
      } catch {
        // ignore parse error
      }
      return {redirected: false, reason};
    }
    const data = (await resp.json()) as {signature?: string; amountInCents?: number};
    if (!data?.signature || !/^[a-f0-9]{64}$/i.test(data.signature)) {
      return {redirected: false, reason: 'Firma Wompi inválida'};
    }

    const checkoutUrl = new URL('https://checkout.wompi.co/p/');
    checkoutUrl.searchParams.set('public-key', cleanPubKey);
    checkoutUrl.searchParams.set('currency', 'COP');
    checkoutUrl.searchParams.set(
      'amount-in-cents',
      String(data.amountInCents || amountInCents)
    );
    checkoutUrl.searchParams.set('reference', params.reference);
    checkoutUrl.searchParams.set('signature:integrity', data.signature);

    const safeRedirect = sanitizePaymentUrl(params.redirectUrl);
    if (safeRedirect) {
      checkoutUrl.searchParams.set('redirect-url', safeRedirect);
    }
    if (params.customerEmail?.trim()) {
      checkoutUrl.searchParams.set('customer-data:email', params.customerEmail.trim());
    }
    if (params.customerName?.trim()) {
      checkoutUrl.searchParams.set('customer-data:full-name', params.customerName.trim());
    }
    if (params.customerPhone?.trim()) {
      checkoutUrl.searchParams.set(
        'customer-data:phone-number',
        params.customerPhone.replace(/\D/g, '').slice(-10)
      );
    }

    try {
      sessionStorage.setItem('yabi_wompi_env', isSandbox ? 'sandbox' : 'production');
    } catch {
      // ignore storage restrictions
    }
    window.location.assign(checkoutUrl.toString());
    return {redirected: true};
  } catch {
    return {redirected: false, reason: 'Error conectando con firma Wompi'};
  }
}

export async function checkWompiTransactionStatus(
  txId: string,
  isSandbox = false
): Promise<{
  id: string;
  status: string;
  reference: string;
  amountInCents: number;
  paymentMethodType?: string | null;
} | null> {
  const cleanId = txId.trim();
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(cleanId)) {
    return null;
  }
  try {
    const resp = await fetchWompiEndpoint(
      `/api/wompi/transactions/${encodeURIComponent(cleanId)}${isSandbox ? '?sandbox=1' : ''}`
    );
    if (!resp || !resp.ok) return null;
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    return (await resp.json()) as {
      id: string;
      status: string;
      reference: string;
      amountInCents: number;
      paymentMethodType?: string | null;
    };
  } catch {
    return null;
  }
}

export interface PublicOrderTrackingResult {
  id: string;
  orden: string;
  fecha: string;
  hora?: string;
  estado: 'Pagada' | 'Pendiente' | 'Cancelada' | 'Devuelta' | string;
  pago: string;
  total: number;
  envio?: number;
  ciudadDestino?: string;
  transportadora?: string;
  guia?: string;
  entregaTipo?: 'tienda' | 'domicilio';
  items: Array<{nombre: string; qty: number}>;
}

export async function lookupPublicOrderStatus(params: {
  empresaId: string;
  orden?: string;
  saleId?: string;
  phoneLast4?: string;
}): Promise<{ok: true; order: PublicOrderTrackingResult} | {ok: false; error: string; unavailable?: boolean}> {
  try {
    const resp = await fetchWompiEndpoint('/api/public/order-status', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(params),
    });
    if (!resp) {
      return {
        ok: false,
        unavailable: true,
        error: 'Sin respuesta del servidor de seguimiento.',
      };
    }
    const ct = resp.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return {
        ok: false,
        unavailable: true,
        error: 'El seguimiento en vivo requiere desplegar la actualización en el servidor.',
      };
    }
    const data = (await resp.json().catch(() => ({}))) as PublicOrderTrackingResult & {error?: string};
    if (!resp.ok) {
      return {
        ok: false,
        unavailable: resp.status === 404 && /cannot post/i.test(data?.error || ''),
        error: data?.error || 'No se pudo consultar el estado del pedido.',
      };
    }
    return {ok: true, order: data};
  } catch {
    return {
      ok: false,
      unavailable: true,
      error: 'Error de conexión al consultar el pedido.',
    };
  }
}
