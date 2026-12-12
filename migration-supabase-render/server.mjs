import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import {createClient} from '@supabase/supabase-js';
import {GoogleGenAI, Type} from '@google/genai';
import 'dotenv/config';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
const port = Number(process.env.PORT) || 4000;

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
  const clean = String(raw || '').trim();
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
      callback(new Error('Origen no permitido por CORS'));
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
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
    const targetEmpresa =
      req.yabiUser.rol === 'superadmin' && typeof empresaId === 'string' && empresaId.trim()
        ? empresaId.trim()
        : req.yabiUser.empresa_id;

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
    if (!targetUid) {
      return res.status(400).json({error: 'UID requerido'});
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
    if (!targetUid) {
      return res.status(400).json({error: 'UID requerido'});
    }
    if (targetUid === req.yabiUser.uid) {
      return res.status(400).json({error: 'No puedes eliminar tu propia cuenta'});
    }

    if (req.yabiUser.rol !== 'superadmin') {
      const {data: targetProfile} = await supabaseAdmin
        .from('usuarios')
        .select('empresa_id')
        .eq('uid', targetUid)
        .single();
      if (!targetProfile || targetProfile.empresa_id !== req.yabiUser.empresa_id) {
        return res.status(403).json({error: 'No autorizado para eliminar este empleado'});
      }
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

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (!checkSlidingRateLimit(`email:${auth.uid || clientIp}`, 30, 5 * 60 * 1000)) {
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
  if (!checkSlidingRateLimit(`wompi_sig:${clientIp}`, 30, 5 * 60 * 1000)) {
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
  if (!checkSlidingRateLimit(`wompi_tx:${clientIp}`, 30, 5 * 60 * 1000)) {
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

function sanitizeAiStr(val, maxLen) {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function sanitizeAiNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function fmtCopRender(amount) {
  return `$${Math.round(amount).toLocaleString('es-CO')}`;
}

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
    return {ok: false, status: 503, error: 'No se pudo validar tu perfil en YA\'BI Store.'};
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

app.post('/api/ai-agent', async (req, res) => {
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
    if (!checkSlidingRateLimit(`ai_agent:${mode}:${clientIp}`, mode === 'storefront' ? 20 : 60, 5 * 60 * 1000)) {
      return res.status(429).json({
        error: 'Demasiadas consultas en poco tiempo. Espera unos minutos antes de volver a intentar.',
      });
    }

    let ctx = body.context && typeof body.context === 'object' ? body.context : {};
    if (mode === 'admin') {
      const actor = await verifyTeamMember(req);
      if (!actor.ok) {
        return res.status(actor.status || 401).json({error: actor.error});
      }
      const targetEmp = sanitizeAiStr(ctx.empresaId || '', 32);
      if (
        !actor.localOperator &&
        actor.rol !== 'superadmin' &&
        (!actor.empresaId || (targetEmp && actor.empresaId !== targetEmp))
      ) {
        return res.status(403).json({
          error: 'No autorizado para consultar el Copiloto Admin de otra empresa.',
        });
      }
      const effectiveAdminEmp =
        !actor.localOperator && actor.rol !== 'superadmin'
          ? actor.empresaId
          : targetEmp || actor.empresaId;
      if (effectiveAdminEmp) {
        ctx = {...ctx, empresaId: effectiveAdminEmp};
      }
    }
    const validIds = new Set();
    let systemInstruction = '';

    if (mode === 'storefront') {
      const targetEmpId = sanitizeAiStr(ctx.empresaId || '', 32);
      if (supabaseAdmin && /^[A-Za-z0-9_-]{2,32}$/.test(targetEmpId)) {
        const {data: empRow} = await supabaseAdmin
          .from('empresas')
          .select('id, nombre, ciudad, whatsapp, shipping_config, activa, suscripcion_estado, prueba_fin, pagado_hasta, created_at')
          .eq('id', targetEmpId)
          .maybeSingle();
        if (!empRow || !isEmpresaSubscriptionActiveRow(empRow)) {
          return res.status(403).json({error: 'Esta tienda se encuentra temporalmente pausada.'});
        }
        const {data: prodRows} = await supabaseAdmin
          .from('productos')
          .select('id, nombre, cat, precio, stock, descripcion')
          .eq('empresa_id', targetEmpId)
          .eq('estado', 'Activo')
          .limit(60);
        const shipCfg = empRow.shipping_config && typeof empRow.shipping_config === 'object' ? empRow.shipping_config : {};
        ctx = {
          ...ctx,
          empresaId: empRow.id,
          empresaNombre: empRow.nombre,
          ciudad: empRow.ciudad,
          whatsapp: empRow.whatsapp,
          pagoContraEntrega:
            typeof shipCfg.pagoContraEntrega === 'boolean' ? shipCfg.pagoContraEntrega : ctx.pagoContraEntrega,
          nequi: typeof shipCfg.nequiNumero === 'string' ? shipCfg.nequiNumero : ctx.nequi,
          llaveBreB: typeof shipCfg.llaveBreB === 'string' ? shipCfg.llaveBreB : ctx.llaveBreB,
          bancoCuenta: typeof shipCfg.bancoInfo === 'string' ? shipCfg.bancoInfo : ctx.bancoCuenta,
          envioGratisDesde:
            shipCfg.envioGratisDesde !== undefined ? shipCfg.envioGratisDesde : ctx.envioGratisDesde,
          envioGratisSoloCiudadBase:
            typeof shipCfg.envioGratisSoloCiudadBase === 'boolean'
              ? shipCfg.envioGratisSoloCiudadBase
              : ctx.envioGratisSoloCiudadBase,
          ciudadBase: typeof shipCfg.ciudadBase === 'string' ? shipCfg.ciudadBase : ctx.ciudadBase,
          domicilioLocal:
            shipCfg.domicilioLocal !== undefined ? shipCfg.domicilioLocal : ctx.domicilioLocal,
          tarifaCercana:
            shipCfg.tarifaCercana !== undefined ? shipCfg.tarifaCercana : ctx.tarifaCercana,
          tarifaMedia: shipCfg.tarifaMedia !== undefined ? shipCfg.tarifaMedia : ctx.tarifaMedia,
          tarifaLejana: shipCfg.tarifaLejana !== undefined ? shipCfg.tarifaLejana : ctx.tarifaLejana,
          tarifaEspecial:
            shipCfg.tarifaEspecial !== undefined ? shipCfg.tarifaEspecial : ctx.tarifaEspecial,
          cuponActivo: typeof shipCfg.cuponActivo === 'boolean' ? shipCfg.cuponActivo : ctx.cuponActivo,
          cuponCodigo: typeof shipCfg.cuponCodigo === 'string' ? shipCfg.cuponCodigo : ctx.cuponCodigo,
          cuponPorcentaje:
            shipCfg.cuponPorcentaje !== undefined ? shipCfg.cuponPorcentaje : ctx.cuponPorcentaje,
          cuponMinimo: shipCfg.cuponMinimo !== undefined ? shipCfg.cuponMinimo : ctx.cuponMinimo,
          cuponSoloPrimeraCompra:
            typeof shipCfg.cuponSoloPrimeraCompra === 'boolean'
              ? shipCfg.cuponSoloPrimeraCompra
              : ctx.cuponSoloPrimeraCompra,
          acumularCuponYEnvioGratis:
            typeof shipCfg.acumularCuponYEnvioGratis === 'boolean'
              ? shipCfg.acumularCuponYEnvioGratis
              : ctx.acumularCuponYEnvioGratis,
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
      }

      const products = Array.isArray(ctx.productos) ? ctx.productos.slice(0, 60) : [];
      const catalogLines = products
        .filter((p) => p && typeof p.id === 'string' && typeof p.nombre === 'string')
        .map((p) => {
          const id = sanitizeAiStr(p.id, 64);
          validIds.add(id);
          return `- [ID:${id}] ${sanitizeAiStr(p.nombre, 90)} | Cat: ${sanitizeAiStr(p.cat, 40)} | Precio: ${fmtCopRender(sanitizeAiNum(p.precio))} COP | Stock: ${Math.max(0, Math.round(sanitizeAiNum(p.stock)))} ud(s)${p.desc ? ` | ${sanitizeAiStr(p.desc, 140)}` : ''}`;
        });
      const paymentMethods = [];
      if (ctx.pagoContraEntrega) paymentMethods.push('Pago contra entrega');
      if (ctx.nequi) paymentMethods.push(`Nequi (${sanitizeAiStr(ctx.nequi, 30)})`);
      if (ctx.llaveBreB) paymentMethods.push(`Llave Bre-B (${sanitizeAiStr(ctx.llaveBreB, 40)})`);
      if (ctx.bancoCuenta) paymentMethods.push('Transferencia bancaria');
      if (paymentMethods.length === 0) paymentMethods.push('Acordar por WhatsApp / Transferencia');
      const couponRule = ctx.cuponActivo
        ? `Cupón "${sanitizeAiStr(ctx.cuponCodigo, 30)}" (${sanitizeAiNum(ctx.cuponPorcentaje)}% desde ${fmtCopRender(sanitizeAiNum(ctx.cuponMinimo))} COP${ctx.cuponSoloPrimeraCompra ? ', solo primera compra' : ''}). ${ctx.acumularCuponYEnvioGratis ? 'Combinable con envío gratis.' : 'No combinable con envío gratis.'}`
        : 'Sin cupón activo.';
      const freeShippingRule =
        sanitizeAiNum(ctx.envioGratisDesde) > 0
          ? `Envío gratis desde ${fmtCopRender(sanitizeAiNum(ctx.envioGratisDesde))} COP${ctx.envioGratisSoloCiudadBase ? ` únicamente en ${sanitizeAiStr(ctx.ciudadBase || ctx.ciudad || 'la ciudad base', 40)}` : ' a todo el país'}.`
          : 'NO hay envío gratis automático configurado; aplican las tarifas de envío indicadas (o valor según ciudad destino).';
      systemInstruction = [
        `Eres el Asistente de Ventas de "${sanitizeAiStr(ctx.empresaNombre || "YA'BI Store", 80)}" en ${sanitizeAiStr(ctx.ciudad || 'Colombia', 50)}.`,
        `Responde en español claro, cercano y en texto plano sin Markdown (máximo 90 palabras salvo comparativas).`,
        `Usa SOLO el catálogo, tarifas, cupón y medios de pago indicados. Si algo tiene stock 0 dilo con honestidad. Si recomiendas productos, devuelve sus IDs exactos en recommendedProductIds.`,
        `- Ciudad base: ${sanitizeAiStr(ctx.ciudadBase || ctx.ciudad || 'Colombia', 50)}`,
        `- Tarifas de envío: Domicilio local ${fmtCopRender(sanitizeAiNum(ctx.domicilioLocal))} · Cercana ${fmtCopRender(sanitizeAiNum(ctx.tarifaCercana))} · Nacional estándar ${fmtCopRender(sanitizeAiNum(ctx.tarifaMedia))} · Lejana ${fmtCopRender(sanitizeAiNum(ctx.tarifaLejana))} · Especial ${fmtCopRender(sanitizeAiNum(ctx.tarifaEspecial))}`,
        `- Regla de envío gratis: ${freeShippingRule}`,
        `- Regla de cupón: ${couponRule}`,
        `- Medios de pago: ${paymentMethods.join(', ')}`,
        `- WhatsApp: ${sanitizeAiStr(ctx.whatsapp || 'disponible en botón WhatsApp', 30)}`,
        `CATÁLOGO:\n${catalogLines.join('\n') || '(Vacío)'}`,
      ].join('\n');
    } else {
      const lowStock = Array.isArray(ctx.lowStockProducts) ? ctx.lowStockProducts.slice(0, 15) : [];
      const topProducts = Array.isArray(ctx.topProducts) ? ctx.topProducts.slice(0, 12) : [];
      const topClientLine = ctx.topClient
        ? `Cliente con más compras: ${sanitizeAiStr(ctx.topClient.nombre, 60)} (${Math.round(sanitizeAiNum(ctx.topClient.orders))} compras, ${fmtCopRender(sanitizeAiNum(ctx.topClient.totalCOP))}).`
        : 'Cliente con más compras: Sin registros.';
      const highestSaleLine = ctx.highestSale
        ? `Venta más alta: ${sanitizeAiStr(ctx.highestSale.orden, 20)} por ${fmtCopRender(sanitizeAiNum(ctx.highestSale.totalCOP))} (${sanitizeAiStr(ctx.highestSale.producto, 50)}).`
        : 'Venta más alta: Sin ventas.';
      systemInstruction = [
        `Eres el Copiloto Operativo de "${sanitizeAiStr(ctx.empresaNombre || "YA'BI Store", 80)}" (${sanitizeAiStr(ctx.empresaId || 'EMP001', 20)}).`,
        `Basa cada cifra en el resumen operativo adjunto (control interno no DIAN). Si piden textos o anuncios, colócalo en copyDraft.`,
        `Facturación: ${fmtCopRender(sanitizeAiNum(ctx.periodRevenueCOP))} (POS ${fmtCopRender(sanitizeAiNum(ctx.posRevenueCOP))}, Web ${fmtCopRender(sanitizeAiNum(ctx.webRevenueCOP))}) | Compras: ${fmtCopRender(sanitizeAiNum(ctx.purchasesTotalCOP))} | Gastos internos: ${fmtCopRender(sanitizeAiNum(ctx.operatingExpensesCOP))} | Flujo neto: ${fmtCopRender(sanitizeAiNum(ctx.netFlowCOP))} (${sanitizeAiNum(ctx.netMarginPct).toFixed(1)}%).`,
        topClientLine,
        highestSaleLine,
        `Stock bajo: ${lowStock.map((p) => `${sanitizeAiStr(p.nombre, 40)} (${p.stock}/${p.minStock})`).join(', ') || 'Ninguno'}.`,
        `Catálogo: ${topProducts.map((p) => `${sanitizeAiStr(p.nombre, 40)} (${fmtCopRender(sanitizeAiNum(p.precio))})`).join(', ') || 'Sin productos'}.`,
      ].join('\n');
    }

    const rawHistory = Array.isArray(body.history) ? body.history.slice(-8) : [];
    const history = rawHistory
      .filter((h) => h && typeof h === 'object')
      .map((h) => ({
        role: h.role === 'model' ? 'model' : 'user',
        text: sanitizeAiStr(h.text, 700),
      }))
      .filter((h) => Boolean(h.text));

    const contents = [
      ...history.map((t) => ({role: t.role, parts: [{text: t.text}]})),
      {role: 'user', parts: [{text: message}]},
    ];

    const callRenderModel = (modelName, timeoutMs) =>
      aiClientRender.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction,
          abortSignal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {type: Type.STRING},
              recommendedProductIds: {type: Type.ARRAY, items: {type: Type.STRING}},
              copyDraft: {type: Type.STRING},
              suggestedFollowUps: {type: Type.ARRAY, items: {type: Type.STRING}},
            },
            required: ['reply', 'recommendedProductIds', 'suggestedFollowUps'],
          },
        },
      });

    let response;
    try {
      response = await callRenderModel('gemini-4-hydrogen', 12000);
    } catch (primaryErr) {
      const primaryMsg = primaryErr instanceof Error ? `${primaryErr.name} ${primaryErr.message}` : '';
      if (/429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|high demand|overloaded|NOT_FOUND|404|TimeoutError|AbortError|timed out/i.test(primaryMsg)) {
        response = await callRenderModel('gemini-3.5-flash-lite');
      } else {
        throw primaryErr;
      }
    }

    const rawJson = (response.text ?? '{}').trim() || '{}';
    let parsed = {};
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      parsed = {reply: rawJson};
    }
    return res.json({
      reply: sanitizeAiStr(parsed.reply, 2000) || 'No pude generar respuesta en este momento.',
      recommendedProductIds:
        mode === 'storefront' && Array.isArray(parsed.recommendedProductIds)
          ? parsed.recommendedProductIds.map((id) => sanitizeAiStr(id, 64)).filter((id) => validIds.has(id)).slice(0, 3)
          : [],
      copyDraft: mode === 'admin' ? sanitizeAiStr(parsed.copyDraft, 1600) : '',
      suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
        ? parsed.suggestedFollowUps.map((q) => sanitizeAiStr(q, 90)).filter(Boolean).slice(0, 3)
        : [],
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Error consultando el agente IA';
    const status = /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(rawMsg)
      ? 403
      : /RESOURCE_EXHAUSTED|429/i.test(rawMsg)
      ? 429
      : /503|UNAVAILABLE|high demand|overloaded/i.test(rawMsg)
      ? 503
      : 502;
    console.error('[Render AI Agent]', status, sanitizeAiStr(rawMsg, 260));
    const isBillingOrQuota = /402|prepayment|credits are depleted|billing|limit:\s*0|exceeded your current quota|quota/i.test(rawMsg);
    return res.status(status).json({
      error:
        status === 429
          ? isBillingOrQuota
            ? 'Los créditos o cuota de tu proyecto en Google AI Studio se agotaron. Recarga saldo en ai.studio/projects o usa otra GEMINI_API_KEY con cuota activa.'
            : 'Límite temporal de consultas alcanzado. Espera unos segundos e intenta nuevamente.'
          : status === 503
          ? 'El servicio de IA está con alta demanda en este momento. Intenta de nuevo en unos segundos.'
          : status === 403
          ? 'La clave GEMINI_API_KEY configurada no tiene permisos o es inválida.'
          : 'No se pudo obtener respuesta del servicio de IA en este momento.',
    });
  }
});

app.post('/api/ai-ecosystem', async (req, res) => {
  try {
    if (!aiClientRender) {
      return res.status(503).json({
        error: 'Agrega la variable GEMINI_API_KEY en Render para activar el Ecosistema IA.',
      });
    }

    const actor = await verifyTeamMember(req);
    if (!actor.ok) {
      return res.status(actor.status || 401).json({error: actor.error});
    }

    if (!checkSlidingRateLimit(`ai_eco:${actor.uid || req.ip || 'unknown'}`, 60, 5 * 60 * 1000)) {
      return res.status(429).json({
        error: 'Límite temporal del Ecosistema IA alcanzado. Intenta nuevamente en unos minutos.',
      });
    }

    const body = req.body || {};
    const validAgents = new Set(['director','vendedor','inventario','pedidos','comercial','marketing','seguridad']);
    const agentId = validAgents.has(body.agentId) ? body.agentId : 'director';
    const message = sanitizeAiStr(body.message, 1500);
    if (!message) {
      return res.status(400).json({error: 'Instrucción requerida.'});
    }

    const snapshot = body.snapshot && typeof body.snapshot === 'object' ? body.snapshot : {};
    const targetEmp = sanitizeAiStr(snapshot.empresaId || '', 32);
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

    const policy = body.policy && typeof body.policy === 'object' ? body.policy : {};
    let policyEnabled = policy.enabled !== false;
    let rawPolicyLevel = Math.round(sanitizeAiNum(policy.maxPermissionLevel || 3));
    let dailyLimit = 250;

    if (supabaseAdmin && !actor.localOperator && effectiveEmpresaId) {
      try {
        const todayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
        const [{data: dbPol}, {count: todayCount}] = await Promise.all([
          supabaseAdmin
            .from('ai_agent_policies')
            .select('enabled, max_permission_level, daily_query_limit')
            .eq('empresa_id', effectiveEmpresaId)
            .eq('agent_id', agentId)
            .maybeSingle(),
          supabaseAdmin
            .from('ai_agent_logs')
            .select('id', {count: 'exact', head: true})
            .eq('empresa_id', effectiveEmpresaId)
            .eq('agent_id', agentId)
            .eq('action', 'ai_query')
            .gte('created_at', todayStart),
        ]);
        if (dbPol) {
          if (typeof dbPol.enabled === 'boolean') policyEnabled = dbPol.enabled;
          if (typeof dbPol.max_permission_level === 'number') rawPolicyLevel = dbPol.max_permission_level;
          if (typeof dbPol.daily_query_limit === 'number' && dbPol.daily_query_limit > 0) {
            dailyLimit = dbPol.daily_query_limit;
          }
        }
        if (typeof todayCount === 'number' && todayCount >= dailyLimit) {
          return res.status(429).json({
            error: `Se alcanzó el límite diario (${dailyLimit}) de consultas para este agente.`,
          });
        }
      } catch {
        // fallback gracefully if policy/log tables are pending migration
      }
    }

    if (!policyEnabled) {
      return res.status(403).json({error: `El agente "${agentId}" está deshabilitado por política.`});
    }

    const policyLevel = Math.min(3, Math.max(1, rawPolicyLevel));
    const roleCap = actor.rol === 'superadmin' || actor.rol === 'admin' ? 3 : 2;
    const effectiveLevel = Math.min(policyLevel, roleCap);

    const outOfStock = Array.isArray(snapshot.outOfStockProducts) ? snapshot.outOfStockProducts.slice(0, 15) : [];
    const lowStock = Array.isArray(snapshot.lowStockProducts) ? snapshot.lowStockProducts.slice(0, 15) : [];
    const slowMoving = Array.isArray(snapshot.slowMovingProducts) ? snapshot.slowMovingProducts.slice(0, 12) : [];
    const topSelling = Array.isArray(snapshot.topSellingProducts) ? snapshot.topSellingProducts.slice(0, 12) : [];
    const pendingOrders = Array.isArray(snapshot.pendingOrders) ? snapshot.pendingOrders.slice(0, 15) : [];
    const alerts = Array.isArray(snapshot.detectedAlerts) ? snapshot.detectedAlerts.slice(0, 12) : [];

    const systemInstruction = [
      `Eres ${agentId === 'director' ? "el DIRECTOR DE IA YA'BI (coordinador de los 6 agentes)" : `el agente especializado "${agentId}"`} de "${sanitizeAiStr(snapshot.empresaNombre || "YA'BI Store", 80)}".`,
      `Nivel máximo de permiso: ${effectiveLevel}. Basa cada cifra en el snapshot real. Distingue ingresos, utilidad bruta (${fmtCopRender(sanitizeAiNum(snapshot.grossProfitCOP))}), utilidad neta (${fmtCopRender(sanitizeAiNum(snapshot.netOperatingProfitCOP))}) y flujo de caja (${fmtCopRender(sanitizeAiNum(snapshot.netCashFlowCOP))}).`,
      `Nunca modifiques datos directamente; si sugieres una acción Nivel 2/3 y nivel>=2, agrégala en proposedActions (update_product_price, adjust_product_stock, confirm_sale_payment, cancel_sale, mark_sale_returned, create_purchase_draft, launch_promo_campaign).`,
      `Hoy: ${fmtCopRender(sanitizeAiNum(snapshot.todayRevenueCOP))} (${Math.round(sanitizeAiNum(snapshot.todayOrdersCount))} ord). Mes: ${fmtCopRender(sanitizeAiNum(snapshot.monthRevenueCOP))} (POS ${fmtCopRender(sanitizeAiNum(snapshot.posRevenueCOP))}, Web ${fmtCopRender(sanitizeAiNum(snapshot.webRevenueCOP))}), Compras ${fmtCopRender(sanitizeAiNum(snapshot.purchasesTotalCOP))}, Gastos ${fmtCopRender(sanitizeAiNum(snapshot.operatingExpensesCOP))}.`,
      `Agotados: ${outOfStock.map((p) => `${sanitizeAiStr(p.nombre, 40)} [ID:${sanitizeAiStr(p.id, 40)}]`).join(', ') || 'Ninguno'}. Stock bajo: ${lowStock.map((p) => `${sanitizeAiStr(p.nombre, 40)} (${p.stock}/${p.minStock})`).join(', ') || 'Ninguno'}.`,
      `Baja rotación: ${slowMoving.map((p) => sanitizeAiStr(p.nombre, 40)).join(', ') || 'Ninguno'}. Más vendidos: ${topSelling.map((p) => `${sanitizeAiStr(p.nombre, 40)} (${p.unitsSold30d}ud)`).join(', ') || 'Sin datos'}.`,
      `Pendientes: ${pendingOrders.map((o) => `${sanitizeAiStr(o.orden, 20)} [ID:${sanitizeAiStr(o.id, 40)}] ${fmtCopRender(sanitizeAiNum(o.total))}`).join(', ') || 'Ninguno'}. Alertas: ${alerts.map((a) => sanitizeAiStr(a.title, 70)).join('; ') || 'Ninguna'}.`,
    ].join('\n');

    const rawHistory = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const history = rawHistory
      .filter((h) => h && typeof h === 'object')
      .map((h) => ({role: h.role === 'model' ? 'model' : 'user', text: sanitizeAiStr(h.text, 800)}))
      .filter((h) => Boolean(h.text));

    const contents = [
      ...history.map((t) => ({role: t.role, parts: [{text: t.text}]})),
      {role: 'user', parts: [{text: message}]},
    ];

    const callEco = (modelName, timeoutMs) =>
      aiClientRender.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction,
          abortSignal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {type: Type.STRING},
              delegatedAgents: {type: Type.ARRAY, items: {type: Type.STRING}},
              copyDraft: {type: Type.STRING},
              suggestedFollowUps: {type: Type.ARRAY, items: {type: Type.STRING}},
              proposedActions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    actionType: {type: Type.STRING},
                    permissionLevel: {type: Type.INTEGER},
                    title: {type: Type.STRING},
                    rationale: {type: Type.STRING},
                    targetId: {type: Type.STRING},
                    targetLabel: {type: Type.STRING},
                    numericValue: {type: Type.NUMBER},
                    textNote: {type: Type.STRING},
                  },
                  required: ['actionType', 'permissionLevel', 'title', 'rationale'],
                },
              },
            },
            required: ['reply', 'delegatedAgents', 'suggestedFollowUps', 'proposedActions'],
          },
        },
      });

    let response;
    try {
      response = await callEco('gemini-4-hydrogen', 14000);
    } catch (primaryErr) {
      const msg = primaryErr instanceof Error ? `${primaryErr.name} ${primaryErr.message}` : '';
      if (/429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|high demand|overloaded|NOT_FOUND|404|TimeoutError|AbortError|timed out/i.test(msg)) {
        response = await callEco('gemini-3.5-flash-lite');
      } else {
        throw primaryErr;
      }
    }

    const rawEcoJson = (response.text ?? '{}').trim() || '{}';
    let parsed = {};
    try {
      parsed = JSON.parse(rawEcoJson);
    } catch {
      parsed = {reply: rawEcoJson};
    }
    const validActionTypes = new Set([
      'update_product_price',
      'adjust_product_stock',
      'confirm_sale_payment',
      'cancel_sale',
      'mark_sale_returned',
      'create_purchase_draft',
      'launch_promo_campaign',
    ]);
    const proposedActions =
      effectiveLevel >= 2 && Array.isArray(parsed.proposedActions)
        ? parsed.proposedActions
            .filter((item) => item && typeof item === 'object' && validActionTypes.has(item.actionType))
            .map((item) => {
              const isLvl3 = ['update_product_price','adjust_product_stock','confirm_sale_payment','cancel_sale','mark_sale_returned'].includes(item.actionType);
              return {
                actionType: item.actionType,
                permissionLevel: isLvl3 ? 3 : 2,
                title: sanitizeAiStr(item.title, 110),
                rationale: sanitizeAiStr(item.rationale, 240),
                targetId: sanitizeAiStr(item.targetId, 64),
                targetLabel: sanitizeAiStr(item.targetLabel, 90),
                payload: {
                  numericValue: sanitizeAiNum(item.numericValue),
                  textNote: sanitizeAiStr(item.textNote, 240),
                },
              };
            })
            .slice(0, 4)
        : [];

    const usageMeta = response.usageMetadata;
    const promptTokens = Number(usageMeta?.promptTokenCount || 0);
    const outputTokens = Number(usageMeta?.candidatesTokenCount || 0);
    const totalTokens = Number(usageMeta?.totalTokenCount || promptTokens + outputTokens);
    const estimatedCostUsd = Number((((promptTokens / 1_000_000) * 0.1) + ((outputTokens / 1_000_000) * 0.4)).toFixed(6));

    const delegatedAgents = Array.isArray(parsed.delegatedAgents)
      ? parsed.delegatedAgents.map((a) => sanitizeAiStr(a, 24)).filter((a) => validAgents.has(a) && a !== 'director').slice(0, 6)
      : [];

    let logPersisted = false;
    if (supabaseAdmin && !actor.localOperator && effectiveEmpresaId) {
      try {
        const logId = `ailog_srv_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
        const logSummary = `"${message.slice(0, 75)}" → ${
          delegatedAgents.length > 0 ? `Delegado a: ${delegatedAgents.join(', ')}` : 'Respuesta directa'
        }${proposedActions.length > 0 ? ` · ${proposedActions.length} propuesta(s) en espera` : ''}`;
        const {error: logErr} = await supabaseAdmin.from('ai_agent_logs').insert({
          id: logId,
          empresa_id: effectiveEmpresaId,
          agent_id: agentId,
          permission_level: proposedActions.length > 0 ? 2 : 1,
          actor_uid: actor.uid,
          actor_email: actor.email || 'equipo@yabi',
          actor_role: actor.rol || 'vendedor',
          action: 'ai_query',
          summary: logSummary,
          status: proposedActions.length > 0 ? 'pending_approval' : 'ok',
          prompt_tokens: promptTokens,
          output_tokens: outputTokens,
          total_tokens: totalTokens,
          estimated_cost_usd: estimatedCostUsd,
        });
        if (!logErr) logPersisted = true;
      } catch {
        logPersisted = false;
      }
    }

    return res.json({
      agentId,
      reply: sanitizeAiStr(parsed.reply, 2500) || 'Consulta procesada.',
      delegatedAgents,
      copyDraft: sanitizeAiStr(parsed.copyDraft, 1800),
      suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
        ? parsed.suggestedFollowUps.map((q) => sanitizeAiStr(q, 100)).filter(Boolean).slice(0, 3)
        : [],
      proposedActions,
      actor: {uid: actor.uid, email: actor.email, rol: actor.rol},
      usage: {promptTokens, outputTokens, totalTokens, estimatedCostUsd},
      logPersisted,
    });
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : 'Error en Ecosistema IA';
    const status = /API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(rawMsg)
      ? 403
      : /RESOURCE_EXHAUSTED|429/i.test(rawMsg)
      ? 429
      : /503|UNAVAILABLE|high demand|overloaded/i.test(rawMsg)
      ? 503
      : 502;
    console.error('[Render AI Ecosystem]', status, sanitizeAiStr(rawMsg, 260));
    const isBillingOrQuota = /402|prepayment|credits are depleted|billing|limit:\s*0|exceeded your current quota|quota/i.test(rawMsg);
    return res.status(status).json({
      error:
        status === 429
          ? isBillingOrQuota
            ? 'Los créditos o cuota de tu proyecto en Google AI Studio se agotaron. Recarga saldo en ai.studio/projects o usa otra GEMINI_API_KEY con cuota activa.'
            : 'Límite temporal de consultas alcanzado. Intenta en unos segundos.'
          : status === 503
          ? 'El servicio de IA está con alta demanda. Intenta de nuevo en unos segundos.'
          : status === 403
          ? 'La clave GEMINI_API_KEY es inválida o no tiene permisos.'
          : 'No se pudo completar la operación del Ecosistema IA.',
    });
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
  const status = /CORS/i.test(err?.message || '') ? 403 : 500;
  res.status(status).json({error: err?.message || 'Error interno del servidor'});
});

app.listen(port, '0.0.0.0', () => {
  console.log(`YA'BI Store Render API escuchando en puerto ${port}`);
});
