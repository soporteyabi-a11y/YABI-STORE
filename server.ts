import crypto from 'node:crypto';
import express, {type NextFunction, type Request, type Response} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import {GoogleGenAI, Type} from '@google/genai';
import {
  buildOptimizedAdminPrompt,
  buildOptimizedStorefrontPrompt,
  buildScopedEcosystemInstruction,
  classifyAdminCopilotComplexity,
  classifyEcosystemComplexity,
  classifyGeminiError,
  classifyStorefrontComplexity,
  compressConversationHistory,
  ECOSYSTEM_RESPONSE_SCHEMA,
  extractUsageBreakdown,
  generateContentSmart,
  getCachedAiResponse,
  getCompanyTelemetry,
  getVerifiedGeminiModels,
  hashPayload,
  invalidateEmpresaAiCache,
  loadTenantSnapshot,
  MODEL_PRICING,
  normalizeQueryKey,
  recordTelemetryError,
  recordTelemetrySuccess,
  runDirectorOrchestration,
  runWithInflightAndConcurrency,
  sanitizeNumber,
  sanitizeText,
  setCachedAiResponse,
  storeTenantSnapshot,
  VALID_ECOSYSTEM_AGENTS,
  VALID_PENDING_ACTION_TYPES,
  type AdminContextPayload,
  type EcosystemAgentId,
  type StorefrontContextPayload,
} from './server/aiOptimizer';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';
const port = isProd ? Number(process.env.PORT) || 3000 : 3000;

const geminiApiKey = (process.env.GEMINI_API_KEY || '').trim();
const aiClient = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

if (aiClient) {
  getVerifiedGeminiModels(aiClient).catch(() => {});
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  next();
});

function normalizeCorsOrigin(raw: string | undefined): string {
  const clean = String(raw || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
  if (!clean || clean === '*') return '';
  try {
    const parsed = new URL(clean);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Ignore non-URL strings
  }
  return clean.replace(/\/+$/, '');
}

const configuredCorsOrigins = new Set<string>(
  (
    process.env.ALLOWED_ORIGIN ||
    (!isProd ? 'http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173,http://127.0.0.1:5173' : '')
  )
    .split(',')
    .map((item) => normalizeCorsOrigin(item))
    .filter(Boolean)
);
const normalizedAppOrigin = normalizeCorsOrigin(process.env.APP_URL);
if (normalizedAppOrigin) {
  configuredCorsOrigins.add(normalizedAppOrigin);
}

const ALLOWED_CORS_METHODS = 'GET, POST, PATCH, PUT, DELETE, OPTIONS';
const ALLOWED_CORS_HEADERS = 'Content-Type, Authorization, X-Idempotency-Key';

app.use('/api', (req: Request, res: Response, next: NextFunction) => {
  res.vary('Origin');
  const rawOrigin = req.headers.origin;
  if (!rawOrigin) {
    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', ALLOWED_CORS_METHODS);
      res.setHeader('Access-Control-Allow-Headers', ALLOWED_CORS_HEADERS);
      res.status(204).end();
      return;
    }
    next();
    return;
  }

  const normalizedOrigin = normalizeCorsOrigin(rawOrigin);
  const requestHost = req.get('host');
  const sameOrigin = requestHost
    ? normalizeCorsOrigin(`${req.protocol}://${requestHost}`)
    : '';
  const isAllowed =
    Boolean(normalizedOrigin) &&
    (configuredCorsOrigins.has(normalizedOrigin) ||
      (Boolean(sameOrigin) && normalizedOrigin === sameOrigin));

  if (!isAllowed) {
    res.status(403).json({
      error: 'Origen no permitido por CORS',
      code: 'CORS_ORIGIN_FORBIDDEN',
    });
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
  res.setHeader('Access-Control-Allow-Methods', ALLOWED_CORS_METHODS);
  res.setHeader('Access-Control-Allow-Headers', ALLOWED_CORS_HEADERS);
  res.setHeader('Access-Control-Max-Age', '86400');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

app.use(express.json({limit: '512kb'}));

const AI_RATE_BUCKETS = new Map<string, number[]>();
function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  if (AI_RATE_BUCKETS.size > 5000) {
    for (const [k, stamps] of AI_RATE_BUCKETS.entries()) {
      const fresh = stamps.filter((t) => t > cutoff);
      if (fresh.length === 0) AI_RATE_BUCKETS.delete(k);
      else AI_RATE_BUCKETS.set(k, fresh);
    }
  }
  const recent = (AI_RATE_BUCKETS.get(key) || []).filter((t) => t > cutoff);
  if (recent.length >= maxRequests) return false;
  recent.push(now);
  AI_RATE_BUCKETS.set(key, recent);
  return true;
}

app.get('/api/health', (_req: Request, res: Response) => {
  const sbEnv = getSupabaseRestEnv();
  res.json({
    ok: true,
    service: 'yabi-store-local-api',
    aiConfigured: Boolean(aiClient),
    supabaseConfigured: Boolean(sbEnv && sbEnv.serviceKey),
    wompiConfigured: Boolean(
      (process.env.WOMPI_INTEGRITY_SECRET || '').trim() &&
        (process.env.WOMPI_EVENTS_SECRET || '').trim() &&
        (process.env.WOMPI_PRIVATE_KEY || '').trim()
    ),
    wompiSandboxEnabled: process.env.WOMPI_ALLOW_SANDBOX === 'true',
    emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    cronConfigured: Boolean((process.env.CRON_SECRET || '').trim()),
  });
});

const AGENT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description: 'Respuesta clara al usuario en español.',
    },
    recommendedProductIds: {
      type: Type.ARRAY,
      items: {type: Type.STRING},
      description: 'IDs exactos de hasta 3 productos recomendados (solo en modo storefront).',
    },
    copyDraft: {
      type: Type.STRING,
      description:
        'Borrador opcional listo para copiar (solo en modo admin cuando soliciten textos o anuncios).',
    },
    suggestedFollowUps: {
      type: Type.ARRAY,
      items: {type: Type.STRING},
      description: 'Hasta 3 preguntas breves sugeridas para continuar la conversación.',
    },
  },
  required: ['reply', 'recommendedProductIds', 'suggestedFollowUps'],
};

app.post('/api/ai-agent', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  let telemetryEmpresaId = '';
  try {
    if (!aiClient) {
      return res.status(503).json({
        error:
          'El agente de IA aún no tiene configurada la clave GEMINI_API_KEY en el servidor.',
      });
    }

    const body = req.body || {};
    const mode = body.mode === 'admin' ? 'admin' : body.mode === 'storefront' ? 'storefront' : null;
    const message = sanitizeText(body.message, 1200);
    if (!mode || !message) {
      return res.status(400).json({
        error: 'Se requiere indicar el modo (storefront/admin) y un mensaje válido.',
      });
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const rlAllowed = checkRateLimit(
      `ai_agent:${mode}:${clientIp}`,
      mode === 'storefront' ? 25 : 60,
      5 * 60 * 1000
    );
    if (!rlAllowed) {
      return res.status(429).json({
        error: 'Demasiadas consultas en poco tiempo. Espera unos minutos antes de volver a intentar.',
      });
    }

    const rawCtxObj =
      body.context && typeof body.context === 'object'
        ? (body.context as Record<string, unknown>)
        : {};
    let effectiveEmpresaId = sanitizeText(rawCtxObj.empresaId || body.empresaId || '', 32);
    telemetryEmpresaId = effectiveEmpresaId;

    let authIdentity: VerifiedAuthIdentity | null = null;
    if (mode === 'admin') {
      const authCheck = await verifyEcosystemUser(req);
      if (!authCheck.ok) {
        return res.status(authCheck.status || 401).json({error: authCheck.error});
      }
      authIdentity = authCheck;
      const targetEmpresaId = effectiveEmpresaId;
      if (
        authCheck.uid !== 'local-operator' &&
        authCheck.rol !== 'superadmin' &&
        (!authCheck.empresaId || (targetEmpresaId && authCheck.empresaId !== targetEmpresaId))
      ) {
        return res.status(403).json({
          error: 'No autorizado para consultar el Copiloto Admin de otra empresa.',
        });
      }
      effectiveEmpresaId =
        authCheck.uid !== 'local-operator' && authCheck.rol !== 'superadmin'
          ? authCheck.empresaId || ''
          : targetEmpresaId || authCheck.empresaId || '';
      telemetryEmpresaId = effectiveEmpresaId;

      if (authCheck.uid !== 'local-operator' && authCheck.rol !== 'superadmin' && effectiveEmpresaId) {
        const subCheck = await checkEmpresaSubscriptionServer(effectiveEmpresaId);
        if (!subCheck.ok) {
          return res.status(subCheck.status).json({error: subCheck.error});
        }
      }
    }

    // Rehydrate omitted context from tenant-isolated cache if client sent contextHash
    let resolvedContext: Record<string, unknown> = rawCtxObj;
    const incomingContextHash = sanitizeText(body.contextHash || '', 32);
    if (body.contextOmitted === true && effectiveEmpresaId && incomingContextHash) {
      const cachedCtx = loadTenantSnapshot(effectiveEmpresaId, `agent_${mode}_${incomingContextHash}`);
      if (!cachedCtx) {
        return res.status(409).json({
          error: 'Contexto expirado; reenviando snapshot completo.',
          code: 'SNAPSHOT_REQUIRED',
          needsSnapshot: true,
        });
      }
      resolvedContext = cachedCtx;
    } else if (mode !== 'storefront' && effectiveEmpresaId && Object.keys(rawCtxObj).length > 0) {
      const computedHash = incomingContextHash || hashPayload(rawCtxObj);
      storeTenantSnapshot(effectiveEmpresaId, `agent_${mode}_${computedHash}`, rawCtxObj);
    }

    const history = compressConversationHistory(body.history, 3, 500);

    let systemInstruction = '';
    let validIds = new Set<string>();
    let contextHash = incomingContextHash;
    if (mode === 'storefront') {
      const hydrated = await hydrateStorefrontContextFromSupabase(
        resolvedContext as StorefrontContextPayload
      );
      if (!hydrated.ok) {
        return res.status(hydrated.status).json({error: hydrated.error});
      }
      const isCouponActive = hydrated.context.cuponActivo === true;
      const cleanStorefrontCtx: StorefrontContextPayload = {
        ...hydrated.context,
        cuponActivo: isCouponActive,
        cuponCodigo:
          isCouponActive && typeof hydrated.context.cuponCodigo === 'string'
            ? hydrated.context.cuponCodigo
            : '',
        cuponPorcentaje: isCouponActive ? sanitizeNumber(hydrated.context.cuponPorcentaje) : 0,
        cuponMinimo: isCouponActive ? sanitizeNumber(hydrated.context.cuponMinimo) : 0,
        cuponSoloPrimeraCompra: isCouponActive
          ? Boolean(hydrated.context.cuponSoloPrimeraCompra)
          : false,
        acumularCuponYEnvioGratis: isCouponActive
          ? Boolean(hydrated.context.acumularCuponYEnvioGratis)
          : false,
      };
      if (cleanStorefrontCtx.empresaId) {
        effectiveEmpresaId = cleanStorefrontCtx.empresaId;
        telemetryEmpresaId = effectiveEmpresaId;
      }
      contextHash = contextHash || hashPayload(cleanStorefrontCtx);
      if (effectiveEmpresaId) {
        storeTenantSnapshot(
          effectiveEmpresaId,
          `agent_${mode}_${contextHash}`,
          cleanStorefrontCtx as unknown as Record<string, unknown>
        );
      }
      const built = buildOptimizedStorefrontPrompt(cleanStorefrontCtx, message, history);
      systemInstruction = built.systemInstruction;
      validIds = built.validIds;
    } else {
      const adminCtx: AdminContextPayload = {
        ...(resolvedContext as AdminContextPayload),
        ...(effectiveEmpresaId ? {empresaId: effectiveEmpresaId} : {}),
      };
      contextHash = contextHash || hashPayload(adminCtx);
      systemInstruction = buildOptimizedAdminPrompt(adminCtx);
    }

    const govAgentId: EcosystemAgentId = mode === 'storefront' ? 'vendedor' : 'director';
    if (effectiveEmpresaId && authIdentity?.uid !== 'local-operator') {
      const govCheck = await checkAiGovernanceServer(effectiveEmpresaId, govAgentId);
      if (!govCheck.ok) {
        return res.status(govCheck.status).json({error: govCheck.error});
      }
    }

    const scopeTag = mode === 'storefront' ? 'pub_sf' : 'adm_cop';
    const canUseCache =
      Boolean(effectiveEmpresaId) &&
      history.length <= 1 &&
      body.forceRefresh !== true &&
      Boolean(contextHash);
    const cacheKey = `${effectiveEmpresaId}:${scopeTag}:${govAgentId}:N1:${contextHash}:${normalizeQueryKey(message)}:${hashPayload(history)}`;

    if (canUseCache) {
      const cached = getCachedAiResponse(cacheKey);
      if (cached) {
        const latencyMs = Date.now() - startedAt;
        const zeroUsage = {
          model: 'cache',
          promptTokens: 0,
          outputTokens: 0,
          candidatesTokens: 0,
          thinkingTokens: 0,
          cachedTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          billingTier: process.env.GEMINI_BILLING_TIER === 'free' ? 'free_tier' : 'standard_paid',
        };
        recordTelemetrySuccess({
          empresaId: effectiveEmpresaId,
          agentId: govAgentId,
          usage: zeroUsage,
          latencyMs,
          cacheHit: true,
          tokensSavedEstimate: cached.tokensSavedEstimate,
        });
        return res.json({
          ...cached.payload,
          cached: true,
          model: 'cache',
          latencyMs,
          savedTokensEstimate: cached.tokensSavedEstimate,
          usage: {promptTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0},
        });
      }
    }

    const idempotencyKey = sanitizeText(
      req.headers['x-idempotency-key'] || body.idempotencyKey || '',
      64
    );
    const dedupKey = `agent:${effectiveEmpresaId || clientIp}:${authIdentity?.uid || clientIp}:${scopeTag}:${idempotencyKey || hashPayload({message, history, contextHash})}`;

    const route =
      mode === 'storefront'
        ? classifyStorefrontComplexity(message, history)
        : classifyAdminCopilotComplexity(message, history);

    const {result: computed, coalesced} = await runWithInflightAndConcurrency({
      dedupKey,
      empresaId: effectiveEmpresaId || clientIp,
      actorKey: authIdentity?.uid || clientIp,
      fn: async () => {
        const contents = [
          ...history.map((turn) => ({
            role: turn.role,
            parts: [{text: turn.text}],
          })),
          {
            role: 'user',
            parts: [{text: message}],
          },
        ];

        const exec = await generateContentSmart({
          aiClient,
          route,
          contents,
          systemInstruction,
          responseSchema: AGENT_RESPONSE_SCHEMA,
          contextScope: 'agent',
        });

        const rawJson = (exec.response.text ?? '{}').trim();
        let parsed: {
          reply?: unknown;
          recommendedProductIds?: unknown;
          copyDraft?: unknown;
          suggestedFollowUps?: unknown;
        } = {};
        try {
          parsed = JSON.parse(rawJson);
        } catch {
          parsed = {reply: rawJson};
        }

        const reply =
          sanitizeText(parsed.reply, 2000) ||
          'No pude generar una respuesta en este momento. Intenta reformular tu consulta.';
        const recommendedProductIds =
          mode === 'storefront' && Array.isArray(parsed.recommendedProductIds)
            ? parsed.recommendedProductIds
                .map((id) => sanitizeText(id, 64))
                .filter((id) => validIds.has(id))
                .slice(0, 3)
            : [];
        const copyDraft = mode === 'admin' ? sanitizeText(parsed.copyDraft, 1600) : '';
        const suggestedFollowUps = Array.isArray(parsed.suggestedFollowUps)
          ? parsed.suggestedFollowUps
              .map((q) => sanitizeText(q, 90))
              .filter(Boolean)
              .slice(0, 3)
          : [];

        const breakdown = extractUsageBreakdown(exec.modelUsed, exec.response);
        let logPersisted = false;
        if (effectiveEmpresaId && authIdentity?.uid !== 'local-operator') {
          logPersisted = await persistAiAgentLogServer({
            empresaId: effectiveEmpresaId,
            agentId: govAgentId,
            permissionLevel: 1,
            actorUid: authIdentity?.uid || 'storefront_visitor',
            actorEmail: authIdentity?.email || 'cliente@tienda',
            actorRole: authIdentity?.rol || 'visitante',
            action: 'ai_query',
            summary: `[${mode === 'storefront' ? 'Tienda Web' : 'Copiloto Admin'} · ${exec.modelUsed}] "${message.slice(0, 65)}"`,
            status: 'ok',
            promptTokens: breakdown.promptTokens,
            outputTokens: breakdown.outputTokens,
            totalTokens: breakdown.totalTokens,
            estimatedCostUsd: breakdown.estimatedCostUsd,
          });
        }

        const payload = {
          reply,
          recommendedProductIds,
          copyDraft,
          suggestedFollowUps,
          model: exec.modelUsed,
          thinkingTokens: breakdown.thinkingTokens,
          fallbackUsed: exec.fallbackUsed,
          usage: {
            promptTokens: breakdown.promptTokens,
            outputTokens: breakdown.outputTokens,
            totalTokens: breakdown.totalTokens,
            estimatedCostUsd: breakdown.estimatedCostUsd,
          },
          logPersisted,
        };

        if (canUseCache) {
          setCachedAiResponse(
            cacheKey,
            {
              reply,
              recommendedProductIds,
              copyDraft,
              suggestedFollowUps,
              logPersisted: false,
            },
            mode === 'storefront' ? 180_000 : 120_000,
            breakdown.totalTokens
          );
        }

        return {payload, breakdown, fallbackUsed: exec.fallbackUsed};
      },
    });

    const latencyMs = Date.now() - startedAt;
    const comp = computed as {
      payload: Record<string, unknown>;
      breakdown: ReturnType<typeof extractUsageBreakdown>;
      fallbackUsed: boolean;
    };
    recordTelemetrySuccess({
      empresaId: effectiveEmpresaId,
      agentId: govAgentId,
      usage: comp.breakdown,
      latencyMs,
      cacheHit: false,
      coalesced,
      fallbackUsed: comp.fallbackUsed,
    });

    return res.json({
      ...comp.payload,
      cached: false,
      coalesced,
      latencyMs,
    });
  } catch (err: unknown) {
    const customStatus =
      err && typeof err === 'object' && 'statusCode' in err
        ? Number((err as {statusCode?: number}).statusCode)
        : 0;
    if (customStatus === 429) {
      recordTelemetryError(telemetryEmpresaId, 'CONCURRENCY_LIMIT');
      return res.status(429).json({
        error: err instanceof Error ? err.message : 'Demasiadas consultas simultáneas.',
      });
    }
    const info = classifyGeminiError(err, 'agent');
    recordTelemetryError(telemetryEmpresaId, info.code);
    console.error('[AI Agent]', info.httpStatus, info.code, sanitizeText(info.rawMessage, 260));
    return res.status(info.httpStatus).json({error: info.userMessage, code: info.code});
  }
});

interface VerifiedAuthIdentity {
  ok: boolean;
  status?: number;
  error?: string;
  uid?: string;
  email?: string;
  rol?: string;
  empresaId?: string;
}

async function verifyEcosystemUser(req: Request): Promise<VerifiedAuthIdentity> {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const apiKey = serviceKey || anonKey;

  if (!supabaseUrl || !apiKey) {
    if (process.env.ALLOW_LOCAL_OPERATOR === 'true' || (!isProd && process.env.ALLOW_LOCAL_OPERATOR !== 'false')) {
      return {
        ok: true,
        uid: 'local-operator',
        email: 'operador@local',
        rol: 'superadmin',
      };
    }
    return {
      ok: false,
      status: 503,
      error: 'Configura SUPABASE_URL y las credenciales de Supabase para habilitar el Ecosistema IA.',
    };
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return {
      ok: false,
      status: 401,
      error: 'Inicia sesión en tu cuenta de equipo para usar el Ecosistema IA.',
    };
  }

  try {
    const cleanUrl = supabaseUrl.replace(/\/+$/, '');
    const userResp = await fetch(`${cleanUrl}/auth/v1/user`, {
      headers: {
        apikey: apiKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!userResp.ok) {
      return {ok: false, status: 401, error: 'Sesión expirada o inválida.'};
    }
    const userJson = (await userResp.json()) as {id?: string; email?: string};
    const uid = sanitizeText(userJson.id || '', 64);
    const email = sanitizeText(userJson.email || '', 120);
    if (!uid) {
      return {ok: false, status: 401, error: 'Identidad de sesión inválida.'};
    }

    const profileResp = await fetch(
      `${cleanUrl}/rest/v1/usuarios?uid=eq.${encodeURIComponent(uid)}&select=rol,empresa_id&limit=1`,
      {
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${serviceKey || token}`,
        },
      }
    );
    if (!profileResp.ok) {
      return {ok: false, status: 503, error: "No se pudo validar tu perfil en YA'BI Store."};
    }
    const rows = (await profileResp.json()) as Array<{rol?: string; empresa_id?: string}>;
    if (!Array.isArray(rows) || !rows[0]) {
      return {
        ok: false,
        status: 403,
        error: "Tu cuenta aún no está vinculada a una empresa activa en YA'BI Store.",
      };
    }
    const rol = sanitizeText(rows[0].rol || 'vendedor', 24) || 'vendedor';
    const empresaId = sanitizeText(rows[0].empresa_id || '', 32);

    return {ok: true, uid, email, rol, empresaId};
  } catch {
    return {ok: false, status: 503, error: 'No se pudo validar la sesión con Supabase.'};
  }
}

function getSupabaseRestEnv(): {
  cleanUrl: string;
  serviceKey: string;
  readKey: string;
} | null {
  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const readKey = serviceKey || anonKey;
  if (!/^https?:\/\/.+/i.test(rawUrl) || !readKey) return null;
  return {
    cleanUrl: rawUrl.replace(/\/+$/, ''),
    serviceKey,
    readKey,
  };
}

function isEmpresaSubscriptionActiveRow(empRow: Record<string, unknown> | null): boolean {
  if (!empRow) return false;
  if (String(empRow.id || '').trim() === 'EMP001') {
    return empRow.activa !== false;
  }
  if (empRow.activa !== true) return false;
  const subStatus = String(empRow.suscripcion_estado || 'activa').trim().toLowerCase();
  if (subStatus === 'pausada') return false;
  const nowMs = Date.now();
  if (subStatus === 'activa') {
    if (!empRow.pagado_hasta) return true;
    const paidMs = Date.parse(String(empRow.pagado_hasta));
    return Number.isFinite(paidMs) ? paidMs > nowMs : false;
  }
  const trialBase = empRow.prueba_fin
    ? Date.parse(String(empRow.prueba_fin))
    : empRow.created_at
    ? Date.parse(String(empRow.created_at)) + 7 * 24 * 60 * 60 * 1000
    : NaN;
  return Number.isFinite(trialBase) ? trialBase > nowMs : false;
}

async function checkEmpresaSubscriptionServer(
  empresaId: string
): Promise<{ok: true} | {ok: false; status: number; error: string}> {
  const sbEnv = getSupabaseRestEnv();
  if (!sbEnv || !sbEnv.serviceKey || !empresaId) {
    return {ok: true};
  }
  try {
    const resp = await fetch(
      `${sbEnv.cleanUrl}/rest/v1/empresas?id=eq.${encodeURIComponent(
        empresaId
      )}&select=id,activa,suscripcion_estado,prueba_fin,pagado_hasta,created_at&limit=1`,
      {
        headers: {
          apikey: sbEnv.serviceKey,
          Authorization: `Bearer ${sbEnv.serviceKey}`,
        },
      }
    );
    if (!resp.ok) return {ok: true};
    const rows = (await resp.json()) as Array<Record<string, unknown>>;
    const row = Array.isArray(rows) ? rows[0] || null : null;
    if (!row || !isEmpresaSubscriptionActiveRow(row)) {
      return {
        ok: false,
        status: 403,
        error: 'Tu suscripción está pausada o vencida. Activa tu plan para usar esta función.',
      };
    }
    return {ok: true};
  } catch {
    return {ok: true};
  }
}

async function checkAiGovernanceServer(
  empresaId: string,
  agentId: EcosystemAgentId,
  fallbackPolicy?: {enabled?: unknown; maxPermissionLevel?: unknown}
): Promise<
  | {ok: true; policyEnabled: boolean; policyLevel: number; dailyLimit: number}
  | {ok: false; status: number; error: string}
> {
  let policyEnabled = fallbackPolicy?.enabled !== false;
  let policyLevel = Math.min(3, Math.max(1, Math.round(sanitizeNumber(fallbackPolicy?.maxPermissionLevel || 3))));
  let dailyLimit = agentId === 'director' ? 200 : 120;

  const sbEnv = getSupabaseRestEnv();
  if (sbEnv && sbEnv.serviceKey && empresaId) {
    try {
      const srvHeaders = {
        apikey: sbEnv.serviceKey,
        Authorization: `Bearer ${sbEnv.serviceKey}`,
      };
      const todayIso = new Date().toISOString().slice(0, 10);
      const [polResp, logsResp] = await Promise.all([
        fetch(
          `${sbEnv.cleanUrl}/rest/v1/ai_agent_policies?empresa_id=eq.${encodeURIComponent(
            empresaId
          )}&agent_id=eq.${encodeURIComponent(
            agentId
          )}&select=enabled,max_permission_level,daily_query_limit&limit=1`,
          {headers: srvHeaders}
        ),
        fetch(
          `${sbEnv.cleanUrl}/rest/v1/ai_agent_logs?empresa_id=eq.${encodeURIComponent(
            empresaId
          )}&agent_id=eq.${encodeURIComponent(
            agentId
          )}&action=eq.ai_query&created_at=gte.${todayIso}T00:00:00.000Z&select=id&limit=1`,
          {headers: {...srvHeaders, Prefer: 'count=exact'}}
        ),
      ]);
      if (polResp.ok) {
        const polRows = (await polResp.json()) as Array<{
          enabled?: boolean;
          max_permission_level?: number;
          daily_query_limit?: number;
        }>;
        if (Array.isArray(polRows) && polRows[0]) {
          if (typeof polRows[0].enabled === 'boolean') policyEnabled = polRows[0].enabled;
          if (typeof polRows[0].max_permission_level === 'number') {
            policyLevel = Math.min(3, Math.max(1, Math.round(polRows[0].max_permission_level)));
          }
          if (typeof polRows[0].daily_query_limit === 'number' && polRows[0].daily_query_limit > 0) {
            dailyLimit = polRows[0].daily_query_limit;
          }
        }
      }
      if (!policyEnabled) {
        return {
          ok: false,
          status: 403,
          error: `El agente "${agentId}" se encuentra deshabilitado en la configuración de permisos.`,
        };
      }
      if (logsResp.ok) {
        const contentRange = logsResp.headers.get('content-range') || '';
        const rangeMatch = contentRange.match(/\/(\d+)$/);
        const logRows = (await logsResp.json().catch(() => [])) as Array<{id?: string}>;
        const todayCount = rangeMatch
          ? Number(rangeMatch[1])
          : Array.isArray(logRows)
          ? logRows.length
          : 0;
        if (todayCount >= dailyLimit) {
          return {
            ok: false,
            status: 429,
            error: `Se alcanzó el límite diario (${dailyLimit}) de consultas para este agente.`,
          };
        }
      }
    } catch {
      // Fallback gracefully if policy/log tables are pending migration
    }
  }

  if (!policyEnabled) {
    return {
      ok: false,
      status: 403,
      error: `El agente "${agentId}" se encuentra deshabilitado en la configuración de permisos.`,
    };
  }
  return {ok: true, policyEnabled, policyLevel, dailyLimit};
}

async function persistAiAgentLogServer(params: {
  empresaId: string;
  agentId: EcosystemAgentId;
  permissionLevel: number;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  summary: string;
  status: string;
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}): Promise<boolean> {
  const sbEnv = getSupabaseRestEnv();
  if (!sbEnv || !sbEnv.serviceKey || !params.empresaId) return false;
  try {
    const logId = `ailog_srv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const resp = await fetch(`${sbEnv.cleanUrl}/rest/v1/ai_agent_logs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: sbEnv.serviceKey,
        Authorization: `Bearer ${sbEnv.serviceKey}`,
        Prefer: 'return=minimal',
      },
      body: JSON.stringify({
        id: logId,
        empresa_id: params.empresaId,
        agent_id: params.agentId,
        permission_level: params.permissionLevel,
        actor_uid: params.actorUid,
        actor_email: params.actorEmail,
        actor_role: params.actorRole,
        action: params.action,
        summary: params.summary,
        status: params.status,
        prompt_tokens: params.promptTokens,
        output_tokens: params.outputTokens,
        total_tokens: params.totalTokens,
        estimated_cost_usd: params.estimatedCostUsd,
      }),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

async function hydrateStorefrontContextFromSupabase(
  rawCtx: StorefrontContextPayload
): Promise<
  | {ok: true; context: StorefrontContextPayload}
  | {ok: false; status: number; error: string}
> {
  const sbEnv = getSupabaseRestEnv();
  if (!sbEnv) {
    return {ok: true, context: rawCtx};
  }
  const targetEmpId = sanitizeText(rawCtx.empresaId || '', 32);
  if (!/^[A-Za-z0-9_-]{2,32}$/.test(targetEmpId)) {
    return {
      ok: false,
      status: 400,
      error: 'Se requiere un identificador de tienda válido.',
    };
  }

  try {
    const headers = {
      apikey: sbEnv.readKey,
      Authorization: `Bearer ${sbEnv.readKey}`,
    };
    const empPromise = sbEnv.serviceKey
      ? fetch(
          `${sbEnv.cleanUrl}/rest/v1/empresas?id=eq.${encodeURIComponent(
            targetEmpId
          )}&select=id,nombre,ciudad,whatsapp,nequi_numero,llave_breb,banco_info,pago_contra_entrega,shipping_config,activa,suscripcion_estado,prueba_fin,pagado_hasta,created_at&limit=1`,
          {headers}
        ).then(async (resp) => {
          if (!resp.ok) return {ok: false as const, row: null};
          const rows = (await resp.json()) as Array<Record<string, unknown>>;
          return {ok: true as const, row: Array.isArray(rows) ? rows[0] || null : null};
        })
      : fetch(`${sbEnv.cleanUrl}/rest/v1/rpc/get_public_storefront_empresa`, {
          method: 'POST',
          headers: {...headers, 'Content-Type': 'application/json'},
          body: JSON.stringify({p_empresa_id: targetEmpId}),
        }).then(async (resp) => {
          if (!resp.ok) return {ok: false as const, row: null};
          const rpcRow = (await resp.json()) as Record<string, unknown> | null;
          return {ok: true as const, row: rpcRow && typeof rpcRow === 'object' ? rpcRow : null};
        });

    const prodPromise = sbEnv.serviceKey
      ? fetch(
          `${sbEnv.cleanUrl}/rest/v1/productos?empresa_id=eq.${encodeURIComponent(
            targetEmpId
          )}&estado=eq.Activo&select=id,nombre,cat,precio,stock,descripcion&limit=60`,
          {headers}
        )
      : fetch(`${sbEnv.cleanUrl}/rest/v1/rpc/get_public_storefront_productos`, {
          method: 'POST',
          headers: {...headers, 'Content-Type': 'application/json'},
          body: JSON.stringify({p_empresa_id: targetEmpId}),
        }).then(async (resp) => {
          if (resp.ok || resp.status !== 404) return resp;
          return fetch(
            `${sbEnv.cleanUrl}/rest/v1/productos?empresa_id=eq.${encodeURIComponent(
              targetEmpId
            )}&estado=eq.Activo&select=id,nombre,cat,precio,stock,descripcion&limit=60`,
            {headers}
          );
        });

    const [empResult, prodResp] = await Promise.all([empPromise, prodPromise]);

    if (!empResult.ok) {
      return {
        ok: false,
        status: 503,
        error: 'No se pudo consultar la información de la tienda en este momento.',
      };
    }
    const empRow = empResult.row;
    if (!empRow || !isEmpresaSubscriptionActiveRow(empRow)) {
      return {
        ok: false,
        status: 403,
        error: 'Esta tienda se encuentra temporalmente pausada.',
      };
    }
    if (!prodResp.ok) {
      return {
        ok: false,
        status: 503,
        error: 'No se pudo consultar el catálogo de productos en este momento.',
      };
    }

    const shipCfg =
      empRow.shipping_config && typeof empRow.shipping_config === 'object'
        ? (empRow.shipping_config as Record<string, unknown>)
        : {};
    const prodRows = (await prodResp.json()) as Array<Record<string, unknown>>;

    return {
      ok: true,
      context: {
        empresaId: String(empRow.id || targetEmpId),
        empresaNombre: String(empRow.nombre || "YA'BI Store"),
        ciudad: String(empRow.ciudad || ''),
        whatsapp: String(empRow.whatsapp || ''),
        pagoContraEntrega:
          typeof empRow.pago_contra_entrega === 'boolean'
            ? empRow.pago_contra_entrega
            : typeof shipCfg.pagoContraEntrega === 'boolean'
            ? shipCfg.pagoContraEntrega
            : true,
        nequi:
          typeof empRow.nequi_numero === 'string'
            ? empRow.nequi_numero
            : typeof shipCfg.nequiNumero === 'string'
            ? shipCfg.nequiNumero
            : '',
        llaveBreB:
          typeof empRow.llave_breb === 'string'
            ? empRow.llave_breb
            : typeof shipCfg.llaveBreB === 'string'
            ? shipCfg.llaveBreB
            : '',
        bancoCuenta:
          typeof empRow.banco_info === 'string'
            ? empRow.banco_info
            : typeof shipCfg.bancoInfo === 'string'
            ? shipCfg.bancoInfo
            : '',
        envioGratisDesde: sanitizeNumber(shipCfg.envioGratisDesde),
        envioGratisSoloCiudadBase:
          typeof shipCfg.envioGratisSoloCiudadBase === 'boolean'
            ? shipCfg.envioGratisSoloCiudadBase
            : true,
        ciudadBase:
          typeof shipCfg.ciudadBase === 'string'
            ? shipCfg.ciudadBase
            : String(empRow.ciudad || ''),
        domicilioLocal: sanitizeNumber(shipCfg.domicilioLocal),
        tarifaCercana: sanitizeNumber(shipCfg.tarifaCercana),
        tarifaMedia: sanitizeNumber(shipCfg.tarifaMedia),
        tarifaLejana: sanitizeNumber(shipCfg.tarifaLejana),
        tarifaEspecial: sanitizeNumber(shipCfg.tarifaEspecial),
        cuponActivo:
          typeof shipCfg.cuponActivo === 'boolean' ? shipCfg.cuponActivo : false,
        cuponCodigo:
          shipCfg.cuponActivo === true && typeof shipCfg.cuponCodigo === 'string'
            ? shipCfg.cuponCodigo
            : '',
        cuponPorcentaje:
          shipCfg.cuponActivo === true ? sanitizeNumber(shipCfg.cuponPorcentaje) : 0,
        cuponMinimo:
          shipCfg.cuponActivo === true ? sanitizeNumber(shipCfg.cuponMinimo) : 0,
        cuponSoloPrimeraCompra:
          shipCfg.cuponActivo === true && typeof shipCfg.cuponSoloPrimeraCompra === 'boolean'
            ? shipCfg.cuponSoloPrimeraCompra
            : false,
        acumularCuponYEnvioGratis:
          shipCfg.cuponActivo === true && typeof shipCfg.acumularCuponYEnvioGratis === 'boolean'
            ? shipCfg.acumularCuponYEnvioGratis
            : false,
        productos: Array.isArray(prodRows)
          ? prodRows.slice(0, 60).map((p) => ({
              id: String(p.id || ''),
              nombre: String(p.nombre || ''),
              cat: String(p.cat || 'General'),
              precio: sanitizeNumber(p.precio),
              stock: sanitizeNumber(p.stock),
              desc: typeof p.descripcion === 'string' ? p.descripcion : undefined,
            }))
          : [],
      },
    };
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'Error consultando el catálogo de la tienda en Supabase.',
    };
  }
}

app.post('/api/ai-ecosystem/invalidate', async (req: Request, res: Response) => {
  const auth = await verifyEcosystemUser(req);
  if (!auth.ok) {
    return res.status(auth.status || 401).json({error: auth.error});
  }
  const reqEmp = sanitizeText((req.body && req.body.empresaId) || '', 32);
  const targetEmpresaId =
    auth.uid !== 'local-operator' && auth.rol !== 'superadmin'
      ? auth.empresaId || ''
      : reqEmp || auth.empresaId || 'EMP001';
  const cleared = invalidateEmpresaAiCache(targetEmpresaId);
  return res.json({ok: true, empresaId: targetEmpresaId, clearedEntries: cleared});
});

app.get('/api/ai-ecosystem/metrics', async (req: Request, res: Response) => {
  const auth = await verifyEcosystemUser(req);
  if (!auth.ok) {
    return res.status(auth.status || 401).json({error: auth.error});
  }
  const reqEmp = sanitizeText(String(req.query.empresaId || ''), 32);
  if (
    auth.uid !== 'local-operator' &&
    auth.rol !== 'superadmin' &&
    reqEmp &&
    reqEmp !== auth.empresaId
  ) {
    return res.status(403).json({error: 'No autorizado para consultar métricas de otra empresa.'});
  }
  const targetEmpresaId =
    auth.uid !== 'local-operator' && auth.rol !== 'superadmin'
      ? auth.empresaId || ''
      : reqEmp || auth.empresaId || 'EMP001';
  const verifiedModels = aiClient ? Array.from(await getVerifiedGeminiModels(aiClient)) : [];
  return res.json({
    ok: true,
    empresaId: targetEmpresaId,
    telemetry: getCompanyTelemetry(targetEmpresaId),
    verifiedModelsCount: verifiedModels.length,
    activeModels: {
      simple: 'gemini-3.5-flash-lite',
      operational: 'gemini-3-flash-preview',
      complex: 'gemini-4-hydrogen',
    },
    pricingPer1MTokensUsd: {
      'gemini-3.5-flash-lite': MODEL_PRICING['gemini-3.5-flash-lite'],
      'gemini-3-flash-preview': MODEL_PRICING['gemini-3-flash-preview'],
      'gemini-4-hydrogen': MODEL_PRICING['gemini-4-hydrogen'],
    },
  });
});

app.post('/api/ai-ecosystem', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  let telemetryEmpresaId = '';
  try {
    if (!aiClient) {
      return res.status(503).json({
        error: 'El ecosistema de IA requiere configurar GEMINI_API_KEY en el servidor.',
      });
    }

    const auth = await verifyEcosystemUser(req);
    if (!auth.ok) {
      return res.status(auth.status || 401).json({error: auth.error});
    }

    const ecoRlKey = `ai_eco:${auth.uid || req.ip || 'unknown'}`;
    if (!checkRateLimit(ecoRlKey, 60, 5 * 60 * 1000)) {
      return res.status(429).json({
        error: 'Límite temporal del Ecosistema IA alcanzado. Espera unos minutos e intenta nuevamente.',
      });
    }

    const body = req.body || {};
    const requestedAgent = String(body.agentId || 'director').trim() as EcosystemAgentId;
    const agentId: EcosystemAgentId = VALID_ECOSYSTEM_AGENTS.has(requestedAgent)
      ? requestedAgent
      : 'director';
    const message = sanitizeText(body.message, 1500);
    if (!message) {
      return res.status(400).json({error: 'Debes escribir una instrucción o pregunta válida.'});
    }

    const rawSnapshot =
      body.snapshot && typeof body.snapshot === 'object'
        ? (body.snapshot as Record<string, unknown>)
        : null;
    const targetEmpresaId = sanitizeText(
      (rawSnapshot && rawSnapshot.empresaId) || body.empresaId || '',
      32
    );
    if (
      auth.uid !== 'local-operator' &&
      auth.rol !== 'superadmin' &&
      (!auth.empresaId || (targetEmpresaId && auth.empresaId !== targetEmpresaId))
    ) {
      return res.status(403).json({
        error: 'No autorizado para consultar el ecosistema IA de otra empresa.',
      });
    }

    const effectiveEmpresaId =
      auth.uid !== 'local-operator' && auth.rol !== 'superadmin'
        ? auth.empresaId || ''
        : targetEmpresaId || auth.empresaId || '';
    telemetryEmpresaId = effectiveEmpresaId;

    if (auth.uid !== 'local-operator' && auth.rol !== 'superadmin' && effectiveEmpresaId) {
      const subCheck = await checkEmpresaSubscriptionServer(effectiveEmpresaId);
      if (!subCheck.ok) {
        return res.status(subCheck.status).json({error: subCheck.error});
      }
    }

    // Rehydrate omitted snapshot from tenant-isolated store or return 409 for transparent retry
    const incomingHash = sanitizeText(body.snapshotHash || '', 32);
    let snapshot: Record<string, unknown> = rawSnapshot || {};
    if (body.snapshotOmitted === true && !rawSnapshot) {
      const cachedSnap =
        effectiveEmpresaId && incomingHash
          ? loadTenantSnapshot(effectiveEmpresaId, incomingHash)
          : null;
      if (!cachedSnap) {
        return res.status(409).json({
          error: 'Snapshot expirado en memoria; reenviando datos actualizados.',
          code: 'SNAPSHOT_REQUIRED',
          needsSnapshot: true,
        });
      }
      snapshot = cachedSnap;
    }

    const scopedSnapshot: Record<string, unknown> = {
      ...snapshot,
      ...(effectiveEmpresaId ? {empresaId: effectiveEmpresaId} : {}),
    };
    const snapshotHash = incomingHash || hashPayload(scopedSnapshot);
    if (effectiveEmpresaId && rawSnapshot) {
      storeTenantSnapshot(effectiveEmpresaId, snapshotHash, scopedSnapshot);
    }

    const policy =
      body.policy && typeof body.policy === 'object'
        ? (body.policy as {enabled?: unknown; maxPermissionLevel?: unknown})
        : {};
    const govCheck = await checkAiGovernanceServer(
      auth.uid !== 'local-operator' ? effectiveEmpresaId : '',
      agentId,
      policy
    );
    if (!govCheck.ok) {
      return res.status(govCheck.status).json({error: govCheck.error});
    }

    const roleCap = auth.rol === 'superadmin' || auth.rol === 'admin' ? 3 : 2;
    const effectiveLevel = Math.min(govCheck.policyLevel, roleCap);

    const history = compressConversationHistory(body.history, 3, 550);
    const canUseCache =
      Boolean(effectiveEmpresaId) &&
      history.length <= 2 &&
      body.forceRefresh !== true &&
      Boolean(snapshotHash);
    const cacheKey = `${effectiveEmpresaId}:eco:${agentId}:N${effectiveLevel}:${snapshotHash}:${normalizeQueryKey(message)}:${hashPayload(history)}`;

    if (canUseCache) {
      const cached = getCachedAiResponse(cacheKey);
      if (cached) {
        const latencyMs = Date.now() - startedAt;
        const zeroUsage = {
          model: 'cache',
          promptTokens: 0,
          outputTokens: 0,
          candidatesTokens: 0,
          thinkingTokens: 0,
          cachedTokens: 0,
          totalTokens: 0,
          estimatedCostUsd: 0,
          billingTier: process.env.GEMINI_BILLING_TIER === 'free' ? 'free_tier' : 'standard_paid',
        };
        recordTelemetrySuccess({
          empresaId: effectiveEmpresaId,
          agentId,
          usage: zeroUsage,
          latencyMs,
          cacheHit: true,
          tokensSavedEstimate: cached.tokensSavedEstimate,
        });
        return res.json({
          ...cached.payload,
          actor: {
            uid: auth.uid || 'local',
            email: auth.email || 'operador',
            rol: auth.rol || 'superadmin',
          },
          usage: {promptTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0},
          model: 'cache',
          cached: true,
          latencyMs,
          savedTokensEstimate: cached.tokensSavedEstimate,
          logPersisted: false,
        });
      }
    }

    const idempotencyKey = sanitizeText(
      req.headers['x-idempotency-key'] || body.idempotencyKey || '',
      64
    );
    const dedupKey = `eco:${effectiveEmpresaId || 'local'}:${auth.uid || 'local'}:${agentId}:N${effectiveLevel}:${idempotencyKey || hashPayload({message, history, snapshotHash})}`;

    const {result: computed, coalesced} = await runWithInflightAndConcurrency({
      dedupKey,
      empresaId: effectiveEmpresaId || 'local',
      actorKey: auth.uid || req.ip || 'local',
      fn: async () => {
        let parsed: Record<string, unknown> = {};
        let usage: ReturnType<typeof extractUsageBreakdown>;
        let orchestration: {
          mode: 'direct' | 'routed' | 'multi_agent';
          specialistsInvoked: EcosystemAgentId[];
          contradictionsDetected: string[];
          subCallsCount: number;
        } | undefined;
        let fallbackUsed = false;

        if (agentId === 'director') {
          const orch = await runDirectorOrchestration({
            aiClient,
            message,
            history,
            effectiveLevel,
            snapshot: scopedSnapshot,
          });
          parsed = orch.parsed;
          usage = orch.usage;
          orchestration = orch.orchestration;
          fallbackUsed = orch.fallbackUsed;
        } else {
          const systemInstruction = buildScopedEcosystemInstruction(
            agentId,
            effectiveLevel,
            scopedSnapshot,
            message
          );
          const route = classifyEcosystemComplexity(agentId, message, effectiveLevel, history);
          const contents = [
            ...history.map((turn) => ({
              role: turn.role,
              parts: [{text: turn.text}],
            })),
            {
              role: 'user',
              parts: [{text: message}],
            },
          ];
          const exec = await generateContentSmart({
            aiClient,
            route,
            contents,
            systemInstruction,
            responseSchema: ECOSYSTEM_RESPONSE_SCHEMA,
            contextScope: 'ecosystem',
          });
          const rawJson = (exec.response.text ?? '{}').trim();
          try {
            parsed = JSON.parse(rawJson);
          } catch {
            parsed = {reply: rawJson};
          }
          usage = extractUsageBreakdown(exec.modelUsed, exec.response);
          fallbackUsed = exec.fallbackUsed;
        }

        const reply =
          sanitizeText(parsed.reply, 2500) ||
          'Consulta procesada. Revisa los datos consolidados en el panel.';
        const delegatedAgents = Array.isArray(parsed.delegatedAgents)
          ? parsed.delegatedAgents
              .map((a) => sanitizeText(a, 24) as EcosystemAgentId)
              .filter((a) => VALID_ECOSYSTEM_AGENTS.has(a) && a !== 'director')
              .slice(0, 6)
          : [];
        const copyDraft = sanitizeText(parsed.copyDraft, 1800);
        const suggestedFollowUps = Array.isArray(parsed.suggestedFollowUps)
          ? parsed.suggestedFollowUps
              .map((q) => sanitizeText(q, 100))
              .filter(Boolean)
              .slice(0, 3)
          : [];

        const seenActionKeys = new Set<string>();
        const proposedActions =
          effectiveLevel >= 2 && Array.isArray(parsed.proposedActions)
            ? parsed.proposedActions
                .filter((item): item is Record<string, unknown> =>
                  Boolean(item && typeof item === 'object')
                )
                .map((item) => {
                  const actionType = sanitizeText(item.actionType, 40);
                  if (!VALID_PENDING_ACTION_TYPES.has(actionType)) return null;
                  const targetId = sanitizeText(item.targetId, 64);
                  const dedupActionKey = `${actionType}:${targetId || sanitizeText(item.targetLabel, 50)}`;
                  if (seenActionKeys.has(dedupActionKey)) return null;
                  seenActionKeys.add(dedupActionKey);
                  const isLvl3 =
                    actionType === 'update_product_price' ||
                    actionType === 'adjust_product_stock' ||
                    actionType === 'confirm_sale_payment' ||
                    actionType === 'cancel_sale' ||
                    actionType === 'mark_sale_returned';
                  return {
                    actionType,
                    permissionLevel: (isLvl3 ? 3 : 2) as 2 | 3,
                    title: sanitizeText(item.title, 110),
                    rationale: sanitizeText(item.rationale, 240),
                    targetId,
                    targetLabel: sanitizeText(item.targetLabel, 90),
                    payload: {
                      numericValue: sanitizeNumber(item.numericValue),
                      textNote: sanitizeText(item.textNote, 240),
                    },
                  };
                })
                .filter((x): x is NonNullable<typeof x> => Boolean(x && x.title))
                .slice(0, 4)
            : [];

        let logPersisted = false;
        if (auth.uid !== 'local-operator' && effectiveEmpresaId) {
          const logSummary = `[${usage.model}] "${message.slice(0, 65)}" → ${
            delegatedAgents.length > 0
              ? `Delegado a: ${delegatedAgents.join(', ')}`
              : 'Respuesta directa'
          }${proposedActions.length > 0 ? ` · ${proposedActions.length} propuesta(s) en espera` : ''}`;
          logPersisted = await persistAiAgentLogServer({
            empresaId: effectiveEmpresaId,
            agentId,
            permissionLevel: proposedActions.length > 0 ? 2 : 1,
            actorUid: auth.uid || 'local',
            actorEmail: auth.email || 'equipo@yabi',
            actorRole: auth.rol || 'vendedor',
            action: 'ai_query',
            summary: logSummary,
            status: proposedActions.length > 0 ? 'pending_approval' : 'ok',
            promptTokens: usage.promptTokens,
            outputTokens: usage.outputTokens,
            totalTokens: usage.totalTokens,
            estimatedCostUsd: usage.estimatedCostUsd,
          });
        }

        const basePayload = {
          agentId,
          reply,
          delegatedAgents,
          copyDraft,
          suggestedFollowUps,
          proposedActions,
          orchestration,
        };

        // Do not cache mutable proposals or errors, cache deterministic Level 1/read answers
        if (canUseCache && proposedActions.length === 0) {
          setCachedAiResponse(cacheKey, basePayload, 120_000, usage.totalTokens);
        }

        return {basePayload, usage, fallbackUsed, logPersisted};
      },
    });

    const latencyMs = Date.now() - startedAt;
    const comp = computed as {
      basePayload: Record<string, unknown>;
      usage: ReturnType<typeof extractUsageBreakdown>;
      fallbackUsed: boolean;
      logPersisted: boolean;
    };

    recordTelemetrySuccess({
      empresaId: effectiveEmpresaId,
      agentId,
      usage: comp.usage,
      latencyMs,
      cacheHit: false,
      coalesced,
      fallbackUsed: comp.fallbackUsed,
    });

    return res.json({
      ...comp.basePayload,
      actor: {
        uid: auth.uid || 'local',
        email: auth.email || 'operador',
        rol: auth.rol || 'superadmin',
      },
      usage: {
        promptTokens: comp.usage.promptTokens,
        outputTokens: comp.usage.outputTokens,
        totalTokens: comp.usage.totalTokens,
        estimatedCostUsd: comp.usage.estimatedCostUsd,
      },
      model: comp.usage.model,
      thinkingTokens: comp.usage.thinkingTokens,
      cached: false,
      coalesced,
      fallbackUsed: comp.fallbackUsed,
      latencyMs,
      logPersisted: comp.logPersisted,
    });
  } catch (err: unknown) {
    const customStatus =
      err && typeof err === 'object' && 'statusCode' in err
        ? Number((err as {statusCode?: number}).statusCode)
        : 0;
    if (customStatus === 429) {
      recordTelemetryError(telemetryEmpresaId, 'CONCURRENCY_LIMIT');
      return res.status(429).json({
        error: err instanceof Error ? err.message : 'Demasiadas consultas simultáneas.',
      });
    }
    const info = classifyGeminiError(err, 'ecosystem');
    recordTelemetryError(telemetryEmpresaId, info.code);
    console.error('[AI Ecosystem]', info.httpStatus, info.code, sanitizeText(info.rawMessage, 260));
    return res.status(info.httpStatus).json({error: info.userMessage, code: info.code});
  }
});

app.post('/api/ai-ecosystem/cron', async (req: Request, res: Response) => {
  const configuredSecret = (process.env.CRON_SECRET || '').trim();
  if (!configuredSecret) {
    return res.status(503).json({
      error: 'CRON_SECRET no configurado en el servidor para ejecuciones programadas.',
    });
  }
  const provided = String(req.headers['x-cron-secret'] || '').trim();
  const bufA = Buffer.from(configuredSecret);
  const bufB = Buffer.from(provided);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return res.status(401).json({error: 'Secreto de cron inválido.'});
  }

  const sbEnv = getSupabaseRestEnv();
  const runWindow = new Date().toISOString().slice(0, 10);
  if (!sbEnv || !sbEnv.serviceKey) {
    return res.json({
      ok: true,
      ranAt: new Date().toISOString(),
      companiesChecked: 0,
      runsCreated: 0,
      skippedDuplicates: 0,
      message: 'Cron autenticado (sin SUPABASE_SERVICE_ROLE_KEY para barrido en la nube).',
    });
  }

  try {
    const srvHeaders = {
      'Content-Type': 'application/json',
      apikey: sbEnv.serviceKey,
      Authorization: `Bearer ${sbEnv.serviceKey}`,
    };
    const empResp = await fetch(
      `${sbEnv.cleanUrl}/rest/v1/empresas?select=id,nombre,activa,suscripcion_estado,prueba_fin,pagado_hasta,created_at`,
      {headers: srvHeaders}
    );
    if (!empResp.ok) {
      return res.status(503).json({error: 'No se pudieron consultar las empresas activas.'});
    }
    const empresas = ((await empResp.json()) as Array<Record<string, unknown>>).filter((e) =>
      isEmpresaSubscriptionActiveRow(e)
    );
    let runsCreated = 0;
    let skippedDuplicates = 0;

    for (const emp of empresas) {
      const empresaId = sanitizeText(emp.id || '', 32);
      if (!empresaId) continue;

      const existingResp = await fetch(
        `${sbEnv.cleanUrl}/rest/v1/ai_automation_runs?empresa_id=eq.${encodeURIComponent(
          empresaId
        )}&run_window=eq.${encodeURIComponent(runWindow)}&status=eq.ok&select=task_key`,
        {headers: srvHeaders}
      );
      const existingRows = existingResp.ok
        ? ((await existingResp.json()) as Array<{task_key?: string}>)
        : [];
      const doneSet = new Set(existingRows.map((r) => String(r.task_key || '')));

      if (doneSet.has('stock_alerts')) {
        skippedDuplicates += 1;
      } else {
        const prodResp = await fetch(
          `${sbEnv.cleanUrl}/rest/v1/productos?empresa_id=eq.${encodeURIComponent(
            empresaId
          )}&estado=eq.Activo&select=id,stock,min_stock`,
          {headers: srvHeaders}
        );
        if (prodResp.ok) {
          const prods = (await prodResp.json()) as Array<{stock?: number; min_stock?: number}>;
          const outCount = prods.filter((p) => Number(p.stock || 0) <= 0).length;
          const lowCount = prods.filter(
            (p) => Number(p.stock || 0) > 0 && Number(p.stock || 0) <= Number(p.min_stock || 0)
          ).length;
          const alertsGenerated = outCount + lowCount;
          const summary =
            alertsGenerated > 0
              ? `Cron inventario: ${outCount} agotados y ${lowCount} en stock mínimo.`
              : 'Cron inventario: sin agotados ni stock mínimo.';
          const runId = `autorun_cron_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
          const ins = await fetch(`${sbEnv.cleanUrl}/rest/v1/ai_automation_runs`, {
            method: 'POST',
            headers: {...srvHeaders, Prefer: 'return=minimal'},
            body: JSON.stringify({
              id: runId,
              empresa_id: empresaId,
              task_key: 'stock_alerts',
              run_window: runWindow,
              status: 'ok',
              alerts_generated: alertsGenerated,
              summary,
              executed_by: 'cron@server',
            }),
          });
          if (ins.ok) runsCreated += 1;
        }
      }

      if (doneSet.has('pending_orders_check')) {
        skippedDuplicates += 1;
      } else {
        const salesResp = await fetch(
          `${sbEnv.cleanUrl}/rest/v1/ventas?empresa_id=eq.${encodeURIComponent(
            empresaId
          )}&estado=eq.Pendiente&select=id,fecha`,
          {headers: srvHeaders}
        );
        if (salesResp.ok) {
          const pending = (await salesResp.json()) as Array<{fecha?: string}>;
          const delayed = pending.filter((s) => {
            const ts = Date.parse(`${String(s.fecha || '').slice(0, 10)}T00:00:00Z`);
            return Number.isFinite(ts) && Date.now() - ts >= 24 * 60 * 60 * 1000;
          }).length;
          const summary = `Cron pedidos: ${pending.length} pendiente(s) (${delayed} superan 24h).`;
          const runId = `autorun_cron_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
          const ins = await fetch(`${sbEnv.cleanUrl}/rest/v1/ai_automation_runs`, {
            method: 'POST',
            headers: {...srvHeaders, Prefer: 'return=minimal'},
            body: JSON.stringify({
              id: runId,
              empresa_id: empresaId,
              task_key: 'pending_orders_check',
              run_window: runWindow,
              status: 'ok',
              alerts_generated: pending.length,
              summary,
              executed_by: 'cron@server',
            }),
          });
          if (ins.ok) runsCreated += 1;
        }
      }
    }

    return res.json({
      ok: true,
      ranAt: new Date().toISOString(),
      companiesChecked: empresas.length,
      runsCreated,
      skippedDuplicates,
      message: `Verificación programada completada (${empresas.length} empresas, ${runsCreated} ejecuciones nuevas).`,
    });
  } catch {
    return res.status(500).json({error: 'Error ejecutando la verificación programada.'});
  }
});

function escapeHtmlServer(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

app.post('/api/emails/send', async (req: Request, res: Response) => {
  const auth = await verifyEcosystemUser(req);
  if (!auth.ok) {
    return res.status(auth.status || 401).json({error: auth.error});
  }
  if (
    auth.uid !== 'local-operator' &&
    !['superadmin', 'admin', 'vendedor'].includes(auth.rol || '')
  ) {
    return res.status(403).json({error: 'Rol sin permiso para enviar notificaciones por correo.'});
  }
  if (auth.uid !== 'local-operator' && auth.rol !== 'superadmin' && auth.empresaId) {
    const subCheck = await checkEmpresaSubscriptionServer(auth.empresaId);
    if (!subCheck.ok) {
      return res.status(subCheck.status).json({error: subCheck.error});
    }
  }

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(`email:${auth.uid || clientIp}`, 30, 5 * 60 * 1000)) {
    return res.status(429).json({error: 'Demasiados correos en poco tiempo. Espera unos minutos.'});
  }

  const body = (req.body || {}) as {
    to?: unknown;
    subject?: unknown;
    textBody?: unknown;
    tipo?: unknown;
  };
  const to = sanitizeText(body.to, 180).toLowerCase();
  const subject = sanitizeText(body.subject, 160);
  const rawTextBody =
    typeof body.textBody === 'string'
      ? body.textBody.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, 4000)
      : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject || !rawTextBody) {
    return res.status(400).json({error: 'Destinatario, asunto y contenido de texto requeridos.'});
  }

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (!resendKey) {
    return res.json({
      ok: true,
      sent: false,
      queued: false,
      mode: 'log_only',
      message: 'RESEND_API_KEY no configurada; correo registrado solo en bitácora.',
    });
  }

  const safeHtml = [
    `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;color:#0f172a;">`,
    `<h2 style="margin:0 0 12px;font-size:18px;">${escapeHtmlServer(subject)}</h2>`,
    `<pre style="white-space:pre-wrap;font-family:inherit;font-size:14px;line-height:1.55;margin:0;color:#334155;">${escapeHtmlServer(rawTextBody)}</pre>`,
    `<p style="margin-top:20px;font-size:12px;color:#64748b;">Notificación automática generada por YA&apos;BI Store.</p>`,
    `</div>`,
  ].join('');

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: (process.env.EMAIL_FROM || '').trim() || "YA'BI Store <notificaciones@yabistore.co>",
        to: [to],
        subject,
        text: rawTextBody,
        html: safeHtml,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = (await resp.json().catch(() => ({}))) as {id?: string; message?: string};
    if (!resp.ok) {
      return res.status(502).json({
        sent: false,
        error: data?.message || 'No se pudo entregar el correo mediante Resend.',
      });
    }
    return res.json({ok: true, sent: true, id: data?.id || null});
  } catch {
    return res.status(502).json({sent: false, error: 'Error conectando con el proveedor de correo.'});
  }
});

app.post('/api/wompi/signature', async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(`wompi_sig:${clientIp}`, 30, 5 * 60 * 1000)) {
    return res.status(429).json({error: 'Demasiadas solicitudes de pago. Intenta en unos minutos.'});
  }
  const sbEnv = getSupabaseRestEnv();
  if (!sbEnv || !sbEnv.serviceKey) {
    return res.status(503).json({
      error: 'SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY requeridos para validar pagos Wompi.',
    });
  }

  const {reference, amountInCents, currency = 'COP', sandbox = false} = (req.body || {}) as {
    reference?: unknown;
    amountInCents?: unknown;
    currency?: unknown;
    sandbox?: unknown;
  };
  const isSandbox = sandbox === true;
  if (isSandbox && process.env.WOMPI_ALLOW_SANDBOX !== 'true') {
    return res.status(403).json({error: 'El modo pruebas de Wompi está deshabilitado en este servidor'});
  }

  const integritySecret = isSandbox
    ? (process.env.WOMPI_TEST_INTEGRITY_SECRET || '').trim()
    : (process.env.WOMPI_INTEGRITY_SECRET || '').trim();
  if (!integritySecret) {
    return res.status(503).json({
      error: isSandbox
        ? 'WOMPI_TEST_INTEGRITY_SECRET no configurado'
        : 'WOMPI_INTEGRITY_SECRET no configurado',
    });
  }

  if (
    typeof reference !== 'string' ||
    !/^[A-Za-z0-9_-]{2,80}$/.test(reference.trim()) ||
    !Number.isInteger(amountInCents) ||
    Number(amountInCents) <= 0 ||
    currency !== 'COP'
  ) {
    return res.status(400).json({error: 'Referencia y monto en centavos válidos requeridos'});
  }

  const cleanRef = reference.trim();
  const srvHeaders = {
    apikey: sbEnv.serviceKey,
    Authorization: `Bearer ${sbEnv.serviceKey}`,
  };
  const saleResp = await fetch(
    `${sbEnv.cleanUrl}/rest/v1/ventas?id=eq.${encodeURIComponent(cleanRef)}&select=id,empresa_id,total,estado&limit=1`,
    {headers: srvHeaders}
  );
  const saleRows = saleResp.ok
    ? ((await saleResp.json()) as Array<{id?: string; empresa_id?: string; total?: number; estado?: string}>)
    : [];
  const saleRow = saleRows[0];
  if (!saleRow || !saleRow.empresa_id) {
    return res.status(404).json({error: 'Pedido no encontrado para generar firma'});
  }
  if (saleRow.estado !== 'Pendiente') {
    return res.status(409).json({error: `Este pedido tiene estado "${saleRow.estado}" y no admite pago nuevo`});
  }

  const empResp = await fetch(
    `${sbEnv.cleanUrl}/rest/v1/empresas?id=eq.${encodeURIComponent(saleRow.empresa_id)}&select=id,activa,wompi_public_key,suscripcion_estado,prueba_fin,pagado_hasta,created_at&limit=1`,
    {headers: srvHeaders}
  );
  const empRows = empResp.ok ? ((await empResp.json()) as Array<Record<string, unknown>>) : [];
  const empRow = empRows[0] || null;
  if (!empRow || !isEmpresaSubscriptionActiveRow(empRow)) {
    return res.status(403).json({error: 'La tienda no está activa para recibir pagos en línea'});
  }

  const storePubKey = String(empRow.wompi_public_key || '').trim();
  if (isSandbox && !storePubKey.startsWith('pub_test_')) {
    return res.status(403).json({error: 'Esta tienda no tiene habilitada una llave de pruebas Wompi'});
  }
  if (!isSandbox && !storePubKey.startsWith('pub_prod_')) {
    return res.status(400).json({error: 'Esta tienda no tiene configurada una llave Wompi de producción'});
  }

  const expectedCents = Math.round(Number(saleRow.total) * 100);
  if (expectedCents <= 0 || expectedCents !== Number(amountInCents)) {
    return res.status(400).json({error: 'El monto no coincide con el pedido registrado'});
  }

  const raw = `${cleanRef}${expectedCents}COP${integritySecret}`;
  const signature = crypto.createHash('sha256').update(raw).digest('hex');
  return res.json({signature, amountInCents: expectedCents});
});

app.get('/api/wompi/transactions/:id', async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(`wompi_tx:${clientIp}`, 30, 5 * 60 * 1000)) {
    return res.status(429).json({error: 'Demasiadas consultas de transacción. Espera unos minutos.'});
  }
  const sbEnv = getSupabaseRestEnv();
  if (!sbEnv || !sbEnv.serviceKey) {
    return res.status(503).json({error: 'Supabase no configurado para verificar pagos Wompi'});
  }

  const txId = String(req.params.id || '').trim();
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(txId)) {
    return res.status(400).json({error: 'ID de transacción inválido'});
  }
  const useSandbox = req.query.sandbox === '1';
  if (useSandbox && process.env.WOMPI_ALLOW_SANDBOX !== 'true') {
    return res.status(403).json({error: 'Verificación de transacciones sandbox deshabilitada'});
  }

  const baseApi = useSandbox ? 'https://sandbox.wompi.co/v1' : 'https://production.wompi.co/v1';
  const privKey = useSandbox
    ? (process.env.WOMPI_TEST_PRIVATE_KEY || '').trim()
    : (process.env.WOMPI_PRIVATE_KEY || '').trim();
  if (!privKey) {
    return res.status(503).json({
      error: useSandbox
        ? 'WOMPI_TEST_PRIVATE_KEY no configurado en el servidor'
        : 'WOMPI_PRIVATE_KEY no configurado en el servidor',
    });
  }

  try {
    const wompiRes = await fetch(`${baseApi}/transactions/${encodeURIComponent(txId)}`, {
      headers: {Authorization: `Bearer ${privKey}`},
      signal: AbortSignal.timeout(10000),
    });
    const body = (await wompiRes.json().catch(() => ({}))) as {data?: Record<string, unknown>};
    const tx = body?.data;
    if (!wompiRes.ok || !tx) {
      return res.status(502).json({error: 'No se pudo consultar la transacción en Wompi'});
    }

    const txEnv = typeof tx.environment === 'string' ? tx.environment.trim().toLowerCase() : '';
    if (txEnv && ((useSandbox && txEnv !== 'test') || (!useSandbox && txEnv === 'test'))) {
      return res.status(403).json({error: 'Entorno de transacción Wompi incompatible'});
    }

    const txRef = typeof tx.reference === 'string' ? tx.reference.trim() : '';
    const txStatus = typeof tx.status === 'string' ? tx.status : 'PENDING';
    const txCents = Number(tx.amount_in_cents || 0);
    const txCurrency = typeof tx.currency === 'string' ? tx.currency.toUpperCase() : 'COP';

    if (txStatus === 'APPROVED' && txCurrency === 'COP' && txRef) {
      const srvHeaders = {
        'Content-Type': 'application/json',
        apikey: sbEnv.serviceKey,
        Authorization: `Bearer ${sbEnv.serviceKey}`,
      };
      const saleResp = await fetch(
        `${sbEnv.cleanUrl}/rest/v1/ventas?id=eq.${encodeURIComponent(txRef)}&select=id,empresa_id,total,estado&limit=1`,
        {headers: srvHeaders}
      );
      const saleRows = saleResp.ok
        ? ((await saleResp.json()) as Array<{id?: string; empresa_id?: string; total?: number; estado?: string}>)
        : [];
      const saleRow = saleRows[0];
      if (saleRow && saleRow.empresa_id && saleRow.estado === 'Pendiente' && txCents >= Math.round(Number(saleRow.total) * 100)) {
        const empResp = await fetch(
          `${sbEnv.cleanUrl}/rest/v1/empresas?id=eq.${encodeURIComponent(saleRow.empresa_id)}&select=id,wompi_public_key,activa,suscripcion_estado,prueba_fin,pagado_hasta,created_at&limit=1`,
          {headers: srvHeaders}
        );
        const empRows = empResp.ok ? ((await empResp.json()) as Array<Record<string, unknown>>) : [];
        const empRow = empRows[0] || null;
        const storePubKey = String(empRow?.wompi_public_key || '').trim();
        const keyMatchesEnv = useSandbox
          ? storePubKey.startsWith('pub_test_')
          : storePubKey.startsWith('pub_prod_');
        if (!empRow || !isEmpresaSubscriptionActiveRow(empRow) || !keyMatchesEnv) {
          return res.status(403).json({error: 'La llave Wompi de la tienda no coincide con el entorno de pago'});
        }
        await fetch(
          `${sbEnv.cleanUrl}/rest/v1/ventas?id=eq.${encodeURIComponent(txRef)}&estado=eq.Pendiente`,
          {
            method: 'PATCH',
            headers: {...srvHeaders, Prefer: 'return=minimal'},
            body: JSON.stringify({estado: 'Pagada'}),
          }
        );
      }
    }

    return res.json({
      id: tx.id,
      status: txStatus,
      reference: txRef,
      amountInCents: txCents,
      paymentMethodType: tx.payment_method_type || null,
    });
  } catch (err: unknown) {
    return res.status(500).json({error: err instanceof Error ? err.message : 'Error consultando Wompi'});
  }
});

app.post('/api/public/order-status', async (req: Request, res: Response) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkRateLimit(`order_track:${clientIp}`, 25, 5 * 60 * 1000)) {
    return res.status(429).json({
      error: 'Demasiadas consultas de seguimiento. Espera unos minutos e intenta de nuevo.',
    });
  }

  const sbEnv = getSupabaseRestEnv();
  if (!sbEnv || !sbEnv.serviceKey) {
    return res.status(503).json({
      error: 'Consulta en línea temporalmente no disponible.',
    });
  }

  const {empresaId, orden, saleId, phoneLast4} = (req.body || {}) as {
    empresaId?: unknown;
    orden?: unknown;
    saleId?: unknown;
    phoneLast4?: unknown;
  };

  const cleanEmp = sanitizeText(typeof empresaId === 'string' ? empresaId : '', 32);
  const cleanOrder = sanitizeText(typeof orden === 'string' ? orden : '', 48).toUpperCase();
  const cleanSaleId = sanitizeText(typeof saleId === 'string' ? saleId : '', 64);
  const cleanLast4 = (typeof phoneLast4 === 'string' ? phoneLast4 : '').replace(/\D/g, '').slice(-4);

  if (!/^[A-Za-z0-9_-]{2,32}$/.test(cleanEmp)) {
    return res.status(400).json({error: 'Tienda inválida.'});
  }
  if (!cleanOrder && !cleanSaleId) {
    return res.status(400).json({error: 'Ingresa el número de orden para consultar.'});
  }
  if (!cleanSaleId && cleanLast4.length !== 4) {
    return res.status(400).json({
      error: 'Ingresa los últimos 4 dígitos del celular registrado en el pedido.',
    });
  }

  try {
    const srvHeaders = {
      apikey: sbEnv.serviceKey,
      Authorization: `Bearer ${sbEnv.serviceKey}`,
    };

    const filterQuery = cleanSaleId
      ? `empresa_id=eq.${encodeURIComponent(cleanEmp)}&id=eq.${encodeURIComponent(cleanSaleId)}`
      : `empresa_id=eq.${encodeURIComponent(cleanEmp)}&orden=ilike.${encodeURIComponent(cleanOrder)}`;

    const saleResp = await fetch(
      `${sbEnv.cleanUrl}/rest/v1/ventas?${filterQuery}&select=id,orden,cliente_id,fecha,hora,estado,pago,total,envio,ciudad_destino,transportadora,guia,items,producto,qty,notas&limit=1`,
      {headers: srvHeaders}
    );

    if (!saleResp.ok) {
      return res.status(503).json({error: 'No se pudo consultar el pedido en este momento.'});
    }

    const rows = (await saleResp.json()) as Array<Record<string, unknown>>;
    const row = rows[0];
    if (!row) {
      return res.status(404).json({
        error: 'No encontramos un pedido con ese número en esta tienda.',
      });
    }

    if (cleanOrder && String(row.orden || '').trim().toUpperCase() !== cleanOrder) {
      return res.status(404).json({
        error: 'No encontramos un pedido con ese número en esta tienda.',
      });
    }

    // Verify ownership either via matching local browser saleId OR last 4 digits of customer phone
    let authorized = Boolean(cleanSaleId && String(row.id || '') === cleanSaleId);
    if (!authorized && cleanLast4.length === 4) {
      const notesRaw = String(row.notas || '');
      const phoneMatch = /(?:Cel|Tel|WhatsApp)\s*[:#-]?\s*([+\d\s()-]{7,20})/i.exec(notesRaw);
      const matchedPhoneDigits = (phoneMatch?.[1] || '').replace(/\D/g, '');
      if (matchedPhoneDigits.length >= 4 && matchedPhoneDigits.slice(-4) === cleanLast4) {
        authorized = true;
      } else if (row.cliente_id && String(row.cliente_id) !== 'C005') {
        const custResp = await fetch(
          `${sbEnv.cleanUrl}/rest/v1/clientes?empresa_id=eq.${encodeURIComponent(cleanEmp)}&id=eq.${encodeURIComponent(String(row.cliente_id))}&select=tel&limit=1`,
          {headers: srvHeaders}
        );
        if (custResp.ok) {
          const custRows = (await custResp.json()) as Array<{tel?: string}>;
          const telDigits = String(custRows[0]?.tel || '').replace(/\D/g, '');
          if (telDigits.length >= 4 && telDigits.slice(-4) === cleanLast4) {
            authorized = true;
          }
        }
      }
    }

    if (!authorized) {
      return res.status(403).json({
        error: 'Los últimos 4 dígitos del celular no coinciden con este pedido.',
      });
    }

    const rawItems = Array.isArray(row.items)
      ? (row.items as Array<{nombre?: string; qty?: number}>).map((it) => ({
          nombre: String(it.nombre || 'Producto'),
          qty: Number(it.qty || 1),
        }))
      : [
          {
            nombre: String(row.producto || 'Producto'),
            qty: Number(row.qty || 1),
          },
        ];

    const notesStr = String(row.notas || '');
    const entregaTipo = /recoger en tienda/i.test(notesStr) ? 'tienda' : 'domicilio';

    return res.json({
      id: String(row.id || ''),
      orden: String(row.orden || ''),
      fecha: String(row.fecha || ''),
      hora: row.hora ? String(row.hora) : '',
      estado: String(row.estado || 'Pendiente'),
      pago: String(row.pago || ''),
      total: Number(row.total || 0),
      envio: Number(row.envio || 0),
      ciudadDestino: row.ciudad_destino ? String(row.ciudad_destino) : '',
      transportadora: row.transportadora ? String(row.transportadora) : '',
      guia: row.guia ? String(row.guia) : '',
      entregaTipo,
      items: rawItems,
    });
  } catch {
    return res.status(500).json({error: 'Error consultando el seguimiento del pedido.'});
  }
});

app.post('/api/wompi/webhook', async (req: Request, res: Response) => {
  const sbEnv = getSupabaseRestEnv();
  if (!sbEnv || !sbEnv.serviceKey) {
    return res.status(503).json({error: 'Supabase no configurado para procesar webhook'});
  }

  const payload = (req.body || {}) as Record<string, unknown>;
  const isTestEvent = String(payload?.environment || '').trim().toLowerCase() === 'test';
  if (isTestEvent && process.env.WOMPI_ALLOW_SANDBOX !== 'true') {
    return res.status(403).json({error: 'Eventos sandbox de Wompi deshabilitados'});
  }

  const eventsSecret = isTestEvent
    ? (process.env.WOMPI_TEST_EVENTS_SECRET || '').trim()
    : (process.env.WOMPI_EVENTS_SECRET || '').trim();
  if (!eventsSecret) {
    return res.status(503).json({error: 'WOMPI_EVENTS_SECRET no configurado'});
  }

  const sigObj = payload?.signature && typeof payload.signature === 'object' ? (payload.signature as Record<string, unknown>) : {};
  const properties = sigObj.properties;
  const timestamp = payload?.timestamp;
  const incomingChecksum = String(
    req.headers['x-event-checksum'] || sigObj.checksum || ''
  )
    .trim()
    .toLowerCase();

  if (!Array.isArray(properties) || !timestamp || !/^[a-f0-9]{64}$/.test(incomingChecksum)) {
    return res.status(400).json({error: 'Firma de evento Wompi inválida'});
  }

  const dataObj = payload?.data && typeof payload.data === 'object' ? (payload.data as Record<string, unknown>) : {};
  const propValues = properties
    .map((propPath) => {
      const parts = String(propPath).split('.');
      let cur: unknown = dataObj;
      for (const p of parts) {
        if (cur && typeof cur === 'object' && p in (cur as Record<string, unknown>)) {
          cur = (cur as Record<string, unknown>)[p];
        } else {
          cur = '';
          break;
        }
      }
      return String(cur ?? '');
    })
    .join('');

  const expectedHex = crypto
    .createHash('sha256')
    .update(`${propValues}${timestamp}${eventsSecret}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const incomingBuf = Buffer.from(incomingChecksum, 'hex');
  if (expectedBuf.length !== incomingBuf.length || !crypto.timingSafeEqual(expectedBuf, incomingBuf)) {
    return res.status(401).json({error: 'Checksum de Wompi inválido'});
  }

  const tx = dataObj.transaction && typeof dataObj.transaction === 'object' ? (dataObj.transaction as Record<string, unknown>) : null;
  const txCurrency = typeof tx?.currency === 'string' ? tx.currency.toUpperCase() : 'COP';
  if (
    payload?.event === 'transaction.updated' &&
    tx &&
    tx.status === 'APPROVED' &&
    txCurrency === 'COP' &&
    typeof tx.reference === 'string'
  ) {
    const ref = tx.reference.trim();
    const srvHeaders = {
      'Content-Type': 'application/json',
      apikey: sbEnv.serviceKey,
      Authorization: `Bearer ${sbEnv.serviceKey}`,
    };
    const saleResp = await fetch(
      `${sbEnv.cleanUrl}/rest/v1/ventas?id=eq.${encodeURIComponent(ref)}&select=id,empresa_id,total,estado&limit=1`,
      {headers: srvHeaders}
    );
    const saleRows = saleResp.ok
      ? ((await saleResp.json()) as Array<{id?: string; empresa_id?: string; total?: number; estado?: string}>)
      : [];
    const saleRow = saleRows[0];
    if (
      saleRow &&
      saleRow.empresa_id &&
      saleRow.estado === 'Pendiente' &&
      Number(tx.amount_in_cents || 0) >= Math.round(Number(saleRow.total) * 100)
    ) {
      const empResp = await fetch(
        `${sbEnv.cleanUrl}/rest/v1/empresas?id=eq.${encodeURIComponent(saleRow.empresa_id)}&select=id,wompi_public_key,activa,suscripcion_estado,prueba_fin,pagado_hasta,created_at&limit=1`,
        {headers: srvHeaders}
      );
      const empRows = empResp.ok ? ((await empResp.json()) as Array<Record<string, unknown>>) : [];
      const empRow = empRows[0] || null;
      const storePubKey = String(empRow?.wompi_public_key || '').trim();
      const envOk = isTestEvent
        ? storePubKey.startsWith('pub_test_')
        : storePubKey.startsWith('pub_prod_');
      if (empRow && isEmpresaSubscriptionActiveRow(empRow) && envOk) {
        await fetch(
          `${sbEnv.cleanUrl}/rest/v1/ventas?id=eq.${encodeURIComponent(ref)}&estado=eq.Pendiente`,
          {
            method: 'PATCH',
            headers: {...srvHeaders, Prefer: 'return=minimal'},
            body: JSON.stringify({estado: 'Pagada'}),
          }
        );
      }
    }
  }

  return res.json({received: true});
});

app.get('/.well-known/ard.json', (_req: Request, res: Response, next) => {
  const ardPath = path.resolve(
    __dirname,
    isProd ? 'dist/.well-known/ard.json' : 'public/.well-known/ard.json'
  );
  if (fs.existsSync(ardPath)) {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(fs.readFileSync(ardPath, 'utf-8'));
    return;
  }
  next();
});

app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({error: 'Ruta de API no encontrada.'});
});

app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api')) {
    const errObj = err as {status?: number; statusCode?: number; code?: string; message?: string};
    const isCors = errObj?.code === 'CORS_ORIGIN_FORBIDDEN' || /CORS/i.test(errObj?.message || '');
    const rawStatus = Number(errObj?.statusCode || errObj?.status || 0);
    const status = isCors
      ? 403
      : Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 500
      ? rawStatus
      : 500;
    const msg = isCors
      ? 'Origen no permitido por CORS'
      : err instanceof Error
      ? err.message
      : 'Error interno del servidor API';
    res.status(status).json({
      error: msg,
      ...(isCors ? {code: 'CORS_ORIGIN_FORBIDDEN'} : {}),
    });
    return;
  }
  next(err);
});

async function startServer() {
  if (!isProd) {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/sw.js') ||
            normalized.endsWith('/registerSW.js') ||
            normalized.endsWith('/version.json') ||
            normalized.endsWith('/manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`YA'BI Store server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start YA’BI Store server:', err);
  process.exit(1);
});
