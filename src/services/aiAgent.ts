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
  forceRefresh?: boolean;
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
  model?: string;
  cached?: boolean;
  coalesced?: boolean;
  fallbackUsed?: boolean;
  latencyMs?: number;
  thinkingTokens?: number;
  savedTokensEstimate?: number;
}

export function hashAiPayload(value: unknown): string {
  const seen = new WeakSet<object>();
  const stableStringify = (v: unknown): string => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (seen.has(v as object)) return '"[Circular]"';
    seen.add(v as object);
    if (Array.isArray(v)) {
      return `[${v.map((item) => stableStringify(item)).join(',')}]`;
    }
    const keys = Object.keys(v as Record<string, unknown>).sort();
    return `{${keys
      .map((k) => `${JSON.stringify(k)}:${stableStringify((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  };
  const str = stableStringify(value);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < str.length; i += 1) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

function normalizeQueryForCache(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

interface ClientCacheEntry {
  expiresAt: number;
  response: AiAgentResponse;
  tokensSavedEstimate: number;
}

const CLIENT_AGENT_CACHE = new Map<string, ClientCacheEntry>();
const SERVER_KNOWN_CONTEXT_HASHES = new Set<string>();
const MAX_CLIENT_CACHE = 60;

export function invalidateClientAiAgentCache(empresaId?: string): number {
  let cleared = 0;
  if (!empresaId) {
    cleared = CLIENT_AGENT_CACHE.size;
    CLIENT_AGENT_CACHE.clear();
    SERVER_KNOWN_CONTEXT_HASHES.clear();
    return cleared;
  }
  const prefix = `${empresaId}:`;
  for (const key of CLIENT_AGENT_CACHE.keys()) {
    if (key.startsWith(prefix)) {
      CLIENT_AGENT_CACHE.delete(key);
      cleared += 1;
    }
  }
  for (const hashKey of SERVER_KNOWN_CONTEXT_HASHES.keys()) {
    if (hashKey.startsWith(prefix)) {
      SERVER_KNOWN_CONTEXT_HASHES.delete(hashKey);
    }
  }
  return cleared;
}

interface WireAiAgentPayload {
  mode: AiAgentMode;
  empresaId?: string;
  message: string;
  history: AiHistoryTurn[];
  context?: StorefrontAiContext | AdminAiContext;
  contextHash: string;
  contextOmitted?: boolean;
  idempotencyKey: string;
  forceRefresh?: boolean;
}

async function postAiEndpoint(
  url: string,
  payload: WireAiAgentPayload,
  bearerToken?: string
): Promise<Response> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Idempotency-Key': payload.idempotencyKey,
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

async function dispatchAiAgentRequest(
  wirePayload: WireAiAgentPayload,
  bearerToken?: string
): Promise<Response> {
  let localResp: Response | null = null;
  let localIsJson = false;
  let shouldFallback = false;

  try {
    localResp = await postAiEndpoint('/api/ai-agent', wirePayload, bearerToken);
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
      const remoteResp = await postAiEndpoint(
        `${renderApiUrl}/api/ai-agent`,
        wirePayload,
        bearerToken
      );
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
  return response;
}

export async function askAiAgent(payload: AiAgentRequest): Promise<AiAgentResponse> {
  const empresaId = (payload.context?.empresaId || '').trim();
  const contextHash = hashAiPayload(payload.context);
  const recentHistory = Array.isArray(payload.history) ? payload.history.slice(-8) : [];
  const normQuery = normalizeQueryForCache(payload.message);
  const canUseCache =
    Boolean(empresaId) &&
    recentHistory.length <= 1 &&
    payload.forceRefresh !== true;
  const cacheKey = `${empresaId}:${payload.mode}:${contextHash}:${normQuery}:${hashAiPayload(recentHistory)}`;

  if (canUseCache) {
    const hit = CLIENT_AGENT_CACHE.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return {
        ...hit.response,
        cached: true,
        model: 'cache',
        latencyMs: 1,
        savedTokensEstimate: hit.tokensSavedEstimate,
        usage: {
          promptTokens: 0,
          outputTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
        },
      };
    }
    if (hit) CLIENT_AGENT_CACHE.delete(cacheKey);
  }

  let bearerToken: string | undefined;
  if (payload.mode === 'admin' && supabase) {
    try {
      const {data} = await supabase.auth.getSession();
      bearerToken = data.session?.access_token;
    } catch {
      bearerToken = undefined;
    }
  }

  const knownKey = empresaId ? `${empresaId}:${payload.mode}:${contextHash}` : '';
  const canOmitContext =
    Boolean(empresaId) &&
    Boolean(knownKey) &&
    SERVER_KNOWN_CONTEXT_HASHES.has(knownKey);
  const idempotencyKey = hashAiPayload({
    empresaId,
    mode: payload.mode,
    normQuery,
    contextHash,
    historyLen: recentHistory.length,
    slot: Math.floor(Date.now() / 4000),
  });

  const baseWire: WireAiAgentPayload = {
    mode: payload.mode,
    ...(empresaId ? {empresaId} : {}),
    message: payload.message,
    history: recentHistory,
    contextHash,
    idempotencyKey,
    ...(payload.forceRefresh ? {forceRefresh: true} : {}),
    ...(canOmitContext ? {contextOmitted: true} : {context: payload.context}),
  };

  let response = await dispatchAiAgentRequest(baseWire, bearerToken);

  if (response.status === 409 && canOmitContext) {
    SERVER_KNOWN_CONTEXT_HASHES.delete(knownKey);
    response = await dispatchAiAgentRequest(
      {
        ...baseWire,
        contextOmitted: false,
        context: payload.context,
      },
      bearerToken
    );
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

  if (knownKey) {
    if (SERVER_KNOWN_CONTEXT_HASHES.size >= 40) {
      const first = SERVER_KNOWN_CONTEXT_HASHES.values().next().value;
      if (first) SERVER_KNOWN_CONTEXT_HASHES.delete(first);
    }
    SERVER_KNOWN_CONTEXT_HASHES.add(knownKey);
  }

  const normalized: AiAgentResponse = {
    reply: typeof data.reply === 'string' ? data.reply : '',
    recommendedProductIds: Array.isArray(data.recommendedProductIds)
      ? data.recommendedProductIds.filter((id): id is string => typeof id === 'string')
      : [],
    copyDraft: typeof data.copyDraft === 'string' ? data.copyDraft : '',
    suggestedFollowUps: Array.isArray(data.suggestedFollowUps)
      ? data.suggestedFollowUps.filter((q): q is string => typeof q === 'string')
      : [],
    usage: data.usage,
    logPersisted: data.logPersisted,
    model: data.model,
    cached: Boolean(data.cached),
    coalesced: Boolean(data.coalesced),
    fallbackUsed: Boolean(data.fallbackUsed),
    latencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : undefined,
    thinkingTokens: typeof data.thinkingTokens === 'number' ? data.thinkingTokens : undefined,
    savedTokensEstimate:
      typeof data.savedTokensEstimate === 'number' ? data.savedTokensEstimate : undefined,
  };

  if (canUseCache && normalized.reply) {
    if (CLIENT_AGENT_CACHE.size >= MAX_CLIENT_CACHE) {
      const oldest = CLIENT_AGENT_CACHE.keys().next().value;
      if (oldest) CLIENT_AGENT_CACHE.delete(oldest);
    }
    CLIENT_AGENT_CACHE.set(cacheKey, {
      expiresAt: Date.now() + (payload.mode === 'storefront' ? 120_000 : 90_000),
      response: normalized,
      tokensSavedEstimate:
        normalized.savedTokensEstimate || normalized.usage?.totalTokens || 0,
    });
  }

  return normalized;
}
