import {renderApiUrl, supabase} from './supabaseClient';

export interface SendEmailPayload {
  to: string;
  subject: string;
  textBody: string;
  tipo?: 'Recibo' | 'Alerta' | 'Soporte';
}

export interface SendEmailResult {
  sent: boolean;
  mode: 'resend' | 'log_only' | 'error';
  message?: string;
}

async function postEmailEndpoint(
  url: string,
  payload: SendEmailPayload,
  bearerToken?: string
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (bearerToken) {
    headers.Authorization = `Bearer ${bearerToken}`;
  }
  return fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10000),
  });
}

export async function sendTransactionalEmail(
  payload: SendEmailPayload
): Promise<SendEmailResult> {
  const cleanTo = payload.to.trim();
  const cleanSubject = payload.subject.trim();
  const cleanBody = payload.textBody.trim();
  if (!cleanTo || !cleanTo.includes('@') || !cleanSubject || !cleanBody) {
    return {sent: false, mode: 'log_only', message: 'Datos de correo incompletos'};
  }

  let bearerToken: string | undefined;
  if (supabase) {
    try {
      const {data} = await supabase.auth.getSession();
      bearerToken = data.session?.access_token;
    } catch {
      bearerToken = undefined;
    }
  }

  let resp: Response | null = null;
  let shouldFallback = false;

  try {
    resp = await postEmailEndpoint('/api/emails/send', payload, bearerToken);
    const ct = resp.headers.get('content-type') || '';
    if (
      !ct.includes('application/json') ||
      resp.status === 404 ||
      resp.status === 405 ||
      resp.status === 502 ||
      resp.status === 503
    ) {
      shouldFallback = true;
    }
  } catch {
    shouldFallback = true;
  }

  if (shouldFallback && renderApiUrl) {
    try {
      const remoteResp = await postEmailEndpoint(
        `${renderApiUrl}/api/emails/send`,
        payload,
        bearerToken
      );
      if ((remoteResp.headers.get('content-type') || '').includes('application/json')) {
        resp = remoteResp;
      }
    } catch {
      // Keep original resp or report error below
    }
  }

  if (!resp) {
    return {sent: false, mode: 'log_only', message: 'Servidor de correo no disponible'};
  }

  const ct = resp.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    return {sent: false, mode: 'log_only', message: 'Solo registrado en bitácora local'};
  }

  try {
    const data = (await resp.json()) as {
      sent?: boolean;
      mode?: string;
      message?: string;
      error?: string;
      id?: string;
    };
    if (!resp.ok) {
      return {
        sent: false,
        mode: resp.status === 401 || resp.status === 403 ? 'log_only' : 'error',
        message: data.error || `Error ${resp.status}`,
      };
    }
    if (data.sent || data.id) {
      return {sent: true, mode: 'resend', message: 'Enviado vía Resend'};
    }
    return {
      sent: false,
      mode: 'log_only',
      message: data.message || 'Registrado en bitácora (sin RESEND_API_KEY)',
    };
  } catch {
    return {sent: false, mode: 'error', message: 'Respuesta inválida del servidor de correo'};
  }
}
