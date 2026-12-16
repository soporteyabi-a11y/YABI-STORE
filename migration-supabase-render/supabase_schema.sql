-- ============================================================================
-- YA'BI STORE — Esquema PostgreSQL para Supabase (Tienda Física POS + Online)
-- Ejecutar completo en Supabase -> SQL Editor
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Empresas
CREATE TABLE IF NOT EXISTS public.empresas (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  nit TEXT,
  direccion TEXT,
  ciudad TEXT,
  telefono TEXT,
  whatsapp TEXT,
  instagram TEXT,
  facebook TEXT,
  wompi_public_key TEXT,
  wompi_link TEXT,
  nequi_numero TEXT,
  llave_breb TEXT,
  banco_info TEXT,
  pago_contra_entrega BOOLEAN NOT NULL DEFAULT true,
  shipping_config JSONB,
  iva NUMERIC(5,2) NOT NULL DEFAULT 0,
  plan TEXT NOT NULL DEFAULT 'Pro',
  color TEXT DEFAULT '#00C8FF',
  activa BOOLEAN NOT NULL DEFAULT true,
  suscripcion_estado TEXT DEFAULT 'activa',
  prueba_fin TIMESTAMPTZ,
  pagado_hasta TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS direccion TEXT;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS whatsapp TEXT;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS instagram TEXT;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS facebook TEXT;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS wompi_public_key TEXT;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS wompi_link TEXT;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS nequi_numero TEXT;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS llave_breb TEXT;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS banco_info TEXT;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS pago_contra_entrega BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS shipping_config JSONB;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS suscripcion_estado TEXT DEFAULT 'activa';
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS prueba_fin TIMESTAMPTZ;
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS pagado_hasta TIMESTAMPTZ;

-- 2. Usuarios / Empleados (vinculado a auth.users de Supabase)
CREATE TABLE IF NOT EXISTS public.usuarios (
  uid UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  email TEXT NOT NULL,
  rol TEXT NOT NULL CHECK (rol IN ('superadmin', 'admin', 'vendedor', 'bodega')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Productos
CREATE TABLE IF NOT EXISTS public.productos (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  sku TEXT NOT NULL,
  cat TEXT NOT NULL DEFAULT 'General',
  precio NUMERIC(12,2) NOT NULL DEFAULT 0,
  costo NUMERIC(12,2) NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0,
  min_stock INTEGER NOT NULL DEFAULT 5,
  proveedor TEXT,
  img TEXT,
  imgs JSONB NOT NULL DEFAULT '[]'::jsonb,
  estado TEXT NOT NULL DEFAULT 'Activo' CHECK (estado IN ('Activo', 'Inactivo')),
  descripcion TEXT,
  destacado BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS imgs JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE public.productos ADD COLUMN IF NOT EXISTS destacado BOOLEAN NOT NULL DEFAULT false;

-- 4. Clientes
CREATE TABLE IF NOT EXISTS public.clientes (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  nombre TEXT NOT NULL,
  email TEXT,
  tel TEXT,
  ciudad TEXT,
  dir TEXT,
  estado TEXT NOT NULL DEFAULT 'Activo' CHECK (estado IN ('Activo', 'Inactivo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Proveedores
CREATE TABLE IF NOT EXISTS public.proveedores (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  empresa TEXT NOT NULL,
  nit TEXT,
  contacto TEXT,
  email TEXT,
  tel TEXT,
  dir TEXT,
  cat TEXT,
  plazo TEXT DEFAULT '30 días',
  saldo NUMERIC(12,2) NOT NULL DEFAULT 0,
  estado TEXT NOT NULL DEFAULT 'Activo' CHECK (estado IN ('Activo', 'Inactivo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.proveedores ADD COLUMN IF NOT EXISTS dir TEXT;

-- 6. Compras
CREATE TABLE IF NOT EXISTS public.compras (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  orden TEXT NOT NULL,
  proveedor TEXT NOT NULL,
  producto_id TEXT REFERENCES public.productos(id) ON DELETE SET NULL,
  producto TEXT NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0),
  costo NUMERIC(12,2) NOT NULL DEFAULT 0,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  fecha DATE NOT NULL DEFAULT CURRENT_DATE,
  estado TEXT NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente', 'Recibida')),
  notas TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Banners Tienda Online
CREATE TABLE IF NOT EXISTS public.banners (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL,
  subtitulo TEXT,
  img TEXT,
  cta TEXT,
  estado TEXT NOT NULL DEFAULT 'Activo' CHECK (estado IN ('Activo', 'Inactivo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Ventas (Tienda Física POS + Tienda Online)
CREATE TABLE IF NOT EXISTS public.ventas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  orden TEXT NOT NULL,
  cliente_id TEXT,
  cliente TEXT NOT NULL,
  producto_id TEXT,
  producto TEXT NOT NULL,
  items JSONB NOT NULL DEFAULT '[]'::jsonb,
  precio NUMERIC(12,2) NOT NULL DEFAULT 0,
  qty INTEGER NOT NULL DEFAULT 1,
  descuento NUMERIC(12,2) NOT NULL DEFAULT 0,
  envio NUMERIC(12,2) NOT NULL DEFAULT 0,
  ciudad_destino TEXT,
  distancia_km INTEGER,
  total NUMERIC(12,2) NOT NULL DEFAULT 0,
  costo_total NUMERIC(12,2) DEFAULT 0,
  pago TEXT NOT NULL,
  fecha DATE NOT NULL DEFAULT CURRENT_DATE,
  hora TEXT,
  estado TEXT NOT NULL DEFAULT 'Pagada' CHECK (estado IN ('Pagada', 'Pendiente', 'Cancelada', 'Devuelta')),
  motivo_devolucion TEXT,
  stock_reingresado BOOLEAN NOT NULL DEFAULT false,
  transportadora TEXT,
  guia TEXT,
  vendedor TEXT,
  notas TEXT,
  origen TEXT NOT NULL DEFAULT 'POS' CHECK (origen IN ('POS', 'Tienda Online')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.ventas ADD COLUMN IF NOT EXISTS envio NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE public.ventas ADD COLUMN IF NOT EXISTS ciudad_destino TEXT;
ALTER TABLE public.ventas ADD COLUMN IF NOT EXISTS distancia_km INTEGER;
ALTER TABLE public.ventas ADD COLUMN IF NOT EXISTS motivo_devolucion TEXT;
ALTER TABLE public.ventas ADD COLUMN IF NOT EXISTS stock_reingresado BOOLEAN NOT NULL DEFAULT false;

DO $$
DECLARE
  c_name TEXT;
BEGIN
  FOR c_name IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.ventas'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%estado%'
  LOOP
    EXECUTE format('ALTER TABLE public.ventas DROP CONSTRAINT %I', c_name);
  END LOOP;
  ALTER TABLE public.ventas
    ADD CONSTRAINT ventas_estado_check CHECK (estado IN ('Pagada', 'Pendiente', 'Cancelada', 'Devuelta'));
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'No se pudo actualizar constraint de estado en ventas: %', SQLERRM;
END $$;

-- 9. Tickets de Soporte
CREATE TABLE IF NOT EXISTS public.soporte (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  asunto TEXT NOT NULL,
  mensaje TEXT NOT NULL,
  prioridad TEXT NOT NULL DEFAULT 'Media' CHECK (prioridad IN ('Alta', 'Media', 'Baja')),
  estado TEXT NOT NULL DEFAULT 'Abierto' CHECK (estado IN ('Abierto', 'En Proceso', 'Resuelto', 'Cerrado')),
  fecha DATE NOT NULL DEFAULT CURRENT_DATE,
  creado_por TEXT,
  respuesta TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. Reseñas de Clientes (con moderación previa por empresa)
CREATE TABLE IF NOT EXISTS public.resenas (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  producto_id TEXT,
  producto_nombre TEXT,
  cliente_nombre TEXT NOT NULL,
  calificacion INTEGER NOT NULL CHECK (calificacion BETWEEN 1 AND 5),
  comentario TEXT NOT NULL,
  estado TEXT NOT NULL DEFAULT 'Pendiente' CHECK (estado IN ('Pendiente', 'Aprobada', 'Oculta')),
  respuesta_admin TEXT,
  fecha DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Índices para consultas rápidas
CREATE INDEX IF NOT EXISTS idx_productos_empresa_sku ON public.productos (empresa_id, sku);
CREATE INDEX IF NOT EXISTS idx_productos_empresa_estado ON public.productos (empresa_id, estado);
CREATE INDEX IF NOT EXISTS idx_ventas_empresa_fecha ON public.ventas (empresa_id, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_ventas_empresa_estado_fecha ON public.ventas (empresa_id, estado, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_clientes_empresa_created ON public.clientes (empresa_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usuarios_empresa ON public.usuarios (empresa_id);
CREATE INDEX IF NOT EXISTS idx_compras_empresa_fecha ON public.compras (empresa_id, fecha DESC);
CREATE INDEX IF NOT EXISTS idx_soporte_empresa ON public.soporte (empresa_id);
CREATE INDEX IF NOT EXISTS idx_resenas_empresa ON public.resenas (empresa_id, estado, fecha DESC);

-- ============================================================================
-- Helpers RLS Multi-Empresa
-- ============================================================================

CREATE OR REPLACE FUNCTION public.current_user_empresa_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT empresa_id FROM public.usuarios WHERE uid = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT rol FROM public.usuarios WHERE uid = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_superadmin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios WHERE uid = auth.uid() AND rol = 'superadmin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_company_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE uid = auth.uid() AND rol IN ('superadmin', 'admin')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_company_subscription_active(p_empresa_id TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.empresas e
    WHERE e.id = p_empresa_id
      AND e.activa = true
      AND (
        e.id = 'EMP001'
        OR (
          COALESCE(e.suscripcion_estado, 'activa') <> 'pausada'
          AND CASE
            WHEN COALESCE(e.suscripcion_estado, 'activa') = 'activa'
              THEN (e.pagado_hasta IS NULL OR e.pagado_hasta > now())
            ELSE (COALESCE(e.prueba_fin, e.created_at + interval '7 days') > now())
          END
        )
      )
  );
$$;

-- ============================================================================
-- Cálculo autoritativo de envíos Colombia (espejo server-side de shippingColombia)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.calcular_envio_colombia_yabi(
  p_shipping_cfg JSONB,
  p_subtotal NUMERIC,
  p_descuento NUMERIC,
  p_transportadora TEXT,
  p_ciudad_destino TEXT,
  p_cliente_ciudad TEXT,
  p_empresa_ciudad TEXT
)
RETURNS TABLE (
  costo_envio NUMERIC,
  distancia_km INTEGER,
  es_ciudad_base BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cfg JSONB := COALESCE(p_shipping_cfg, '{}'::jsonb);
  v_activo BOOLEAN := COALESCE((v_cfg->>'activo')::boolean, true);
  v_modo TEXT := lower(COALESCE(NULLIF(trim(v_cfg->>'modo'), ''), 'hibrido'));
  v_dom_local NUMERIC := GREATEST(0, COALESCE((v_cfg->>'domicilioLocal')::numeric, 12000));
  v_tar_cercana NUMERIC := GREATEST(0, COALESCE((v_cfg->>'tarifaCercana')::numeric, 15000));
  v_tar_media NUMERIC := GREATEST(0, COALESCE((v_cfg->>'tarifaMedia')::numeric, 19000));
  v_tar_lejana NUMERIC := GREATEST(0, COALESCE((v_cfg->>'tarifaLejana')::numeric, 25000));
  v_tar_especial NUMERIC := GREATEST(0, COALESCE((v_cfg->>'tarifaEspecial')::numeric, 35000));
  v_especial_cobro BOOLEAN := COALESCE((v_cfg->>'especialAlCobro')::boolean, false);
  v_envio_gratis_desde NUMERIC := GREATEST(0, COALESCE((v_cfg->>'envioGratisDesde')::numeric, 0));
  v_solo_base BOOLEAN := COALESCE((v_cfg->>'envioGratisSoloCiudadBase')::boolean, true);
  v_acumular BOOLEAN := COALESCE((v_cfg->>'acumularCuponYEnvioGratis')::boolean, false);
  v_ciudad_base_raw TEXT := COALESCE(NULLIF(trim(v_cfg->>'ciudadBase'), ''), NULLIF(trim(p_empresa_ciudad), ''), 'Cali');
  v_dest_raw TEXT := COALESCE(NULLIF(trim(p_ciudad_destino), ''), NULLIF(trim(split_part(COALESCE(p_cliente_ciudad, ''), ',', 1)), ''), '');
  v_dept_raw TEXT := CASE
    WHEN position(',' IN COALESCE(p_cliente_ciudad, '')) > 0
      THEN trim(regexp_replace(p_cliente_ciudad, '^.*,', ''))
    ELSE ''
  END;
  v_norm_base TEXT;
  v_norm_dest TEXT;
  v_norm_dept TEXT;
  v_orig_ciudad TEXT := 'Cali';
  v_orig_lat DOUBLE PRECISION := 3.4516;
  v_orig_lng DOUBLE PRECISION := -76.532;
  v_dest_ciudad TEXT;
  v_dest_dept TEXT;
  v_dest_lat DOUBLE PRECISION;
  v_dest_lng DOUBLE PRECISION;
  v_dest_esp BOOLEAN := false;
  v_found_dest BOOLEAN := false;
  v_is_local BOOLEAN := false;
  v_dist INTEGER := 350;
  v_dlat DOUBLE PRECISION;
  v_dlng DOUBLE PRECISION;
  v_a DOUBLE PRECISION;
  v_dept_override NUMERIC := NULL;
  v_dept_rec RECORD;
  v_cities JSONB := '[
    {"c":"Cali","d":"Valle del Cauca","la":3.4516,"ln":-76.532,"e":false},
    {"c":"Palmira","d":"Valle del Cauca","la":3.5394,"ln":-76.3036,"e":false},
    {"c":"Jamundí","d":"Valle del Cauca","la":3.2607,"ln":-76.5347,"e":false},
    {"c":"Yumbo","d":"Valle del Cauca","la":3.5823,"ln":-76.4915,"e":false},
    {"c":"Candelaria","d":"Valle del Cauca","la":3.4067,"ln":-76.3481,"e":false},
    {"c":"Buga","d":"Valle del Cauca","la":3.9009,"ln":-76.2978,"e":false},
    {"c":"Tuluá","d":"Valle del Cauca","la":4.0847,"ln":-76.1954,"e":false},
    {"c":"Cartago","d":"Valle del Cauca","la":4.7464,"ln":-75.9117,"e":false},
    {"c":"Buenaventura","d":"Valle del Cauca","la":3.8801,"ln":-77.0312,"e":false},
    {"c":"Zarzal","d":"Valle del Cauca","la":4.3947,"ln":-76.0706,"e":false},
    {"c":"Sevilla","d":"Valle del Cauca","la":4.2647,"ln":-75.9369,"e":false},
    {"c":"Caicedonia","d":"Valle del Cauca","la":4.3324,"ln":-75.8266,"e":false},
    {"c":"Roldanillo","d":"Valle del Cauca","la":4.4125,"ln":-76.1544,"e":false},
    {"c":"Dagua","d":"Valle del Cauca","la":3.657,"ln":-76.6889,"e":false},
    {"c":"Pradera","d":"Valle del Cauca","la":3.4212,"ln":-76.2442,"e":false},
    {"c":"Florida","d":"Valle del Cauca","la":3.3275,"ln":-76.2348,"e":false},
    {"c":"Popayán","d":"Cauca","la":2.4448,"ln":-76.6147,"e":false},
    {"c":"Santander de Quilichao","d":"Cauca","la":3.0095,"ln":-76.4849,"e":false},
    {"c":"Puerto Tejada","d":"Cauca","la":3.2356,"ln":-76.4167,"e":false},
    {"c":"Miranda","d":"Cauca","la":3.2494,"ln":-76.2281,"e":false},
    {"c":"Patía (El Bordo)","d":"Cauca","la":2.1114,"ln":-76.9858,"e":false},
    {"c":"Pasto","d":"Nariño","la":1.2136,"ln":-77.2811,"e":false},
    {"c":"Ipiales","d":"Nariño","la":0.8247,"ln":-77.6419,"e":false},
    {"c":"Tumaco","d":"Nariño","la":1.7986,"ln":-78.8156,"e":false},
    {"c":"Armenia","d":"Quindío","la":4.5339,"ln":-75.6811,"e":false},
    {"c":"Calarcá","d":"Quindío","la":4.5293,"ln":-75.6408,"e":false},
    {"c":"Montenegro","d":"Quindío","la":4.5664,"ln":-75.7511,"e":false},
    {"c":"Pereira","d":"Risaralda","la":4.8133,"ln":-75.6961,"e":false},
    {"c":"Dosquebradas","d":"Risaralda","la":4.8364,"ln":-75.6722,"e":false},
    {"c":"Santa Rosa de Cabal","d":"Risaralda","la":4.8686,"ln":-75.6214,"e":false},
    {"c":"Manizales","d":"Caldas","la":5.0703,"ln":-75.5138,"e":false},
    {"c":"Chinchiná","d":"Caldas","la":4.9831,"ln":-75.6036,"e":false},
    {"c":"La Dorada","d":"Caldas","la":5.4519,"ln":-74.6644,"e":false},
    {"c":"Bogotá D.C.","d":"Bogotá D.C.","la":4.711,"ln":-74.0721,"e":false},
    {"c":"Soacha","d":"Cundinamarca","la":4.5794,"ln":-74.2168,"e":false},
    {"c":"Chía","d":"Cundinamarca","la":4.8588,"ln":-74.0587,"e":false},
    {"c":"Zipaquirá","d":"Cundinamarca","la":5.0221,"ln":-74.0048,"e":false},
    {"c":"Facatativá","d":"Cundinamarca","la":4.8137,"ln":-74.3545,"e":false},
    {"c":"Fusagasugá","d":"Cundinamarca","la":4.3365,"ln":-74.3638,"e":false},
    {"c":"Girardot","d":"Cundinamarca","la":4.3008,"ln":-74.8075,"e":false},
    {"c":"Mosquera","d":"Cundinamarca","la":4.7059,"ln":-74.2302,"e":false},
    {"c":"Madrid","d":"Cundinamarca","la":4.7325,"ln":-74.2642,"e":false},
    {"c":"Funza","d":"Cundinamarca","la":4.7164,"ln":-74.212,"e":false},
    {"c":"Medellín","d":"Antioquia","la":6.2442,"ln":-75.5812,"e":false},
    {"c":"Envigado","d":"Antioquia","la":6.1719,"ln":-75.5866,"e":false},
    {"c":"Itagüí","d":"Antioquia","la":6.1846,"ln":-75.5991,"e":false},
    {"c":"Bello","d":"Antioquia","la":6.3373,"ln":-75.5579,"e":false},
    {"c":"Sabaneta","d":"Antioquia","la":6.1515,"ln":-75.6166,"e":false},
    {"c":"Rionegro","d":"Antioquia","la":6.1552,"ln":-75.3737,"e":false},
    {"c":"Apartadó","d":"Antioquia","la":7.883,"ln":-76.6259,"e":false},
    {"c":"Turbo","d":"Antioquia","la":8.0926,"ln":-76.7282,"e":false},
    {"c":"Ibagué","d":"Tolima","la":4.4389,"ln":-75.2322,"e":false},
    {"c":"Espinal","d":"Tolima","la":4.1492,"ln":-74.8843,"e":false},
    {"c":"Melgar","d":"Tolima","la":4.2048,"ln":-74.6408,"e":false},
    {"c":"Neiva","d":"Huila","la":2.9273,"ln":-75.2819,"e":false},
    {"c":"Pitalito","d":"Huila","la":1.8537,"ln":-76.0507,"e":false},
    {"c":"Garzón","d":"Huila","la":2.1959,"ln":-75.6278,"e":false},
    {"c":"Bucaramanga","d":"Santander","la":7.1193,"ln":-73.1227,"e":false},
    {"c":"Floridablanca","d":"Santander","la":7.0622,"ln":-73.0864,"e":false},
    {"c":"Girón","d":"Santander","la":7.0683,"ln":-73.1698,"e":false},
    {"c":"Piedecuesta","d":"Santander","la":6.9879,"ln":-73.05,"e":false},
    {"c":"Barrancabermeja","d":"Santander","la":7.0653,"ln":-73.8547,"e":false},
    {"c":"San Gil","d":"Santander","la":6.5547,"ln":-73.1336,"e":false},
    {"c":"Cúcuta","d":"Norte de Santander","la":7.8939,"ln":-72.5078,"e":false},
    {"c":"Ocaña","d":"Norte de Santander","la":8.2377,"ln":-73.356,"e":false},
    {"c":"Pamplona","d":"Norte de Santander","la":7.3756,"ln":-72.6479,"e":false},
    {"c":"Tunja","d":"Boyacá","la":5.5353,"ln":-73.3678,"e":false},
    {"c":"Duitama","d":"Boyacá","la":5.8245,"ln":-73.0341,"e":false},
    {"c":"Sogamoso","d":"Boyacá","la":5.7143,"ln":-72.9339,"e":false},
    {"c":"Barranquilla","d":"Atlántico","la":10.9685,"ln":-74.7813,"e":false},
    {"c":"Soledad","d":"Atlántico","la":10.9184,"ln":-74.7646,"e":false},
    {"c":"Cartagena","d":"Bolívar","la":10.391,"ln":-75.4794,"e":false},
    {"c":"Magangué","d":"Bolívar","la":9.242,"ln":-74.7547,"e":false},
    {"c":"Santa Marta","d":"Magdalena","la":11.2408,"ln":-74.199,"e":false},
    {"c":"Ciénaga","d":"Magdalena","la":11.007,"ln":-74.2477,"e":false},
    {"c":"Montería","d":"Córdoba","la":8.748,"ln":-75.8814,"e":false},
    {"c":"Lorica","d":"Córdoba","la":9.2365,"ln":-75.8135,"e":false},
    {"c":"Sincelejo","d":"Sucre","la":9.3047,"ln":-75.3978,"e":false},
    {"c":"Valledupar","d":"Cesar","la":10.4631,"ln":-73.2532,"e":false},
    {"c":"Aguachica","d":"Cesar","la":8.3084,"ln":-73.6117,"e":false},
    {"c":"Riohacha","d":"La Guajira","la":11.5444,"ln":-72.9072,"e":false},
    {"c":"Maicao","d":"La Guajira","la":11.3774,"ln":-72.2389,"e":false},
    {"c":"Villavicencio","d":"Meta","la":4.142,"ln":-73.6266,"e":false},
    {"c":"Acacías","d":"Meta","la":3.987,"ln":-73.7579,"e":false},
    {"c":"Yopal","d":"Casanare","la":5.3378,"ln":-72.3959,"e":false},
    {"c":"Arauca","d":"Arauca","la":7.0847,"ln":-70.7591,"e":false},
    {"c":"Florencia","d":"Caquetá","la":1.6144,"ln":-75.6062,"e":false},
    {"c":"Mocoa","d":"Putumayo","la":1.1528,"ln":-76.6475,"e":false},
    {"c":"Quibdó","d":"Chocó","la":5.6947,"ln":-76.6611,"e":false},
    {"c":"San Andrés","d":"San Andrés y Providencia","la":12.5847,"ln":-81.7006,"e":true},
    {"c":"Providencia","d":"San Andrés y Providencia","la":13.3494,"ln":-81.3747,"e":true},
    {"c":"Leticia","d":"Amazonas","la":-4.2153,"ln":-69.9406,"e":true},
    {"c":"San José del Guaviare","d":"Guaviare","la":2.5729,"ln":-72.6459,"e":true},
    {"c":"Inírida","d":"Guainía","la":3.8653,"ln":-67.9239,"e":true},
    {"c":"Mitú","d":"Vaupés","la":1.2578,"ln":-70.2347,"e":true},
    {"c":"Puerto Carreño","d":"Vichada","la":6.189,"ln":-67.4859,"e":true}
  ]'::jsonb;
  v_row JSONB;
  v_rc TEXT;
  v_rd TEXT;
BEGIN
  IF COALESCE(p_transportadora, '') = 'Recoger en tienda' THEN
    RETURN QUERY SELECT 0::numeric, 0::integer, false;
    RETURN;
  END IF;

  IF NOT v_activo THEN
    RETURN QUERY SELECT 0::numeric, 0::integer, false;
    RETURN;
  END IF;

  v_norm_base := lower(translate(trim(v_ciudad_base_raw), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'));
  v_norm_dest := lower(translate(trim(v_dest_raw), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'));
  v_norm_dept := lower(translate(trim(v_dept_raw), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'));

  FOR v_row IN SELECT * FROM jsonb_array_elements(v_cities)
  LOOP
    v_rc := lower(translate(v_row->>'c', 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'));
    IF v_rc = v_norm_base OR (v_norm_base <> '' AND (v_rc LIKE '%' || v_norm_base || '%' OR v_norm_base LIKE '%' || v_rc || '%')) THEN
      v_orig_ciudad := v_row->>'c';
      v_orig_lat := (v_row->>'la')::double precision;
      v_orig_lng := (v_row->>'ln')::double precision;
      EXIT WHEN v_rc = v_norm_base;
    END IF;
  END LOOP;

  IF v_norm_dest <> '' THEN
    FOR v_row IN SELECT * FROM jsonb_array_elements(v_cities)
    LOOP
      v_rc := lower(translate(v_row->>'c', 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'));
      v_rd := lower(translate(v_row->>'d', 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'));
      IF v_rc = v_norm_dest AND (v_norm_dept = '' OR v_rd = v_norm_dept) THEN
        v_dest_ciudad := v_row->>'c';
        v_dest_dept := v_row->>'d';
        v_dest_lat := (v_row->>'la')::double precision;
        v_dest_lng := (v_row->>'ln')::double precision;
        v_dest_esp := COALESCE((v_row->>'e')::boolean, false);
        v_found_dest := true;
        EXIT;
      END IF;
    END LOOP;

    IF NOT v_found_dest THEN
      FOR v_row IN SELECT * FROM jsonb_array_elements(v_cities)
      LOOP
        v_rc := lower(translate(v_row->>'c', 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'));
        IF v_rc = v_norm_dest OR v_rc LIKE '%' || v_norm_dest || '%' OR v_norm_dest LIKE '%' || v_rc || '%' THEN
          v_dest_ciudad := v_row->>'c';
          v_dest_dept := v_row->>'d';
          v_dest_lat := (v_row->>'la')::double precision;
          v_dest_lng := (v_row->>'ln')::double precision;
          v_dest_esp := COALESCE((v_row->>'e')::boolean, false);
          v_found_dest := true;
          EXIT WHEN v_rc = v_norm_dest;
        END IF;
      END LOOP;
    END IF;
  END IF;

  IF NOT v_found_dest AND v_norm_dept <> '' THEN
    FOR v_row IN SELECT * FROM jsonb_array_elements(v_cities)
    LOOP
      v_rd := lower(translate(v_row->>'d', 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'));
      IF v_rd = v_norm_dept THEN
        v_dest_ciudad := v_row->>'c';
        v_dest_dept := v_row->>'d';
        v_dest_lat := (v_row->>'la')::double precision;
        v_dest_lng := (v_row->>'ln')::double precision;
        v_dest_esp := COALESCE((v_row->>'e')::boolean, false);
        v_found_dest := true;
        EXIT;
      END IF;
    END LOOP;
  END IF;

  v_is_local := (
    (v_norm_dest <> '' AND v_norm_dest = lower(translate(v_orig_ciudad, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN')))
    OR (v_found_dest AND lower(translate(v_dest_ciudad, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN')) = lower(translate(v_orig_ciudad, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN')))
  );

  IF v_is_local THEN
    v_dist := 0;
  ELSIF v_found_dest THEN
    v_dlat := radians(v_dest_lat - v_orig_lat);
    v_dlng := radians(v_dest_lng - v_orig_lng);
    v_a := power(sin(v_dlat / 2.0), 2)
      + cos(radians(v_orig_lat)) * cos(radians(v_dest_lat)) * power(sin(v_dlng / 2.0), 2);
    v_dist := ROUND(6371.0 * 2.0 * atan2(sqrt(v_a), sqrt(GREATEST(0.0, 1.0 - v_a))))::integer;
  ELSE
    v_dist := 350;
  END IF;

  IF v_envio_gratis_desde > 0
    AND p_subtotal >= v_envio_gratis_desde
    AND (NOT v_solo_base OR v_is_local)
    AND (COALESCE(p_descuento, 0) = 0 OR v_acumular) THEN
    RETURN QUERY SELECT 0::numeric, v_dist, v_is_local;
    RETURN;
  END IF;

  IF v_is_local THEN
    RETURN QUERY SELECT v_dom_local, 0::integer, true;
    RETURN;
  END IF;

  IF v_modo IN ('hibrido', 'zonas') THEN
    v_norm_dept := COALESCE(NULLIF(v_norm_dept, ''), lower(translate(COALESCE(v_dest_dept, ''), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN')));
    IF v_norm_dept <> '' THEN
      FOR v_dept_rec IN
        SELECT key, value FROM jsonb_each_text(COALESCE(v_cfg->'departamentoTarifas', '{}'::jsonb))
      LOOP
        IF lower(translate(trim(v_dept_rec.key), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN')) = v_norm_dept
          AND v_dept_rec.value ~ '^\d+(\.\d+)?$'
          AND v_dept_rec.value::numeric >= 0 THEN
          v_dept_override := v_dept_rec.value::numeric;
          EXIT;
        END IF;
      END LOOP;
      IF v_dept_override IS NOT NULL THEN
        RETURN QUERY SELECT v_dept_override, v_dist, false;
        RETURN;
      END IF;
    END IF;
  END IF;

  IF v_dest_esp THEN
    RETURN QUERY SELECT (CASE WHEN v_especial_cobro THEN 0 ELSE v_tar_especial END)::numeric, v_dist, false;
    RETURN;
  END IF;

  IF v_dist <= 120 THEN
    RETURN QUERY SELECT v_tar_cercana, v_dist, false;
  ELSIF v_dist <= 420 THEN
    RETURN QUERY SELECT v_tar_media, v_dist, false;
  ELSE
    RETURN QUERY SELECT v_tar_lejana, v_dist, false;
  END IF;
END;
$$;

-- ============================================================================
-- Lectura pública segura para Tienda Online (oculta gastosOperativos y facturación)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_public_storefront_empresa(p_empresa_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_emp RECORD;
  v_sub_ok BOOLEAN;
  v_safe_shipping JSONB;
BEGIN
  IF NULLIF(trim(COALESCE(p_empresa_id, '')), '') IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT *
  INTO v_emp
  FROM public.empresas
  WHERE id = trim(p_empresa_id)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  v_sub_ok := public.is_company_subscription_active(v_emp.id);
  IF v_emp.activa IS NOT TRUE OR NOT v_sub_ok THEN
    RETURN jsonb_build_object(
      'id', v_emp.id,
      'nombre', v_emp.nombre,
      'color', COALESCE(v_emp.color, '#00C8FF'),
      'activa', false,
      'suscripcion_estado', 'pausada'
    );
  END IF;

  v_safe_shipping := CASE
    WHEN v_emp.shipping_config IS NOT NULL THEN
      CASE
        WHEN COALESCE((v_emp.shipping_config->>'cuponActivo')::boolean, false) IS TRUE
          THEN v_emp.shipping_config - 'gastosOperativos'
        ELSE v_emp.shipping_config - 'gastosOperativos' - 'cuponCodigo' - 'cuponPorcentaje' - 'cuponMinimo'
      END
    ELSE NULL
  END;

  RETURN jsonb_build_object(
    'id', v_emp.id,
    'nombre', v_emp.nombre,
    'nit', v_emp.nit,
    'direccion', v_emp.direccion,
    'ciudad', v_emp.ciudad,
    'telefono', v_emp.telefono,
    'whatsapp', v_emp.whatsapp,
    'instagram', v_emp.instagram,
    'facebook', v_emp.facebook,
    'wompi_public_key', v_emp.wompi_public_key,
    'wompi_link', v_emp.wompi_link,
    'nequi_numero', v_emp.nequi_numero,
    'llave_breb', v_emp.llave_breb,
    'banco_info', v_emp.banco_info,
    'pago_contra_entrega', COALESCE(v_emp.pago_contra_entrega, true),
    'shipping_config', v_safe_shipping,
    'iva', COALESCE(v_emp.iva, 0),
    'color', COALESCE(v_emp.color, '#00C8FF'),
    'activa', true,
    'suscripcion_estado', 'activa'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_storefront_empresa(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_storefront_empresa(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_public_storefront_productos(p_empresa_id TEXT)
RETURNS TABLE (
  id TEXT,
  empresa_id TEXT,
  nombre TEXT,
  sku TEXT,
  cat TEXT,
  precio NUMERIC,
  stock INTEGER,
  img TEXT,
  imgs JSONB,
  estado TEXT,
  descripcion TEXT,
  destacado BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
BEGIN
  IF v_clean_emp IS NULL OR v_clean_emp !~ '^[A-Za-z0-9_-]{2,32}$' THEN
    RETURN;
  END IF;

  IF NOT public.is_company_subscription_active(v_clean_emp) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    p.empresa_id,
    p.nombre,
    p.sku,
    p.cat,
    p.precio,
    p.stock,
    p.img,
    COALESCE(p.imgs, '[]'::jsonb) AS imgs,
    p.estado,
    p.descripcion,
    COALESCE(p.destacado, false) AS destacado
  FROM public.productos p
  WHERE p.empresa_id = v_clean_emp
    AND p.estado = 'Activo'
  ORDER BY COALESCE(p.destacado, false) DESC, p.nombre ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_storefront_productos(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_storefront_productos(TEXT) TO anon, authenticated;

-- ============================================================================
-- Funciones Atómicas (equivalentes a Firestore writeBatch)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.registrar_venta_pos(
  p_venta JSONB,
  p_stock_updates JSONB
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_venta_id TEXT := NULLIF(trim(COALESCE(p_venta->>'id', '')), '');
  v_empresa_id TEXT := NULLIF(trim(COALESCE(p_venta->>'empresa_id', '')), '');
  v_origen TEXT := COALESCE(NULLIF(trim(p_venta->>'origen'), ''), 'POS');
  v_estado TEXT := COALESCE(NULLIF(trim(p_venta->>'estado'), ''), 'Pagada');
  v_cliente_id TEXT := NULLIF(trim(COALESCE(p_venta->>'cliente_id', '')), '');
  v_cliente_nombre TEXT := NULLIF(trim(COALESCE(p_venta->>'cliente', '')), '');
  v_cliente_tel TEXT := NULLIF(trim(COALESCE(p_venta->>'cliente_tel', '')), '');
  v_cliente_email TEXT := NULLIF(trim(COALESCE(p_venta->>'cliente_email', '')), '');
  v_cliente_ciudad TEXT := NULLIF(trim(COALESCE(p_venta->>'cliente_ciudad', '')), '');
  v_cliente_dir TEXT := NULLIF(trim(COALESCE(p_venta->>'cliente_dir', '')), '');
  v_tel_digits TEXT := regexp_replace(COALESCE(p_venta->>'cliente_tel', ''), '\D', '', 'g');
  v_existing_cliente_id TEXT;
  v_existing_sale_emp TEXT;
  v_empresa_activa BOOLEAN;
  v_empresa_ciudad TEXT;
  v_shipping_cfg JSONB;
  v_ship_calc RECORD;
  v_items JSONB := COALESCE(p_venta->'items', '[]'::jsonb);
  v_clean_items JSONB := '[]'::jsonb;
  v_calc_subtotal NUMERIC := 0;
  v_calc_total NUMERIC := 0;
  v_calc_costo NUMERIC := 0;
  v_total_qty INTEGER := 0;
  v_first_prod_id TEXT := p_venta->>'producto_id';
  v_first_prod_nombre TEXT := p_venta->>'producto';
  v_first_precio NUMERIC := GREATEST(0, COALESCE((p_venta->>'precio')::numeric, 0));
  v_descuento NUMERIC := GREATEST(0, COALESCE((p_venta->>'descuento')::numeric, 0));
  v_envio_req NUMERIC := GREATEST(0, COALESCE((p_venta->>'envio')::numeric, 0));
  v_envio NUMERIC := 0;
  v_ciudad_destino TEXT := NULLIF(trim(COALESCE(p_venta->>'ciudad_destino', '')), '');
  v_distancia_km INTEGER := CASE WHEN COALESCE(p_venta->>'distancia_km', '') ~ '^\d+$' THEN (p_venta->>'distancia_km')::integer ELSE NULL END;
  v_cupon_codigo_req TEXT := upper(NULLIF(trim(COALESCE(p_venta->>'cupon_codigo', '')), ''));
  v_cupon_activo BOOLEAN := false;
  v_cupon_codigo_cfg TEXT := '';
  v_cupon_pct NUMERIC := 0;
  v_cupon_min NUMERIC := 0;
  v_cupon_solo_primera BOOLEAN := true;
  v_acumular_promo BOOLEAN := false;
  v_solo_ciudad_base BOOLEAN := true;
  v_is_ciudad_base BOOLEAN := false;
  v_ciudad_base_norm TEXT := '';
  v_ciudad_dest_norm TEXT := '';
  v_clean_email TEXT := lower(NULLIF(trim(COALESCE(p_venta->>'cliente_email', '')), ''));
  v_ya_compro BOOLEAN := false;
  v_envio_gratis_desde NUMERIC := 0;
  v_item_prod_id TEXT;
  v_item_qty INTEGER;
  v_item_precio NUMERIC;
  v_item_costo NUMERIC;
  v_db_prod RECORD;
  item JSONB;
BEGIN
  IF v_empresa_id IS NULL OR v_venta_id IS NULL THEN
    RAISE EXCEPTION 'empresa_id e id de venta requeridos';
  END IF;

  SELECT activa, ciudad, shipping_config
  INTO v_empresa_activa, v_empresa_ciudad, v_shipping_cfg
  FROM public.empresas
  WHERE id = v_empresa_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Empresa no encontrada';
  END IF;

  -- Evitar colisión o sobreescritura cruzada entre empresas por ID de venta
  SELECT empresa_id INTO v_existing_sale_emp
  FROM public.ventas
  WHERE id = v_venta_id
  FOR UPDATE;

  IF FOUND AND v_existing_sale_emp IS DISTINCT FROM v_empresa_id THEN
    RAISE EXCEPTION 'Conflicto de identificador de venta entre empresas';
  END IF;

  -- Si hay sesión iniciada, exigir pertenencia a la empresa (salvo superadmin) y suscripción activa
  IF v_uid IS NOT NULL THEN
    IF NOT public.is_superadmin() AND v_empresa_id IS DISTINCT FROM public.current_user_empresa_id() THEN
      RAISE EXCEPTION 'No autorizado para operar en esta empresa';
    END IF;
    IF NOT public.is_superadmin() AND NOT public.is_company_subscription_active(v_empresa_id) THEN
      RAISE EXCEPTION 'Suscripción pausada o vencida. Renueva tu plan para registrar ventas.';
    END IF;
    IF v_estado NOT IN ('Pagada', 'Pendiente', 'Cancelada', 'Devuelta') THEN
      v_estado := 'Pagada';
    END IF;

    IF v_existing_sale_emp IS NULL THEN
      IF jsonb_typeof(v_items) = 'array' AND jsonb_array_length(v_items) > 0 THEN
        v_first_prod_id := NULL;
        v_first_prod_nombre := NULL;
        FOR item IN SELECT * FROM jsonb_array_elements(v_items)
        LOOP
          v_item_prod_id := NULLIF(trim(COALESCE(item->>'productoId', item->>'id', '')), '');
          v_item_qty := GREATEST(1, COALESCE((item->>'qty')::integer, 1));
          v_item_precio := GREATEST(0, COALESCE((item->>'precio')::numeric, 0));
          v_item_costo := GREATEST(0, COALESCE((item->>'costo')::numeric, 0));

          IF v_item_prod_id IS NOT NULL THEN
            SELECT id, nombre, sku, precio, costo, stock
            INTO v_db_prod
            FROM public.productos
            WHERE id = v_item_prod_id AND empresa_id = v_empresa_id
            FOR UPDATE;
          ELSE
            v_db_prod := NULL;
          END IF;

          IF v_db_prod.id IS NOT NULL THEN
            UPDATE public.productos
            SET stock = GREATEST(0, stock - v_item_qty),
                updated_at = now()
            WHERE id = v_db_prod.id AND empresa_id = v_empresa_id;

            v_item_precio := COALESCE(v_db_prod.precio, v_item_precio);
            v_item_costo := COALESCE(v_db_prod.costo, v_item_costo);
            v_clean_items := v_clean_items || jsonb_build_array(
              jsonb_build_object(
                'productoId', v_db_prod.id,
                'nombre', v_db_prod.nombre,
                'sku', v_db_prod.sku,
                'precio', v_item_precio,
                'costo', v_item_costo,
                'qty', v_item_qty
              )
            );
            IF v_first_prod_id IS NULL THEN
              v_first_prod_id := v_db_prod.id;
              v_first_prod_nombre := v_db_prod.nombre;
              v_first_precio := v_item_precio;
            END IF;
          ELSE
            v_clean_items := v_clean_items || jsonb_build_array(item);
            IF v_first_prod_id IS NULL THEN
              v_first_prod_id := v_item_prod_id;
              v_first_prod_nombre := NULLIF(trim(COALESCE(item->>'nombre', '')), '');
              v_first_precio := v_item_precio;
            END IF;
          END IF;

          v_calc_subtotal := v_calc_subtotal + (v_item_precio * v_item_qty);
          v_calc_costo := v_calc_costo + (v_item_costo * v_item_qty);
          v_total_qty := v_total_qty + v_item_qty;
        END LOOP;

        IF jsonb_array_length(v_clean_items) > 1 AND v_first_prod_nombre IS NOT NULL THEN
          v_first_prod_nombre := v_first_prod_nombre || ' (+' || (jsonb_array_length(v_clean_items) - 1)::text || ')';
        END IF;

        v_descuento := LEAST(v_calc_subtotal, v_descuento);
        v_calc_total := GREATEST(0, v_calc_subtotal - v_descuento) + v_envio_req;
        v_items := v_clean_items;
      ELSE
        v_calc_total := GREATEST(0, COALESCE((p_venta->>'total')::numeric, 0));
        v_calc_costo := GREATEST(0, COALESCE((p_venta->>'costo_total')::numeric, 0));
        v_total_qty := GREATEST(1, COALESCE((p_venta->>'qty')::integer, 1));
      END IF;
    END IF;
  ELSE
    -- Pedidos anónimos desde Tienda Online: validar empresa activa, suscripción, precios, stock, topes y estado Pendiente
    IF v_origen <> 'Tienda Online' THEN
      RAISE EXCEPTION 'Autenticación requerida para ventas POS';
    END IF;
    IF v_venta_id !~ '^[A-Za-z0-9_-]{3,80}$' THEN
      RAISE EXCEPTION 'Identificador de pedido inválido';
    END IF;
    IF v_empresa_activa IS NOT TRUE OR NOT public.is_company_subscription_active(v_empresa_id) THEN
      RAISE EXCEPTION 'Tienda no disponible para compras en línea';
    END IF;
    IF v_existing_sale_emp IS NOT NULL THEN
      RAISE EXCEPTION 'Este pedido ya fue registrado';
    END IF;
    IF jsonb_typeof(v_items) <> 'array' OR jsonb_array_length(v_items) = 0 THEN
      RAISE EXCEPTION 'El carrito debe contener al menos un producto válido';
    END IF;
    IF jsonb_array_length(v_items) > 25 THEN
      RAISE EXCEPTION 'Límite máximo de 25 líneas de producto por pedido en línea';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_items) AS elem
      WHERE NULLIF(trim(COALESCE(elem->>'productoId', '')), '') IS NULL
         OR COALESCE(elem->>'qty', '') !~ '^\d+$'
         OR COALESCE((elem->>'qty')::integer, 0) < 1
    ) THEN
      RAISE EXCEPTION 'Producto o cantidad inválida en el pedido';
    END IF;

    v_estado := 'Pendiente';
    v_descuento := 0;
    v_first_prod_id := NULL;
    v_first_prod_nombre := NULL;

    -- Orden determinístico por productoId y agrupación para evitar deadlocks bajo concurrencia
    FOR item IN
      SELECT jsonb_build_object(
        'productoId', trim(elem->>'productoId'),
        'qty', SUM((elem->>'qty')::integer)
      )
      FROM jsonb_array_elements(v_items) AS elem
      GROUP BY trim(elem->>'productoId')
      ORDER BY trim(elem->>'productoId') ASC
    LOOP
      v_item_prod_id := item->>'productoId';
      v_item_qty := (item->>'qty')::integer;
      IF v_item_qty < 1 OR v_item_qty > 20 THEN
        RAISE EXCEPTION 'Cantidad permitida por producto en línea: entre 1 y 20 unidades';
      END IF;
      IF v_total_qty + v_item_qty > 50 THEN
        RAISE EXCEPTION 'Límite máximo de 50 unidades totales por pedido en línea';
      END IF;

      SELECT id, nombre, sku, precio, costo, stock, estado
      INTO v_db_prod
      FROM public.productos
      WHERE id = v_item_prod_id
        AND empresa_id = v_empresa_id
      FOR UPDATE;

      IF NOT FOUND OR v_db_prod.estado <> 'Activo' THEN
        RAISE EXCEPTION 'Producto no disponible: %', v_item_prod_id;
      END IF;
      IF v_db_prod.stock < v_item_qty THEN
        RAISE EXCEPTION 'Stock insuficiente para %', v_db_prod.nombre;
      END IF;

      UPDATE public.productos
      SET stock = stock - v_item_qty,
          updated_at = now()
      WHERE id = v_db_prod.id AND empresa_id = v_empresa_id;

      v_calc_total := v_calc_total + (COALESCE(v_db_prod.precio, 0) * v_item_qty);
      v_calc_costo := v_calc_costo + (COALESCE(v_db_prod.costo, 0) * v_item_qty);
      v_total_qty := v_total_qty + v_item_qty;

      IF v_first_prod_id IS NULL THEN
        v_first_prod_id := v_db_prod.id;
        v_first_prod_nombre := v_db_prod.nombre;
        v_first_precio := COALESCE(v_db_prod.precio, 0);
      END IF;

      v_clean_items := v_clean_items || jsonb_build_array(
        jsonb_build_object(
          'productoId', v_db_prod.id,
          'nombre', v_db_prod.nombre,
          'sku', v_db_prod.sku,
          'precio', COALESCE(v_db_prod.precio, 0),
          'costo', COALESCE(v_db_prod.costo, 0),
          'qty', v_item_qty
        )
      );
    END LOOP;

    IF jsonb_array_length(v_clean_items) > 1 THEN
      v_first_prod_nombre := v_first_prod_nombre || ' (+' || (jsonb_array_length(v_clean_items) - 1)::text || ')';
    END IF;

    v_cupon_activo := COALESCE((v_shipping_cfg->>'cuponActivo')::boolean, false);
    v_cupon_codigo_cfg := upper(COALESCE(NULLIF(trim(v_shipping_cfg->>'cuponCodigo'), ''), 'BIENVENIDO10'));
    v_cupon_pct := LEAST(50, GREATEST(0, COALESCE((v_shipping_cfg->>'cuponPorcentaje')::numeric, 10)));
    v_cupon_min := GREATEST(0, COALESCE((v_shipping_cfg->>'cuponMinimo')::numeric, 0));
    v_cupon_solo_primera := COALESCE((v_shipping_cfg->>'cuponSoloPrimeraCompra')::boolean, true);
    v_acumular_promo := COALESCE((v_shipping_cfg->>'acumularCuponYEnvioGratis')::boolean, false);
    v_solo_ciudad_base := COALESCE((v_shipping_cfg->>'envioGratisSoloCiudadBase')::boolean, true);
    v_envio_gratis_desde := GREATEST(0, COALESCE((v_shipping_cfg->>'envioGratisDesde')::numeric, 0));

    IF v_cupon_activo AND v_cupon_codigo_req IS NOT NULL AND v_cupon_codigo_req = v_cupon_codigo_cfg AND v_cupon_pct > 0 THEN
      IF v_calc_total < v_cupon_min THEN
        RAISE EXCEPTION 'El cupón % requiere compra mínima de %', v_cupon_codigo_cfg, v_cupon_min;
      END IF;
      IF v_cupon_solo_primera THEN
        IF length(v_tel_digits) < 7 AND v_clean_email IS NULL THEN
          RAISE EXCEPTION 'Ingresa tu celular o correo para validar tu primera compra con cupón';
        END IF;
        SELECT EXISTS (
          SELECT 1
          FROM public.ventas v
          LEFT JOIN public.clientes c ON c.id = v.cliente_id AND c.empresa_id = v.empresa_id
          WHERE v.empresa_id = v_empresa_id
            AND v.estado NOT IN ('Cancelada', 'Devuelta')
            AND (
              (length(v_tel_digits) >= 7 AND (
                (length(v_tel_digits) >= 10 AND right(regexp_replace(COALESCE(c.tel, ''), '\D', '', 'g'), 10) = right(v_tel_digits, 10))
                OR (length(v_tel_digits) < 10 AND regexp_replace(COALESCE(c.tel, ''), '\D', '', 'g') = v_tel_digits)
              ))
              OR (v_clean_email IS NOT NULL AND lower(trim(COALESCE(c.email, ''))) = v_clean_email)
            )
        ) INTO v_ya_compro;
        IF v_ya_compro THEN
          RAISE EXCEPTION 'El cupón % es válido únicamente en la primera compra web', v_cupon_codigo_cfg;
        END IF;
      END IF;
      v_descuento := ROUND(v_calc_total * (v_cupon_pct / 100.0));
    END IF;

    -- Cálculo autoritativo de envío en servidor (no confía en envío/distancia enviados por cliente anónimo)
    SELECT *
    INTO v_ship_calc
    FROM public.calcular_envio_colombia_yabi(
      v_shipping_cfg,
      v_calc_total,
      v_descuento,
      p_venta->>'transportadora',
      v_ciudad_destino,
      v_cliente_ciudad,
      v_empresa_ciudad
    );
    v_envio := GREATEST(0, COALESCE(v_ship_calc.costo_envio, 0));
    v_distancia_km := v_ship_calc.distancia_km;
    v_is_ciudad_base := COALESCE(v_ship_calc.es_ciudad_base, false);

    v_calc_total := GREATEST(0, v_calc_total - v_descuento) + v_envio;
  END IF;

  -- Auto-registrar cliente (si es anónimo, nunca sobrescribir datos de clientes existentes)
  IF v_cliente_nombre IS NOT NULL AND (v_cliente_tel IS NOT NULL OR v_cliente_email IS NOT NULL) THEN
    IF length(v_tel_digits) >= 7 THEN
      SELECT id INTO v_existing_cliente_id
      FROM public.clientes
      WHERE empresa_id = v_empresa_id
        AND regexp_replace(COALESCE(tel, ''), '\D', '', 'g') = v_tel_digits
      LIMIT 1;
    END IF;

    IF v_existing_cliente_id IS NULL AND v_cliente_email IS NOT NULL THEN
      SELECT id INTO v_existing_cliente_id
      FROM public.clientes
      WHERE empresa_id = v_empresa_id
        AND lower(trim(COALESCE(email, ''))) = lower(v_cliente_email)
      LIMIT 1;
    END IF;

    IF v_existing_cliente_id IS NOT NULL THEN
      v_cliente_id := v_existing_cliente_id;
      IF v_uid IS NOT NULL THEN
        UPDATE public.clientes
        SET nombre = COALESCE(v_cliente_nombre, nombre),
            email = COALESCE(v_cliente_email, email),
            tel = COALESCE(v_cliente_tel, tel),
            ciudad = COALESCE(v_cliente_ciudad, ciudad),
            dir = COALESCE(v_cliente_dir, dir),
            estado = 'Activo'
        WHERE id = v_existing_cliente_id AND empresa_id = v_empresa_id;
      END IF;
    ELSE
      IF v_cliente_id IS NULL OR v_cliente_id = 'C005' OR v_uid IS NULL THEN
        v_cliente_id := 'C-' || substr(md5(v_empresa_id || '-' || COALESCE(NULLIF(v_tel_digits, ''), v_cliente_email, v_cliente_nombre) || '-' || clock_timestamp()::text), 1, 8);
      END IF;
      INSERT INTO public.clientes (id, empresa_id, nombre, email, tel, ciudad, dir, estado)
      VALUES (
        v_cliente_id,
        v_empresa_id,
        left(v_cliente_nombre, 120),
        left(v_cliente_email, 180),
        left(v_cliente_tel, 40),
        left(v_cliente_ciudad, 100),
        left(v_cliente_dir, 300),
        'Activo'
      )
      ON CONFLICT (id) DO NOTHING;
    END IF;
  END IF;

  IF v_uid IS NULL THEN
    INSERT INTO public.ventas (
      id, empresa_id, orden, cliente_id, cliente, producto_id, producto,
      items, precio, qty, descuento, envio, ciudad_destino, distancia_km,
      total, costo_total, pago, fecha, hora,
      estado, transportadora, guia, vendedor, notas, origen
    ) VALUES (
      v_venta_id,
      v_empresa_id,
      left(NULLIF(trim(COALESCE(p_venta->>'orden', '')), ''), 64),
      v_cliente_id,
      left(COALESCE(v_cliente_nombre, 'Comprador Tienda Online'), 120),
      v_first_prod_id,
      COALESCE(v_first_prod_nombre, 'Pedido Tienda Online'),
      v_clean_items,
      v_first_precio,
      GREATEST(1, v_total_qty),
      v_descuento,
      v_envio,
      left(v_ciudad_destino, 100),
      v_distancia_km,
      v_calc_total,
      v_calc_costo,
      left(NULLIF(trim(COALESCE(p_venta->>'pago', '')), ''), 60),
      CURRENT_DATE,
      left(NULLIF(trim(COALESCE(p_venta->>'hora', '')), ''), 20),
      'Pendiente',
      left(NULLIF(trim(COALESCE(p_venta->>'transportadora', '')), ''), 80),
      NULL,
      'Tienda Web',
      left(NULLIF(trim(COALESCE(p_venta->>'notas', '')), ''), 500),
      'Tienda Online'
    );
  ELSE
    INSERT INTO public.ventas (
      id, empresa_id, orden, cliente_id, cliente, producto_id, producto,
      items, precio, qty, descuento, envio, ciudad_destino, distancia_km,
      total, costo_total, pago, fecha, hora,
      estado, transportadora, guia, vendedor, notas, origen
    ) VALUES (
      v_venta_id,
      v_empresa_id,
      p_venta->>'orden',
      v_cliente_id,
      p_venta->>'cliente',
      v_first_prod_id,
      COALESCE(v_first_prod_nombre, p_venta->>'producto'),
      v_items,
      v_first_precio,
      GREATEST(1, v_total_qty),
      v_descuento,
      v_envio_req,
      v_ciudad_destino,
      v_distancia_km,
      v_calc_total,
      v_calc_costo,
      p_venta->>'pago',
      COALESCE((p_venta->>'fecha')::date, CURRENT_DATE),
      p_venta->>'hora',
      v_estado,
      p_venta->>'transportadora',
      p_venta->>'guia',
      p_venta->>'vendedor',
      p_venta->>'notas',
      v_origen
    )
    ON CONFLICT (id) DO UPDATE SET
      estado = EXCLUDED.estado,
      transportadora = EXCLUDED.transportadora,
      guia = EXCLUDED.guia
    WHERE public.ventas.empresa_id = v_empresa_id;

    -- Fallback solo para llamadas legacy sin items detallados y venta nueva
    IF v_existing_sale_emp IS NULL AND v_total_qty = 0 THEN
      FOR item IN SELECT * FROM jsonb_array_elements(COALESCE(p_stock_updates, '[]'::jsonb))
      LOOP
        UPDATE public.productos
        SET stock = GREATEST(0, (item->>'stock')::integer),
            updated_at = now()
        WHERE id = item->>'id'
          AND empresa_id = v_empresa_id;
      END LOOP;
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_venta_pos(JSONB, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_venta_pos(JSONB, JSONB) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.cambiar_estado_venta_yabi(
  p_empresa_id TEXT,
  p_venta_id TEXT,
  p_nuevo_estado TEXT,
  p_reingresar_stock BOOLEAN DEFAULT true,
  p_motivo TEXT DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_sale RECORD;
  v_will_be_returned BOOLEAN;
  v_should_restock BOOLEAN;
  v_prev_restocked BOOLEAN;
  v_item JSONB;
  v_prod_id TEXT;
  v_sku TEXT;
  v_nombre TEXT;
  v_target_prod_id TEXT;
  v_qty INTEGER;
  v_clean_motivo TEXT := NULLIF(trim(COALESCE(p_motivo, '')), '');
BEGIN
  IF v_uid IS NULL OR (NOT public.is_superadmin() AND p_empresa_id IS DISTINCT FROM public.current_user_empresa_id()) THEN
    RAISE EXCEPTION 'No autorizado para modificar ventas de esta empresa';
  END IF;
  IF NOT public.is_superadmin() AND NOT public.is_company_subscription_active(p_empresa_id) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida. Renueva tu plan para actualizar ventas.';
  END IF;

  IF p_nuevo_estado NOT IN ('Pagada', 'Pendiente', 'Cancelada', 'Devuelta') THEN
    RAISE EXCEPTION 'Estado de venta inválido';
  END IF;

  SELECT * INTO v_sale
  FROM public.ventas
  WHERE id = p_venta_id AND empresa_id = p_empresa_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orden no encontrada';
  END IF;

  v_will_be_returned := p_nuevo_estado IN ('Cancelada', 'Devuelta');
  v_prev_restocked := COALESCE(v_sale.stock_reingresado, false);
  v_should_restock := CASE
    WHEN p_nuevo_estado = 'Cancelada' THEN COALESCE(p_reingresar_stock, true)
    WHEN p_nuevo_estado = 'Devuelta' THEN COALESCE(p_reingresar_stock, true)
    ELSE false
  END;

  IF v_will_be_returned AND v_should_restock AND NOT v_prev_restocked THEN
    IF jsonb_typeof(COALESCE(v_sale.items, '[]'::jsonb)) = 'array' AND jsonb_array_length(COALESCE(v_sale.items, '[]'::jsonb)) > 0 THEN
      FOR v_item IN SELECT * FROM jsonb_array_elements(v_sale.items)
      LOOP
        v_prod_id := NULLIF(trim(COALESCE(v_item->>'productoId', v_item->>'id', '')), '');
        v_sku := NULLIF(trim(COALESCE(v_item->>'sku', '')), '');
        v_nombre := NULLIF(trim(COALESCE(v_item->>'nombre', '')), '');
        v_qty := GREATEST(0, COALESCE((v_item->>'qty')::integer, 0));
        v_target_prod_id := NULL;

        IF v_prod_id IS NOT NULL THEN
          SELECT id INTO v_target_prod_id FROM public.productos WHERE id = v_prod_id AND empresa_id = p_empresa_id LIMIT 1;
        END IF;
        IF v_target_prod_id IS NULL AND v_sku IS NOT NULL THEN
          SELECT id INTO v_target_prod_id FROM public.productos WHERE empresa_id = p_empresa_id AND lower(trim(sku)) = lower(v_sku) LIMIT 1;
        END IF;
        IF v_target_prod_id IS NULL AND v_nombre IS NOT NULL THEN
          SELECT id INTO v_target_prod_id FROM public.productos WHERE empresa_id = p_empresa_id AND lower(trim(nombre)) = lower(v_nombre) LIMIT 1;
        END IF;

        IF v_target_prod_id IS NOT NULL AND v_qty > 0 THEN
          UPDATE public.productos
          SET stock = stock + v_qty,
              updated_at = now()
          WHERE id = v_target_prod_id AND empresa_id = p_empresa_id;
        END IF;
      END LOOP;
    ELSE
      v_qty := GREATEST(0, COALESCE(v_sale.qty, 0));
      v_prod_id := NULLIF(trim(COALESCE(v_sale.producto_id, '')), '');
      v_nombre := NULLIF(regexp_replace(trim(COALESCE(v_sale.producto, '')), '\s*\(\+\d+\)$', ''), '');
      v_target_prod_id := NULL;

      IF v_prod_id IS NOT NULL THEN
        SELECT id INTO v_target_prod_id FROM public.productos WHERE id = v_prod_id AND empresa_id = p_empresa_id LIMIT 1;
      END IF;
      IF v_target_prod_id IS NULL AND v_nombre IS NOT NULL THEN
        SELECT id INTO v_target_prod_id FROM public.productos WHERE empresa_id = p_empresa_id AND lower(trim(nombre)) = lower(v_nombre) LIMIT 1;
      END IF;

      IF v_target_prod_id IS NOT NULL AND v_qty > 0 THEN
        UPDATE public.productos
        SET stock = stock + v_qty,
            updated_at = now()
        WHERE id = v_target_prod_id AND empresa_id = p_empresa_id;
      END IF;
    END IF;
  ELSIF (NOT v_will_be_returned OR NOT v_should_restock) AND v_prev_restocked THEN
    IF jsonb_typeof(COALESCE(v_sale.items, '[]'::jsonb)) = 'array' AND jsonb_array_length(COALESCE(v_sale.items, '[]'::jsonb)) > 0 THEN
      FOR v_item IN SELECT * FROM jsonb_array_elements(v_sale.items)
      LOOP
        v_prod_id := NULLIF(trim(COALESCE(v_item->>'productoId', v_item->>'id', '')), '');
        v_sku := NULLIF(trim(COALESCE(v_item->>'sku', '')), '');
        v_nombre := NULLIF(trim(COALESCE(v_item->>'nombre', '')), '');
        v_qty := GREATEST(0, COALESCE((v_item->>'qty')::integer, 0));
        v_target_prod_id := NULL;

        IF v_prod_id IS NOT NULL THEN
          SELECT id INTO v_target_prod_id FROM public.productos WHERE id = v_prod_id AND empresa_id = p_empresa_id LIMIT 1;
        END IF;
        IF v_target_prod_id IS NULL AND v_sku IS NOT NULL THEN
          SELECT id INTO v_target_prod_id FROM public.productos WHERE empresa_id = p_empresa_id AND lower(trim(sku)) = lower(v_sku) LIMIT 1;
        END IF;
        IF v_target_prod_id IS NULL AND v_nombre IS NOT NULL THEN
          SELECT id INTO v_target_prod_id FROM public.productos WHERE empresa_id = p_empresa_id AND lower(trim(nombre)) = lower(v_nombre) LIMIT 1;
        END IF;

        IF v_target_prod_id IS NOT NULL AND v_qty > 0 THEN
          UPDATE public.productos
          SET stock = GREATEST(0, stock - v_qty),
              updated_at = now()
          WHERE id = v_target_prod_id AND empresa_id = p_empresa_id;
        END IF;
      END LOOP;
    ELSE
      v_qty := GREATEST(0, COALESCE(v_sale.qty, 0));
      v_prod_id := NULLIF(trim(COALESCE(v_sale.producto_id, '')), '');
      v_nombre := NULLIF(regexp_replace(trim(COALESCE(v_sale.producto, '')), '\s*\(\+\d+\)$', ''), '');
      v_target_prod_id := NULL;

      IF v_prod_id IS NOT NULL THEN
        SELECT id INTO v_target_prod_id FROM public.productos WHERE id = v_prod_id AND empresa_id = p_empresa_id LIMIT 1;
      END IF;
      IF v_target_prod_id IS NULL AND v_nombre IS NOT NULL THEN
        SELECT id INTO v_target_prod_id FROM public.productos WHERE empresa_id = p_empresa_id AND lower(trim(nombre)) = lower(v_nombre) LIMIT 1;
      END IF;

      IF v_target_prod_id IS NOT NULL AND v_qty > 0 THEN
        UPDATE public.productos
        SET stock = GREATEST(0, stock - v_qty),
            updated_at = now()
        WHERE id = v_target_prod_id AND empresa_id = p_empresa_id;
      END IF;
    END IF;
  END IF;

  UPDATE public.ventas
  SET estado = p_nuevo_estado,
      motivo_devolucion = CASE
        WHEN v_will_be_returned THEN COALESCE(v_clean_motivo, motivo_devolucion)
        ELSE NULL
      END,
      stock_reingresado = CASE
        WHEN v_will_be_returned THEN v_should_restock
        ELSE false
      END
  WHERE id = p_venta_id AND empresa_id = p_empresa_id;
END;
$$;

REVOKE ALL ON FUNCTION public.cambiar_estado_venta_yabi(TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cambiar_estado_venta_yabi(TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.recibir_compra(
  p_empresa_id TEXT,
  p_compra_id TEXT,
  p_producto_id TEXT,
  p_nuevo_stock INTEGER
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_compra RECORD;
  v_target_prod_id TEXT;
BEGIN
  IF auth.uid() IS NULL OR (
    NOT public.is_superadmin()
    AND (
      p_empresa_id IS DISTINCT FROM public.current_user_empresa_id()
      OR public.current_user_role() NOT IN ('admin', 'bodega')
    )
  ) THEN
    RAISE EXCEPTION 'No autorizado para recibir compras en esta empresa';
  END IF;

  IF NOT public.is_superadmin() AND NOT public.is_company_subscription_active(p_empresa_id) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida. Renueva tu plan para recibir inventario.';
  END IF;

  SELECT id, producto_id, qty, estado
  INTO v_compra
  FROM public.compras
  WHERE id = p_compra_id AND empresa_id = p_empresa_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orden de compra no encontrada';
  END IF;

  IF v_compra.estado = 'Recibida' THEN
    RETURN;
  END IF;

  UPDATE public.compras
  SET estado = 'Recibida'
  WHERE id = p_compra_id AND empresa_id = p_empresa_id;

  v_target_prod_id := COALESCE(NULLIF(trim(COALESCE(p_producto_id, '')), ''), v_compra.producto_id);
  IF v_target_prod_id IS NOT NULL THEN
    UPDATE public.productos
    SET stock = GREATEST(0, stock + GREATEST(1, v_compra.qty)),
        updated_at = now()
    WHERE id = v_target_prod_id AND empresa_id = p_empresa_id;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.recibir_compra(TEXT, TEXT, TEXT, INTEGER) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recibir_compra(TEXT, TEXT, TEXT, INTEGER) TO authenticated;

CREATE OR REPLACE FUNCTION public.registrar_dueno_yabi(
  p_empresa_id TEXT DEFAULT 'EMP001',
  p_nombre_tienda TEXT DEFAULT 'DIGITAL YA''BI',
  p_nombre_dueno TEXT DEFAULT 'Propietario',
  p_nit TEXT DEFAULT NULL,
  p_direccion TEXT DEFAULT NULL,
  p_ciudad TEXT DEFAULT NULL,
  p_telefono TEXT DEFAULT NULL,
  p_iva NUMERIC DEFAULT 0
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_emp_id TEXT := COALESCE(NULLIF(trim(p_empresa_id), ''), 'EMP001');
  v_tienda TEXT := COALESCE(NULLIF(trim(p_nombre_tienda), ''), 'DIGITAL YA''BI');
  v_dueno TEXT := COALESCE(NULLIF(trim(p_nombre_dueno), ''), 'Propietario');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión primero para registrar la tienda.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.usuarios WHERE rol = 'superadmin' AND uid <> v_uid) THEN
    RAISE EXCEPTION 'Ya existe un propietario principal registrado en YA''BI Store.';
  END IF;

  SELECT COALESCE(
    (SELECT email FROM auth.users WHERE id = v_uid),
    NULLIF(trim(COALESCE(auth.jwt() ->> 'email', '')), '')
  ) INTO v_email;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'No se encontró el correo del usuario autenticado.';
  END IF;

  INSERT INTO public.empresas (id, nombre, nit, direccion, ciudad, telefono, iva, plan, color, activa, suscripcion_estado, prueba_fin)
  VALUES (
    v_emp_id,
    v_tienda,
    NULLIF(trim(COALESCE(p_nit, '')), ''),
    NULLIF(trim(COALESCE(p_direccion, '')), ''),
    NULLIF(trim(COALESCE(p_ciudad, '')), ''),
    NULLIF(trim(COALESCE(p_telefono, '')), ''),
    COALESCE(p_iva, 0),
    'Oro',
    '#00C8FF',
    true,
    'activa',
    NULL
  )
  ON CONFLICT (id) DO UPDATE SET
    nombre = EXCLUDED.nombre,
    nit = COALESCE(EXCLUDED.nit, public.empresas.nit),
    direccion = COALESCE(EXCLUDED.direccion, public.empresas.direccion),
    ciudad = COALESCE(EXCLUDED.ciudad, public.empresas.ciudad),
    telefono = COALESCE(EXCLUDED.telefono, public.empresas.telefono),
    iva = EXCLUDED.iva,
    plan = 'Oro',
    activa = true,
    suscripcion_estado = 'activa';

  INSERT INTO public.usuarios (uid, empresa_id, nombre, email, rol)
  VALUES (v_uid, v_emp_id, v_dueno, v_email, 'superadmin')
  ON CONFLICT (uid) DO UPDATE SET
    empresa_id = EXCLUDED.empresa_id,
    nombre = EXCLUDED.nombre,
    email = EXCLUDED.email,
    rol = 'superadmin';
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_dueno_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_dueno_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC) TO authenticated;

CREATE OR REPLACE FUNCTION public.registrar_suscriptor_yabi(
  p_nombre_tienda TEXT,
  p_nombre_admin TEXT,
  p_plan TEXT DEFAULT 'Pro',
  p_nit TEXT DEFAULT NULL,
  p_direccion TEXT DEFAULT NULL,
  p_ciudad TEXT DEFAULT NULL,
  p_telefono TEXT DEFAULT NULL,
  p_iva NUMERIC DEFAULT 0
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT;
  v_existing_emp TEXT;
  v_emp_id TEXT;
  v_next_num INTEGER;
  v_plan TEXT := CASE
    WHEN p_plan IN ('Básico', 'Plata', 'Pro', 'Oro') THEN p_plan
    ELSE 'Pro'
  END;
  v_tienda TEXT := NULLIF(trim(COALESCE(p_nombre_tienda, '')), '');
  v_admin TEXT := COALESCE(NULLIF(trim(COALESCE(p_nombre_admin, '')), ''), 'Administrador');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión primero para registrar tu tienda.';
  END IF;

  IF v_tienda IS NULL THEN
    RAISE EXCEPTION 'Nombre de tienda requerido.';
  END IF;

  SELECT empresa_id INTO v_existing_emp FROM public.usuarios WHERE uid = v_uid;
  IF v_existing_emp IS NOT NULL THEN
    RETURN v_existing_emp;
  END IF;

  SELECT COALESCE(
    (SELECT email FROM auth.users WHERE id = v_uid),
    NULLIF(trim(COALESCE(auth.jwt() ->> 'email', '')), '')
  ) INTO v_email;
  IF v_email IS NULL THEN
    RAISE EXCEPTION 'No se encontró el correo del usuario autenticado.';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('yabi_registrar_suscriptor_emp_seq'));

  SELECT COALESCE(MAX((regexp_match(id, '^EMP(\d+)$'))[1]::integer), 1) + 1
  INTO v_next_num
  FROM public.empresas
  WHERE id ~ '^EMP\d+$';

  v_emp_id := 'EMP' || lpad(GREATEST(2, v_next_num)::text, 3, '0');

  INSERT INTO public.empresas (
    id, nombre, nit, direccion, ciudad, telefono, iva, plan, color, activa, suscripcion_estado, prueba_fin
  )
  VALUES (
    v_emp_id,
    v_tienda,
    NULLIF(trim(COALESCE(p_nit, '')), ''),
    NULLIF(trim(COALESCE(p_direccion, '')), ''),
    NULLIF(trim(COALESCE(p_ciudad, '')), ''),
    NULLIF(trim(COALESCE(p_telefono, '')), ''),
    COALESCE(p_iva, 0),
    v_plan,
    '#00C8FF',
    true,
    'prueba',
    now() + interval '7 days'
  );

  INSERT INTO public.usuarios (uid, empresa_id, nombre, email, rol)
  VALUES (v_uid, v_emp_id, v_admin, v_email, 'admin');

  RETURN v_emp_id;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_suscriptor_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_suscriptor_yabi(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC) TO authenticated;

CREATE OR REPLACE FUNCTION public.registrar_empleado_yabi(
  p_uid UUID,
  p_empresa_id TEXT,
  p_nombre TEXT,
  p_email TEXT,
  p_rol TEXT DEFAULT 'vendedor'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_caller_uid UUID := auth.uid();
  v_caller_rol TEXT;
  v_caller_emp TEXT;
  v_existing_emp TEXT;
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_clean_name TEXT := NULLIF(trim(COALESCE(p_nombre, '')), '');
  v_clean_email TEXT := lower(NULLIF(trim(COALESCE(p_email, '')), ''));
BEGIN
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión como administrador para crear empleados.';
  END IF;

  SELECT rol, empresa_id INTO v_caller_rol, v_caller_emp
  FROM public.usuarios
  WHERE uid = v_caller_uid
  LIMIT 1;

  IF v_caller_rol IS NULL OR v_caller_rol NOT IN ('superadmin', 'admin') THEN
    RAISE EXCEPTION 'Solo administradores pueden registrar cuentas de equipo.';
  END IF;

  IF v_clean_emp IS NULL OR v_clean_name IS NULL OR v_clean_email IS NULL THEN
    RAISE EXCEPTION 'Empresa, nombre y correo del empleado son requeridos.';
  END IF;

  IF v_caller_rol <> 'superadmin' AND v_clean_emp IS DISTINCT FROM v_caller_emp THEN
    RAISE EXCEPTION 'No autorizado para agregar empleados en otra empresa.';
  END IF;

  IF v_caller_rol <> 'superadmin' AND NOT public.is_company_subscription_active(v_clean_emp) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida. Renueva tu plan para gestionar equipo.';
  END IF;

  IF p_rol NOT IN ('admin', 'vendedor', 'bodega') THEN
    RAISE EXCEPTION 'Rol inválido para empleado.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_uid) THEN
    RAISE EXCEPTION 'El usuario aún no existe en Supabase Auth.';
  END IF;

  SELECT empresa_id INTO v_existing_emp FROM public.usuarios WHERE uid = p_uid LIMIT 1;
  IF v_existing_emp IS NOT NULL AND v_existing_emp IS DISTINCT FROM v_clean_emp AND v_caller_rol <> 'superadmin' THEN
    RAISE EXCEPTION 'Ese correo ya pertenece a un usuario activo en otra empresa.';
  END IF;

  BEGIN
    UPDATE auth.users
    SET email_confirmed_at = COALESCE(email_confirmed_at, now()),
        raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('nombre', v_clean_name)
    WHERE id = p_uid;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  INSERT INTO public.usuarios (uid, empresa_id, nombre, email, rol)
  VALUES (p_uid, v_clean_emp, v_clean_name, v_clean_email, p_rol)
  ON CONFLICT (uid) DO UPDATE SET
    empresa_id = EXCLUDED.empresa_id,
    nombre = EXCLUDED.nombre,
    email = EXCLUDED.email,
    rol = EXCLUDED.rol;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_empleado_yabi(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.registrar_empleado_yabi(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.crear_o_vincular_empleado_yabi(
  p_empresa_id TEXT,
  p_nombre TEXT,
  p_email TEXT,
  p_password TEXT,
  p_rol TEXT DEFAULT 'vendedor'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_uid UUID := auth.uid();
  v_caller_rol TEXT;
  v_caller_emp TEXT;
  v_clean_emp TEXT := NULLIF(trim(COALESCE(p_empresa_id, '')), '');
  v_clean_name TEXT := NULLIF(trim(COALESCE(p_nombre, '')), '');
  v_clean_email TEXT := lower(NULLIF(trim(COALESCE(p_email, '')), ''));
  v_target_uid UUID;
  v_encrypted_pass TEXT;
  v_has_provider_id BOOLEAN;
BEGIN
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión como administrador para crear empleados.';
  END IF;

  SELECT rol, empresa_id INTO v_caller_rol, v_caller_emp
  FROM public.usuarios
  WHERE uid = v_caller_uid
  LIMIT 1;

  IF v_caller_rol IS NULL OR v_caller_rol NOT IN ('superadmin', 'admin') THEN
    RAISE EXCEPTION 'Solo administradores pueden crear empleados.';
  END IF;

  IF v_clean_emp IS NULL OR v_clean_name IS NULL OR v_clean_email IS NULL OR v_clean_email NOT LIKE '%@%.%' THEN
    RAISE EXCEPTION 'Empresa, nombre y correo válido son requeridos.';
  END IF;

  IF length(COALESCE(p_password, '')) < 6 THEN
    RAISE EXCEPTION 'La contraseña debe tener al menos 6 caracteres.';
  END IF;

  IF p_rol NOT IN ('admin', 'vendedor', 'bodega') THEN
    RAISE EXCEPTION 'Rol inválido para empleado.';
  END IF;

  IF v_caller_rol <> 'superadmin' AND v_clean_emp IS DISTINCT FROM v_caller_emp THEN
    RAISE EXCEPTION 'No autorizado para agregar empleados en otra empresa.';
  END IF;

  IF v_caller_rol <> 'superadmin' AND NOT public.is_company_subscription_active(v_clean_emp) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida. Renueva tu plan para gestionar equipo.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.empresas WHERE id = v_clean_emp) THEN
    RAISE EXCEPTION 'La empresa seleccionada no existe.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.usuarios WHERE lower(trim(email)) = v_clean_email) THEN
    RAISE EXCEPTION 'Ese correo ya pertenece a un usuario activo en YA''BI Store.';
  END IF;

  v_encrypted_pass := crypt(p_password, gen_salt('bf'));

  SELECT id INTO v_target_uid
  FROM auth.users
  WHERE lower(trim(COALESCE(email, ''))) = v_clean_email
  LIMIT 1;

  IF v_target_uid IS NOT NULL THEN
    IF v_caller_rol <> 'superadmin' THEN
      RAISE EXCEPTION 'Ese correo ya está registrado en el sistema de autenticación. Usa otro correo para crear este empleado.';
    END IF;
    UPDATE auth.users
    SET encrypted_password = v_encrypted_pass,
        email_confirmed_at = COALESCE(email_confirmed_at, now()),
        raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('nombre', v_clean_name),
        updated_at = now()
    WHERE id = v_target_uid;
  ELSE
    v_target_uid := gen_random_uuid();
    INSERT INTO auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      confirmation_token,
      recovery_token,
      email_change_token_new,
      email_change,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      v_target_uid,
      'authenticated',
      'authenticated',
      v_clean_email,
      v_encrypted_pass,
      now(),
      '',
      '',
      '',
      '',
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('nombre', v_clean_name),
      now(),
      now()
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.identities WHERE user_id = v_target_uid AND provider = 'email'
  ) THEN
    SELECT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'auth' AND table_name = 'identities' AND column_name = 'provider_id'
    ) INTO v_has_provider_id;

    IF v_has_provider_id THEN
      INSERT INTO auth.identities (
        id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at
      ) VALUES (
        gen_random_uuid(),
        v_target_uid,
        v_target_uid::text,
        jsonb_build_object('sub', v_target_uid::text, 'email', v_clean_email, 'email_verified', true, 'phone_verified', false),
        'email',
        now(), now(), now()
      )
      ON CONFLICT DO NOTHING;
    ELSE
      INSERT INTO auth.identities (
        id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
      ) VALUES (
        v_target_uid::text,
        v_target_uid,
        jsonb_build_object('sub', v_target_uid::text, 'email', v_clean_email, 'email_verified', true, 'phone_verified', false),
        'email',
        now(), now(), now()
      )
      ON CONFLICT DO NOTHING;
    END IF;
  END IF;

  INSERT INTO public.usuarios (uid, empresa_id, nombre, email, rol)
  VALUES (v_target_uid, v_clean_emp, v_clean_name, v_clean_email, p_rol)
  ON CONFLICT (uid) DO UPDATE SET
    empresa_id = EXCLUDED.empresa_id,
    nombre = EXCLUDED.nombre,
    email = EXCLUDED.email,
    rol = EXCLUDED.rol;

  RETURN v_target_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.crear_o_vincular_empleado_yabi(TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.crear_o_vincular_empleado_yabi(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.actualizar_empleado_yabi(
  p_uid UUID,
  p_nombre TEXT,
  p_email TEXT,
  p_rol TEXT DEFAULT NULL,
  p_password TEXT DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions, pg_temp
AS $$
DECLARE
  v_caller_uid UUID := auth.uid();
  v_caller_rol TEXT;
  v_caller_emp TEXT;
  v_target_rol TEXT;
  v_target_emp TEXT;
  v_target_email TEXT;
  v_clean_name TEXT := NULLIF(trim(COALESCE(p_nombre, '')), '');
  v_clean_email TEXT := lower(NULLIF(trim(COALESCE(p_email, '')), ''));
  v_new_rol TEXT;
  v_encrypted_pass TEXT;
BEGIN
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión como administrador para editar empleados.';
  END IF;

  SELECT rol, empresa_id INTO v_caller_rol, v_caller_emp
  FROM public.usuarios
  WHERE uid = v_caller_uid
  LIMIT 1;

  IF v_caller_rol IS NULL OR v_caller_rol NOT IN ('superadmin', 'admin') THEN
    RAISE EXCEPTION 'Solo administradores pueden editar cuentas de equipo.';
  END IF;

  SELECT rol, empresa_id, lower(trim(email))
  INTO v_target_rol, v_target_emp, v_target_email
  FROM public.usuarios
  WHERE uid = p_uid
  LIMIT 1;

  IF v_target_rol IS NULL THEN
    RAISE EXCEPTION 'Empleado no encontrado.';
  END IF;

  IF v_caller_rol <> 'superadmin' AND v_target_emp IS DISTINCT FROM v_caller_emp THEN
    RAISE EXCEPTION 'No autorizado para editar empleados de otra empresa.';
  END IF;

  IF v_caller_rol <> 'superadmin' AND NOT public.is_company_subscription_active(v_target_emp) THEN
    RAISE EXCEPTION 'Suscripción pausada o vencida. Renueva tu plan para gestionar equipo.';
  END IF;

  IF v_target_rol = 'superadmin' AND p_uid <> v_caller_uid THEN
    RAISE EXCEPTION 'No puedes modificar la cuenta del propietario principal.';
  END IF;

  IF v_clean_name IS NULL OR v_clean_email IS NULL OR v_clean_email NOT LIKE '%@%.%' THEN
    RAISE EXCEPTION 'Nombre y correo válido son requeridos.';
  END IF;

  IF v_target_rol = 'superadmin' THEN
    v_new_rol := 'superadmin';
  ELSIF p_uid = v_caller_uid THEN
    v_new_rol := v_target_rol;
  ELSE
    v_new_rol := COALESCE(NULLIF(trim(COALESCE(p_rol, '')), ''), v_target_rol);
    IF v_new_rol NOT IN ('admin', 'vendedor', 'bodega') THEN
      RAISE EXCEPTION 'Rol inválido para empleado.';
    END IF;
  END IF;

  IF v_clean_email IS DISTINCT FROM v_target_email THEN
    IF EXISTS (
      SELECT 1 FROM public.usuarios WHERE lower(trim(email)) = v_clean_email AND uid <> p_uid
    ) THEN
      RAISE EXCEPTION 'Ese correo ya pertenece a otro usuario en YA''BI Store.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM auth.users WHERE lower(trim(COALESCE(email, ''))) = v_clean_email AND id <> p_uid
    ) THEN
      RAISE EXCEPTION 'Ese correo ya está en uso en Supabase Auth.';
    END IF;
  END IF;

  IF p_password IS NOT NULL AND length(p_password) > 0 THEN
    IF length(p_password) < 6 THEN
      RAISE EXCEPTION 'La nueva contraseña debe tener al menos 6 caracteres.';
    END IF;
    v_encrypted_pass := crypt(p_password, gen_salt('bf'));
  END IF;

  BEGIN
    UPDATE auth.users
    SET email = v_clean_email,
        email_confirmed_at = COALESCE(email_confirmed_at, now()),
        encrypted_password = COALESCE(v_encrypted_pass, encrypted_password),
        raw_user_meta_data = COALESCE(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('nombre', v_clean_name),
        updated_at = now()
    WHERE id = p_uid;

    IF v_clean_email IS DISTINCT FROM v_target_email THEN
      UPDATE auth.identities
      SET identity_data = COALESCE(identity_data, '{}'::jsonb) || jsonb_build_object('email', v_clean_email),
          updated_at = now()
      WHERE user_id = p_uid AND provider = 'email';
    END IF;
  EXCEPTION WHEN insufficient_privilege THEN
    IF v_encrypted_pass IS NOT NULL THEN
      RAISE EXCEPTION 'No se pudo actualizar la contraseña por permisos de Auth.';
    END IF;
  END;

  UPDATE public.usuarios
  SET nombre = v_clean_name,
      email = v_clean_email,
      rol = v_new_rol
  WHERE uid = p_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.actualizar_empleado_yabi(UUID, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.actualizar_empleado_yabi(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.verificar_cupon_primera_compra_yabi(
  p_empresa_id TEXT,
  p_codigo TEXT,
  p_tel TEXT DEFAULT NULL,
  p_email TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_empresa_activa BOOLEAN;
  v_shipping_cfg JSONB;
  v_cupon_activo BOOLEAN;
  v_cupon_codigo TEXT;
  v_cupon_pct NUMERIC;
  v_cupon_min NUMERIC;
  v_solo_primera BOOLEAN;
  v_acumular BOOLEAN;
  v_codigo_req TEXT := upper(NULLIF(trim(COALESCE(p_codigo, '')), ''));
  v_tel_digits TEXT := regexp_replace(COALESCE(p_tel, ''), '\D', '', 'g');
  v_clean_email TEXT := lower(NULLIF(trim(COALESCE(p_email, '')), ''));
  v_ya_compro BOOLEAN := false;
BEGIN
  SELECT activa, shipping_config INTO v_empresa_activa, v_shipping_cfg
  FROM public.empresas
  WHERE id = p_empresa_id;

  IF NOT FOUND OR v_empresa_activa IS NOT TRUE OR NOT public.is_company_subscription_active(p_empresa_id) THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'Tienda no disponible.');
  END IF;

  v_cupon_activo := COALESCE((v_shipping_cfg->>'cuponActivo')::boolean, false);
  v_cupon_codigo := upper(COALESCE(NULLIF(trim(v_shipping_cfg->>'cuponCodigo'), ''), 'BIENVENIDO10'));
  v_cupon_pct := LEAST(50, GREATEST(0, COALESCE((v_shipping_cfg->>'cuponPorcentaje')::numeric, 10)));
  v_cupon_min := GREATEST(0, COALESCE((v_shipping_cfg->>'cuponMinimo')::numeric, 0));
  v_solo_primera := COALESCE((v_shipping_cfg->>'cuponSoloPrimeraCompra')::boolean, true);
  v_acumular := COALESCE((v_shipping_cfg->>'acumularCuponYEnvioGratis')::boolean, false);

  IF NOT v_cupon_activo OR v_cupon_pct <= 0 THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'Esta tienda no tiene cupones activos en este momento.');
  END IF;

  IF v_codigo_req IS NULL OR v_codigo_req <> v_cupon_codigo THEN
    RETURN jsonb_build_object('eligible', false, 'reason', 'Código de cupón inválido.');
  END IF;

  IF v_solo_primera THEN
    IF length(v_tel_digits) < 7 AND v_clean_email IS NULL THEN
      RETURN jsonb_build_object('eligible', false, 'reason', 'Ingresa primero tu celular o correo para validar tu primera compra.');
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.ventas v
      LEFT JOIN public.clientes c ON c.id = v.cliente_id AND c.empresa_id = v.empresa_id
      WHERE v.empresa_id = p_empresa_id
        AND v.estado NOT IN ('Cancelada', 'Devuelta')
        AND (
          (length(v_tel_digits) >= 7 AND (
            (length(v_tel_digits) >= 10 AND right(regexp_replace(COALESCE(c.tel, ''), '\D', '', 'g'), 10) = right(v_tel_digits, 10))
            OR (length(v_tel_digits) < 10 AND regexp_replace(COALESCE(c.tel, ''), '\D', '', 'g') = v_tel_digits)
          ))
          OR (v_clean_email IS NOT NULL AND lower(trim(COALESCE(c.email, ''))) = v_clean_email)
        )
    ) INTO v_ya_compro;

    IF v_ya_compro THEN
      RETURN jsonb_build_object('eligible', false, 'reason', 'Este cupón aplica únicamente para tu primera compra web.');
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'eligible', true,
    'codigo', v_cupon_codigo,
    'porcentaje', v_cupon_pct,
    'minimo', v_cupon_min,
    'acumulable', v_acumular
  );
END;
$$;

REVOKE ALL ON FUNCTION public.verificar_cupon_primera_compra_yabi(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verificar_cupon_primera_compra_yabi(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ============================================================================
-- Row Level Security (RLS) Multi-Empresa
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;
REVOKE ALL ON public.empresas, public.productos FROM anon;
GRANT SELECT ON public.banners TO anon, authenticated;
GRANT INSERT ON public.soporte TO anon;
GRANT SELECT, INSERT ON public.resenas TO anon, authenticated;
GRANT ALL ON public.empresas, public.usuarios, public.productos, public.clientes, public.proveedores, public.compras, public.banners, public.ventas, public.soporte, public.resenas TO authenticated;

ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.proveedores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.compras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ventas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.soporte ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resenas ENABLE ROW LEVEL SECURITY;

-- Trigger para impedir que usuarios no-superadmin alteren su plan o estado de suscripción
CREATE OR REPLACE FUNCTION public.protect_empresa_subscription_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_superadmin() THEN
    IF NEW.plan IS DISTINCT FROM OLD.plan
      OR NEW.activa IS DISTINCT FROM OLD.activa
      OR NEW.suscripcion_estado IS DISTINCT FROM OLD.suscripcion_estado
      OR NEW.prueba_fin IS DISTINCT FROM OLD.prueba_fin
      OR NEW.pagado_hasta IS DISTINCT FROM OLD.pagado_hasta THEN
      RAISE EXCEPTION 'Solo el propietario de YA''BI Store puede modificar el plan o el estado de suscripción.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_empresa_subscription ON public.empresas;
CREATE TRIGGER trg_protect_empresa_subscription
  BEFORE UPDATE ON public.empresas
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_empresa_subscription_fields();

-- Lectura directa de empresas restringida a usuarios autenticados de su empresa o superadmin
-- (El Storefront público consume public.get_public_storefront_empresa(p_empresa_id))
DROP POLICY IF EXISTS "Lectura publica empresa storefront" ON public.empresas;
DROP POLICY IF EXISTS "Acceso empresa autenticada" ON public.empresas;
CREATE POLICY "Acceso empresa autenticada" ON public.empresas
  FOR SELECT USING (
    public.is_superadmin()
    OR (auth.uid() IS NOT NULL AND id = public.current_user_empresa_id())
  );

-- Lectura directa de productos restringida a usuarios autenticados de su empresa o superadmin
-- (El Storefront público consume public.get_public_storefront_productos(p_empresa_id) sin costo, proveedor ni min_stock)
DROP POLICY IF EXISTS "Catalogo publico productos" ON public.productos;
DROP POLICY IF EXISTS "Lectura productos empresa" ON public.productos;
CREATE POLICY "Lectura productos empresa" ON public.productos
  FOR SELECT USING (
    public.is_superadmin()
    OR (auth.uid() IS NOT NULL AND empresa_id = public.current_user_empresa_id())
  );

DROP POLICY IF EXISTS "Catalogo publico banners" ON public.banners;
CREATE POLICY "Catalogo publico banners" ON public.banners
  FOR SELECT USING (
    public.is_superadmin()
    OR (auth.uid() IS NOT NULL AND empresa_id = public.current_user_empresa_id())
    OR (estado = 'Activo' AND public.is_company_subscription_active(empresa_id))
  );

-- Políticas por empresa autenticada y por rol
DROP POLICY IF EXISTS "Acceso empresa propia" ON public.empresas;
DROP POLICY IF EXISTS "Crear empresa superadmin" ON public.empresas;
CREATE POLICY "Crear empresa superadmin" ON public.empresas
  FOR INSERT WITH CHECK (public.is_superadmin());

DROP POLICY IF EXISTS "Editar empresa admin propio" ON public.empresas;
CREATE POLICY "Editar empresa admin propio" ON public.empresas
  FOR UPDATE USING (
    public.is_superadmin()
    OR (id = public.current_user_empresa_id() AND public.is_company_admin())
  )
  WITH CHECK (
    public.is_superadmin()
    OR (id = public.current_user_empresa_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS "Eliminar empresa superadmin" ON public.empresas;
CREATE POLICY "Eliminar empresa superadmin" ON public.empresas
  FOR DELETE USING (public.is_superadmin());

DROP POLICY IF EXISTS "Acceso usuarios empresa" ON public.usuarios;
CREATE POLICY "Acceso usuarios empresa" ON public.usuarios
  FOR SELECT USING (uid = auth.uid() OR public.is_superadmin() OR empresa_id = public.current_user_empresa_id());

DROP POLICY IF EXISTS "Gestion usuarios admin insert" ON public.usuarios;
CREATE POLICY "Gestion usuarios admin insert" ON public.usuarios
  FOR INSERT WITH CHECK (
    rol IN ('admin', 'vendedor', 'bodega')
    AND (
      public.is_superadmin()
      OR (
        empresa_id = public.current_user_empresa_id()
        AND EXISTS (
          SELECT 1 FROM public.usuarios u
          WHERE u.uid = auth.uid() AND u.rol IN ('superadmin', 'admin')
        )
      )
    )
  );

DROP POLICY IF EXISTS "Gestion usuarios admin update" ON public.usuarios;
CREATE POLICY "Gestion usuarios admin update" ON public.usuarios
  FOR UPDATE USING (
    rol <> 'superadmin'
    AND (
      public.is_superadmin()
      OR (
        empresa_id = public.current_user_empresa_id()
        AND EXISTS (
          SELECT 1 FROM public.usuarios u
          WHERE u.uid = auth.uid() AND u.rol IN ('superadmin', 'admin')
        )
      )
    )
  )
  WITH CHECK (
    rol IN ('admin', 'vendedor', 'bodega')
    AND (
      public.is_superadmin()
      OR (
        empresa_id = public.current_user_empresa_id()
        AND EXISTS (
          SELECT 1 FROM public.usuarios u
          WHERE u.uid = auth.uid() AND u.rol IN ('superadmin', 'admin')
        )
      )
    )
  );

DROP POLICY IF EXISTS "Gestion usuarios admin delete" ON public.usuarios;
CREATE POLICY "Gestion usuarios admin delete" ON public.usuarios
  FOR DELETE USING (
    uid <> auth.uid()
    AND rol <> 'superadmin'
    AND (
      public.is_superadmin()
      OR (
        empresa_id = public.current_user_empresa_id()
        AND EXISTS (
          SELECT 1 FROM public.usuarios u
          WHERE u.uid = auth.uid() AND u.rol IN ('superadmin', 'admin')
        )
      )
    )
  );

DROP POLICY IF EXISTS "Gestion productos empresa" ON public.productos;
DROP POLICY IF EXISTS "Insertar productos bodega admin" ON public.productos;
CREATE POLICY "Insertar productos bodega admin" ON public.productos
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  );
DROP POLICY IF EXISTS "Editar productos bodega admin" ON public.productos;
CREATE POLICY "Editar productos bodega admin" ON public.productos
  FOR UPDATE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  )
  WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  );
DROP POLICY IF EXISTS "Eliminar productos bodega admin" ON public.productos;
CREATE POLICY "Eliminar productos bodega admin" ON public.productos
  FOR DELETE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  );

DROP POLICY IF EXISTS "Gestion clientes empresa" ON public.clientes;
DROP POLICY IF EXISTS "Lectura clientes empresa" ON public.clientes;
CREATE POLICY "Lectura clientes empresa" ON public.clientes
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());
DROP POLICY IF EXISTS "Escribir clientes empresa" ON public.clientes;
CREATE POLICY "Escribir clientes empresa" ON public.clientes
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_subscription_active(empresa_id))
  );
DROP POLICY IF EXISTS "Editar clientes empresa" ON public.clientes;
CREATE POLICY "Editar clientes empresa" ON public.clientes
  FOR UPDATE USING (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_subscription_active(empresa_id))
  )
  WITH CHECK (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_subscription_active(empresa_id))
  );
DROP POLICY IF EXISTS "Eliminar clientes admin" ON public.clientes;
CREATE POLICY "Eliminar clientes admin" ON public.clientes
  FOR DELETE USING (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS "Gestion proveedores empresa" ON public.proveedores;
DROP POLICY IF EXISTS "Lectura proveedores empresa" ON public.proveedores;
CREATE POLICY "Lectura proveedores empresa" ON public.proveedores
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());
DROP POLICY IF EXISTS "Gestion proveedores bodega admin" ON public.proveedores;
CREATE POLICY "Gestion proveedores bodega admin" ON public.proveedores
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  );
DROP POLICY IF EXISTS "Editar proveedores bodega admin" ON public.proveedores;
CREATE POLICY "Editar proveedores bodega admin" ON public.proveedores
  FOR UPDATE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  )
  WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  );
DROP POLICY IF EXISTS "Eliminar proveedores bodega admin" ON public.proveedores;
CREATE POLICY "Eliminar proveedores bodega admin" ON public.proveedores
  FOR DELETE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  );

DROP POLICY IF EXISTS "Gestion compras empresa" ON public.compras;
DROP POLICY IF EXISTS "Lectura compras empresa" ON public.compras;
CREATE POLICY "Lectura compras empresa" ON public.compras
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());
DROP POLICY IF EXISTS "Insertar compras bodega admin" ON public.compras;
CREATE POLICY "Insertar compras bodega admin" ON public.compras
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  );
DROP POLICY IF EXISTS "Editar compras bodega admin" ON public.compras;
CREATE POLICY "Editar compras bodega admin" ON public.compras
  FOR UPDATE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  )
  WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  );
DROP POLICY IF EXISTS "Eliminar compras bodega admin" ON public.compras;
CREATE POLICY "Eliminar compras bodega admin" ON public.compras
  FOR DELETE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.current_user_role() IN ('admin', 'bodega')
      AND public.is_company_subscription_active(empresa_id)
    )
  );

DROP POLICY IF EXISTS "Gestion banners empresa" ON public.banners;
DROP POLICY IF EXISTS "Insertar banners admin" ON public.banners;
CREATE POLICY "Insertar banners admin" ON public.banners
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
    )
  );
DROP POLICY IF EXISTS "Editar banners admin" ON public.banners;
CREATE POLICY "Editar banners admin" ON public.banners
  FOR UPDATE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
    )
  )
  WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
    )
  );
DROP POLICY IF EXISTS "Eliminar banners admin" ON public.banners;
CREATE POLICY "Eliminar banners admin" ON public.banners
  FOR DELETE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
    )
  );

DROP POLICY IF EXISTS "Gestion ventas empresa" ON public.ventas;
DROP POLICY IF EXISTS "Lectura ventas empresa" ON public.ventas;
CREATE POLICY "Lectura ventas empresa" ON public.ventas
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());
DROP POLICY IF EXISTS "Insertar ventas empresa" ON public.ventas;
CREATE POLICY "Insertar ventas empresa" ON public.ventas
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_subscription_active(empresa_id))
  );
DROP POLICY IF EXISTS "Editar ventas empresa" ON public.ventas;
CREATE POLICY "Editar ventas empresa" ON public.ventas
  FOR UPDATE USING (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_subscription_active(empresa_id))
  )
  WITH CHECK (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_subscription_active(empresa_id))
  );
DROP POLICY IF EXISTS "Eliminar ventas admin" ON public.ventas;
CREATE POLICY "Eliminar ventas admin" ON public.ventas
  FOR DELETE USING (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS "Gestion soporte empresa" ON public.soporte;
DROP POLICY IF EXISTS "Lectura soporte empresa" ON public.soporte;
CREATE POLICY "Lectura soporte empresa" ON public.soporte
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());
DROP POLICY IF EXISTS "Escribir soporte empresa" ON public.soporte;
CREATE POLICY "Escribir soporte empresa" ON public.soporte
  FOR INSERT WITH CHECK (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());
DROP POLICY IF EXISTS "Editar soporte empresa" ON public.soporte;
CREATE POLICY "Editar soporte empresa" ON public.soporte
  FOR UPDATE USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());
DROP POLICY IF EXISTS "Eliminar soporte admin" ON public.soporte;
CREATE POLICY "Eliminar soporte admin" ON public.soporte
  FOR DELETE USING (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS "Envio consulta publica tienda" ON public.soporte;
CREATE POLICY "Envio consulta publica tienda" ON public.soporte
  FOR INSERT WITH CHECK (
    estado = 'Abierto'
    AND respuesta IS NULL
    AND length(trim(COALESCE(asunto, ''))) BETWEEN 2 AND 160
    AND length(trim(COALESCE(mensaje, ''))) BETWEEN 3 AND 2000
    AND public.is_company_subscription_active(empresa_id)
  );

DROP POLICY IF EXISTS "Lectura publica resenas aprobadas" ON public.resenas;
CREATE POLICY "Lectura publica resenas aprobadas" ON public.resenas
  FOR SELECT USING (
    (estado = 'Aprobada' AND public.is_company_subscription_active(empresa_id))
    OR (auth.uid() IS NOT NULL AND empresa_id = public.current_user_empresa_id())
    OR public.is_superadmin()
  );

DROP POLICY IF EXISTS "Envio publico resena tienda" ON public.resenas;
CREATE POLICY "Envio publico resena tienda" ON public.resenas
  FOR INSERT WITH CHECK (
    estado = 'Pendiente'
    AND respuesta_admin IS NULL
    AND calificacion BETWEEN 1 AND 5
    AND length(trim(COALESCE(cliente_nombre, ''))) BETWEEN 2 AND 100
    AND length(trim(COALESCE(comentario, ''))) BETWEEN 3 AND 1500
    AND public.is_company_subscription_active(empresa_id)
  );

DROP POLICY IF EXISTS "Gestion resenas empresa" ON public.resenas;
DROP POLICY IF EXISTS "Insertar resenas admin" ON public.resenas;
CREATE POLICY "Insertar resenas admin" ON public.resenas
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
    )
  );
DROP POLICY IF EXISTS "Editar resenas admin" ON public.resenas;
CREATE POLICY "Editar resenas admin" ON public.resenas
  FOR UPDATE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
    )
  )
  WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
    )
  );
DROP POLICY IF EXISTS "Eliminar resenas admin" ON public.resenas;
CREATE POLICY "Eliminar resenas admin" ON public.resenas
  FOR DELETE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
    )
  );

-- ============================================================================
-- Storage Bucket para Productos y Banners (yabi-media) - Seguro ante permisos
-- ============================================================================

DO $$
BEGIN
  INSERT INTO storage.buckets (id, name, public)
  VALUES ('yabi-media', 'yabi-media', true)
  ON CONFLICT (id) DO NOTHING;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'No se pudo crear el bucket yabi-media automáticamente: %', SQLERRM;
END $$;

DO $$
BEGIN
  DROP POLICY IF EXISTS "Lectura publica media yabi" ON storage.objects;
  CREATE POLICY "Lectura publica media yabi" ON storage.objects
    FOR SELECT USING (bucket_id = 'yabi-media');

  DROP POLICY IF EXISTS "Subida media empresa yabi" ON storage.objects;
  CREATE POLICY "Subida media empresa yabi" ON storage.objects
    FOR INSERT WITH CHECK (
      bucket_id = 'yabi-media'
      AND auth.uid() IS NOT NULL
      AND lower(name) !~ '\.(svg|html?|xhtml|js|mjs)$'
      AND (
        public.is_superadmin()
        OR (storage.foldername(name))[1] = 'empresas' AND (storage.foldername(name))[2] = public.current_user_empresa_id()
      )
    );

  DROP POLICY IF EXISTS "Eliminacion media empresa yabi" ON storage.objects;
  CREATE POLICY "Eliminacion media empresa yabi" ON storage.objects
    FOR DELETE USING (
      bucket_id = 'yabi-media'
      AND auth.uid() IS NOT NULL
      AND (
        public.is_superadmin()
        OR (storage.foldername(name))[1] = 'empresas' AND (storage.foldername(name))[2] = public.current_user_empresa_id()
      )
    );
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'Políticas de storage omitidas por permisos (puedes crearlas en Storage -> Policies): %', SQLERRM;
END $$;

-- Habilitar Realtime (equivalente a onSnapshot)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['empresas','productos','ventas','compras','clientes','proveedores','banners','soporte','resenas','usuarios']
  LOOP
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
      END IF;
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'Realtime omitido para %: %', tbl, SQLERRM;
    END;
  END LOOP;
END $$;

-- ============================================================================
-- ECOSISTEMA DE INTELIGENCIA ARTIFICIAL YA'BI (Tablas Aditivas + Auditoría Inmutable)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_company_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.usuarios
    WHERE uid = auth.uid() AND rol IN ('superadmin', 'admin')
  );
$$;

CREATE TABLE IF NOT EXISTS public.ai_agent_policies (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL CHECK (agent_id IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad')),
  enabled BOOLEAN NOT NULL DEFAULT true,
  max_permission_level INTEGER NOT NULL DEFAULT 3 CHECK (max_permission_level BETWEEN 1 AND 3),
  daily_query_limit INTEGER NOT NULL DEFAULT 150 CHECK (daily_query_limit BETWEEN 1 AND 5000),
  auto_run_enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, agent_id)
);

CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  user_uid UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  agent_id TEXT NOT NULL CHECK (agent_id IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad')),
  title TEXT NOT NULL,
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_pending_actions (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  proposed_by_agent TEXT NOT NULL CHECK (proposed_by_agent IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad')),
  permission_level INTEGER NOT NULL CHECK (permission_level IN (2, 3)),
  action_type TEXT NOT NULL,
  title TEXT NOT NULL,
  rationale TEXT NOT NULL,
  target_id TEXT,
  target_label TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pendiente' CHECK (status IN ('pendiente','aprobada','rechazada','ejecutada')),
  requested_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  execution_result TEXT
);

CREATE TABLE IF NOT EXISTS public.ai_agent_logs (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL CHECK (agent_id IN ('director','vendedor','inventario','pedidos','comercial','marketing','seguridad')),
  permission_level INTEGER NOT NULL CHECK (permission_level BETWEEN 1 AND 3),
  actor_uid TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  summary TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok','blocked','pending_approval','error')),
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(12,6) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ai_automation_runs (
  id TEXT PRIMARY KEY,
  empresa_id TEXT NOT NULL REFERENCES public.empresas(id) ON DELETE CASCADE,
  task_key TEXT NOT NULL,
  run_window TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok','skipped_duplicate','error')),
  alerts_generated INTEGER NOT NULL DEFAULT 0,
  summary TEXT NOT NULL,
  executed_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (empresa_id, task_key, run_window)
);

CREATE INDEX IF NOT EXISTS idx_ai_logs_empresa_fecha ON public.ai_agent_logs (empresa_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_actions_empresa_estado ON public.ai_pending_actions (empresa_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_conv_empresa_fecha ON public.ai_conversations (empresa_id, updated_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_ai_audit_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Los registros de auditoría IA (ai_agent_logs) son estrictamente inmutables.';
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_logs_no_update ON public.ai_agent_logs;
CREATE TRIGGER trg_ai_logs_no_update
  BEFORE UPDATE OR DELETE ON public.ai_agent_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_ai_audit_tampering();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_agent_policies, public.ai_conversations, public.ai_pending_actions, public.ai_automation_runs TO authenticated;
GRANT SELECT, INSERT ON public.ai_agent_logs TO authenticated;

ALTER TABLE public.ai_agent_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_pending_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_agent_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_automation_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Lectura politicas IA empresa" ON public.ai_agent_policies;
CREATE POLICY "Lectura politicas IA empresa" ON public.ai_agent_policies
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "Gestion politicas IA admin" ON public.ai_agent_policies;
CREATE POLICY "Gestion politicas IA admin" ON public.ai_agent_policies
  FOR ALL USING (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_admin())
  )
  WITH CHECK (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS "Acceso conversaciones IA empresa" ON public.ai_conversations;
CREATE POLICY "Acceso conversaciones IA empresa" ON public.ai_conversations
  FOR ALL USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "Lectura acciones pendientes IA empresa" ON public.ai_pending_actions;
CREATE POLICY "Lectura acciones pendientes IA empresa" ON public.ai_pending_actions
  FOR SELECT USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "Proponer acciones IA empresa" ON public.ai_pending_actions;
CREATE POLICY "Proponer acciones IA empresa" ON public.ai_pending_actions
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_subscription_active(empresa_id)
      AND status = 'pendiente'
      AND decided_by IS NULL
      AND decided_at IS NULL
      AND execution_result IS NULL
    )
  );

DROP POLICY IF EXISTS "Aprobar acciones IA solo admin" ON public.ai_pending_actions;
CREATE POLICY "Aprobar acciones IA solo admin" ON public.ai_pending_actions
  FOR UPDATE USING (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
      AND status = 'pendiente'
    )
  )
  WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND public.is_company_admin()
      AND public.is_company_subscription_active(empresa_id)
      AND status IN ('aprobada', 'rechazada', 'ejecutada')
    )
  );

DROP POLICY IF EXISTS "Lectura auditoria IA solo admin" ON public.ai_agent_logs;
CREATE POLICY "Lectura auditoria IA solo admin" ON public.ai_agent_logs
  FOR SELECT USING (
    public.is_superadmin()
    OR (empresa_id = public.current_user_empresa_id() AND public.is_company_admin())
  );

DROP POLICY IF EXISTS "Insercion auditoria IA empresa" ON public.ai_agent_logs;
CREATE POLICY "Insercion auditoria IA empresa" ON public.ai_agent_logs
  FOR INSERT WITH CHECK (
    public.is_superadmin()
    OR (
      empresa_id = public.current_user_empresa_id()
      AND actor_uid = auth.uid()::text
    )
  );

DROP POLICY IF EXISTS "Acceso ejecuciones automaticas IA" ON public.ai_automation_runs;
CREATE POLICY "Acceso ejecuciones automaticas IA" ON public.ai_automation_runs
  FOR ALL USING (empresa_id = public.current_user_empresa_id() OR public.is_superadmin())
  WITH CHECK (empresa_id = public.current_user_empresa_id() OR public.is_superadmin());

-- ============================================================================
-- Rate Limiting Compartido y Persistente para API Render (solo service_role)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.api_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL DEFAULT 1,
  window_start TIMESTAMPTZ NOT NULL DEFAULT now()
);

REVOKE ALL ON public.api_rate_limits FROM PUBLIC, anon, authenticated;
ALTER TABLE public.api_rate_limits ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.check_rate_limit_yabi(
  p_bucket_key TEXT,
  p_max_requests INTEGER,
  p_window_seconds INTEGER
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_hits INTEGER;
BEGIN
  IF NULLIF(trim(COALESCE(p_bucket_key, '')), '') IS NULL OR p_max_requests < 1 OR p_window_seconds < 1 THEN
    RETURN false;
  END IF;

  INSERT INTO public.api_rate_limits (bucket_key, hits, window_start)
  VALUES (p_bucket_key, 1, v_now)
  ON CONFLICT (bucket_key) DO UPDATE SET
    hits = CASE
      WHEN public.api_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now THEN 1
      ELSE public.api_rate_limits.hits + 1
    END,
    window_start = CASE
      WHEN public.api_rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now THEN v_now
      ELSE public.api_rate_limits.window_start
    END
  RETURNING hits INTO v_hits;

  RETURN v_hits <= p_max_requests;
END;
$$;

REVOKE ALL ON FUNCTION public.check_rate_limit_yabi(TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit_yabi(TEXT, INTEGER, INTEGER) TO service_role;

