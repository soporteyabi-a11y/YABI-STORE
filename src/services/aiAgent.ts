import {renderApiUrl, supabase} from './supabaseClient';

export type AiAgentMode = 'storefront' | 'admin';

export interface AiHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export interface StorefrontProductBrief {
  id: string;
  nombre: string;
  cat: string;
  precio: number;
  stock: number;
  desc?: string;
}

export interface StorefrontAiContext {
  empresaId?: string;
  empresaNombre?: string;
  ciudad?: string;
  whatsapp?: string;
  pagoContraEntrega?: boolean;
  nequi?: string;
  llaveBreB?: string;
  bancoCuenta?: string;
  envioGratisDesde?: number;
  envioGratisSoloCiudadBase?: boolean;
  ciudadBase?: string;
  domicilioLocal?: number;
  tarifaCercana?: number;
  tarifaMedia?: number;
  tarifaLejana?: number;
  tarifaEspecial?: number;
  cuponActivo?: boolean;
  cuponCodigo?: string;
  cuponPorcentaje?: number;
  cuponMinimo?: number;
  cuponSoloPrimeraCompra?: boolean;
  acumularCuponYEnvioGratis?: boolean;
  productos: StorefrontProductBrief[];
}

export interface AdminAiContext {
  empresaId?: string;
  empresaNombre?: string;
  ciudad?: string;
  plan?: string;
  periodLabel?: string;
  totalSalesCount: number;
  pendingOrdersCount: number;
  periodRevenueCOP: number;
  posRevenueCOP: number;
  webRevenueCOP: number;
  purchasesTotalCOP: number;
  operatingExpensesCOP: number;
  netFlowCOP: number;
  netMarginPct: number;
  lowStockProducts: Array<{
    nombre: string;
    sku: string;
    stock: number;
    minStock: number;
  }>;
  topProducts: Array<{
    nombre: string;
    precio: number;
    stock: number;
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
  } | null;
}

export interface AiAgentRequest {
  mode: AiAgentMode;
  message: string;
  history: AiHistoryTurn[];
  context: StorefrontAiContext | AdminAiContext;
}

export interface AiAgentResponse {
  reply: string;
  recommendedProductIds: string[];
  copyDraft: string;
  suggestedFollowUps: string[];
  usage?: {
    promptTokens: number;
    outputTokens: number;
    totalTokens: number;
    estimatedCostUsd: number;
  };
  logPersisted?: boolean;
}

async function postAiEndpoint(
  url: string,
  payload: AiAgentRequest,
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
  });
}

export async function askAiAgent(payload: AiAgentRequest): Promise<AiAgentResponse> {
  let bearerToken: string | undefined;
  if (payload.mode === 'admin' && supabase) {
    try {
      const {data} = await supabase.auth.getSession();
      bearerToken = data.session?.access_token;
    } catch {
      bearerToken = undefined;
    }
  }

  let localResp: Response | null = null;
  let localIsJson = false;
  let shouldFallback = false;

  try {
    localResp = await postAiEndpoint('/api/ai-agent', payload, bearerToken);
    const localCt = localResp.headers.get('content-type') || '';
    localIsJson = localCt.includes('application/json');
    if (
      !localIsJson ||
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

  let response: Response | null = localResp;
  if (shouldFallback && renderApiUrl) {
    try {
      const remoteResp = await postAiEndpoint(`${renderApiUrl}/api/ai-agent`, payload, bearerToken);
      const remoteCt = remoteResp.headers.get('content-type') || '';
      if (remoteCt.includes('application/json')) {
        response = remoteResp;
      } else if (!localIsJson) {
        throw new Error(
          `El backend en Render (${renderApiUrl}) respondió formato inesperado en /api/ai-agent (código ${remoteResp.status}).`
        );
      }
    } catch (remoteErr) {
      if (!localIsJson) {
        if (remoteErr instanceof Error && remoteErr.message.includes('Render')) {
          throw remoteErr;
        }
        throw new Error(
          `No se pudo contactar al backend IA en Render (${renderApiUrl}). Verifica CORS y estado del servicio.`
        );
      }
    }
  }

  if (!response) {
    throw new Error('No se pudo contactar al servicio de IA.');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!renderApiUrl) {
      throw new Error(
        `El frontend estático devolvió HTML en lugar de JSON (código ${response.status}). Configura VITE_RENDER_API_URL.`
      );
    }
    throw new Error(
      `Respuesta inesperada del servidor de IA (código ${response.status}).`
    );
  }

  const data = (await response.json()) as Partial<AiAgentResponse> & {error?: string};
  if (!response.ok) {
    throw new Error(
      data.error || `Error al consultar el agente de IA (código ${response.status}).`
    );
  }

  return {
    reply: typeof data.reply === 'string' ? data.reply : '',
    recommendedProductIds: Array.isArray(data.recommendedProductIds)
      ? data.recommendedProductIds.filter((id): id is string => typeof id === 'string')
      : [],
    copyDraft: typeof data.copyDraft === 'string' ? data.copyDraft : '',
    suggestedFollowUps: Array.isArray(data.suggestedFollowUps)
      ? data.suggestedFollowUps.filter((q): q is string => typeof q === 'string')
      : [],
  };
}
