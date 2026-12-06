import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import {createClient} from '@supabase/supabase-js';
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

app.listen(port, '0.0.0.0', () => {
  console.log(`YA'BI Store Render API escuchando en puerto ${port}`);
});
