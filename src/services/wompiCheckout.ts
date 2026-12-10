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
  if (!renderApiUrl) {
    return {redirected: false, reason: 'API backend en Render no configurada para firma Wompi'};
  }

  const isSandbox = cleanPubKey.startsWith('pub_test_');
  try {
    const resp = await fetch(`${renderApiUrl}/api/wompi/signature`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        reference: params.reference,
        amountInCents,
        currency: 'COP',
        sandbox: isSandbox,
      }),
    });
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
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(cleanId) || !renderApiUrl) {
    return null;
  }
  try {
    const resp = await fetch(
      `${renderApiUrl}/api/wompi/transactions/${encodeURIComponent(cleanId)}${isSandbox ? '?sandbox=1' : ''}`
    );
    if (!resp.ok) return null;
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
