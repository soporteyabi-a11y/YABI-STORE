import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import {createClient} from '@supabase/supabase-js';
import {GoogleGenAI, Type} from '@google/genai';
import 'dotenv/config';

const app = express();
const port = Number(process.env.PORT) || 4000;

const allowedOrigins = (
  process.env.ALLOWED_ORIGIN || 'http://localhost:3000,http://localhost:5173'
)
  .split(',')
  .map((o) => o.trim().replace(/\/+$/, ''))
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : '';
      if (!normalizedOrigin || allowedOrigins.includes(normalizedOrigin)) {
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

app.get('/', (_req, res) => {
  res.json({
    ok: true,
    service: 'yabi-store-render-api',
    health: '/health',
    supabaseConfigured: Boolean(supabaseAdmin),
  });
});

app.get('/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'yabi-store-render-api',
    supabaseConfigured: Boolean(supabaseAdmin),
    ...(supabaseInitError ? {initError: supabaseInitError} : {}),
  });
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

// Envío de correos transaccionales vía Resend API
app.post('/api/emails/send', requireAdminUser, async (req, res) => {
  const {to, subject, html} = req.body || {};
  if (typeof to !== 'string' || !to.includes('@') || typeof subject !== 'string' || !subject.trim()) {
    return res.status(400).json({error: 'Destinatario y asunto válidos requeridos'});
  }
  const resendKey = process.env.RESEND_API_KEY;
  if (!resendKey) {
    return res.json({
      queued: false,
      message: 'RESEND_API_KEY no configurada; correo registrado solo en bitácora.',
    });
  }
  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM || 'YA’BI Store <notificaciones@yabistore.co>',
      to: [to.trim()],
      subject: subject.trim(),
      html: typeof html === 'string' && html.trim() ? html : `<p>${subject.trim()}</p>`,
    }),
  });
  const data = await resp.json();
  res.status(resp.ok ? 200 : 502).json(data);
});

// Firma de integridad SHA-256 para checkout Wompi Colombia
app.post('/api/wompi/signature', async (req, res) => {
  const {reference, amountInCents, currency = 'COP', sandbox = false} = req.body || {};
  const integritySecret = sandbox
    ? process.env.WOMPI_TEST_INTEGRITY_SECRET || process.env.WOMPI_INTEGRITY_SECRET
    : process.env.WOMPI_INTEGRITY_SECRET;
  if (!integritySecret) {
    return res.status(503).json({error: 'WOMPI_INTEGRITY_SECRET no configurado'});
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

  let authoritativeAmount = amountInCents;
  if (supabaseAdmin) {
    const {data: saleRow} = await supabaseAdmin
      .from('ventas')
      .select('total, estado')
      .eq('id', reference.trim())
      .maybeSingle();
    if (!saleRow) {
      return res.status(404).json({error: 'Pedido no encontrado para generar firma'});
    }
    if (saleRow.estado === 'Pagada') {
      return res.status(409).json({error: 'Este pedido ya figura como pagado'});
    }
    const expectedCents = Math.round(Number(saleRow.total) * 100);
    if (expectedCents <= 0 || expectedCents !== amountInCents) {
      return res.status(400).json({error: 'El monto no coincide con el pedido registrado'});
    }
    authoritativeAmount = expectedCents;
  }

  const raw = `${reference.trim()}${authoritativeAmount}COP${integritySecret}`;
  const signature = crypto.createHash('sha256').update(raw).digest('hex');
  res.json({signature, amountInCents: authoritativeAmount});
});

// Verificación de estado de transacción Wompi al volver del checkout
app.get('/api/wompi/transactions/:id', async (req, res) => {
  const txId = String(req.params.id || '').trim();
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(txId)) {
    return res.status(400).json({error: 'ID de transacción inválido'});
  }
  const useSandbox = req.query.sandbox === '1';
  const baseApi = useSandbox ? 'https://sandbox.wompi.co/v1' : 'https://production.wompi.co/v1';
  const privKey = useSandbox
    ? process.env.WOMPI_TEST_PRIVATE_KEY || process.env.WOMPI_PRIVATE_KEY
    : process.env.WOMPI_PRIVATE_KEY;

  try {
    const headers = {};
    if (privKey) {
      headers.Authorization = `Bearer ${privKey}`;
    }
    const wompiRes = await fetch(`${baseApi}/transactions/${encodeURIComponent(txId)}`, {
      headers,
    });
    const body = await wompiRes.json();
    const tx = body?.data;
    if (!wompiRes.ok || !tx) {
      return res.status(502).json({error: 'No se pudo consultar la transacción en Wompi'});
    }

    const txRef = typeof tx.reference === 'string' ? tx.reference.trim() : '';
    const txStatus = typeof tx.status === 'string' ? tx.status : 'PENDING';
    const txCents = Number(tx.amount_in_cents || 0);

    const txCurrency = typeof tx.currency === 'string' ? tx.currency.toUpperCase() : 'COP';
    if (txStatus === 'APPROVED' && txCurrency === 'COP' && txRef && supabaseAdmin) {
      const {data: saleRow} = await supabaseAdmin
        .from('ventas')
        .select('id, total, estado')
        .eq('id', txRef)
        .maybeSingle();
      if (saleRow && txCents >= Math.round(Number(saleRow.total) * 100) && saleRow.estado !== 'Pagada') {
        await supabaseAdmin.from('ventas').update({estado: 'Pagada'}).eq('id', txRef);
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
  const eventsSecret = process.env.WOMPI_EVENTS_SECRET;
  if (!eventsSecret) {
    return res.status(503).json({error: 'WOMPI_EVENTS_SECRET no configurado'});
  }
  const payload = req.body || {};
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

  const isValid = crypto.timingSafeEqual(
    Buffer.from(expectedHex, 'hex'),
    Buffer.from(incomingChecksum, 'hex')
  );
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
    typeof tx.reference === 'string' &&
    supabaseAdmin
  ) {
    const ref = tx.reference.trim();
    const {data: saleRow} = await supabaseAdmin
      .from('ventas')
      .select('id, total')
      .eq('id', ref)
      .maybeSingle();
    if (saleRow && Number(tx.amount_in_cents || 0) >= Math.round(Number(saleRow.total) * 100)) {
      await supabaseAdmin.from('ventas').update({estado: 'Pagada'}).eq('id', ref);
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

    if (mode === 'admin' && supabaseAdmin) {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        return res.status(401).json({error: 'Inicia sesión para usar el Copiloto Admin.'});
      }
      const {data: authData, error: authErr} = await supabaseAdmin.auth.getUser(token);
      if (authErr || !authData.user) {
        return res.status(401).json({error: 'Sesión inválida para usar el Copiloto Admin.'});
      }
    }

    const ctx = body.context || {};
    const validIds = new Set();
    let systemInstruction = '';

    if (mode === 'storefront') {
      const products = Array.isArray(ctx.productos) ? ctx.productos.slice(0, 60) : [];
      const catalogLines = products
        .filter((p) => p && typeof p.id === 'string' && typeof p.nombre === 'string')
        .map((p) => {
          const id = sanitizeAiStr(p.id, 64);
          validIds.add(id);
          return `- [ID:${id}] ${sanitizeAiStr(p.nombre, 90)} | Cat: ${sanitizeAiStr(p.cat, 40)} | Precio: ${fmtCopRender(sanitizeAiNum(p.precio))} COP | Stock: ${Math.max(0, Math.round(sanitizeAiNum(p.stock)))} ud(s)${p.desc ? ` | ${sanitizeAiStr(p.desc, 140)}` : ''}`;
        });
      const couponRule = ctx.cuponActivo
        ? `Cupón "${sanitizeAiStr(ctx.cuponCodigo, 30)}" (${sanitizeAiNum(ctx.cuponPorcentaje)}% desde ${fmtCopRender(sanitizeAiNum(ctx.cuponMinimo))} COP). ${ctx.acumularCuponYEnvioGratis ? 'Combinable con envío gratis.' : 'No combinable con envío gratis.'}`
        : 'Sin cupón activo.';
      systemInstruction = [
        `Eres el Asistente de Ventas de "${sanitizeAiStr(ctx.empresaNombre || "YA'BI Store", 80)}" en ${sanitizeAiStr(ctx.ciudad || 'Colombia', 50)}.`,
        `Responde en español claro, cercano y en texto plano sin Markdown (máximo 90 palabras).`,
        `Usa SOLO el catálogo y tarifas indicadas. Si recomiendas productos, devuelve sus IDs exactos en recommendedProductIds.`,
        `Envío gratis: ${sanitizeAiNum(ctx.envioGratisDesde) > 0 ? `desde ${fmtCopRender(sanitizeAiNum(ctx.envioGratisDesde))} COP` : 'NO hay envío gratis automático configurado; aplican tarifas según ciudad destino'}. Cupón: ${couponRule}`,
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
      if (/503|UNAVAILABLE|high demand|overloaded|TimeoutError|AbortError|timed out/i.test(primaryMsg)) {
        response = await callRenderModel('gemini-3.5-flash-lite');
      } else {
        throw primaryErr;
      }
    }

    const parsed = JSON.parse((response.text ?? '{}').trim() || '{}');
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
    return res.status(status).json({
      error:
        status === 429
          ? 'Límite temporal de consultas alcanzado. Espera unos segundos e intenta nuevamente.'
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

    let actor = {uid: 'local-operator', email: 'operador@render', rol: 'superadmin', empresaId: ''};
    if (supabaseAdmin) {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        return res.status(401).json({error: 'Inicia sesión para usar el Ecosistema IA.'});
      }
      const {data: authData, error: authErr} = await supabaseAdmin.auth.getUser(token);
      if (authErr || !authData.user) {
        return res.status(401).json({error: 'Sesión inválida para usar el Ecosistema IA.'});
      }
      const {data: prof} = await supabaseAdmin
        .from('usuarios')
        .select('rol, empresa_id, email')
        .eq('uid', authData.user.id)
        .maybeSingle();
      actor = {
        uid: authData.user.id,
        email: prof?.email || authData.user.email || '',
        rol: prof?.rol || 'vendedor',
        empresaId: prof?.empresa_id || '',
      };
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
    if (actor.rol !== 'superadmin' && actor.empresaId && targetEmp && actor.empresaId !== targetEmp) {
      return res.status(403).json({error: 'No autorizado para consultar otra empresa.'});
    }

    const policy = body.policy && typeof body.policy === 'object' ? body.policy : {};
    if (policy.enabled === false) {
      return res.status(403).json({error: `El agente "${agentId}" está deshabilitado por política.`});
    }

    const policyLevel = Math.min(3, Math.max(1, Math.round(sanitizeAiNum(policy.maxPermissionLevel || 3))));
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
      if (/503|UNAVAILABLE|high demand|overloaded|TimeoutError|AbortError|timed out/i.test(msg)) {
        response = await callEco('gemini-3.5-flash-lite');
      } else {
        throw primaryErr;
      }
    }

    const parsed = JSON.parse((response.text ?? '{}').trim() || '{}');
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

    return res.json({
      agentId,
      reply: sanitizeAiStr(parsed.reply, 2500) || 'Consulta procesada.',
      delegatedAgents: Array.isArray(parsed.delegatedAgents)
        ? parsed.delegatedAgents.map((a) => sanitizeAiStr(a, 24)).filter((a) => validAgents.has(a) && a !== 'director').slice(0, 6)
        : [],
      copyDraft: sanitizeAiStr(parsed.copyDraft, 1800),
      suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps)
        ? parsed.suggestedFollowUps.map((q) => sanitizeAiStr(q, 100)).filter(Boolean).slice(0, 3)
        : [],
      proposedActions,
      actor: {uid: actor.uid, email: actor.email, rol: actor.rol},
      usage: {promptTokens, outputTokens, totalTokens, estimatedCostUsd},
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
    return res.status(status).json({
      error:
        status === 429
          ? 'Límite temporal de consultas alcanzado. Intenta en unos segundos.'
          : status === 503
          ? 'El servicio de IA está con alta demanda. Intenta de nuevo en unos segundos.'
          : status === 403
          ? 'La clave GEMINI_API_KEY es inválida o no tiene permisos.'
          : 'No se pudo completar la operación del Ecosistema IA.',
    });
  }
});

app.post('/api/ai-ecosystem/cron', (req, res) => {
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
  return res.json({ok: true, ranAt: new Date().toISOString()});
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
