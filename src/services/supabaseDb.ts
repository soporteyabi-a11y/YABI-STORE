import {
  DEMO_EMPRESA,
  isDemoBanner,
  isDemoCustomer,
  isDemoProduct,
  isDemoPurchase,
  isDemoReview,
  isDemoSale,
  isDemoSupplier,
  isDemoTicket,
  stripDemoFromEmpresaConfig,
} from '../data/demoSeed';
import type {
  Customer,
  EmpresaConfig,
  EmpresaShippingConfig,
  Product,
  Purchase,
  Sale,
  StoreBanner,
  StoreReview,
  Supplier,
  SupportTicket,
  UserProfile,
} from '../types/yabi';
import {optimizeImageForUpload} from '../utils/imageOptimizer';
import {triggerImmediateUpdateCheck} from '../utils/appAutoUpdate';
import {evaluateSubscriptionStatus} from '../utils/subscriptionTrial';
import {createClient} from '@supabase/supabase-js';
import {renderApiUrl, supabase, supabaseAnonKey, supabaseUrl} from './supabaseClient';
import type {LiveSyncCallbacks} from './yabiDb';

export interface AuthSessionUser {
  uid: string;
  displayName?: string | null;
  email?: string | null;
}

function getClient() {
  if (!supabase) {
    throw new Error('Supabase no configurado (faltan VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY)');
  }
  return supabase;
}

function normalizeCommercialRpcErrorMessage(
  err: {code?: string; message?: string} | null | undefined,
  fallbackMessage: string
): string {
  const msg = String(err?.message || '').trim();
  const maintMatch = msg.match(/MANTENIMIENTO_IA:\s*(.+)/i);
  if (maintMatch) {
    return `Módulo de acciones IA en mantenimiento temporal: ${maintMatch[1].trim()}`;
  }
  const outdatedMatch = msg.match(/CLIENTE_DESACTUALIZADO:\s*(.+)/i);
  if (outdatedMatch) {
    void triggerImmediateUpdateCheck({forceReload: true});
    return outdatedMatch[1].trim();
  }
  return msg || fallbackMessage;
}

function mapEmpresa(row: Record<string, unknown>): EmpresaConfig {
  const shippingCfg =
    row.shipping_config && typeof row.shipping_config === 'object'
      ? (row.shipping_config as EmpresaShippingConfig)
      : undefined;
  const rawLogo =
    row.logo_url !== undefined
      ? row.logo_url
        ? String(row.logo_url)
        : ''
      : shippingCfg?.logoUrl;
  return {
    id: String(row.id || 'EMP001'),
    nombre: String(row.nombre || 'YA’BI Store'),
    logoUrl: rawLogo !== undefined ? String(rawLogo) : undefined,
    nit: row.nit ? String(row.nit) : undefined,
    direccion: row.direccion ? String(row.direccion) : undefined,
    ciudad: row.ciudad ? String(row.ciudad) : undefined,
    telefono: row.telefono ? String(row.telefono) : undefined,
    whatsapp: row.whatsapp ? String(row.whatsapp) : undefined,
    instagram: row.instagram ? String(row.instagram) : undefined,
    facebook: row.facebook ? String(row.facebook) : undefined,
    wompiPublicKey: row.wompi_public_key ? String(row.wompi_public_key) : undefined,
    wompiLink: row.wompi_link ? String(row.wompi_link) : undefined,
    nequiNumero: row.nequi_numero ? String(row.nequi_numero) : undefined,
    llaveBreB: row.llave_breb ? String(row.llave_breb) : undefined,
    bancoInfo: row.banco_info ? String(row.banco_info) : undefined,
    pagoContraEntrega: row.pago_contra_entrega !== false,
    shippingConfig: shippingCfg,
    iva: row.iva !== null && row.iva !== undefined ? Number(row.iva) : 0,
    plan: (row.plan as EmpresaConfig['plan']) || 'Pro',
    color: row.color ? String(row.color) : '#00C8FF',
    activa: row.activa !== false,
    suscripcionEstado:
      row.suscripcion_estado === 'prueba' ||
      row.suscripcion_estado === 'pausada' ||
      row.suscripcion_estado === 'activa'
        ? row.suscripcion_estado
        : undefined,
    pruebaFin: row.prueba_fin ? String(row.prueba_fin) : undefined,
    pagadoHasta: row.pagado_hasta ? String(row.pagado_hasta) : undefined,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

function mapProduct(row: Record<string, unknown>): Product {
  const rawImgs = Array.isArray(row.imgs)
    ? row.imgs.map((v) => String(v || '').trim()).filter(Boolean)
    : [];
  const primaryRowImg = row.img ? String(row.img).trim() : '';
  const mergedImgs = Array.from(
    new Set([...(primaryRowImg ? [primaryRowImg] : []), ...rawImgs].filter(Boolean))
  );
  // Preserve gallery order when row.imgs already has items
  const orderedImgs =
    rawImgs.length > 0
      ? Array.from(new Set([...rawImgs, ...(primaryRowImg ? [primaryRowImg] : [])]))
      : mergedImgs;
  return {
    id: String(row.id),
    nombre: String(row.nombre || ''),
    sku: String(row.sku || ''),
    cat: String(row.cat || 'General'),
    precio: Number(row.precio || 0),
    costo: Number(row.costo || 0),
    stock: Number(row.stock || 0),
    minStock: Number(row.min_stock ?? 5),
    proveedor: row.proveedor ? String(row.proveedor) : undefined,
    img: orderedImgs[0] || undefined,
    imgs: orderedImgs.length > 0 ? orderedImgs : undefined,
    estado:
      String(row.estado || '').trim().toLowerCase() === 'inactivo' ? 'Inactivo' : 'Activo',
    desc: row.descripcion ? String(row.descripcion) : undefined,
    destacado: Boolean(row.destacado),
  };
}

function mapCustomer(row: Record<string, unknown>): Customer {
  return {
    id: String(row.id),
    nombre: String(row.nombre || ''),
    email: String(row.email || ''),
    tel: String(row.tel || ''),
    ciudad: String(row.ciudad || ''),
    dir: String(row.dir || ''),
    estado: (row.estado as Customer['estado']) || 'Activo',
  };
}

function mapSupplier(row: Record<string, unknown>): Supplier {
  return {
    id: String(row.id),
    empresa: String(row.empresa || ''),
    nit: String(row.nit || ''),
    contacto: String(row.contacto || ''),
    email: String(row.email || ''),
    tel: String(row.tel || ''),
    dir: row.dir ? String(row.dir) : undefined,
    cat: String(row.cat || 'General'),
    plazo: String(row.plazo || '30 días'),
    saldo: Number(row.saldo || 0),
    estado: (row.estado as Supplier['estado']) || 'Activo',
  };
}

function mapPurchase(row: Record<string, unknown>): Purchase {
  return {
    id: String(row.id),
    orden: String(row.orden || ''),
    proveedor: String(row.proveedor || ''),
    productoId: String(row.producto_id || ''),
    producto: String(row.producto || ''),
    qty: Number(row.qty || 1),
    costo: Number(row.costo || 0),
    total: Number(row.total || 0),
    fecha: String(row.fecha || '').slice(0, 10),
    estado: (row.estado as Purchase['estado']) || 'Pendiente',
    notas: row.notas ? String(row.notas) : undefined,
  };
}

function mapBanner(row: Record<string, unknown>): StoreBanner {
  return {
    id: String(row.id),
    titulo: String(row.titulo || ''),
    subtitulo: String(row.subtitulo || ''),
    img: String(row.img || ''),
    cta: row.cta ? String(row.cta) : undefined,
    estado: (row.estado as StoreBanner['estado']) || 'Activo',
  };
}

function mapSale(row: Record<string, unknown>): Sale {
  const rawNotas = row.notas ? String(row.notas) : '';
  const retMatch = rawNotas.match(/\[RET:([01])(?:\|([^\]]*))?\]/);
  const envioMatch = rawNotas.match(/\[ENVIO:(\d+)\|([^|\]]*)\|(\d*)\]/);
  const cleanNotas = rawNotas
    .replace(/\s*\[RET:[01](?:\|[^\]]*)?\]/g, '')
    .replace(/\s*\[ENVIO:\d+\|[^|\]]*\|\d*\]/g, '')
    .trim();
  const hasStockCol =
    row.stock_reingresado !== undefined && row.stock_reingresado !== null;
  const stockReingresado = hasStockCol
    ? Boolean(row.stock_reingresado)
    : retMatch
    ? retMatch[1] === '1'
    : false;
  const motivoDevolucion = row.motivo_devolucion
    ? String(row.motivo_devolucion)
    : retMatch && retMatch[2]
    ? retMatch[2].trim()
    : undefined;
  const envio =
    row.envio !== undefined && row.envio !== null
      ? Number(row.envio || 0)
      : envioMatch
      ? Number(envioMatch[1] || 0)
      : undefined;
  const ciudadDestino = row.ciudad_destino
    ? String(row.ciudad_destino)
    : envioMatch && envioMatch[2]
    ? envioMatch[2].trim()
    : undefined;
  const distanciaKm =
    row.distancia_km !== undefined && row.distancia_km !== null
      ? Number(row.distancia_km)
      : envioMatch && envioMatch[3]
      ? Number(envioMatch[3])
      : undefined;

  return {
    id: String(row.id),
    orden: String(row.orden || ''),
    clienteId: row.cliente_id ? String(row.cliente_id) : undefined,
    cliente: String(row.cliente || 'Mostrador'),
    productoId: String(row.producto_id || ''),
    producto: String(row.producto || ''),
    items: Array.isArray(row.items) ? (row.items as Sale['items']) : undefined,
    precio: Number(row.precio || 0),
    qty: Number(row.qty || 1),
    desc: Number(row.descuento || 0),
    envio,
    ciudadDestino,
    distanciaKm,
    total: Number(row.total || 0),
    costoTotal: row.costo_total !== null && row.costo_total !== undefined ? Number(row.costo_total) : undefined,
    pago: (row.pago as Sale['pago']) || 'Efectivo',
    fecha: String(row.fecha || '').slice(0, 10),
    hora: row.hora ? String(row.hora) : undefined,
    estado: (row.estado as Sale['estado']) || 'Pagada',
    motivoDevolucion,
    stockReingresado,
    transportadora: row.transportadora ? String(row.transportadora) : undefined,
    guia: row.guia ? String(row.guia) : undefined,
    vendedor: row.vendedor ? String(row.vendedor) : undefined,
    notas: cleanNotas || undefined,
    origen: (row.origen as Sale['origen']) || 'POS',
  };
}

function mapTicket(row: Record<string, unknown>): SupportTicket {
  return {
    id: String(row.id),
    empresaId: String(row.empresa_id || 'EMP001'),
    asunto: String(row.asunto || 'Soporte'),
    mensaje: String(row.mensaje || ''),
    prioridad: (row.prioridad as SupportTicket['prioridad']) || 'Media',
    estado: (row.estado as SupportTicket['estado']) || 'Abierto',
    fecha: String(row.fecha || '').slice(0, 10),
    creadoPor: row.creado_por ? String(row.creado_por) : undefined,
    respuesta: row.respuesta ? String(row.respuesta) : undefined,
  };
}

function mapReview(row: Record<string, unknown>): StoreReview {
  const rawRating = Math.round(Number(row.calificacion) || 5);
  const clampedRating = Math.min(5, Math.max(1, rawRating)) as StoreReview['calificacion'];
  const rawEstado = String(row.estado || 'Pendiente');
  const estado: StoreReview['estado'] =
    rawEstado === 'Aprobada' || rawEstado === 'Oculta' ? rawEstado : 'Pendiente';
  return {
    id: String(row.id),
    empresaId: String(row.empresa_id || 'EMP001'),
    productoId: row.producto_id ? String(row.producto_id) : undefined,
    productoNombre: row.producto_nombre ? String(row.producto_nombre) : undefined,
    clienteNombre: String(row.cliente_nombre || 'Cliente'),
    calificacion: clampedRating,
    comentario: String(row.comentario || ''),
    estado,
    respuestaAdmin: row.respuesta_admin ? String(row.respuesta_admin) : undefined,
    fecha: String(row.fecha || '').slice(0, 10),
  };
}

function isMissingResenasTableError(err: {code?: string; message?: string} | null | undefined): boolean {
  if (!err) return false;
  if (err.code === '42P01' || err.code === 'PGRST205') return true;
  return /resenas.*does not exist|Could not find the table.*resenas/i.test(err.message || '');
}

function mapEmployee(row: Record<string, unknown>): UserProfile {
  const uid = String(row.uid || '');
  return {
    uid,
    id: uid,
    nombre: String(row.nombre || ''),
    email: String(row.email || ''),
    rol: (row.rol as UserProfile['rol']) || 'vendedor',
    empresaId: String(row.empresa_id || 'EMP001'),
  };
}

export const supabaseAuth = {
  subscribe: (
    cb: (user: AuthSessionUser | null) => void,
    onPasswordRecovery?: () => void
  ): (() => void) => {
    const sb = getClient();
    const toUser = (u: {id: string; email?: string; user_metadata?: Record<string, unknown>} | null): AuthSessionUser | null =>
      u
        ? {
            uid: u.id,
            displayName: (u.user_metadata?.nombre as string | undefined) || u.email || null,
            email: u.email || null,
          }
        : null;

    sb.auth.getSession().then(({data}) => cb(toUser(data.session?.user ?? null)));
    const {data} = sb.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        onPasswordRecovery?.();
      }
      cb(toUser(session?.user ?? null));
    });
    return () => data.subscription.unsubscribe();
  },
  login: async (email: string, pass: string) => {
    const sb = getClient();
    const {data, error} = await sb.auth.signInWithPassword({
      email: email.trim(),
      password: pass,
    });
    if (error) throw error;
    return data;
  },
  registerOwner: async (payload: {
    email: string;
    password: string;
    nombreDueno: string;
    nombreTienda: string;
    nit?: string;
    direccion?: string;
    ciudad?: string;
    telefono?: string;
    iva?: number;
  }): Promise<{needsEmailConfirmation: boolean}> => {
    const sb = getClient();
    const redirectOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : undefined;
    const {data, error} = await sb.auth.signUp({
      email: payload.email.trim(),
      password: payload.password,
      options: {
        emailRedirectTo: redirectOrigin,
        data: {
          nombre: payload.nombreDueno.trim(),
          owner_bootstrap: true,
          nombre_tienda: payload.nombreTienda.trim(),
          nit: payload.nit?.trim() || '',
          direccion: payload.direccion?.trim() || '',
          ciudad: payload.ciudad?.trim() || '',
          telefono: payload.telefono?.trim() || '',
          iva: Number(payload.iva ?? 0),
        },
      },
    });
    if (error) throw error;
    if (!data.session) {
      return {needsEmailConfirmation: true};
    }
    const {error: rpcErr} = await sb.rpc('registrar_dueno_yabi', {
      p_empresa_id: 'EMP001',
      p_nombre_tienda: payload.nombreTienda.trim() || "DIGITAL YA'BI",
      p_nombre_dueno: payload.nombreDueno.trim() || 'Propietario',
      p_nit: payload.nit?.trim() || null,
      p_direccion: payload.direccion?.trim() || null,
      p_ciudad: payload.ciudad?.trim() || null,
      p_telefono: payload.telefono?.trim() || null,
      p_iva: Number(payload.iva ?? 0),
    });
    if (rpcErr) throw rpcErr;
    return {needsEmailConfirmation: false};
  },
  registerSubscriber: async (payload: {
    email: string;
    password: string;
    nombreAdmin: string;
    nombreTienda: string;
    plan: NonNullable<EmpresaConfig['plan']>;
    nit?: string;
    direccion?: string;
    ciudad?: string;
    telefono?: string;
    iva?: number;
  }): Promise<{needsEmailConfirmation: boolean; empresaId?: string}> => {
    const sb = getClient();
    const redirectOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : undefined;
    const {data, error} = await sb.auth.signUp({
      email: payload.email.trim(),
      password: payload.password,
      options: {
        emailRedirectTo: redirectOrigin,
        data: {
          nombre: payload.nombreAdmin.trim(),
          subscriber_bootstrap: true,
          nombre_tienda: payload.nombreTienda.trim(),
          plan: payload.plan || 'Pro',
          nit: payload.nit?.trim() || '',
          direccion: payload.direccion?.trim() || '',
          ciudad: payload.ciudad?.trim() || '',
          telefono: payload.telefono?.trim() || '',
          iva: Number(payload.iva ?? 0),
        },
      },
    });
    if (error) throw error;
    if (!data.session) {
      return {needsEmailConfirmation: true};
    }
    const {data: empId, error: rpcErr} = await sb.rpc('registrar_suscriptor_yabi', {
      p_nombre_tienda: payload.nombreTienda.trim(),
      p_nombre_admin: payload.nombreAdmin.trim() || 'Administrador',
      p_plan: payload.plan || 'Pro',
      p_nit: payload.nit?.trim() || null,
      p_direccion: payload.direccion?.trim() || null,
      p_ciudad: payload.ciudad?.trim() || null,
      p_telefono: payload.telefono?.trim() || null,
      p_iva: Number(payload.iva ?? 0),
    });
    if (rpcErr) throw rpcErr;
    return {needsEmailConfirmation: false, empresaId: empId ? String(empId) : undefined};
  },
  resendConfirmation: async (email: string) => {
    const sb = getClient();
    const redirectOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : undefined;
    const {error} = await sb.auth.resend({
      type: 'signup',
      email: email.trim(),
      options: {
        emailRedirectTo: redirectOrigin,
      },
    });
    if (error) throw error;
  },
  logout: async () => {
    const sb = getClient();
    await sb.auth.signOut();
  },
  resetPassword: async (email: string) => {
    const sb = getClient();
    const redirectOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : undefined;
    const {error} = await sb.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: redirectOrigin,
    });
    if (error) throw error;
  },
  updatePassword: async (newPassword: string): Promise<void> => {
    const sb = getClient();
    const {error} = await sb.auth.updateUser({
      password: newPassword,
    });
    if (error) throw error;
  },
  claimOwnerAccount: async (payload: {
    nombreTienda?: string;
    nombreDueno?: string;
    nit?: string;
    direccion?: string;
    ciudad?: string;
    telefono?: string;
    iva?: number;
  }): Promise<void> => {
    const sb = getClient();
    const {error: rpcErr} = await sb.rpc('registrar_dueno_yabi', {
      p_empresa_id: 'EMP001',
      p_nombre_tienda: payload.nombreTienda?.trim() || "DIGITAL YA'BI",
      p_nombre_dueno: payload.nombreDueno?.trim() || 'Propietario',
      p_nit: payload.nit?.trim() || null,
      p_direccion: payload.direccion?.trim() || null,
      p_ciudad: payload.ciudad?.trim() || null,
      p_telefono: payload.telefono?.trim() || null,
      p_iva: Number(payload.iva ?? 0),
    });
    if (rpcErr) throw rpcErr;
  },
};

export async function loadUserContextSupabase(uid: string): Promise<{
  profile: UserProfile | null;
  empresa: EmpresaConfig;
  setupWarning?: string;
  ownerSuggested?: boolean;
  unlinkedAccount?: boolean;
}> {
  const sb = getClient();
  let setupWarning: string | undefined;

  let {data: userRow, error: userErr} = await sb
    .from('usuarios')
    .select('*')
    .eq('uid', uid)
    .maybeSingle();

  if (userErr) {
    setupWarning = `No se pudo leer la tabla usuarios en Supabase (${userErr.message}). Ejecuta el SQL de Configuración → Copiar Solo Tablas (20 KB) en Supabase → SQL Editor.`;
  }

  let ownerSuggested = false;

  if (!userRow) {
    const {data: authData} = await sb.auth.getUser();
    const meta = authData.user?.user_metadata as Record<string, unknown> | undefined;
    ownerSuggested = Boolean(meta?.owner_bootstrap);

    if (meta?.owner_bootstrap) {
      const {error: rpcErr} = await sb.rpc('registrar_dueno_yabi', {
        p_empresa_id: 'EMP001',
        p_nombre_tienda: String(meta.nombre_tienda || "DIGITAL YA'BI"),
        p_nombre_dueno: String(meta.nombre || 'Propietario'),
        p_nit: meta.nit ? String(meta.nit) : null,
        p_direccion: meta.direccion ? String(meta.direccion) : null,
        p_ciudad: meta.ciudad ? String(meta.ciudad) : null,
        p_telefono: meta.telefono ? String(meta.telefono) : null,
        p_iva: Number(meta.iva ?? 0),
      });
      if (rpcErr) {
        setupWarning = rpcErr.message.includes('registrar_dueno_yabi')
          ? 'Falta ejecutar el SQL en Supabase (Configuración → Copiar Solo Tablas 20 KB) para activar DIGITAL YA’BI con Plan Oro ($0).'
          : `No se pudo completar el registro de propietario: ${rpcErr.message}`;
      } else {
        const retry = await sb.from('usuarios').select('*').eq('uid', uid).maybeSingle();
        userRow = retry.data;
        if (userRow) setupWarning = undefined;
      }
    } else if (meta?.subscriber_bootstrap) {
      const {error: rpcErr} = await sb.rpc('registrar_suscriptor_yabi', {
        p_nombre_tienda: String(meta.nombre_tienda || 'Nueva Tienda'),
        p_nombre_admin: String(meta.nombre || 'Administrador'),
        p_plan: String(meta.plan || 'Pro'),
        p_nit: meta.nit ? String(meta.nit) : null,
        p_direccion: meta.direccion ? String(meta.direccion) : null,
        p_ciudad: meta.ciudad ? String(meta.ciudad) : null,
        p_telefono: meta.telefono ? String(meta.telefono) : null,
        p_iva: Number(meta.iva ?? 0),
      });
      if (rpcErr) {
        setupWarning = rpcErr.message.includes('registrar_suscriptor_yabi')
          ? 'Falta ejecutar el SQL en Supabase (Configuración → Copiar Solo Tablas 20 KB) para activar suscripciones multi-empresa.'
          : `No se pudo activar tu tienda suscriptora: ${rpcErr.message}`;
      } else {
        const retry = await sb.from('usuarios').select('*').eq('uid', uid).maybeSingle();
        userRow = retry.data;
        if (userRow) setupWarning = undefined;
      }
    }
  }

  const profile = userRow ? mapEmployee(userRow) : null;
  const empresaId =
    profile?.empresaId && profile.empresaId !== '__super__' && profile.empresaId !== '__default__'
      ? profile.empresaId
      : 'EMP001';

  const {data: empRow} = await sb
    .from('empresas')
    .select('*')
    .eq('id', empresaId)
    .maybeSingle();

  const empresa = empRow ? mapEmpresa(empRow) : {...DEMO_EMPRESA, id: empresaId};
  return {
    profile,
    empresa,
    setupWarning,
    ownerSuggested,
    unlinkedAccount: !userRow,
  };
}

export function subscribeEmpresasListSupabase(
  isSuperAdmin: boolean,
  assignedEmpresaId: string,
  onEmpresas: (list: EmpresaConfig[]) => void
): () => void {
  const sb = getClient();
  let disposed = false;

  const hydrate = async () => {
    try {
      const q = isSuperAdmin
        ? sb.from('empresas').select('*').order('id', {ascending: true})
        : sb.from('empresas').select('*').eq('id', assignedEmpresaId);
      const {data, error} = await q;
      if (!disposed && !error && data) {
        onEmpresas(data.map(mapEmpresa));
      }
    } catch {
      // ignore transient fetch issues
    }
  };

  hydrate();

  const channel = sb
    .channel(`yabi-empresas-list-${isSuperAdmin ? 'super' : assignedEmpresaId}`)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'empresas'}, () => hydrate())
    .subscribe();

  return () => {
    disposed = true;
    sb.removeChannel(channel);
  };
}

export function subscribeEmpresaRealtimeSupabase(
  empresaId: string,
  isSuperAdmin: boolean,
  callbacks: LiveSyncCallbacks
): () => void {
  const sb = getClient();
  let disposed = false;
  let hydrateTimer: ReturnType<typeof setTimeout> | null = null;
  let isHydrating = false;
  let rehydrateQueued = false;

  const hydrate = async () => {
    if (disposed) return;
    if (isHydrating) {
      rehydrateQueued = true;
      return;
    }
    isHydrating = true;
    try {
      const corePromise = Promise.all([
        sb.from('empresas').select('*').eq('id', empresaId).maybeSingle(),
        sb.from('productos').select('*').eq('empresa_id', empresaId),
        sb.from('banners').select('*').eq('empresa_id', empresaId),
      ]);
      const adminPromise = Promise.all([
        sb.from('clientes').select('*').eq('empresa_id', empresaId),
        sb.from('proveedores').select('*').eq('empresa_id', empresaId),
        sb.from('compras').select('*').eq('empresa_id', empresaId).order('fecha', {ascending: false}),
        sb.from('ventas').select('*').eq('empresa_id', empresaId).order('fecha', {ascending: false}),
        isSuperAdmin
          ? sb.from('usuarios').select('*')
          : sb.from('usuarios').select('*').eq('empresa_id', empresaId),
        isSuperAdmin
          ? sb.from('soporte').select('*').order('fecha', {ascending: false})
          : sb.from('soporte').select('*').eq('empresa_id', empresaId).order('fecha', {ascending: false}),
        sb
          .from('resenas')
          .select('*')
          .eq('empresa_id', empresaId)
          .order('fecha', {ascending: false}),
      ]);

      const [empRes, prodRes, banRes] = await corePromise;
      if (disposed) return;
      if (empRes.data) callbacks.onEmpresa(mapEmpresa(empRes.data));
      if (prodRes.data) callbacks.onProducts(prodRes.data.map(mapProduct));
      if (banRes.data) callbacks.onBanners(banRes.data.map(mapBanner));
      if (!empRes.error && !prodRes.error) {
        callbacks.onSyncStatus(true);
      }

      const [custRes, supRes, purRes, saleRes, empUsersRes, tktRes, revRes] = await adminPromise;
      if (disposed) return;
      if (custRes.data) callbacks.onCustomers(custRes.data.map(mapCustomer));
      if (supRes.data) callbacks.onSuppliers(supRes.data.map(mapSupplier));
      if (purRes.data) callbacks.onPurchases(purRes.data.map(mapPurchase));
      if (saleRes.data) callbacks.onSales(saleRes.data.map(mapSale));
      if (empUsersRes.data) callbacks.onEmployees(empUsersRes.data.map(mapEmployee));
      if (tktRes.data) callbacks.onTickets(tktRes.data.map(mapTicket));
      if (!revRes.error && revRes.data) callbacks.onReviews(revRes.data.map(mapReview));

      const anyErr =
        empRes.error || prodRes.error || saleRes.error || custRes.error || purRes.error;
      callbacks.onSyncStatus(!anyErr);
    } catch {
      if (!disposed) callbacks.onSyncStatus(false);
    } finally {
      isHydrating = false;
      if (!disposed && rehydrateQueued) {
        rehydrateQueued = false;
        scheduleHydrate();
      }
    }
  };

  const scheduleHydrate = () => {
    if (disposed) return;
    if (hydrateTimer) clearTimeout(hydrateTimer);
    hydrateTimer = setTimeout(() => {
      hydrateTimer = null;
      void hydrate();
    }, 250);
  };

  void hydrate();

  const soporteFilter = isSuperAdmin
    ? ({event: '*', schema: 'public', table: 'soporte'} as const)
    : ({event: '*', schema: 'public', table: 'soporte', filter: `empresa_id=eq.${empresaId}`} as const);
  const usuariosFilter = isSuperAdmin
    ? ({event: '*', schema: 'public', table: 'usuarios'} as const)
    : ({event: '*', schema: 'public', table: 'usuarios', filter: `empresa_id=eq.${empresaId}`} as const);

  const channel = sb
    .channel(`yabi-realtime-${empresaId}`)
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'empresas', filter: `id=eq.${empresaId}`},
      () => scheduleHydrate()
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'productos', filter: `empresa_id=eq.${empresaId}`},
      () => scheduleHydrate()
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'ventas', filter: `empresa_id=eq.${empresaId}`},
      () => scheduleHydrate()
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'compras', filter: `empresa_id=eq.${empresaId}`},
      () => scheduleHydrate()
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'clientes', filter: `empresa_id=eq.${empresaId}`},
      () => scheduleHydrate()
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'proveedores', filter: `empresa_id=eq.${empresaId}`},
      () => scheduleHydrate()
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'banners', filter: `empresa_id=eq.${empresaId}`},
      () => scheduleHydrate()
    )
    .on(
      'postgres_changes',
      {event: '*', schema: 'public', table: 'resenas', filter: `empresa_id=eq.${empresaId}`},
      () => scheduleHydrate()
    )
    .on('postgres_changes', soporteFilter, () => scheduleHydrate())
    .on('postgres_changes', usuariosFilter, () => scheduleHydrate())
    .subscribe((status) => {
      if (!disposed && status === 'SUBSCRIBED') {
        callbacks.onSyncStatus(true);
      }
    });

  return () => {
    disposed = true;
    if (hydrateTimer) {
      clearTimeout(hydrateTimer);
      hydrateTimer = null;
    }
    sb.removeChannel(channel);
  };
}

export async function loadPublicStorefrontSupabase(empresaId: string): Promise<{
  empresa: EmpresaConfig | null;
  products: Product[];
  banners: StoreBanner[];
  reviews: StoreReview[];
  hasCloudProducts: boolean;
  hasCloudBanners: boolean;
  hasCloudReviews: boolean;
}> {
  const sb = getClient();
  const [rpcEmpRes, rpcProdRes, banRes, revRes] = await Promise.all([
    sb.rpc('get_public_storefront_empresa', {p_empresa_id: empresaId}),
    sb.rpc('get_public_storefront_productos', {p_empresa_id: empresaId}),
    sb.from('banners').select('*').eq('empresa_id', empresaId).eq('estado', 'Activo'),
    sb
      .from('resenas')
      .select('*')
      .eq('empresa_id', empresaId)
      .eq('estado', 'Aprobada')
      .order('fecha', {ascending: false}),
  ]);

  if (rpcEmpRes.error) {
    throw rpcEmpRes.error;
  }
  const rawEmpRow: Record<string, unknown> | null =
    rpcEmpRes.data && typeof rpcEmpRes.data === 'object'
      ? (rpcEmpRes.data as Record<string, unknown>)
      : null;

  let loadedEmpresa = rawEmpRow ? mapEmpresa(rawEmpRow) : null;
  if (loadedEmpresa?.shippingConfig?.gastosOperativos) {
    loadedEmpresa = {
      ...loadedEmpresa,
      shippingConfig: {
        ...loadedEmpresa.shippingConfig,
        gastosOperativos: undefined,
      },
    };
  }

  if (loadedEmpresa && evaluateSubscriptionStatus(loadedEmpresa).isBlocked) {
    return {
      empresa: loadedEmpresa,
      products: [],
      banners: [],
      reviews: [],
      hasCloudProducts: false,
      hasCloudBanners: false,
      hasCloudReviews: false,
    };
  }

  let prodRows: Record<string, unknown>[] | null = null;
  let hasCloudProducts = false;
  if (!rpcProdRes.error) {
    prodRows = Array.isArray(rpcProdRes.data)
      ? (rpcProdRes.data as Record<string, unknown>[])
      : [];
    hasCloudProducts = true;
  } else {
    const missingProdRpc =
      /get_public_storefront_productos|could not find the function|schema cache|42883|PGRST202/i.test(
        `${rpcProdRes.error.code || ''} ${rpcProdRes.error.message || ''}`
      );
    if (missingProdRpc) {
      // Transición segura pre-SQL: proyección explícita sin costo, proveedor, min_stock ni updated_at
      const legacyProdRes = await sb
        .from('productos')
        .select('id,empresa_id,nombre,sku,cat,precio,stock,img,imgs,estado,descripcion,destacado')
        .eq('empresa_id', empresaId)
        .eq('estado', 'Activo');
      if (!legacyProdRes.error) {
        prodRows = (legacyProdRes.data || []) as Record<string, unknown>[];
        hasCloudProducts = true;
      }
    }
  }

  return {
    empresa: loadedEmpresa,
    products: prodRows ? prodRows.map((r) => mapProduct(r)) : [],
    banners: !banRes.error && banRes.data ? banRes.data.map((r) => mapBanner(r as Record<string, unknown>)) : [],
    reviews: !revRes.error && revRes.data ? revRes.data.map((r) => mapReview(r as Record<string, unknown>)) : [],
    hasCloudProducts,
    hasCloudBanners: !banRes.error,
    hasCloudReviews: !revRes.error,
  };
}

export interface SaleStockDelta {
  productoId?: string;
  sku?: string;
  nombre?: string;
  delta: number;
}

export interface ChangeSaleStatusResult {
  downgradedToCancel?: boolean;
  effectiveEstado: Sale['estado'];
  previousEstado?: Sale['estado'];
  transitioned?: boolean;
  alreadyInTargetState?: boolean;
  code?: string;
  motivo?: string;
  stockReingresado: boolean;
}

function stripReturnTagFromNotas(notas?: string): string {
  return String(notas || '')
    .replace(/\s*\[RET:[01](?:\|[^\]]*)?\]/g, '')
    .replace(/\s*\[ENVIO:\d+\|[^|\]]*\|\d*\]/g, '')
    .trim();
}

export async function saveSaleSupabase(empresaId: string, sale: Sale): Promise<void> {
  const sb = getClient();
  const cleanNotas = stripReturnTagFromNotas(sale.notas);
  const baseRow = {
    id: sale.id,
    empresa_id: empresaId,
    orden: sale.orden,
    cliente_id: sale.clienteId || null,
    cliente: sale.cliente,
    producto_id: sale.productoId || null,
    producto: sale.producto,
    items: sale.items || [],
    precio: sale.precio,
    qty: sale.qty,
    descuento: sale.desc,
    total: sale.total,
    costo_total: sale.costoTotal || 0,
    pago: sale.pago,
    fecha: sale.fecha,
    hora: sale.hora || null,
    estado: sale.estado,
    transportadora: sale.transportadora || null,
    guia: sale.guia || null,
    vendedor: sale.vendedor || null,
    notas: cleanNotas || null,
    origen: sale.origen || 'POS',
  };
  const {error} = await sb.from('ventas').upsert({
    ...baseRow,
    envio: Number(sale.envio || 0),
    ciudad_destino: sale.ciudadDestino || null,
    distancia_km: sale.distanciaKm !== undefined ? Math.round(sale.distanciaKm) : null,
    motivo_devolucion: sale.motivoDevolucion || null,
    stock_reingresado: Boolean(sale.stockReingresado),
  });
  if (error) {
    if (
      /motivo_devolucion|stock_reingresado|envio|ciudad_destino|distancia_km/i.test(
        error.message || ''
      )
    ) {
      const isReturned = sale.estado === 'Cancelada' || sale.estado === 'Devuelta';
      const safeMotivo = (sale.motivoDevolucion || '').replace(/\]/g, ')').trim();
      const retTag = isReturned
        ? `[RET:${sale.stockReingresado ? '1' : '0'}${safeMotivo ? `|${safeMotivo}` : ''}]`
        : '';
      const envioTag =
        sale.envio && sale.envio > 0
          ? `[ENVIO:${Math.round(sale.envio)}|${(sale.ciudadDestino || '').replace(/[|\]]/g, ' ')}|${sale.distanciaKm ?? ''}]`
          : '';
      const fallbackNotas =
        [cleanNotas, retTag, envioTag].filter(Boolean).join(' ') || null;
      const {error: fallbackErr} = await sb.from('ventas').upsert({
        ...baseRow,
        notas: fallbackNotas,
      });
      if (fallbackErr) throw fallbackErr;
      return;
    }
    throw error;
  }
}

export async function changeSaleStatusSupabase(
  empresaId: string,
  sale: Sale,
  restock: boolean,
  motivo?: string,
  updatedStocks?: {id: string; stock: number}[],
  stockDeltas?: SaleStockDelta[],
  actionId?: string
): Promise<ChangeSaleStatusResult> {
  const sb = getClient();
  const isReturned = sale.estado === 'Cancelada' || sale.estado === 'Devuelta';
  const effectiveRestock = isReturned ? restock : false;

  const {data: rpcResultData, error: rpcResultErr} = await sb.rpc(
    'cambiar_estado_venta_con_resultado_yabi',
    {
      p_empresa_id: empresaId,
      p_venta_id: sale.id,
      p_nuevo_estado: sale.estado,
      p_reingresar_stock: effectiveRestock,
      p_motivo: motivo || null,
      p_action_id: actionId || null,
    }
  );

  if (!rpcResultErr && rpcResultData && typeof rpcResultData === 'object') {
    const resObj = rpcResultData as Record<string, unknown>;
    return {
      downgradedToCancel: Boolean(resObj.downgradedToCancel),
      effectiveEstado: ((resObj.effectiveEstado as Sale['estado']) || sale.estado),
      previousEstado: resObj.previousEstado as Sale['estado'] | undefined,
      transitioned: resObj.transitioned !== undefined ? Boolean(resObj.transitioned) : true,
      alreadyInTargetState: Boolean(resObj.alreadyInTargetState),
      code: resObj.code ? String(resObj.code) : undefined,
      motivo:
        typeof resObj.motivo === 'string'
          ? resObj.motivo
          : isReturned
          ? motivo || sale.motivoDevolucion
          : undefined,
      stockReingresado:
        resObj.stockReingresado !== undefined
          ? Boolean(resObj.stockReingresado)
          : effectiveRestock,
    };
  }

  if (rpcResultErr && !isMissingRpcFunctionError(rpcResultErr)) {
    throw new Error(
      normalizeCommercialRpcErrorMessage(
        rpcResultErr,
        'No se pudo actualizar el estado de la orden en Supabase.'
      )
    );
  }

  if (actionId) {
    throw new Error(
      'Falta aplicar ai_actions_concurrency_migration.sql en Supabase (cambiar_estado_venta_con_resultado_yabi) para garantizar transiciones de órdenes IA idempotentes.'
    );
  }

  const {error: rpcErr} = await sb.rpc('cambiar_estado_venta_yabi', {
    p_empresa_id: empresaId,
    p_venta_id: sale.id,
    p_nuevo_estado: sale.estado,
    p_reingresar_stock: effectiveRestock,
    p_motivo: motivo || null,
  });

  if (!rpcErr) {
    return {
      downgradedToCancel: false,
      effectiveEstado: sale.estado,
      transitioned: true,
      alreadyInTargetState: false,
      motivo: isReturned ? motivo || sale.motivoDevolucion : undefined,
      stockReingresado: effectiveRestock,
    };
  }

  const msg = rpcErr.message || '';
  const missingRpc =
    /cambiar_estado_venta_yabi|could not find the function|schema cache/i.test(msg);
  if (!missingRpc) {
    throw rpcErr;
  }

  // Fallback for databases that have not executed the latest SQL RPC yet:
  // 1) Check current DB sale row so stock deltas remain idempotent.
  const {data: currentSaleRow, error: curSaleErr} = await sb
    .from('ventas')
    .select('*')
    .eq('id', sale.id)
    .eq('empresa_id', empresaId)
    .maybeSingle();
  if (curSaleErr) throw curSaleErr;

  const currentSale = currentSaleRow
    ? mapSale(currentSaleRow as Record<string, unknown>)
    : null;
  const dbAlreadyRestocked = Boolean(currentSale?.stockReingresado);
  const needsDbRestock = isReturned && effectiveRestock && !dbAlreadyRestocked;
  const needsDbDeduct = (!isReturned || !effectiveRestock) && dbAlreadyRestocked;

  // 2) Update productos BEFORE ventas so Realtime hydrate() on ventas never sees stale stock.
  if (needsDbRestock || needsDbDeduct) {
    const sign = needsDbRestock ? 1 : -1;
    const rawItems: {
      productoId?: string;
      sku?: string;
      nombre?: string;
      qty: number;
    }[] =
      stockDeltas && stockDeltas.length > 0
        ? stockDeltas.map((d) => ({
            productoId: d.productoId,
            sku: d.sku,
            nombre: d.nombre,
            qty: Math.abs(d.delta),
          }))
        : sale.items && sale.items.length > 0
        ? sale.items.map((it) => ({
            productoId: it.productoId,
            sku: it.sku,
            nombre: it.nombre,
            qty: Number(it.qty || 0),
          }))
        : [
            {
              productoId: sale.productoId || undefined,
              sku: undefined,
              nombre: sale.producto
                ? sale.producto.replace(/\s*\(\+\d+\)$/, '').trim()
                : undefined,
              qty: Number(sale.qty || 0),
            },
          ];

    const {data: dbProds, error: prodListErr} = await sb
      .from('productos')
      .select('id, sku, nombre, stock')
      .eq('empresa_id', empresaId);
    if (prodListErr) throw prodListErr;

    const prodRows = (dbProds || []) as {
      id: string;
      sku?: string | null;
      nombre?: string | null;
      stock?: number | null;
    }[];

    const deltaByProdId = new Map<string, number>();
    for (const item of rawItems) {
      if (!item.qty || item.qty <= 0) continue;
      const pid = (item.productoId || '').trim();
      const sku = (item.sku || '').trim().toLowerCase();
      const nom = (item.nombre || '').trim().toLowerCase();

      const matched =
        (pid ? prodRows.find((r) => r.id === pid) : undefined) ||
        (sku ? prodRows.find((r) => (r.sku || '').trim().toLowerCase() === sku) : undefined) ||
        (nom ? prodRows.find((r) => (r.nombre || '').trim().toLowerCase() === nom) : undefined);

      if (matched) {
        deltaByProdId.set(
          matched.id,
          (deltaByProdId.get(matched.id) || 0) + sign * item.qty
        );
      }
    }

    if (deltaByProdId.size > 0) {
      for (const [prodId, delta] of deltaByProdId.entries()) {
        const row = prodRows.find((r) => r.id === prodId);
        if (!row) continue;
        const nextStock = Math.max(0, Number(row.stock || 0) + delta);
        const {error: updProdErr} = await sb
          .from('productos')
          .update({stock: nextStock, updated_at: new Date().toISOString()})
          .eq('id', prodId)
          .eq('empresa_id', empresaId);
        if (updProdErr) throw updProdErr;
      }
    } else if (updatedStocks && updatedStocks.length > 0) {
      for (const st of updatedStocks) {
        const {error: updProdErr} = await sb
          .from('productos')
          .update({stock: Math.max(0, st.stock), updated_at: new Date().toISOString()})
          .eq('id', st.id)
          .eq('empresa_id', empresaId);
        if (updProdErr) throw updProdErr;
      }
    }
  }

  // 3) Save ventas row; if old ventas_estado_check rejects 'Devuelta', save cleanly as 'Cancelada'.
  const saleToPersist: Sale = {
    ...sale,
    motivoDevolucion: isReturned ? motivo || sale.motivoDevolucion : undefined,
    stockReingresado: effectiveRestock,
  };

  try {
    await saveSaleSupabase(empresaId, saleToPersist);
    return {
      downgradedToCancel: false,
      effectiveEstado: saleToPersist.estado,
      previousEstado: currentSale?.estado,
      transitioned: currentSale ? currentSale.estado !== saleToPersist.estado : true,
      alreadyInTargetState: currentSale ? currentSale.estado === saleToPersist.estado : false,
      motivo: saleToPersist.motivoDevolucion,
      stockReingresado: effectiveRestock,
    };
  } catch (saveErr: unknown) {
    const saveMsg = saveErr instanceof Error ? saveErr.message : String(saveErr || '');
    if (
      saleToPersist.estado === 'Devuelta' &&
      /check constraint|ventas_estado_check|23514/i.test(saveMsg)
    ) {
      const canceledFallback: Sale = {
        ...saleToPersist,
        estado: 'Cancelada',
        motivoDevolucion:
          saleToPersist.motivoDevolucion || 'Devolución registrada',
      };
      await saveSaleSupabase(empresaId, canceledFallback);
      return {
        downgradedToCancel: true,
        effectiveEstado: 'Cancelada',
        previousEstado: currentSale?.estado,
        transitioned: currentSale ? currentSale.estado !== 'Cancelada' : true,
        alreadyInTargetState: false,
        motivo: canceledFallback.motivoDevolucion,
        stockReingresado: effectiveRestock,
      };
    }
    throw saveErr;
  }
}

export async function commitSaleSupabase(
  empresaId: string,
  sale: Sale,
  updatedStocks: {id: string; stock: number}[],
  customerInfo?: {tel?: string; email?: string; ciudad?: string; dir?: string}
): Promise<void> {
  const sb = getClient();
  const {error} = await sb.rpc('registrar_venta_pos', {
    p_venta: {
      id: sale.id,
      empresa_id: empresaId,
      orden: sale.orden,
      cliente_id: sale.clienteId || null,
      cliente: sale.cliente,
      cliente_tel: customerInfo?.tel || null,
      cliente_email: customerInfo?.email || null,
      cliente_ciudad: customerInfo?.ciudad || null,
      cliente_dir: customerInfo?.dir || null,
      producto_id: sale.productoId || null,
      producto: sale.producto,
      items: sale.items || [],
      precio: sale.precio,
      qty: sale.qty,
      descuento: sale.desc,
      cupon_codigo: sale.cuponCodigo || null,
      envio: Number(sale.envio || 0),
      ciudad_destino: sale.ciudadDestino || null,
      distancia_km: sale.distanciaKm !== undefined ? Math.round(sale.distanciaKm) : null,
      total: sale.total,
      costo_total: sale.costoTotal || 0,
      pago: sale.pago,
      fecha: sale.fecha,
      hora: sale.hora || null,
      estado: sale.estado,
      transportadora: sale.transportadora || null,
      guia: sale.guia || null,
      vendedor: sale.vendedor || null,
      notas: sale.notas || null,
      origen: sale.origen || 'POS',
    },
    p_stock_updates: updatedStocks,
  });
  if (error) throw error;
}

export async function saveTicketSupabase(ticket: SupportTicket): Promise<void> {
  const sb = getClient();
  const {data: sessionData} = await sb.auth.getSession();
  const hasSession = Boolean(sessionData?.session?.user);

  if (!hasSession) {
    const {error} = await sb.from('soporte').insert({
      id: ticket.id,
      empresa_id: ticket.empresaId,
      asunto: ticket.asunto,
      mensaje: ticket.mensaje,
      prioridad: ticket.prioridad,
      estado: 'Abierto',
      fecha: ticket.fecha,
      creado_por: ticket.creadoPor || null,
      respuesta: null,
    });
    if (error) throw error;
    return;
  }

  const {error} = await sb.from('soporte').upsert({
    id: ticket.id,
    empresa_id: ticket.empresaId,
    asunto: ticket.asunto,
    mensaje: ticket.mensaje,
    prioridad: ticket.prioridad,
    estado: ticket.estado,
    fecha: ticket.fecha,
    creado_por: ticket.creadoPor || null,
    respuesta: ticket.respuesta || null,
  });
  if (error) throw error;
}

export async function submitPublicReviewSupabase(review: StoreReview): Promise<void> {
  const sb = getClient();
  const {error} = await sb.from('resenas').insert({
    id: review.id,
    empresa_id: review.empresaId,
    producto_id: review.productoId || null,
    producto_nombre: review.productoNombre || null,
    cliente_nombre: review.clienteNombre,
    calificacion: Math.min(5, Math.max(1, Math.round(Number(review.calificacion) || 5))),
    comentario: review.comentario,
    estado: 'Pendiente',
    fecha: review.fecha,
  });
  if (error) {
    if (isMissingResenasTableError(error)) {
      throw new Error('Falta ejecutar el SQL actualizado en Supabase para habilitar la tabla de reseñas.');
    }
    throw error;
  }
}

export async function saveReviewSupabase(review: StoreReview): Promise<void> {
  const sb = getClient();
  const {error} = await sb.from('resenas').upsert({
    id: review.id,
    empresa_id: review.empresaId,
    producto_id: review.productoId || null,
    producto_nombre: review.productoNombre || null,
    cliente_nombre: review.clienteNombre,
    calificacion: Math.min(5, Math.max(1, Math.round(Number(review.calificacion) || 5))),
    comentario: review.comentario,
    estado: review.estado,
    respuesta_admin: review.respuestaAdmin || null,
    fecha: review.fecha,
  });
  if (error) {
    if (isMissingResenasTableError(error)) {
      throw new Error('Falta ejecutar el SQL actualizado en Supabase para guardar reseñas en la nube.');
    }
    throw error;
  }
}

async function deleteByIdVerified(
  table: string,
  empresaId: string,
  recordId: string,
  ignoreMissingResenas = false
): Promise<void> {
  const sb = getClient();
  const {data: deletedRows, error} = await sb
    .from(table)
    .delete()
    .eq('id', recordId)
    .eq('empresa_id', empresaId)
    .select('id');

  if (error) {
    if (ignoreMissingResenas && isMissingResenasTableError(error)) return;
    throw error;
  }

  if (!deletedRows || deletedRows.length === 0) {
    const {data: stillExists} = await sb
      .from(table)
      .select('id')
      .eq('id', recordId)
      .eq('empresa_id', empresaId)
      .maybeSingle();
    if (stillExists) {
      throw new Error(
        `Supabase rechazó eliminar este registro de ${table}. Verifica que tu usuario tenga rol admin/superadmin activo.`
      );
    }
  }
}

export async function deleteReviewSupabase(empresaId: string, reviewId: string): Promise<void> {
  await deleteByIdVerified('resenas', empresaId, reviewId, true);
}

export async function deleteSaleSupabase(empresaId: string, saleId: string): Promise<void> {
  await deleteByIdVerified('ventas', empresaId, saleId);
}

export async function deleteAllSalesSupabase(empresaId: string): Promise<void> {
  const sb = getClient();
  const {error} = await sb.from('ventas').delete().eq('empresa_id', empresaId).select('id');
  if (error) throw error;
  const {data: remaining, error: checkErr} = await sb
    .from('ventas')
    .select('id')
    .eq('empresa_id', empresaId)
    .limit(1);
  if (checkErr) throw checkErr;
  if (remaining && remaining.length > 0) {
    throw new Error(
      'Supabase rechazó eliminar todas las ventas. Verifica que tu usuario tenga rol admin/superadmin activo.'
    );
  }
}

export async function saveEmpresaConfigSupabase(empresa: EmpresaConfig): Promise<void> {
  const sb = getClient();
  const baseRow = {
    id: empresa.id,
    nombre: empresa.nombre,
    nit: empresa.nit || null,
    direccion: empresa.direccion || null,
    ciudad: empresa.ciudad || null,
    telefono: empresa.telefono || null,
    iva: Number(empresa.iva ?? 0),
    plan: empresa.plan || 'Pro',
    color: empresa.color || '#00C8FF',
    activa: empresa.activa !== false,
  };
  const mergedShippingConfig: EmpresaShippingConfig | null =
    empresa.shippingConfig || empresa.logoUrl !== undefined
      ? ({
          ...(empresa.shippingConfig || {}),
          ...(empresa.logoUrl !== undefined ? {logoUrl: empresa.logoUrl} : {}),
        } as EmpresaShippingConfig)
      : null;

  const {error} = await sb.from('empresas').upsert({
    ...baseRow,
    whatsapp: empresa.whatsapp || null,
    instagram: empresa.instagram || null,
    facebook: empresa.facebook || null,
    wompi_public_key: empresa.wompiPublicKey || null,
    wompi_link: empresa.wompiLink || null,
    nequi_numero: empresa.nequiNumero || null,
    llave_breb: empresa.llaveBreB || null,
    banco_info: empresa.bancoInfo || null,
    pago_contra_entrega: empresa.pagoContraEntrega !== false,
    shipping_config: mergedShippingConfig,
    suscripcion_estado: empresa.suscripcionEstado || 'activa',
    prueba_fin: empresa.pruebaFin || null,
    pagado_hasta: empresa.pagadoHasta || null,
  });
  if (error) {
    if (
      /whatsapp|instagram|facebook|wompi_public_key|wompi_link|nequi_numero|llave_breb|banco_info|pago_contra_entrega|shipping_config|suscripcion_estado|prueba_fin|pagado_hasta/i.test(
        error.message || ''
      )
    ) {
      const {error: fallbackErr} = await sb.from('empresas').upsert({
        ...baseRow,
        whatsapp: empresa.whatsapp || null,
        instagram: empresa.instagram || null,
        facebook: empresa.facebook || null,
        wompi_public_key: empresa.wompiPublicKey || null,
        wompi_link: empresa.wompiLink || null,
        nequi_numero: empresa.nequiNumero || null,
        llave_breb: empresa.llaveBreB || null,
        banco_info: empresa.bancoInfo || null,
        pago_contra_entrega: empresa.pagoContraEntrega !== false,
      });
      if (fallbackErr) {
        const {error: minimalErr} = await sb.from('empresas').upsert(baseRow);
        if (minimalErr) throw minimalErr;
      }
      return;
    }
    throw error;
  }
}

export async function saveProductSupabase(empresaId: string, product: Product): Promise<void> {
  const sb = getClient();
  const cleanImgs = Array.from(
    new Set(
      [
        ...(Array.isArray(product.imgs) ? product.imgs : []),
        ...(product.img ? [product.img] : []),
      ]
        .map((u) => String(u || '').trim())
        .filter(Boolean)
    )
  );
  const nowIso = new Date().toISOString();
  const coreRow = {
    id: product.id,
    empresa_id: empresaId,
    nombre: product.nombre,
    sku: product.sku,
    cat: product.cat,
    precio: product.precio,
    costo: product.costo,
    stock: product.stock,
    min_stock: product.minStock,
    proveedor: product.proveedor || null,
    img: cleanImgs[0] || null,
    estado: product.estado,
    descripcion: product.desc || null,
  };
  const {error} = await sb.from('productos').upsert({
    ...coreRow,
    updated_at: nowIso,
    destacado: Boolean(product.destacado),
    imgs: cleanImgs,
  });
  if (error) {
    if (/imgs|destacado|updated_at/i.test(error.message || '')) {
      const hasImgs = !/imgs/i.test(error.message || '');
      const hasDestacado = !/destacado/i.test(error.message || '');
      const hasUpdatedAt = !/updated_at/i.test(error.message || '');
      const {error: fallbackErr} = await sb.from('productos').upsert({
        ...coreRow,
        ...(hasUpdatedAt ? {updated_at: nowIso} : {}),
        ...(hasDestacado ? {destacado: Boolean(product.destacado)} : {}),
        ...(hasImgs ? {imgs: cleanImgs} : {}),
      });
      if (fallbackErr) {
        if (/imgs|destacado|updated_at/i.test(fallbackErr.message || '')) {
          const {error: minimalErr} = await sb.from('productos').upsert(coreRow);
          if (minimalErr) throw minimalErr;
          return;
        }
        throw fallbackErr;
      }
      return;
    }
    throw error;
  }
}

export async function deleteProductSupabase(empresaId: string, productId: string): Promise<void> {
  await deleteByIdVerified('productos', empresaId, productId);
}

export async function saveCustomerSupabase(empresaId: string, customer: Customer): Promise<void> {
  const sb = getClient();
  const {error} = await sb.from('clientes').upsert({
    id: customer.id,
    empresa_id: empresaId,
    nombre: customer.nombre,
    email: customer.email || null,
    tel: customer.tel || null,
    ciudad: customer.ciudad || null,
    dir: customer.dir || null,
    estado: customer.estado,
  });
  if (error) throw error;
}

export async function deleteCustomerSupabase(empresaId: string, customerId: string): Promise<void> {
  await deleteByIdVerified('clientes', empresaId, customerId);
}

export async function saveSupplierSupabase(empresaId: string, supplier: Supplier): Promise<void> {
  const sb = getClient();
  const baseRow = {
    id: supplier.id,
    empresa_id: empresaId,
    empresa: supplier.empresa,
    nit: supplier.nit || null,
    contacto: supplier.contacto || null,
    email: supplier.email || null,
    tel: supplier.tel || null,
    cat: supplier.cat || null,
    plazo: supplier.plazo || '30 días',
    saldo: supplier.saldo || 0,
    estado: supplier.estado,
  };
  const {error} = await sb.from('proveedores').upsert({
    ...baseRow,
    dir: supplier.dir || null,
  });
  if (error) {
    if (/\bdir\b/i.test(error.message || '')) {
      const {error: fallbackErr} = await sb.from('proveedores').upsert(baseRow);
      if (fallbackErr) throw fallbackErr;
      return;
    }
    throw error;
  }
}

export async function deleteSupplierSupabase(empresaId: string, supplierId: string): Promise<void> {
  await deleteByIdVerified('proveedores', empresaId, supplierId);
}

export async function savePurchaseSupabase(empresaId: string, purchase: Purchase): Promise<void> {
  const sb = getClient();
  const {error} = await sb.from('compras').upsert({
    id: purchase.id,
    empresa_id: empresaId,
    orden: purchase.orden,
    proveedor: purchase.proveedor,
    producto_id: purchase.productoId || null,
    producto: purchase.producto,
    qty: purchase.qty,
    costo: purchase.costo,
    total: purchase.total,
    fecha: purchase.fecha,
    estado: purchase.estado,
    notas: purchase.notas || null,
  });
  if (error) throw error;
}

export async function deletePurchaseSupabase(empresaId: string, purchaseId: string): Promise<void> {
  await deleteByIdVerified('compras', empresaId, purchaseId);
}

export async function receivePurchaseSupabase(
  empresaId: string,
  purchaseId: string,
  productId: string,
  newStock: number
): Promise<void> {
  const sb = getClient();
  const {error} = await sb.rpc('recibir_compra', {
    p_empresa_id: empresaId,
    p_compra_id: purchaseId,
    p_producto_id: productId,
    p_nuevo_stock: newStock,
  });
  if (error) throw error;
}

export async function createAiPurchaseDraftSupabase(params: {
  actionId: string;
  empresaId: string;
  purchase: Purchase;
}): Promise<{purchase: Purchase; alreadyExists: boolean}> {
  const sb = getClient();
  const {actionId, empresaId, purchase} = params;
  const {data, error} = await sb.rpc('create_ai_purchase_draft_yabi', {
    p_action_id: actionId,
    p_empresa_id: empresaId,
    p_purchase_id: purchase.id,
    p_orden: purchase.orden,
    p_proveedor: purchase.proveedor,
    p_producto_id: purchase.productoId || null,
    p_producto: purchase.producto,
    p_qty: purchase.qty,
    p_costo: purchase.costo,
    p_total: purchase.total,
    p_fecha: purchase.fecha,
    p_notas: purchase.notas || null,
  });

  if (error) {
    if (isMissingRpcFunctionError(error)) {
      throw new Error(
        'Falta aplicar ai_actions_concurrency_migration.sql en Supabase (create_ai_purchase_draft_yabi) para garantizar compras idempotentes.'
      );
    }
    throw new Error(
      normalizeCommercialRpcErrorMessage(
        error,
        'No se pudo registrar el borrador de compra IA en Supabase.'
      )
    );
  }

  const res = (data || {}) as {
    alreadyExists?: boolean;
    purchase?: Record<string, unknown> | null;
  };
  if (!res.purchase) {
    throw new Error(
      'La RPC create_ai_purchase_draft_yabi no devolvió una orden de compra válida desde Supabase.'
    );
  }
  return {
    alreadyExists: Boolean(res.alreadyExists),
    purchase: mapPurchase(res.purchase),
  };
}

export async function updateAiProductPriceSupabase(params: {
  actionId: string;
  empresaId: string;
  productId: string;
  newPrice: number;
}): Promise<{product: Product | null; alreadyExecuted: boolean; summary?: string}> {
  const sb = getClient();
  const {actionId, empresaId, productId, newPrice} = params;
  const {data, error} = await sb.rpc('update_ai_product_price_yabi', {
    p_action_id: actionId,
    p_empresa_id: empresaId,
    p_producto_id: productId,
    p_nuevo_precio: newPrice,
  });

  if (error) {
    if (isMissingRpcFunctionError(error)) {
      throw new Error(
        'Falta aplicar ai_actions_concurrency_migration.sql en Supabase (update_ai_product_price_yabi) para actualizar precios de forma atómica.'
      );
    }
    throw new Error(
      normalizeCommercialRpcErrorMessage(
        error,
        'No se pudo actualizar el precio del producto en Supabase.'
      )
    );
  }

  const res = (data || {}) as {
    alreadyExecuted?: boolean;
    summary?: string;
    product?: Record<string, unknown>;
  };
  return {
    alreadyExecuted: Boolean(res.alreadyExecuted),
    summary: res.summary,
    product: res.product ? mapProduct(res.product) : null,
  };
}

export async function adjustAiProductStockSupabase(params: {
  actionId: string;
  empresaId: string;
  productId: string;
  targetStock: number;
  baselineStock?: number | null;
}): Promise<{
  product: Product | null;
  alreadyExecuted: boolean;
  concurrentDriftDetected?: boolean;
  newStock?: number;
  summary?: string;
}> {
  const sb = getClient();
  const {actionId, empresaId, productId, targetStock, baselineStock} = params;
  const {data, error} = await sb.rpc('adjust_ai_product_stock_yabi', {
    p_action_id: actionId,
    p_empresa_id: empresaId,
    p_producto_id: productId,
    p_target_stock: targetStock,
    p_baseline_stock: baselineStock !== undefined ? baselineStock : null,
  });

  if (error) {
    if (isMissingRpcFunctionError(error)) {
      throw new Error(
        'Falta aplicar ai_actions_concurrency_migration.sql en Supabase (adjust_ai_product_stock_yabi) para ajustar stock de forma atómica.'
      );
    }
    throw new Error(
      normalizeCommercialRpcErrorMessage(
        error,
        'No se pudo ajustar el stock del producto en Supabase.'
      )
    );
  }

  const res = (data || {}) as {
    alreadyExecuted?: boolean;
    concurrentDriftDetected?: boolean;
    newStock?: number;
    summary?: string;
    product?: Record<string, unknown>;
  };
  return {
    alreadyExecuted: Boolean(res.alreadyExecuted),
    concurrentDriftDetected: Boolean(res.concurrentDriftDetected),
    newStock: typeof res.newStock === 'number' ? res.newStock : undefined,
    summary: res.summary,
    product: res.product ? mapProduct(res.product) : null,
  };
}

export async function saveBannerSupabase(empresaId: string, banner: StoreBanner): Promise<void> {
  const sb = getClient();
  const {error} = await sb.from('banners').upsert({
    id: banner.id,
    empresa_id: empresaId,
    titulo: banner.titulo,
    subtitulo: banner.subtitulo || null,
    img: banner.img || null,
    cta: banner.cta || null,
    estado: banner.estado,
  });
  if (error) throw error;
}

export async function deleteBannerSupabase(empresaId: string, bannerId: string): Promise<void> {
  await deleteByIdVerified('banners', empresaId, bannerId);
}

export function warmUpRenderApi(): void {
  if (!renderApiUrl || typeof fetch !== 'function') return;
  fetch(`${renderApiUrl}/health`, {method: 'GET'}).catch(() => {
    // ignore background warm-up failures
  });
}

async function getAccessToken(forceRefresh = false): Promise<string> {
  const sb = getClient();
  const {data} = await sb.auth.getSession();
  let session = data.session;
  const nowSec = Math.floor(Date.now() / 1000);
  if (forceRefresh || !session || (session.expires_at && session.expires_at - 60 <= nowSec)) {
    const {data: refreshed} = await sb.auth.refreshSession();
    if (refreshed.session) {
      session = refreshed.session;
    }
  }
  const token = session?.access_token;
  if (!token) throw new Error('Inicia sesión como administrador');
  return token;
}

async function parseJsonSafe(resp: Response): Promise<Record<string, unknown> | null> {
  try {
    const raw = await resp.text();
    if (!raw) return null;
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

class EmployeeBackendUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EmployeeBackendUnavailableError';
  }
}

function isMissingRpcFunctionError(err: {code?: string; message?: string} | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '').trim().toUpperCase();
  const msg = String(err.message || '');
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    /could not find the function|function .* does not exist/i.test(msg)
  );
}

async function fetchEmployeeBackendWithAuthRetry(
  url: string,
  buildInit: (token: string) => RequestInit
): Promise<{resp: Response; data: Record<string, unknown> | null}> {
  let token = await getAccessToken(false);
  const runRequest = async (bearer: string) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const resp = await fetch(url, {
        ...buildInit(bearer),
        signal: controller.signal,
      });
      const data = await parseJsonSafe(resp);
      return {resp, data};
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error de red conectando con el servidor';
      throw new EmployeeBackendUnavailableError(msg);
    } finally {
      clearTimeout(timeout);
    }
  };

  let result = await runRequest(token);
  if (result.resp.status === 401) {
    try {
      token = await getAccessToken(true);
      result = await runRequest(token);
    } catch (refreshErr: unknown) {
      if (refreshErr instanceof EmployeeBackendUnavailableError) throw refreshErr;
      throw new Error('Tu sesión expiró o no es válida. Inicia sesión nuevamente.');
    }
  }
  return result;
}

function throwForEmployeeBackendError(
  resp: Response,
  data: Record<string, unknown> | null,
  fallbackContextMessage: string
): never {
  const apiMsg = typeof data?.error === 'string' && data.error.trim() ? data.error.trim() : '';

  if (resp.status === 429) {
    throw new Error(
      apiMsg ||
        'Límite de solicitudes alcanzado para gestionar empleados. Espera unos minutos antes de volver a intentar.'
    );
  }
  if (resp.status === 401) {
    throw new Error(apiMsg || 'Tu sesión expiró o no es válida. Inicia sesión nuevamente.');
  }
  if (resp.status === 403) {
    throw new Error(
      apiMsg || 'No autorizado para realizar esta acción o tu suscripción está pausada o vencida.'
    );
  }
  if (resp.status === 409) {
    throw new Error(apiMsg || 'Conflicto de datos: ese correo ya está registrado en el sistema.');
  }
  if (resp.status === 400 || resp.status === 422) {
    throw new Error(apiMsg || 'Datos de empleado inválidos o incompletos.');
  }
  if (resp.status === 404) {
    const isRouteMissing = !data || apiMsg === 'Ruta de API no encontrada en Render.';
    if (isRouteMissing) {
      throw new EmployeeBackendUnavailableError('Ruta de empleados no disponible en el servidor.');
    }
    throw new Error(apiMsg || 'Empleado no encontrado.');
  }
  if (resp.status === 405 || resp.status >= 500 || !data) {
    throw new EmployeeBackendUnavailableError(
      apiMsg || `${fallbackContextMessage} (HTTP ${resp.status})`
    );
  }
  if (resp.status >= 400 && resp.status < 500) {
    throw new Error(apiMsg || `Solicitud rechazada por el servidor (HTTP ${resp.status}).`);
  }

  throw new EmployeeBackendUnavailableError(fallbackContextMessage);
}

async function createEmployeeDirectSupabase(payload: {
  email: string;
  pass: string;
  nombre: string;
  rol: 'admin' | 'vendedor' | 'bodega';
  empresaId: string;
}): Promise<string> {
  const sb = getClient();
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Configuración de Supabase incompleta');
  }
  const cleanEmail = payload.email.trim().toLowerCase();
  const cleanName = payload.nombre.trim();

  // Ensure token is fresh before invoking SECURITY DEFINER RPC
  await getAccessToken();

  // Attempt 1: Server-side PostgreSQL RPC (no SMTP rate limits, auto-confirmed, orphan-safe)
  const {data: rpcUid, error: directRpcErr} = await sb.rpc('crear_o_vincular_empleado_yabi', {
    p_empresa_id: payload.empresaId,
    p_nombre: cleanName,
    p_email: cleanEmail,
    p_password: payload.pass,
    p_rol: payload.rol,
  });

  if (!directRpcErr && typeof rpcUid === 'string' && rpcUid) {
    return rpcUid;
  }

  if (directRpcErr && !isMissingRpcFunctionError(directRpcErr)) {
    throw new Error(directRpcErr.message || 'No se pudo crear el empleado en Supabase.');
  }

  // Attempt 2 (only if crear_o_vincular_empleado_yabi is not yet deployed):
  // Ephemeral auth.signUp fallback (keeps admin session intact) + registrar_empleado_yabi
  const ephemeral = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  const {data: signUpData, error: signUpErr} = await ephemeral.auth.signUp({
    email: cleanEmail,
    password: payload.pass,
    options: {
      data: {nombre: cleanName},
    },
  });

  if (signUpErr) {
    const lower = (signUpErr.message || '').toLowerCase();
    if (lower.includes('already registered') || lower.includes('already exists')) {
      throw new Error(
        'Ese correo ya existe en Supabase Auth. Usa otro correo o gestiona la vinculación desde el panel autorizado.'
      );
    }
    if (lower.includes('rate limit') || lower.includes('confirmation email') || lower.includes('smtp')) {
      throw new Error(
        'Supabase limitó el envío de correos de registro. Ejecuta el SQL actualizado (Configuración → Copiar Solo Tablas 20 KB) en Supabase para crear empleados directamente sin límite de correos.'
      );
    }
    throw new Error(signUpErr.message || 'No se pudo registrar el correo del empleado');
  }

  const newUid = signUpData.user?.id;
  if (!newUid) {
    throw new Error('Supabase no devolvió el ID del empleado creado.');
  }
  if (Array.isArray(signUpData.user?.identities) && signUpData.user.identities.length === 0) {
    throw new Error(
      'Ese correo ya existe en Supabase Auth. Usa otro correo para crear este empleado.'
    );
  }

  const {error: rpcErr} = await sb.rpc('registrar_empleado_yabi', {
    p_uid: newUid,
    p_empresa_id: payload.empresaId,
    p_nombre: cleanName,
    p_email: cleanEmail,
    p_rol: payload.rol,
  });

  if (rpcErr) {
    if (!isMissingRpcFunctionError(rpcErr)) {
      throw new Error(rpcErr.message || 'No se pudo vincular el empleado en el equipo.');
    }
    const {error: insertErr} = await sb.from('usuarios').insert({
      uid: newUid,
      empresa_id: payload.empresaId,
      nombre: cleanName,
      email: cleanEmail,
      rol: payload.rol,
    });
    if (insertErr) {
      throw new Error(
        insertErr.message ||
          'Ejecuta el SQL actualizado (Configuración → Copiar Solo Tablas 20 KB) en Supabase para guardar empleados en el equipo.'
      );
    }
  }

  return newUid;
}

export async function createEmployeeSupabase(payload: {
  email: string;
  pass: string;
  nombre: string;
  rol: 'admin' | 'vendedor' | 'bodega';
  empresaId: string;
}): Promise<string> {
  if (renderApiUrl) {
    try {
      const {resp, data} = await fetchEmployeeBackendWithAuthRetry(
        `${renderApiUrl}/api/employees`,
        (token) => ({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            email: payload.email.trim(),
            password: payload.pass,
            nombre: payload.nombre.trim(),
            rol: payload.rol,
            empresaId: payload.empresaId,
          }),
        })
      );

      if (resp.ok && typeof data?.uid === 'string') {
        return data.uid;
      }
      throwForEmployeeBackendError(resp, data, 'El servidor de empleados no está disponible');
    } catch (err: unknown) {
      if (!(err instanceof EmployeeBackendUnavailableError)) {
        throw err;
      }
    }
  }

  return createEmployeeDirectSupabase(payload);
}

async function updateEmployeeDirectSupabase(payload: {
  uid: string;
  nombre: string;
  email: string;
  rol: UserProfile['rol'];
  pass?: string;
}): Promise<void> {
  const cleanName = payload.nombre.trim();
  const cleanEmail = payload.email.trim().toLowerCase();
  const cleanPass = payload.pass && payload.pass.length > 0 ? payload.pass : undefined;

  const sb = getClient();
  await getAccessToken();
  const {error: rpcErr} = await sb.rpc('actualizar_empleado_yabi', {
    p_uid: payload.uid,
    p_nombre: cleanName,
    p_email: cleanEmail,
    p_rol: payload.rol,
    p_password: cleanPass || null,
  });

  if (!rpcErr) return;

  if (!isMissingRpcFunctionError(rpcErr)) {
    throw new Error(rpcErr.message || 'No se pudo actualizar el empleado en Supabase.');
  }

  if (cleanPass) {
    throw new Error(
      'Para cambiar la contraseña de un empleado desde aquí, ejecuta primero el SQL actualizado (Configuración → Copiar Solo Tablas 20 KB) en Supabase.'
    );
  }

  const {error: updErr} = await sb
    .from('usuarios')
    .update({
      nombre: cleanName,
      email: cleanEmail,
      rol: payload.rol,
    })
    .eq('uid', payload.uid);
  if (updErr) {
    throw new Error(
      updErr.message ||
        'Ejecuta el SQL actualizado (Configuración → Copiar Solo Tablas 20 KB) para editar empleados en Supabase.'
    );
  }
}

export async function updateEmployeeSupabase(payload: {
  uid: string;
  nombre: string;
  email: string;
  rol: UserProfile['rol'];
  pass?: string;
}): Promise<void> {
  const cleanName = payload.nombre.trim();
  const cleanEmail = payload.email.trim().toLowerCase();
  const cleanPass = payload.pass && payload.pass.length > 0 ? payload.pass : undefined;

  if (renderApiUrl) {
    try {
      const {resp, data} = await fetchEmployeeBackendWithAuthRetry(
        `${renderApiUrl}/api/employees/${encodeURIComponent(payload.uid)}`,
        (token) => ({
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            nombre: cleanName,
            email: cleanEmail,
            rol: payload.rol,
            ...(cleanPass ? {password: cleanPass} : {}),
          }),
        })
      );

      if (resp.ok) return;
      throwForEmployeeBackendError(resp, data, 'El servidor de empleados no está disponible');
    } catch (err: unknown) {
      if (!(err instanceof EmployeeBackendUnavailableError)) {
        throw err;
      }
    }
  }

  return updateEmployeeDirectSupabase({
    uid: payload.uid,
    nombre: cleanName,
    email: cleanEmail,
    rol: payload.rol,
    pass: cleanPass,
  });
}

export async function deleteEmployeeSupabase(uid: string): Promise<void> {
  const cleanUid = String(uid || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cleanUid)) {
    throw new Error('UID de empleado inválido.');
  }
  if (!renderApiUrl) {
    throw new Error(
      'La eliminación completa de la cuenta de empleado (autenticación y perfil) requiere conexión con el servidor backend autorizado (VITE_RENDER_API_URL).'
    );
  }

  try {
    const {resp, data} = await fetchEmployeeBackendWithAuthRetry(
      `${renderApiUrl}/api/employees/${encodeURIComponent(cleanUid)}`,
      (token) => ({
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })
    );

    if (resp.ok) return;
    throwForEmployeeBackendError(resp, data, 'El servidor de empleados no está disponible');
  } catch (err: unknown) {
    if (err instanceof EmployeeBackendUnavailableError) {
      throw new Error(
        'No se pudo conectar con el servidor autorizado para eliminar completamente la cuenta (autenticación y perfil). No se realizaron cambios; intenta de nuevo en unos momentos.'
      );
    }
    throw err;
  }
}

export async function uploadImageToSupabaseStorage(
  empresaId: string,
  folder: 'productos' | 'banners' | 'logos',
  file: File,
  onProgress?: (pct: number) => void
): Promise<string> {
  const sb = getClient();
  const lowerType = (file.type || '').toLowerCase();
  if (lowerType === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) {
    throw new Error('Los archivos SVG no están permitidos por seguridad. Usa PNG, JPG, WebP o AVIF.');
  }
  if (onProgress) onProgress(15);
  const preparedFile =
    file.size > 320 * 1024 ? (await optimizeImageForUpload(file, folder)).file : file;
  if (onProgress) onProgress(45);
  const cleanName = preparedFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filePath = `empresas/${empresaId}/${folder}/${Date.now()}_${cleanName}`;
  const {error} = await sb.storage.from('yabi-media').upload(filePath, preparedFile, {
    upsert: true,
    cacheControl: '31536000',
    contentType: preparedFile.type || 'image/webp',
  });
  if (error) throw error;
  if (onProgress) onProgress(100);
  const {data} = sb.storage.from('yabi-media').getPublicUrl(filePath);
  return data.publicUrl;
}

export async function purgeDemoRecordsSupabase(empresaId: string): Promise<number> {
  const sb = getClient();
  const [
    empRes,
    saleRes,
    purRes,
    revRes,
    tktRes,
    banRes,
    prodRes,
    custRes,
    supRes,
  ] = await Promise.all([
    sb.from('empresas').select('*').eq('id', empresaId).maybeSingle(),
    sb.from('ventas').select('id, orden, cliente_id, cliente, producto_id, producto, items').eq('empresa_id', empresaId),
    sb.from('compras').select('id, orden, proveedor, producto_id, producto').eq('empresa_id', empresaId),
    sb.from('resenas').select('id, producto_id, producto_nombre, cliente_nombre, comentario').eq('empresa_id', empresaId),
    sb.from('soporte').select('id, asunto').eq('empresa_id', empresaId),
    sb.from('banners').select('id, titulo').eq('empresa_id', empresaId),
    sb.from('productos').select('id, nombre, sku').eq('empresa_id', empresaId),
    sb.from('clientes').select('id, nombre, email, tel, dir').eq('empresa_id', empresaId),
    sb.from('proveedores').select('id, empresa, nit').eq('empresa_id', empresaId),
  ]);

  const demoSaleIds = (saleRes.data || [])
    .map((r) => mapSale(r as Record<string, unknown>))
    .filter(isDemoSale)
    .map((s) => s.id);
  const demoPurchaseIds = (purRes.data || [])
    .map((r) => mapPurchase(r as Record<string, unknown>))
    .filter(isDemoPurchase)
    .map((p) => p.id);
  const demoReviewIds =
    revRes.error && isMissingResenasTableError(revRes.error)
      ? []
      : (revRes.data || [])
          .map((r) => mapReview(r as Record<string, unknown>))
          .filter(isDemoReview)
          .map((r) => r.id);
  const demoTicketIds = (tktRes.data || [])
    .map((r) => mapTicket(r as Record<string, unknown>))
    .filter(isDemoTicket)
    .map((t) => t.id);
  const demoBannerIds = (banRes.data || [])
    .map((r) => mapBanner(r as Record<string, unknown>))
    .filter(isDemoBanner)
    .map((b) => b.id);
  const demoProductIds = (prodRes.data || [])
    .map((r) => mapProduct(r as Record<string, unknown>))
    .filter(isDemoProduct)
    .map((p) => p.id);
  const demoCustomerIds = (custRes.data || [])
    .map((r) => mapCustomer(r as Record<string, unknown>))
    .filter(isDemoCustomer)
    .map((c) => c.id);
  const demoSupplierIds = (supRes.data || [])
    .map((r) => mapSupplier(r as Record<string, unknown>))
    .filter(isDemoSupplier)
    .map((s) => s.id);

  let deletedCount = 0;

  const deleteMatched = async (
    table: string,
    ids: string[],
    ignoreMissingResenas = false
  ) => {
    if (ids.length === 0) return;
    const {data, error} = await sb
      .from(table)
      .delete()
      .eq('empresa_id', empresaId)
      .in('id', ids)
      .select('id');
    if (error) {
      if (ignoreMissingResenas && isMissingResenasTableError(error)) return;
      throw error;
    }
    deletedCount += (data || []).length;
  };

  // Delete in dependency-safe order (transactions & feedback before master records)
  await deleteMatched('ventas', demoSaleIds);
  await deleteMatched('compras', demoPurchaseIds);
  await deleteMatched('resenas', demoReviewIds, true);
  await deleteMatched('soporte', demoTicketIds);
  await deleteMatched('banners', demoBannerIds);
  await deleteMatched('productos', demoProductIds);
  await deleteMatched('clientes', demoCustomerIds);
  await deleteMatched('proveedores', demoSupplierIds);

  if (empRes.data) {
    const mappedEmp = mapEmpresa(empRes.data as Record<string, unknown>);
    const {empresa: cleanedEmp, changed} = stripDemoFromEmpresaConfig(mappedEmp);
    if (changed) {
      await saveEmpresaConfigSupabase(cleanedEmp);
      deletedCount += 1;
    }
  }

  return deletedCount;
}

export async function wipeCompanyOperationsSupabase(empresaId: string): Promise<void> {
  const sb = getClient();
  const tables = ['ventas', 'compras', 'productos', 'clientes', 'proveedores', 'banners', 'soporte', 'resenas'];
  for (const tbl of tables) {
    const {error} = await sb.from(tbl).delete().eq('empresa_id', empresaId);
    if (error && !(tbl === 'resenas' && isMissingResenasTableError(error))) {
      throw error;
    }
  }
}

export async function restoreCompanyBackupSupabase(
  empresaId: string,
  payload: {
    products: Product[];
    customers: Customer[];
    suppliers: Supplier[];
    purchases: Purchase[];
    banners: StoreBanner[];
    sales: Sale[];
    tickets: SupportTicket[];
    reviews: StoreReview[];
  }
): Promise<{restoredCount: number; failedCount: number}> {
  let restoredCount = 0;
  let failedCount = 0;

  const runTasks = async (tasks: (() => Promise<void>)[]) => {
    const chunkSize = 8;
    for (let i = 0; i < tasks.length; i += chunkSize) {
      const results = await Promise.allSettled(
        tasks.slice(i, i + chunkSize).map((fn) => fn())
      );
      for (const r of results) {
        if (r.status === 'fulfilled') restoredCount += 1;
        else failedCount += 1;
      }
    }
  };

  // Phase 1: Master entities (referenced by purchases & sales)
  await runTasks([
    ...payload.products.map((p) => () => saveProductSupabase(empresaId, p)),
    ...payload.customers.map((c) => () => saveCustomerSupabase(empresaId, c)),
    ...payload.suppliers.map((s) => () => saveSupplierSupabase(empresaId, s)),
    ...payload.banners.map((b) => () => saveBannerSupabase(empresaId, b)),
  ]);

  // Phase 2: Transactional entities & feedback
  await runTasks([
    ...payload.purchases.map((c) => () => savePurchaseSupabase(empresaId, c)),
    ...payload.sales.map((v) => () => saveSaleSupabase(empresaId, v)),
    ...payload.tickets.map((t) => () => saveTicketSupabase({...t, empresaId})),
    ...payload.reviews.map((r) => () => saveReviewSupabase({...r, empresaId})),
  ]);

  return {restoredCount, failedCount};
}

export interface CouponValidationResult {
  eligible: boolean;
  reason?: string;
  codigo?: string;
  porcentaje?: number;
  minimo?: number;
  acumulable?: boolean;
}

export async function checkFirstPurchaseCouponSupabase(params: {
  empresaId: string;
  codigo: string;
  tel?: string;
  email?: string;
}): Promise<CouponValidationResult> {
  const sb = getClient();
  const {data, error} = await sb.rpc('verificar_cupon_primera_compra_yabi', {
    p_empresa_id: params.empresaId,
    p_codigo: params.codigo.trim().toUpperCase(),
    p_tel: params.tel?.trim() || null,
    p_email: params.email?.trim() || null,
  });
  if (error) {
    const msg = error.message || '';
    if (/verificar_cupon_primera_compra_yabi|function .* does not exist|schema cache/i.test(msg)) {
      return {eligible: true, codigo: params.codigo.trim().toUpperCase()};
    }
    return {eligible: false, reason: 'No se pudo validar el cupón en este momento.'};
  }
  const row = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  return {
    eligible: Boolean(row.eligible),
    reason: typeof row.reason === 'string' ? row.reason : undefined,
    codigo: typeof row.codigo === 'string' ? row.codigo : undefined,
    porcentaje: typeof row.porcentaje === 'number' ? row.porcentaje : undefined,
    minimo: typeof row.minimo === 'number' ? row.minimo : undefined,
    acumulable: typeof row.acumulable === 'boolean' ? row.acumulable : undefined,
  };
}
