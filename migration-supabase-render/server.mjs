import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import {createClient} from '@supabase/supabase-js';
import {GoogleGenAI, Type} from '@google/genai';
import 'dotenv/config';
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
} from './aiOptimizer.mjs';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const port = Number(process.env.PORT) || 4000;

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
  next();
});

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPRESA_ID_REGEX = /^[A-Za-z0-9_-]{2,32}$/;

const RATE_BUCKETS = new Map();
function checkSlidingRateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  const cutoff = now - windowMs;
  if (RATE_BUCKETS.size > 5000) {
    for (const [k, stamps] of RATE_BUCKETS.entries()) {
      const fresh = stamps.filter((t) => t > cutoff);
      if (fresh.length === 0) RATE_BUCKETS.delete(k);
      else RATE_BUCKETS.set(k, fresh);
    }
  }
  const existing = RATE_BUCKETS.get(key) || [];
  const recent = existing.filter((t) => t > cutoff);
  if (recent.length >= maxRequests) {
    return false;
  }
  recent.push(now);
  RATE_BUCKETS.set(key, recent);
  return true;
}

function isEmpresaSubscriptionActiveRow(empRow) {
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

function normalizeOriginValue(raw) {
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
    // Fallback below for host-only strings without spaces
  }
  return clean.replace(/\/+$/, '');
}

const allowedOrigins = (
  process.env.ALLOWED_ORIGIN || 'http://localhost:3000,http://localhost:5173'
)
  .split(',')
  .map(normalizeOriginValue)
  .filter(Boolean);

const ALLOWED_CORS_METHODS = ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'];
const ALLOWED_CORS_HEADERS = ['Content-Type', 'Authorization', 'X-Idempotency-Key'];

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        callback(null, true);
        return;
      }
      const normalizedOrigin = normalizeOriginValue(origin);
      if (normalizedOrigin && allowedOrigins.includes(normalizedOrigin)) {
        callback(null, true);
        return;
      }
      const corsErr = new Error('Origen no permitido por CORS');
      corsErr.status = 403;
      corsErr.code = 'CORS_ORIGIN_FORBIDDEN';
      callback(corsErr);
    },
    methods: ALLOWED_CORS_METHODS,
    allowedHeaders: ALLOWED_CORS_HEADERS,
    optionsSuccessStatus: 204,
    maxAge: 86400,
  })
);
app.use(express.json({limit: '1mb'}));

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const hasValidSupabaseUrl = /^https?:\/\/.+/i.test(supabaseUrl);

let supabaseAdmin = null;
let supabaseInitError = null;

if (hasValidSupabaseUrl && serviceRoleKey) {
  try {
    supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: {autoRefreshToken: false, persistSession: false},
    });
  } catch (err) {
    supabaseInitError = err instanceof Error ? err.message : 'Error inicializando Supabase';
  }
}

let lastSharedRateFallbackLogMs = 0;

async function checkSharedRateLimit(bucketKey, maxRequests, windowSeconds) {
  const windowMs = windowSeconds * 1000;
  if (!supabaseAdmin) {
    return checkSlidingRateLimit(bucketKey, maxRequests, windowMs);
  }
  let timer = null;
  try {
    const rpcPromise = Promise.resolve(
      supabaseAdmin.rpc('check_rate_limit_yabi', {
        p_bucket_key: String(bucketKey || '').slice(0, 180),
        p_max_requests: maxRequests,
        p_window_seconds: windowSeconds,
      })
    ).catch((err) => ({data: null, error: {message: err instanceof Error ? err.message : 'rpc_error'}}));

    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(() => resolve({data: null, error: {message: 'rate_limit_timeout'}}), 1200);
    });
    const {data, error} = await Promise.race([rpcPromise, timeoutPromise]);
    if (!error && typeof data === 'boolean') {
      return data;
    }
    if (Date.now() - lastSharedRateFallbackLogMs > 60_000) {
      lastSharedRateFallbackLogMs = Date.now();
      console.warn(
        '[RateLimit] Fallback local en memoria por indisponibilidad/timeout de Supabase:',
        error?.message || 'respuesta inválida'
      );
    }
  } catch {
    // Fallback al bucket en memoria si el RPC falla o tarda
  } finally {
    if (timer) clearTimeout(timer);
  }
  return checkSlidingRateLimit(bucketKey, maxRequests, windowMs);
}

async function requireAdminUser(req, res, next) {
  if (!supabaseAdmin) {
    return res.status(503).json({
      error: supabaseInitError || 'Supabase no configurado en Render (revisa SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY)',
    });
  }
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({error: 'Token requerido'});
  }
  const {data: authData, error} = await supabaseAdmin.auth.getUser(token);
  if (error || !authData.user) {
    return res.status(401).json({error: 'Sesión inválida'});
  }
  const {data: profile} = await supabaseAdmin
    .from('usuarios')
    .select('rol, empresa_id')
    .eq('uid', authData.user.id)
    .single();
  if (!profile || !['admin', 'superadmin'].includes(profile.rol)) {
    return res.status(403).json({error: 'Se requiere rol de administrador'});
  }
  req.yabiUser = {uid: authData.user.id, ...profile};
  next();
}

function getRenderReadinessStatus() {
  return {
    ok: true,
    service: 'yabi-store-render-api',
    supabaseConfigured: Boolean(supabaseAdmin),
    aiConfigured: Boolean(aiClientRender),
    wompiConfigured: Boolean(
      (process.env.WOMPI_INTEGRITY_SECRET || '').trim() &&
        (process.env.WOMPI_EVENTS_SECRET || '').trim() &&
        (process.env.WOMPI_PRIVATE_KEY || '').trim()
    ),
    wompiSandboxEnabled: process.env.WOMPI_ALLOW_SANDBOX === 'true',
    emailConfigured: Boolean((process.env.RESEND_API_KEY || '').trim()),
    cronConfigured: Boolean((process.env.CRON_SECRET || '').trim()),
    corsConfigured: Boolean((process.env.ALLOWED_ORIGIN || '').trim()),
    allowedOriginsCount: allowedOrigins.length,
    ...(supabaseInitError ? {initError: supabaseInitError} : {}),
  };
}

app.get('/', (_req, res) => {
  res.json({
    ...getRenderReadinessStatus(),
    health: '/health',
  });
});

app.get('/health', (_req, res) => {
  res.json(getRenderReadinessStatus());
});

// Equivalente a Cloud Function createEmployeeAccount
app.post('/api/employees', requireAdminUser, async (req, res) => {
  try {
    const {email, password, nombre, rol, empresaId} = req.body || {};
    const validRoles = ['admin', 'vendedor', 'bodega'];
    if (
      typeof email !== 'string' ||
      !email.includes('@') ||
      typeof password !== 'string' ||
      typeof nombre !== 'string' ||
      !nombre.trim() ||
      !validRoles.includes(rol) ||
      password.length < 6
    ) {
      return res.status(400).json({error: 'Datos de empleado inválidos o incompletos'});
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = nombre.trim();
    const requestedEmpresa = typeof empresaId === 'string' ? empresaId.trim() : '';
    if (req.yabiUser.rol === 'superadmin' && requestedEmpresa && !EMPRESA_ID_REGEX.test(requestedEmpresa)) {
      return res.status(400).json({error: 'Identificador de empresa inválido'});
    }
    const targetEmpresa =
      req.yabiUser.rol === 'superadmin' && requestedEmpresa
        ? requestedEmpresa
        : req.yabiUser.empresa_id;
    if (!EMPRESA_ID_REGEX.test(String(targetEmpresa || ''))) {
      return res.status(400).json({error: 'Empresa destino inválida'});
    }

    if (req.yabiUser.rol !== 'superadmin') {
      const subCheck = await checkEmpresaSubscriptionRender(targetEmpresa);
      if (!subCheck.ok) {
        return res.status(subCheck.status).json({error: subCheck.error});
      }
    }

    const rateOk = await checkSharedRateLimit(
      `emp_write:${targetEmpresa}:${req.yabiUser.uid}`,
      20,
      300
    );
    if (!rateOk) {
      return res.status(429).json({
        error: 'Demasiados cambios de equipo en poco tiempo. Espera unos minutos e intenta de nuevo.',
      });
    }

    const {data: existingProfile} = await supabaseAdmin
      .from('usuarios')
      .select('uid')
      .ilike('email', cleanEmail)
      .maybeSingle();
    if (existingProfile) {
      return res.status(409).json({
        error: "Ese correo ya pertenece a un usuario activo en YA'BI Store.",
      });
    }

    let targetUid = null;
    const {data: created, error: createErr} = await supabaseAdmin.auth.admin.createUser({
      email: cleanEmail,
      password,
      email_confirm: true,
      user_metadata: {nombre: cleanName},
    });

    if (created?.user?.id) {
      targetUid = created.user.id;
    } else if (createErr && /already|exists|registered/i.test(createErr.message || '')) {
      // Solo superadmin puede re-vincular una cuenta huérfana preexistente en Auth para evitar toma de cuenta entre empresas
      if (req.yabiUser.rol !== 'superadmin') {
        return res.status(409).json({
          error:
            'Ese correo ya está registrado en el sistema de autenticación. Usa otro correo para crear este empleado.',
        });
      }
      let page = 1;
      while (!targetUid && page <= 10) {
        const {data: listData, error: listErr} = await supabaseAdmin.auth.admin.listUsers({
          page,
          perPage: 200,
        });
        if (listErr || !listData?.users?.length) break;
        const found = listData.users.find(
          (u) => (u.email || '').trim().toLowerCase() === cleanEmail
        );
        if (found) {
          targetUid = found.id;
          await supabaseAdmin.auth.admin.updateUserById(found.id, {
            password,
            email_confirm: true,
            user_metadata: {nombre: cleanName},
          });
          break;
        }
        if (listData.users.length < 200) break;
        page++;
      }
      if (!targetUid) {
        return res.status(409).json({error: createErr.message});
      }
    } else {
      return res.status(400).json({error: createErr?.message || 'Error creando cuenta'});
    }

    const {error: insertErr} = await supabaseAdmin.from('usuarios').upsert(
      {
        uid: targetUid,
        empresa_id: targetEmpresa,
        nombre: cleanName,
        email: cleanEmail,
        rol,
      },
      {onConflict: 'uid'}
    );
    if (insertErr) {
      if (created?.user?.id) {
        await supabaseAdmin.auth.admin.deleteUser(created.user.id);
      }
      return res.status(400).json({error: insertErr.message});
    }

    res.status(201).json({uid: targetUid});
  } catch (err) {
    res.status(500).json({error: err instanceof Error ? err.message : 'Error interno'});
  }
});

// Editar cuenta de empleado (nombre, correo, rol y contraseña opcional)
app.patch('/api/employees/:uid', requireAdminUser, async (req, res) => {
  try {
    const targetUid = String(req.params.uid || '').trim();
    if (!UUID_REGEX.test(targetUid)) {
      return res.status(400).json({error: 'UID de empleado inválido'});
    }
    const {nombre, email, rol, password} = req.body || {};
    if (typeof nombre !== 'string' || !nombre.trim() || typeof email !== 'string' || !email.includes('@')) {
      return res.status(400).json({error: 'Nombre y correo válido son requeridos'});
    }
    if (password !== undefined && password !== '' && (typeof password !== 'string' || password.length < 6)) {
      return res.status(400).json({error: 'La nueva contraseña debe tener al menos 6 caracteres'});
    }

    const {data: targetProfile} = await supabaseAdmin
      .from('usuarios')
      .select('uid, empresa_id, rol, email')
      .eq('uid', targetUid)
      .maybeSingle();
    if (!targetProfile) {
      return res.status(404).json({error: 'Empleado no encontrado'});
    }
    if (req.yabiUser.rol !== 'superadmin' && targetProfile.empresa_id !== req.yabiUser.empresa_id) {
      return res.status(403).json({error: 'No autorizado para editar este empleado'});
    }
    if (targetProfile.rol === 'superadmin' && targetUid !== req.yabiUser.uid) {
      return res.status(403).json({error: 'No puedes editar la cuenta del propietario principal'});
    }
    if (req.yabiUser.rol !== 'superadmin') {
      const subCheck = await checkEmpresaSubscriptionRender(targetProfile.empresa_id);
      if (!subCheck.ok) {
        return res.status(subCheck.status).json({error: subCheck.error});
      }
    }

    const rateOk = await checkSharedRateLimit(
      `emp_write:${targetProfile.empresa_id}:${req.yabiUser.uid}`,
      20,
      300
    );
    if (!rateOk) {
      return res.status(429).json({
        error: 'Demasiados cambios de equipo en poco tiempo. Espera unos minutos e intenta de nuevo.',
      });
    }

    const validRoles = ['admin', 'vendedor', 'bodega'];
    let nextRol = targetProfile.rol;
    if (targetProfile.rol !== 'superadmin' && targetUid !== req.yabiUser.uid && typeof rol === 'string') {
      if (!validRoles.includes(rol)) {
        return res.status(400).json({error: 'Rol inválido'});
      }
      nextRol = rol;
    }

    const cleanName = nombre.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanEmail !== String(targetProfile.email || '').trim().toLowerCase()) {
      const {data: clash} = await supabaseAdmin
        .from('usuarios')
        .select('uid')
        .ilike('email', cleanEmail)
        .neq('uid', targetUid)
        .maybeSingle();
      if (clash) {
        return res.status(409).json({error: "Ese correo ya pertenece a otro usuario en YA'BI Store."});
      }
    }

    const authPatch = {
      email: cleanEmail,
      email_confirm: true,
      user_metadata: {nombre: cleanName},
      ...(typeof password === 'string' && password.length >= 6 ? {password} : {}),
    };
    const {error: authErr} = await supabaseAdmin.auth.admin.updateUserById(targetUid, authPatch);
    if (authErr) {
      return res.status(400).json({error: authErr.message});
    }

    const {error: dbErr} = await supabaseAdmin
      .from('usuarios')
      .update({
        nombre: cleanName,
        email: cleanEmail,
        rol: nextRol,
      })
      .eq('uid', targetUid);
    if (dbErr) {
      return res.status(400).json({error: dbErr.message});
    }

    res.json({updated: true, uid: targetUid, rol: nextRol});
  } catch (err) {
    res.status(500).json({error: err instanceof Error ? err.message : 'Error interno'});
  }
});

// Equivalente a Cloud Function deleteUserAccount
app.delete('/api/employees/:uid', requireAdminUser, async (req, res) => {
  try {
    const targetUid = String(req.params.uid || '').trim();
    if (!UUID_REGEX.test(targetUid)) {
      return res.status(400).json({error: 'UID de empleado inválido'});
    }
    if (targetUid === req.yabiUser.uid) {
      return res.status(400).json({error: 'No puedes eliminar tu propia cuenta'});
    }

    const {data: targetProfile} = await supabaseAdmin
      .from('usuarios')
      .select('uid, empresa_id, rol')
      .eq('uid', targetUid)
      .maybeSingle();

    if (!targetProfile) {
      return res.status(404).json({error: 'Empleado no encontrado'});
    }
    if (targetProfile.rol === 'superadmin') {
      return res.status(403).json({error: 'No se puede eliminar la cuenta del propietario principal'});
    }
    if (req.yabiUser.rol !== 'superadmin' && targetProfile.empresa_id !== req.yabiUser.empresa_id) {
      return res.status(403).json({error: 'No autorizado para eliminar este empleado'});
    }
    if (req.yabiUser.rol !== 'superadmin') {
      const subCheck = await checkEmpresaSubscriptionRender(targetProfile.empresa_id);
      if (!subCheck.ok) {
        return res.status(subCheck.status).json({error: subCheck.error});
      }
    }

    const rateOk = await checkSharedRateLimit(
      `emp_write:${targetProfile.empresa_id}:${req.yabiUser.uid}`,
      20,
      300
    );
    if (!rateOk) {
      return res.status(429).json({
        error: 'Demasiados cambios de equipo en poco tiempo. Espera unos minutos e intenta de nuevo.',
      });
    }

    const {error} = await supabaseAdmin.auth.admin.deleteUser(targetUid);
    if (error) {
      return res.status(400).json({error: error.message});
    }
    res.json({deleted: true, uid: targetUid});
  } catch (err) {
    res.status(500).json({error: err instanceof Error ? err.message : 'Error interno'});
  }
});

function escapeHtmlRender(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Envío de correos transaccionales vía Resend API
app.post('/api/emails/send', async (req, res) => {
  const auth = await verifyTeamMember(req);
  if (!auth.ok) {
    return res.status(auth.status || 401).json({error: auth.error});
  }
  if (!auth.localOperator && !['superadmin', 'admin', 'vendedor'].includes(auth.rol || '')) {
    return res.status(403).json({error: 'Rol sin permiso para enviar notificaciones por correo.'});
  }
  if (!auth.localOperator && auth.rol !== 'superadmin') {
    const subCheck = await checkEmpresaSubscriptionRender(auth.empresaId);
    if (!subCheck.ok) {
      return res.status(subCheck.status).json({error: subCheck.error});
    }
  }

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const emailRateOk = await checkSharedRateLimit(`email:${auth.uid || clientIp}`, 30, 300);
  if (!emailRateOk) {
    return res.status(429).json({error: 'Demasiados correos en poco tiempo. Espera unos minutos.'});
  }

  const {to, subject, textBody, html} = req.body || {};
  const cleanTo = sanitizeAiStr(to, 180).toLowerCase();
  const cleanSubject = sanitizeAiStr(subject, 160);
  const cleanTextBody =
    typeof textBody === 'string'
      ? textBody.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '').trim().slice(0, 4000)
      : typeof html === 'string'
      ? html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 4000)
      : '';

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo) || !cleanSubject || !cleanTextBody) {
    return res.status(400).json({error: 'Destinatario, asunto y contenido de texto válidos requeridos.'});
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
    `<h2 style="margin:0 0 12px;font-size:18px;">${escapeHtmlRender(cleanSubject)}</h2>`,
    `<pre style="white-space:pre-wrap;font-family:inherit;font-size:14px;line-height:1.55;margin:0;color:#334155;">${escapeHtmlRender(cleanTextBody)}</pre>`,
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
        to: [cleanTo],
        subject: cleanSubject,
        text: cleanTextBody,
        html: safeHtml,
      }),
      signal: AbortSignal.timeout(10000),
    });
    const data = await resp.json().catch(() => ({}));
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

// Firma de integridad SHA-256 para checkout Wompi Colombia
app.post('/api/wompi/signature', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const wompiSigRateOk = await checkSharedRateLimit(`wompi_sig:${clientIp}`, 45, 300);
  if (!wompiSigRateOk) {
    return res.status(429).json({error: 'Demasiadas solicitudes de pago. Intenta en unos minutos.'});
  }
  if (!supabaseAdmin) {
    return res.status(503).json({error: 'Supabase no configurado en Render para validar pedidos Wompi'});
  }

  const {reference, amountInCents, currency = 'COP', sandbox = false} = req.body || {};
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
    amountInCents <= 0 ||
    currency !== 'COP'
  ) {
    return res.status(400).json({error: 'Referencia y monto en centavos válidos requeridos'});
  }

  const cleanRef = reference.trim();
  const {data: saleRow} = await supabaseAdmin
    .from('ventas')
    .select('id, empresa_id, total, estado')
    .eq('id', cleanRef)
    .maybeSingle();
  if (!saleRow) {
    return res.status(404).json({error: 'Pedido no encontrado para generar firma'});
  }
  if (saleRow.estado !== 'Pendiente') {
    return res.status(409).json({error: `Este pedido tiene estado "${saleRow.estado}" y no admite pago nuevo`});
  }

  const {data: empRow} = await supabaseAdmin
    .from('empresas')
    .select('id, activa, wompi_public_key, suscripcion_estado, prueba_fin, pagado_hasta, created_at')
    .eq('id', saleRow.empresa_id)
    .maybeSingle();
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
  if (expectedCents <= 0 || expectedCents !== amountInCents) {
    return res.status(400).json({error: 'El monto no coincide con el pedido registrado'});
  }

  const raw = `${cleanRef}${expectedCents}COP${integritySecret}`;
  const signature = crypto.createHash('sha256').update(raw).digest('hex');
  res.json({signature, amountInCents: expectedCents});
});

// Verificación de estado de transacción Wompi al volver del checkout
app.get('/api/wompi/transactions/:id', async (req, res) => {
  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  const wompiTxRateOk = await checkSharedRateLimit(`wompi_tx:${clientIp}`, 45, 300);
  if (!wompiTxRateOk) {
    return res.status(429).json({error: 'Demasiadas consultas de transacción. Espera unos minutos.'});
  }
  if (!supabaseAdmin) {
    return res.status(503).json({error: 'Supabase no configurado en Render para verificar pagos'});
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
        ? 'WOMPI_TEST_PRIVATE_KEY no configurado en Render'
        : 'WOMPI_PRIVATE_KEY no configurado en Render',
    });
  }

  try {
    const wompiRes = await fetch(`${baseApi}/transactions/${encodeURIComponent(txId)}`, {
      headers: {Authorization: `Bearer ${privKey}`},
      signal: AbortSignal.timeout(10000),
    });
    const body = await wompiRes.json().catch(() => ({}));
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
      const {data: saleRow} = await supabaseAdmin
        .from('ventas')
        .select('id, empresa_id, total, estado')
        .eq('id', txRef)
        .maybeSingle();
      if (saleRow && saleRow.estado === 'Pendiente' && txCents >= Math.round(Number(saleRow.total) * 100)) {
        const {data: empRow} = await supabaseAdmin
          .from('empresas')
          .select('id, wompi_public_key, activa, suscripcion_estado, prueba_fin, pagado_hasta, created_at')
          .eq('id', saleRow.empresa_id)
          .maybeSingle();
        const storePubKey = String(empRow?.wompi_public_key || '').trim();
        const keyMatchesEnv = useSandbox
          ? storePubKey.startsWith('pub_test_')
          : storePubKey.startsWith('pub_prod_');
        if (!empRow || !isEmpresaSubscriptionActiveRow(empRow) || !keyMatchesEnv) {
          return res.status(403).json({error: 'La llave Wompi de la tienda no coincide con el entorno de pago'});
        }
        await supabaseAdmin
          .from('ventas')
          .update({estado: 'Pagada'})
          .eq('id', txRef)
          .eq('estado', 'Pendiente');
      }
    }

    res.json({
      id: tx.id,
      status: txStatus,
      reference: txRef,
      amountInCents: txCents,
      paymentMethodType: tx.payment_method_type || null,
    });
  } catch (err) {
    res.status(500).json({error: err instanceof Error ? err.message : 'Error consultando Wompi'});
  }
});

// Webhook oficial de Wompi (Events secret) para aprobar pedidos automáticamente
app.post('/api/wompi/webhook', async (req, res) => {
  if (!supabaseAdmin) {
    return res.status(503).json({error: 'Supabase no configurado en Render para procesar webhook'});
  }
  const payload = req.body || {};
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

  const properties = payload?.signature?.properties;
  const timestamp = payload?.timestamp;
  const incomingChecksum = String(
    req.headers['x-event-checksum'] || payload?.signature?.checksum || ''
  )
    .trim()
    .toLowerCase();

  if (!Array.isArray(properties) || !timestamp || !/^[a-f0-9]{64}$/.test(incomingChecksum)) {
    return res.status(400).json({error: 'Firma de evento Wompi inválida'});
  }

  const propValues = properties
    .map((propPath) => {
      const parts = String(propPath).split('.');
      let cur = payload.data;
      for (const p of parts) {
        if (cur && typeof cur === 'object' && p in cur) {
          cur = cur[p];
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
  const isValid =
    expectedBuf.length === incomingBuf.length && crypto.timingSafeEqual(expectedBuf, incomingBuf);
  if (!isValid) {
    return res.status(401).json({error: 'Checksum de Wompi inválido'});
  }

  const tx = payload?.data?.transaction;
  const txCurrency = typeof tx?.currency === 'string' ? tx.currency.toUpperCase() : 'COP';
  if (
    payload?.event === 'transaction.updated' &&
    tx &&
    tx.status === 'APPROVED' &&
    txCurrency === 'COP' &&
    typeof tx.reference === 'string'
  ) {
    const ref = tx.reference.trim();
    const {data: saleRow} = await supabaseAdmin
      .from('ventas')
      .select('id, empresa_id, total, estado')
      .eq('id', ref)
      .maybeSingle();
    if (
      saleRow &&
      saleRow.estado === 'Pendiente' &&
      Number(tx.amount_in_cents || 0) >= Math.round(Number(saleRow.total) * 100)
    ) {
      const {data: empRow} = await supabaseAdmin
        .from('empresas')
        .select('id, wompi_public_key, activa, suscripcion_estado, prueba_fin, pagado_hasta, created_at')
        .eq('id', saleRow.empresa_id)
        .maybeSingle();
      const storePubKey = String(empRow?.wompi_public_key || '').trim();
      const envOk = isTestEvent
        ? storePubKey.startsWith('pub_test_')
        : storePubKey.startsWith('pub_prod_');
      if (empRow && isEmpresaSubscriptionActiveRow(empRow) && envOk) {
        await supabaseAdmin
          .from('ventas')
          .update({estado: 'Pagada'})
          .eq('id', ref)
          .eq('estado', 'Pendiente');
      }
    }
  }

  res.json({received: true});
});

// Agente IA (Asistente de Tienda Online y Copiloto Admin) con Gemini
const geminiApiKeyRender = (process.env.GEMINI_API_KEY || '').trim();
const aiClientRender = geminiApiKeyRender
  ? new GoogleGenAI({
      apiKey: geminiApiKeyRender,
      httpOptions: {
        headers: {'User-Agent': 'aistudio-build'},
      },
    })
  : null;

if (aiClientRender) {
  getVerifiedGeminiModels(aiClientRender).catch(() => {});
}

const sanitizeAiStr = sanitizeText;
const sanitizeAiNum = sanitizeNumber;

async function checkEmpresaSubscriptionRender(empresaId, timeoutMs = 4000) {
  if (!supabaseAdmin) {
    return {
      ok: false,
      status: 503,
      error:
        'Servicio de validación de suscripción temporalmente no disponible. Intenta de nuevo en unos instantes.',
    };
  }
  const cleanEmpresaId = String(empresaId || '').trim();
  if (!cleanEmpresaId) {
    return {
      ok: false,
      status: 403,
      error: 'No se pudo identificar la empresa asociada para validar la suscripción.',
    };
  }
  let timer = null;
  try {
    const queryPromise = Promise.resolve(
      supabaseAdmin
        .from('empresas')
        .select('id, activa, suscripcion_estado, prueba_fin, pagado_hasta, created_at')
        .eq('id', cleanEmpresaId)
        .maybeSingle()
    ).catch((err) => ({
      data: null,
      error: {message: err instanceof Error ? err.message : 'subscription_query_error'},
    }));

    const timeoutPromise = new Promise((resolve) => {
      timer = setTimeout(
        () => resolve({data: null, error: {message: 'subscription_check_timeout'}}),
        timeoutMs
      );
    });

    const {data: empRow, error} = await Promise.race([queryPromise, timeoutPromise]);
    if (error) {
      console.warn(
        '[SubscriptionCheck] Error o timeout verificando suscripción:',
        error.message || 'error desconocido'
      );
      return {
        ok: false,
        status: 503,
        error:
          'No se pudo verificar el estado de la suscripción en este momento. Intenta de nuevo en unos instantes.',
      };
    }
    if (!empRow) {
      return {
        ok: false,
        status: 403,
        error: 'Empresa no encontrada o sin suscripción habilitada para operar.',
      };
    }
    if (!isEmpresaSubscriptionActiveRow(empRow)) {
      return {
        ok: false,
        status: 403,
        error: 'Tu suscripción está pausada o vencida. Activa tu plan para usar esta función.',
      };
    }
    return {ok: true};
  } catch (err) {
    console.warn(
      '[SubscriptionCheck] Excepción verificando suscripción:',
      err instanceof Error ? err.message : 'error inesperado'
    );
    return {
      ok: false,
      status: 503,
      error:
        'No se pudo verificar el estado de la suscripción en este momento. Intenta de nuevo en unos instantes.',
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function checkAiGovernanceRender(empresaId, agentId, fallbackPolicy) {
  let policyEnabled = fallbackPolicy?.enabled !== false;
  let policyLevel = Math.min(3, Math.max(1, Math.round(sanitizeAiNum(fallbackPolicy?.maxPermissionLevel || 3))));
  let dailyLimit = agentId === 'director' ? 200 : 120;

  if (supabaseAdmin && empresaId) {
    try {
      const todayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
      const [{data: dbPol}, {count: todayCount}] = await Promise.all([
        supabaseAdmin
          .from('ai_agent_policies')
          .select('enabled, max_permission_level, daily_query_limit')
          .eq('empresa_id', empresaId)
          .eq('agent_id', agentId)
          .maybeSingle(),
        supabaseAdmin
          .from('ai_agent_logs')
          .select('id', {count: 'exact', head: true})
          .eq('empresa_id', empresaId)
          .eq('agent_id', agentId)
          .eq('action', 'ai_query')
          .gte('created_at', todayStart),
      ]);
      if (dbPol) {
        if (typeof dbPol.enabled === 'boolean') policyEnabled = dbPol.enabled;
        if (typeof dbPol.max_permission_level === 'number') {
          policyLevel = Math.min(3, Math.max(1, Math.round(dbPol.max_permission_level)));
        }
        if (typeof dbPol.daily_query_limit === 'number' && dbPol.daily_query_limit > 0) {
          dailyLimit = dbPol.daily_query_limit;
        }
      }
      if (!policyEnabled) {
        return {
          ok: false,
          status: 403,
          error: `El agente "${agentId}" está deshabilitado por política.`,
        };
      }
      if (typeof todayCount === 'number' && todayCount >= dailyLimit) {
        return {
          ok: false,
          status: 429,
          error: `Se alcanzó el límite diario (${dailyLimit}) de consultas para este agente.`,
        };
      }
    } catch {
      // Fallback gracefully if policy/log tables are pending migration
    }
  }

  if (!policyEnabled) {
    return {
      ok: false,
      status: 403,
      error: `El agente "${agentId}" está deshabilitado por política.`,
    };
  }
  return {ok: true, policyEnabled, policyLevel, dailyLimit};
}

async function persistAiAgentLogRender(params) {
  if (!supabaseAdmin || !params.empresaId) return false;
  try {
    const logId = `ailog_srv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const {error} = await supabaseAdmin.from('ai_agent_logs').insert({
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
    });
    return !error;
  } catch {
    return false;
  }
}

// Ecosystem instruction builders imported from ./aiOptimizer.mjs for 100% parity with server.ts.

async function verifyTeamMember(req) {
  if (!supabaseAdmin) {
    if (process.env.ALLOW_LOCAL_OPERATOR === 'true') {
      return {
        ok: true,
        localOperator: true,
        uid: 'local-operator',
        email: 'operador@render',
        rol: 'superadmin',
        empresaId: '',
      };
    }
    return {
      ok: false,
      status: 503,
      error:
        supabaseInitError ||
        'Supabase no configurado en Render (revisa SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY).',
    };
  }
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return {ok: false, status: 401, error: 'Inicia sesión en tu cuenta de equipo para continuar.'};
  }
  const {data: authData, error: authErr} = await supabaseAdmin.auth.getUser(token);
  if (authErr || !authData.user) {
    return {ok: false, status: 401, error: 'Sesión inválida o expirada.'};
  }
  const {data: prof, error: profErr} = await supabaseAdmin
    .from('usuarios')
    .select('rol, empresa_id, email')
    .eq('uid', authData.user.id)
    .maybeSingle();
  if (profErr) {
    return {ok: false, status: 503, error: "No se pudo validar tu perfil en YA'BI Store."};
  }
  if (!prof) {
    return {
      ok: false,
      status: 403,
      error: "Tu cuenta aún no está vinculada a una empresa activa en YA'BI Store.",
    };
  }
  return {
    ok: true,
    localOperator: false,
    uid: authData.user.id,
    email: prof.email || authData.user.email || '',
    rol: prof.rol || 'vendedor',
    empresaId: String(prof.empresa_id || '').trim(),
  };
}

const AGENT_RESPONSE_SCHEMA_RENDER = {
  type: Type.OBJECT,
  properties: {
    reply: {type: Type.STRING},
    recommendedProductIds: {type: Type.ARRAY, items: {type: Type.STRING}},
    copyDraft: {type: Type.STRING},
    suggestedFollowUps: {type: Type.ARRAY, items: {type: Type.STRING}},
  },
  required: ['reply', 'recommendedProductIds', 'suggestedFollowUps'],
};

app.post('/api/ai-agent', async (req, res) => {
  const startedAt = Date.now();
  let telemetryEmpresaId = '';
  try {
    if (!aiClientRender) {
      return res.status(503).json({
        error: 'Agrega la variable GEMINI_API_KEY en tu servicio de Render para activar el agente IA.',
      });
    }
    const body = req.body || {};
    const mode = body.mode === 'admin' ? 'admin' : body.mode === 'storefront' ? 'storefront' : null;
    const message = sanitizeAiStr(body.message, 1200);
    if (!mode || !message) {
      return res.status(400).json({error: 'Modo y mensaje válido requeridos.'});
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    let ctx = body.context && typeof body.context === 'object' ? body.context : {};
    let actor = null;
    let effectiveEmpresaId = sanitizeAiStr(ctx.empresaId || body.empresaId || '', 32);
    telemetryEmpresaId = effectiveEmpresaId;

    if (mode === 'storefront') {
      const sfBucketEmp = EMPRESA_ID_REGEX.test(effectiveEmpresaId) ? effectiveEmpresaId : 'global';
      const sfRateOk = await checkSharedRateLimit(`ai_agent:sf:${sfBucketEmp}:${clientIp}`, 25, 300);
      if (!sfRateOk) {
        return res.status(429).json({
          error: 'Demasiadas consultas en poco tiempo. Espera unos minutos antes de volver a intentar.',
        });
      }
    }

    if (mode === 'admin') {
      const admIpGuardOk = await checkSharedRateLimit(`ai_agent:adm_ip:${clientIp}`, 150, 300);
      if (!admIpGuardOk) {
        return res.status(429).json({
          error: 'Demasiadas solicitudes desde esta red. Espera unos minutos antes de volver a intentar.',
        });
      }
      actor = await verifyTeamMember(req);
      if (!actor.ok) {
        return res.status(actor.status || 401).json({error: actor.error});
      }
      const admUserOk = await checkSharedRateLimit(
        `ai_agent:adm_uid:${actor.uid || clientIp}`,
        60,
        300
      );
      if (!admUserOk) {
        return res.status(429).json({
          error: 'Demasiadas consultas en poco tiempo. Espera unos minutos antes de volver a intentar.',
        });
      }
      const targetEmp = effectiveEmpresaId;
      if (
        !actor.localOperator &&
        actor.rol !== 'superadmin' &&
        (!actor.empresaId || (targetEmp && actor.empresaId !== targetEmp))
      ) {
        return res.status(403).json({
          error: 'No autorizado para consultar el Copiloto Admin de otra empresa.',
        });
      }
      effectiveEmpresaId =
        !actor.localOperator && actor.rol !== 'superadmin'
          ? actor.empresaId
          : targetEmp || actor.empresaId;
      telemetryEmpresaId = effectiveEmpresaId;
      if (effectiveEmpresaId) {
        ctx = {...ctx, empresaId: effectiveEmpresaId};
      }
      if (!actor.localOperator && actor.rol !== 'superadmin') {
        const subCheck = await checkEmpresaSubscriptionRender(effectiveEmpresaId);
        if (!subCheck.ok) {
          return res.status(subCheck.status).json({error: subCheck.error});
        }
      }
    }

    const incomingContextHash = sanitizeAiStr(body.contextHash || '', 32);
    if (body.contextOmitted === true && effectiveEmpresaId && incomingContextHash) {
      const cachedCtx = loadTenantSnapshot(effectiveEmpresaId, `agent_${mode}_${incomingContextHash}`);
      if (!cachedCtx) {
        return res.status(409).json({
          error: 'Contexto expirado; reenviando snapshot completo.',
          code: 'SNAPSHOT_REQUIRED',
          needsSnapshot: true,
        });
      }
      ctx = cachedCtx;
    } else if (mode !== 'storefront' && effectiveEmpresaId && Object.keys(ctx).length > 0) {
      const computedHash = incomingContextHash || hashPayload(ctx);
      storeTenantSnapshot(effectiveEmpresaId, `agent_${mode}_${computedHash}`, ctx);
    }

    const history = compressConversationHistory(body.history, 3, 500);
    let validIds = new Set();
    let systemInstruction = '';
    let contextHash = incomingContextHash;

    if (mode === 'storefront') {
      if (supabaseAdmin) {
        if (!EMPRESA_ID_REGEX.test(effectiveEmpresaId)) {
          return res.status(400).json({error: 'Se requiere un identificador de tienda válido.'});
        }
        const {data: empRow, error: empErr} = await supabaseAdmin
          .from('empresas')
          .select('id, nombre, ciudad, whatsapp, nequi_numero, llave_breb, banco_info, pago_contra_entrega, shipping_config, activa, suscripcion_estado, prueba_fin, pagado_hasta, created_at')
          .eq('id', effectiveEmpresaId)
          .maybeSingle();
        if (empErr) {
          return res.status(503).json({error: 'No se pudo consultar la información de la tienda en este momento.'});
        }
        if (!empRow || !isEmpresaSubscriptionActiveRow(empRow)) {
          return res.status(403).json({error: 'Esta tienda se encuentra temporalmente pausada.'});
        }
        const {data: prodRows, error: prodErr} = await supabaseAdmin
          .from('productos')
          .select('id, nombre, cat, precio, stock, descripcion')
          .eq('empresa_id', effectiveEmpresaId)
          .eq('estado', 'Activo')
          .limit(60);
        if (prodErr) {
          return res.status(503).json({error: 'No se pudo consultar el catálogo de productos en este momento.'});
        }
        const shipCfg = empRow.shipping_config && typeof empRow.shipping_config === 'object' ? empRow.shipping_config : {};
        const isCouponActive = typeof shipCfg.cuponActivo === 'boolean' ? shipCfg.cuponActivo : false;
        effectiveEmpresaId = String(empRow.id || effectiveEmpresaId);
        telemetryEmpresaId = effectiveEmpresaId;
        ctx = {
          empresaId: effectiveEmpresaId,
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
          envioGratisDesde: sanitizeAiNum(shipCfg.envioGratisDesde),
          envioGratisSoloCiudadBase:
            typeof shipCfg.envioGratisSoloCiudadBase === 'boolean'
              ? shipCfg.envioGratisSoloCiudadBase
              : true,
          ciudadBase:
            typeof shipCfg.ciudadBase === 'string' ? shipCfg.ciudadBase : String(empRow.ciudad || ''),
          domicilioLocal: sanitizeAiNum(shipCfg.domicilioLocal),
          tarifaCercana: sanitizeAiNum(shipCfg.tarifaCercana),
          tarifaMedia: sanitizeAiNum(shipCfg.tarifaMedia),
          tarifaLejana: sanitizeAiNum(shipCfg.tarifaLejana),
          tarifaEspecial: sanitizeAiNum(shipCfg.tarifaEspecial),
          cuponActivo: isCouponActive,
          cuponCodigo: isCouponActive && typeof shipCfg.cuponCodigo === 'string' ? shipCfg.cuponCodigo : '',
          cuponPorcentaje: isCouponActive ? sanitizeAiNum(shipCfg.cuponPorcentaje) : 0,
          cuponMinimo: isCouponActive ? sanitizeAiNum(shipCfg.cuponMinimo) : 0,
          cuponSoloPrimeraCompra:
            isCouponActive && typeof shipCfg.cuponSoloPrimeraCompra === 'boolean'
              ? shipCfg.cuponSoloPrimeraCompra
              : false,
          acumularCuponYEnvioGratis:
            isCouponActive && typeof shipCfg.acumularCuponYEnvioGratis === 'boolean'
              ? shipCfg.acumularCuponYEnvioGratis
              : false,
          productos: Array.isArray(prodRows)
            ? prodRows.map((p) => ({
                id: p.id,
                nombre: p.nombre,
                cat: p.cat,
                precio: p.precio,
                stock: p.stock,
                desc: p.descripcion,
              }))
            : [],
        };
      } else {
        const isCouponActive = ctx.cuponActivo === true;
        ctx = {
          ...ctx,
          cuponActivo: isCouponActive,
          cuponCodigo: isCouponActive && typeof ctx.cuponCodigo === 'string' ? ctx.cuponCodigo : '',
          cuponPorcentaje: isCouponActive ? sanitizeAiNum(ctx.cuponPorcentaje) : 0,
          cuponMinimo: isCouponActive ? sanitizeAiNum(ctx.cuponMinimo) : 0,
          cuponSoloPrimeraCompra: isCouponActive ? Boolean(ctx.cuponSoloPrimeraCompra) : false,
          acumularCuponYEnvioGratis: isCouponActive ? Boolean(ctx.acumularCuponYEnvioGratis) : false,
        };
      }
      contextHash = contextHash || hashPayload(ctx);
      if (effectiveEmpresaId) {
        storeTenantSnapshot(effectiveEmpresaId, `agent_${mode}_${contextHash}`, ctx);
      }
      const built = buildOptimizedStorefrontPrompt(ctx, message, history);
      systemInstruction = built.systemInstruction;
      validIds = built.validIds;
    } else {
      contextHash = contextHash || hashPayload(ctx);
      systemInstruction = buildOptimizedAdminPrompt(ctx);
    }

    const govAgentId = mode === 'storefront' ? 'vendedor' : 'director';
    if (effectiveEmpresaId && !actor?.localOperator) {
      const govCheck = await checkAiGovernanceRender(effectiveEmpresaId, govAgentId);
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
        recordTelemetrySuccess({
          empresaId: effectiveEmpresaId,
          agentId: govAgentId,
          usage: {
            model: 'cache',
            promptTokens: 0,
            outputTokens: 0,
            candidatesTokens: 0,
            thinkingTokens: 0,
            cachedTokens: 0,
            totalTokens: 0,
            estimatedCostUsd: 0,
            billingTier: process.env.GEMINI_BILLING_TIER === 'free' ? 'free_tier' : 'standard_paid',
          },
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

    const idempotencyKey = sanitizeAiStr(
      req.headers['x-idempotency-key'] || body.idempotencyKey || '',
      64
    );
    const dedupKey = `agent:${effectiveEmpresaId || clientIp}:${actor?.uid || clientIp}:${scopeTag}:${idempotencyKey || hashPayload({message, history, contextHash})}`;
    const route =
      mode === 'storefront'
        ? classifyStorefrontComplexity(message, history)
        : classifyAdminCopilotComplexity(message, history);

    const {result: computed, coalesced} = await runWithInflightAndConcurrency({
      dedupKey,
      empresaId: effectiveEmpresaId || clientIp,
      actorKey: actor?.uid || clientIp,
      fn: async () => {
        const contents = [
          ...history.map((t) => ({role: t.role, parts: [{text: t.text}]})),
          {role: 'user', parts: [{text: message}]},
        ];

        const exec = await generateContentSmart({
          aiClient: aiClientRender,
          route,
          contents,
          systemInstruction,
          responseSchema: AGENT_RESPONSE_SCHEMA_RENDER,
          contextScope: 'agent',
        });

        const rawJson = (exec.response.text ?? '{}').trim() || '{}';
        let parsed = {};
        try {
          parsed = JSON.parse(rawJson);
        } catch {
          parsed = {reply: rawJson};
        }

        const breakdown = extractUsageBreakdown(exec.modelUsed, exec.response);
        let logPersisted = false;
        if (effectiveEmpresaId && !actor?.localOperator) {
          logPersisted = await persistAiAgentLogRender({
            empresaId: effectiveEmpresaId,
            agentId: govAgentId,
            permissionLevel: 1,
            actorUid: actor?.uid || 'storefront_visitor',
            actorEmail: actor?.email || 'cliente@tienda',
            actorRole: actor?.rol || 'visitante',
            action: 'ai_query',
            summary: `[${mode === 'storefront' ? 'Tienda Web' : 'Copiloto Admin'} · ${exec.modelUsed}] "${message.slice(0, 65)}"`,
            status: 'ok',
            promptTokens: breakdown.promptTokens,
            outputTokens: breakdown.outputTokens,
            totalTokens: breakdown.totalTokens,
            estimatedCostUsd: breakdown.estimatedCostUsd,
          });
        }

        const reply = sanitizeAiStr(parsed.reply, 2000) || 'No pude generar respuesta en este momento.';
        const recommendedProductIds =
          mode === 'storefront' && Array.isArray(parsed.recommendedProductIds)
            ? parsed.recommendedProductIds.map((id) => sanitizeAiStr(id, 64)).filter((id) => validIds.has(id)).slice(0, 3)
            : [];
        const copyDraft = mode === 'admin' ? sanitizeAiStr(parsed.copyDraft, 1600) : '';
        const suggestedFollowUps = Array.isArray(parsed.suggestedFollowUps)
          ? parsed.suggestedFollowUps.map((q) => sanitizeAiStr(q, 90)).filter(Boolean).slice(0, 3)
          : [];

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
            {reply, recommendedProductIds, copyDraft, suggestedFollowUps, logPersisted: false},
            mode === 'storefront' ? 180_000 : 120_000,
            breakdown.totalTokens
          );
        }

        return {payload, breakdown, fallbackUsed: exec.fallbackUsed};
      },
    });

    const latencyMs = Date.now() - startedAt;
    recordTelemetrySuccess({
      empresaId: effectiveEmpresaId,
      agentId: govAgentId,
      usage: computed.breakdown,
      latencyMs,
      cacheHit: false,
      coalesced,
      fallbackUsed: computed.fallbackUsed,
    });

    return res.json({
      ...computed.payload,
      cached: false,
      coalesced,
      latencyMs,
    });
  } catch (err) {
    const customStatus = err && typeof err === 'object' && 'statusCode' in err ? Number(err.statusCode) : 0;
    if (customStatus === 429) {
      recordTelemetryError(telemetryEmpresaId, 'CONCURRENCY_LIMIT');
      return res.status(429).json({error: err.message});
    }
    const info = classifyGeminiError(err, 'agent');
    recordTelemetryError(telemetryEmpresaId, info.code);
    console.error('[Render AI Agent]', info.httpStatus, info.code, sanitizeAiStr(info.rawMessage, 260));
    return res.status(info.httpStatus).json({error: info.userMessage, code: info.code});
  }
});

app.post('/api/ai-ecosystem/invalidate', async (req, res) => {
  const actor = await verifyTeamMember(req);
  if (!actor.ok) {
    return res.status(actor.status || 401).json({error: actor.error});
  }
  const reqEmp = sanitizeAiStr((req.body && req.body.empresaId) || '', 32);
  const targetEmpresaId =
    !actor.localOperator && actor.rol !== 'superadmin'
      ? actor.empresaId
      : reqEmp || actor.empresaId || 'EMP001';
  const cleared = invalidateEmpresaAiCache(targetEmpresaId);
  return res.json({ok: true, empresaId: targetEmpresaId, clearedEntries: cleared});
});

app.get('/api/ai-ecosystem/metrics', async (req, res) => {
  const actor = await verifyTeamMember(req);
  if (!actor.ok) {
    return res.status(actor.status || 401).json({error: actor.error});
  }
  const reqEmp = sanitizeAiStr(String(req.query.empresaId || ''), 32);
  if (
    !actor.localOperator &&
    actor.rol !== 'superadmin' &&
    reqEmp &&
    reqEmp !== actor.empresaId
  ) {
    return res.status(403).json({error: 'No autorizado para consultar métricas de otra empresa.'});
  }
  const targetEmpresaId =
    !actor.localOperator && actor.rol !== 'superadmin'
      ? actor.empresaId
      : reqEmp || actor.empresaId || 'EMP001';
  const verifiedModels = aiClientRender ? Array.from(await getVerifiedGeminiModels(aiClientRender)) : [];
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

app.post('/api/ai-ecosystem', async (req, res) => {
  const startedAt = Date.now();
  let telemetryEmpresaId = '';
  try {
    if (!aiClientRender) {
      return res.status(503).json({
        error: 'Agrega la variable GEMINI_API_KEY en Render para activar el Ecosistema IA.',
      });
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const ecoIpGuardOk = await checkSharedRateLimit(`ai_eco:ip_guard:${clientIp}`, 150, 300);
    if (!ecoIpGuardOk) {
      return res.status(429).json({
        error: 'Demasiadas solicitudes al Ecosistema IA desde esta red. Espera unos minutos.',
      });
    }

    const actor = await verifyTeamMember(req);
    if (!actor.ok) {
      return res.status(actor.status || 401).json({error: actor.error});
    }

    const ecoUserKey =
      actor.uid && actor.uid !== 'local-operator'
        ? `ai_eco:${actor.empresaId || 'global'}:${actor.uid}`
        : `ai_eco:ip:${clientIp}`;
    const ecoRateOk = await checkSharedRateLimit(ecoUserKey, 60, 300);
    if (!ecoRateOk) {
      return res.status(429).json({
        error: 'Límite temporal del Ecosistema IA alcanzado. Intenta nuevamente en unos minutos.',
      });
    }

    const body = req.body || {};
    const requestedAgent = String(body.agentId || 'director').trim();
    const agentId = VALID_ECOSYSTEM_AGENTS.has(requestedAgent) ? requestedAgent : 'director';
    const message = sanitizeAiStr(body.message, 1500);
    if (!message) {
      return res.status(400).json({error: 'Instrucción requerida.'});
    }

    const rawSnapshot = body.snapshot && typeof body.snapshot === 'object' ? body.snapshot : null;
    const targetEmp = sanitizeAiStr((rawSnapshot && rawSnapshot.empresaId) || body.empresaId || '', 32);
    if (
      !actor.localOperator &&
      actor.rol !== 'superadmin' &&
      (!actor.empresaId || (targetEmp && actor.empresaId !== targetEmp))
    ) {
      return res.status(403).json({error: 'No autorizado para consultar otra empresa.'});
    }

    const effectiveEmpresaId =
      !actor.localOperator && actor.rol !== 'superadmin'
        ? actor.empresaId
        : targetEmp || actor.empresaId;
    telemetryEmpresaId = effectiveEmpresaId;

    if (!actor.localOperator && actor.rol !== 'superadmin') {
      const subCheck = await checkEmpresaSubscriptionRender(effectiveEmpresaId);
      if (!subCheck.ok) {
        return res.status(subCheck.status).json({error: subCheck.error});
      }
    }

    const incomingHash = sanitizeAiStr(body.snapshotHash || '', 32);
    let snapshot = rawSnapshot || {};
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

    const scopedSnapshot = {
      ...snapshot,
      ...(effectiveEmpresaId ? {empresaId: effectiveEmpresaId} : {}),
    };
    const snapshotHash = incomingHash || hashPayload(scopedSnapshot);
    if (effectiveEmpresaId && rawSnapshot) {
      storeTenantSnapshot(effectiveEmpresaId, snapshotHash, scopedSnapshot);
    }

    const policy = body.policy && typeof body.policy === 'object' ? body.policy : {};
    const govCheck = await checkAiGovernanceRender(
      !actor.localOperator ? effectiveEmpresaId : '',
      agentId,
      policy
    );
    if (!govCheck.ok) {
      return res.status(govCheck.status).json({error: govCheck.error});
    }

    const roleCap = actor.rol === 'superadmin' || actor.rol === 'admin' ? 3 : 2;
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
        recordTelemetrySuccess({
          empresaId: effectiveEmpresaId,
          agentId,
          usage: {
            model: 'cache',
            promptTokens: 0,
            outputTokens: 0,
            candidatesTokens: 0,
            thinkingTokens: 0,
            cachedTokens: 0,
            totalTokens: 0,
            estimatedCostUsd: 0,
            billingTier: process.env.GEMINI_BILLING_TIER === 'free' ? 'free_tier' : 'standard_paid',
          },
          latencyMs,
          cacheHit: true,
          tokensSavedEstimate: cached.tokensSavedEstimate,
        });
        return res.json({
          ...cached.payload,
          actor: {uid: actor.uid, email: actor.email, rol: actor.rol},
          usage: {promptTokens: 0, outputTokens: 0, totalTokens: 0, estimatedCostUsd: 0},
          model: 'cache',
          cached: true,
          latencyMs,
          savedTokensEstimate: cached.tokensSavedEstimate,
          logPersisted: false,
        });
      }
    }

    const idempotencyKey = sanitizeAiStr(
      req.headers['x-idempotency-key'] || body.idempotencyKey || '',
      64
    );
    const dedupKey = `eco:${effectiveEmpresaId || 'local'}:${actor.uid || 'local'}:${agentId}:N${effectiveLevel}:${idempotencyKey || hashPayload({message, history, snapshotHash})}`;

    const {result: computed, coalesced} = await runWithInflightAndConcurrency({
      dedupKey,
      empresaId: effectiveEmpresaId || 'local',
      actorKey: actor.uid || req.ip || 'local',
      fn: async () => {
        let parsed = {};
        let usage;
        let orchestration;
        let fallbackUsed = false;

        if (agentId === 'director') {
          const orch = await runDirectorOrchestration({
            aiClient: aiClientRender,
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
            ...history.map((t) => ({role: t.role, parts: [{text: t.text}]})),
            {role: 'user', parts: [{text: message}]},
          ];
          const exec = await generateContentSmart({
            aiClient: aiClientRender,
            route,
            contents,
            systemInstruction,
            responseSchema: ECOSYSTEM_RESPONSE_SCHEMA,
            contextScope: 'ecosystem',
          });
          const rawEcoJson = (exec.response.text ?? '{}').trim() || '{}';
          try {
            parsed = JSON.parse(rawEcoJson);
          } catch {
            parsed = {reply: rawEcoJson};
          }
          usage = extractUsageBreakdown(exec.modelUsed, exec.response);
          fallbackUsed = exec.fallbackUsed;
        }

        const seenActionKeys = new Set();
        const proposedActions =
          effectiveLevel >= 2 && Array.isArray(parsed.proposedActions)
            ? parsed.proposedActions
                .filter((item) => item && typeof item === 'object' && VALID_PENDING_ACTION_TYPES.has(item.actionType))
                .map((item) => {
                  const targetId = sanitizeAiStr(item.targetId, 64);
                  const dedupActionKey = `${item.actionType}:${targetId || sanitizeAiStr(item.targetLabel, 50)}`;
                  if (seenActionKeys.has(dedupActionKey)) return null;
                  seenActionKeys.add(dedupActionKey);
                  const isLvl3 = ['update_product_price', 'adjust_product_stock', 'confirm_sale_payment', 'cancel_sale', 'mark_sale_returned'].includes(item.actionType);
                  return {
                    actionType: item.actionType,
                    permissionLevel: isLvl3 ? 3 : 2,
                    title: sanitizeAiStr(item.title, 110),
                    rationale: sanitizeAiStr(item.rationale, 240),
                    targetId,
                    targetLabel: sanitizeAiStr(item.targetLabel, 90),
                    payload: {
                      numericValue: sanitizeAiNum(item.numericValue),
                      textNote: sanitizeAiStr(item.textNote, 240),
                    },
                  };
                })
                .filter((x) => Boolean(x && x.title))
                .slice(0, 4)
            : [];

        const delegatedAgents = Array.isArray(parsed.delegatedAgents)
          ? parsed.delegatedAgents.map((a) => sanitizeAiStr(a, 24)).filter((a) => VALID_ECOSYSTEM_AGENTS.has(a) && a !== 'director').slice(0, 6)
          : [];

        let logPersisted = false;
        if (!actor.localOperator && effectiveEmpresaId) {
          const logSummary = `[${usage.model}] "${message.slice(0, 65)}" → ${
            delegatedAgents.length > 0 ? `Delegado a: ${delegatedAgents.join(', ')}` : 'Respuesta directa'
          }${proposedActions.length > 0 ? ` · ${proposedActions.length} propuesta(s) en espera` : ''}`;
          logPersisted = await persistAiAgentLogRender({
            empresaId: effectiveEmpresaId,
            agentId,
            permissionLevel: proposedActions.length > 0 ? 2 : 1,
            actorUid: actor.uid,
            actorEmail: actor.email || 'equipo@yabi',
            actorRole: actor.rol || 'vendedor',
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
          reply: sanitizeAiStr(parsed.reply, 2500) || 'Consulta procesada.',
          delegatedAgents,
          copyDraft: sanitizeAiStr(parsed.copyDraft, 1800),
          suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
            ? parsed.suggestedFollowUps.map((q) => sanitizeAiStr(q, 100)).filter(Boolean).slice(0, 3)
            : [],
          proposedActions,
          orchestration,
        };

        if (canUseCache && proposedActions.length === 0) {
          setCachedAiResponse(cacheKey, basePayload, 120_000, usage.totalTokens);
        }

        return {basePayload, usage, fallbackUsed, logPersisted};
      },
    });

    const latencyMs = Date.now() - startedAt;
    recordTelemetrySuccess({
      empresaId: effectiveEmpresaId,
      agentId,
      usage: computed.usage,
      latencyMs,
      cacheHit: false,
      coalesced,
      fallbackUsed: computed.fallbackUsed,
    });

    return res.json({
      ...computed.basePayload,
      actor: {uid: actor.uid, email: actor.email, rol: actor.rol},
      usage: {
        promptTokens: computed.usage.promptTokens,
        outputTokens: computed.usage.outputTokens,
        totalTokens: computed.usage.totalTokens,
        estimatedCostUsd: computed.usage.estimatedCostUsd,
      },
      model: computed.usage.model,
      thinkingTokens: computed.usage.thinkingTokens,
      cached: false,
      coalesced,
      fallbackUsed: computed.fallbackUsed,
      latencyMs,
      logPersisted: computed.logPersisted,
    });
  } catch (err) {
    const customStatus = err && typeof err === 'object' && 'statusCode' in err ? Number(err.statusCode) : 0;
    if (customStatus === 429) {
      recordTelemetryError(telemetryEmpresaId, 'CONCURRENCY_LIMIT');
      return res.status(429).json({error: err.message});
    }
    const info = classifyGeminiError(err, 'ecosystem');
    recordTelemetryError(telemetryEmpresaId, info.code);
    console.error('[Render AI Ecosystem]', info.httpStatus, info.code, sanitizeAiStr(info.rawMessage, 260));
    return res.status(info.httpStatus).json({error: info.userMessage, code: info.code});
  }
});

app.post('/api/ai-ecosystem/cron', async (req, res) => {
  const configuredSecret = (process.env.CRON_SECRET || '').trim();
  if (!configuredSecret) {
    return res.status(503).json({error: 'CRON_SECRET no configurado en Render.'});
  }
  const provided = String(req.headers['x-cron-secret'] || '').trim();
  const bufA = Buffer.from(configuredSecret);
  const bufB = Buffer.from(provided);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return res.status(401).json({error: 'Secreto de cron inválido.'});
  }

  const runWindow = new Date().toISOString().slice(0, 10);
  if (!supabaseAdmin) {
    return res.json({
      ok: true,
      ranAt: new Date().toISOString(),
      companiesChecked: 0,
      runsCreated: 0,
      skippedDuplicates: 0,
    });
  }

  try {
    const {data: allEmp, error: empErr} = await supabaseAdmin
      .from('empresas')
      .select('id, nombre, activa, suscripcion_estado, prueba_fin, pagado_hasta, created_at');
    if (empErr) {
      return res.status(503).json({error: 'No se pudieron consultar empresas para cron.'});
    }
    const activeEmpresas = (allEmp || []).filter((e) => isEmpresaSubscriptionActiveRow(e));
    let runsCreated = 0;
    let skippedDuplicates = 0;

    for (const emp of activeEmpresas) {
      const empresaId = sanitizeAiStr(emp.id || '', 32);
      if (!empresaId) continue;

      const {data: existingRuns} = await supabaseAdmin
        .from('ai_automation_runs')
        .select('task_key')
        .eq('empresa_id', empresaId)
        .eq('run_window', runWindow)
        .eq('status', 'ok');
      const doneSet = new Set((existingRuns || []).map((r) => String(r.task_key || '')));

      if (doneSet.has('stock_alerts')) {
        skippedDuplicates += 1;
      } else {
        const {data: prods} = await supabaseAdmin
          .from('productos')
          .select('id, stock, min_stock')
          .eq('empresa_id', empresaId)
          .eq('estado', 'Activo');
        if (Array.isArray(prods)) {
          const outCount = prods.filter((p) => Number(p.stock || 0) <= 0).length;
          const lowCount = prods.filter(
            (p) => Number(p.stock || 0) > 0 && Number(p.stock || 0) <= Number(p.min_stock || 0)
          ).length;
          const alertsGenerated = outCount + lowCount;
          const summary =
            alertsGenerated > 0
              ? `Cron inventario: ${outCount} agotados y ${lowCount} en stock mínimo.`
              : 'Cron inventario: sin agotados ni stock mínimo.';
          const {error: insErr} = await supabaseAdmin.from('ai_automation_runs').insert({
            id: `autorun_cron_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            empresa_id: empresaId,
            task_key: 'stock_alerts',
            run_window: runWindow,
            status: 'ok',
            alerts_generated: alertsGenerated,
            summary,
            executed_by: 'cron@render',
          });
          if (!insErr) runsCreated += 1;
        }
      }

      if (doneSet.has('pending_orders_check')) {
        skippedDuplicates += 1;
      } else {
        const {data: pending} = await supabaseAdmin
          .from('ventas')
          .select('id, fecha')
          .eq('empresa_id', empresaId)
          .eq('estado', 'Pendiente');
        if (Array.isArray(pending)) {
          const delayed = pending.filter((s) => {
            const ts = Date.parse(`${String(s.fecha || '').slice(0, 10)}T00:00:00Z`);
            return Number.isFinite(ts) && Date.now() - ts >= 24 * 60 * 60 * 1000;
          }).length;
          const summary = `Cron pedidos: ${pending.length} pendiente(s) (${delayed} superan 24h).`;
          const {error: insErr} = await supabaseAdmin.from('ai_automation_runs').insert({
            id: `autorun_cron_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            empresa_id: empresaId,
            task_key: 'pending_orders_check',
            run_window: runWindow,
            status: 'ok',
            alerts_generated: pending.length,
            summary,
            executed_by: 'cron@render',
          });
          if (!insErr) runsCreated += 1;
        }
      }
    }

    return res.json({
      ok: true,
      ranAt: new Date().toISOString(),
      companiesChecked: activeEmpresas.length,
      runsCreated,
      skippedDuplicates,
    });
  } catch {
    return res.status(500).json({error: 'Error ejecutando la verificación programada.'});
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({error: 'Ruta de API no encontrada en Render.'});
});

app.use((err, _req, res, _next) => {
  const isCors = err?.code === 'CORS_ORIGIN_FORBIDDEN' || /CORS/i.test(err?.message || '');
  const status = isCors
    ? 403
    : Number.isInteger(err?.status) && err.status >= 400 && err.status < 500
    ? err.status
    : 500;
  res.status(status).json({
    error: isCors ? 'Origen no permitido por CORS' : err?.message || 'Error interno del servidor',
    ...(isCors ? {code: 'CORS_ORIGIN_FORBIDDEN'} : {}),
  });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`YA'BI Store Render API escuchando en puerto ${port}`);
});
