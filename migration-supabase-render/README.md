# Guía Completa de Despliegue: Supabase + Render (Fases 1, 2 y 3)

## Paso 1: Ejecutar los scripts SQL en Supabase
1. Entra a tu proyecto en Supabase -> **SQL Editor** -> **New query**.
2. Pega y ejecuta completo `supabase_schema.sql` (crea las tablas comerciales, las tablas del ecosistema IA, funciones atómicas como `registrar_venta_pos` / `recibir_compra`, políticas RLS por empresa, índices compuestos, Realtime y el bucket `yabi-media`).
3. Si ya tenías una base anterior sin el Ecosistema IA, ejecuta también `ai_ecosystem_migration.sql` (es idempotente).
4. Registra tu cuenta de propietario desde la app (**Conectar cuenta -> Registrar mi tienda (Dueño)**) o manualmente en **Authentication -> Users**.

---

## Paso 2: Entender los 2 servicios en Render
En Render necesitas **dos piezas** conectadas al mismo repositorio:

1. **Frontend Web (`yabi-store-web` — Static Site)**: la tienda y panel visual que abren tus clientes y equipo (por ejemplo `https://yabi-store-web.onrender.com`).
2. **Backend API (`yabi-store-api` — Web Service en Node.js)**: ejecuta `migration-supabase-render/server.mjs` y atiende **IA Gemini, Empleados, Wompi, Resend y Cron**.

> Puedes crear ambos automáticamente usando el Blueprint `/render.yaml` de la raíz del repo (**New -> Blueprint**), o configurarlos manualmente con los pasos de abajo.

---

## Paso 3: Configurar el Backend API (`yabi-store-api` — Web Service Node)
En el panel de Render (`yabi-store-api` -> **Settings**):
- **Language / Runtime:** `Node`
- **Root Directory:** `migration-supabase-render`
- **Build Command:** `npm install`
- **Start Command:** `npm start`
- **Health Check Path:** `/health`

En **Environment -> Environment Variables** agrega **solo las obligatorias** (las de Wompi y Resend son **opcionales** y puedes dejarlas sin crear o vacías hasta que las necesites):

### Obligatorias (Base de datos + Seguridad + Agentes IA)
| Variable | Dónde la consigues | Valor ejemplo |
|---|---|---|
| `NODE_VERSION` | Fija versión Node 22 en Render | `22` |
| `SUPABASE_URL` | Supabase -> **Project Settings -> Data API** | `https://TU_PROYECTO.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase -> **Project Settings -> API Keys** (`service_role` / secret) | `eyJ...` o `sb_secret_...` |
| `ALLOWED_ORIGIN` | La URL exacta de tu frontend web en Render | `https://yabi-store-web.onrender.com` |
| `GEMINI_API_KEY` | **Google AI Studio (`aistudio.google.com/apikey`)**: cualquier clave activa sirve, o crea una nueva llamada `YABI-Store-Render` para no confundirte | `AIzaSy...` |
| `CRON_SECRET` | Invéntate una contraseña larga cualquiera (o usa la generada por Render) | texto aleatorio |
| `ALLOW_LOCAL_OPERATOR` | Seguridad en producción | `false` |

### Opcionales (puedes dejarlas vacías por ahora)
- **Pagos Wompi:** si aún no usas Wompi, no agregues `WOMPI_INTEGRITY_SECRET`, `WOMPI_EVENTS_SECRET` ni `WOMPI_PRIVATE_KEY` (y deja vacío el campo de llave Wompi en Configuración). La tienda seguirá cobrando con **Nequi, Bre-B, Transferencia, Pago contra entrega o link externo**.
- **Correos reales (`RESEND_API_KEY`, `EMAIL_FROM`):** si aún no conectas Resend, déjalas vacías; los envíos se seguirán guardando en la bitácora sin errores.

> Nota sobre `ALLOWED_ORIGIN`: coloca la URL exacta donde se abre la app (sin ruta ni parámetros), por ejemplo `https://yabi-store-web.onrender.com`. Si quieres permitir más de una (por ejemplo dominio propio + Render), sepáralas con coma: `https://yabi-store-web.onrender.com,https://mitienda.com`. Nunca uses la URL de `aistudio.google.com/apps/...`.

---

## Paso 4: Configurar el Frontend (`yabi-store-web` — Static Site)
En el panel de Render (`yabi-store-web` -> **Settings**):
- **Root Directory:** *(vacío — raíz del repositorio)*
- **Build Command:** `npm install && npm run build`
- **Publish Directory:** `dist`
- **Redirects/Rewrites:** `Source: /*` -> `Destination: /index.html` -> `Action: Rewrite`

En **Environment -> Environment Variables** agrega:
- `NODE_VERSION` = `22`
- `VITE_SUPABASE_URL` = `https://TU_PROYECTO.supabase.co`
- `VITE_SUPABASE_ANON_KEY` = Tu llave pública `anon` de Supabase
- `VITE_RENDER_API_URL` = `https://yabi-store-api.onrender.com` *(la URL de tu Web Service Node del Paso 3, sin `/` al final)*

Después de guardar `VITE_RENDER_API_URL`, haz clic en **Manual Deploy -> Clear build cache & deploy** en `yabi-store-web` para que Vite incruste la URL en el paquete final.

---

## Paso 5: Conectar Webhook de Wompi y Cron Automático
1. **Webhook Wompi:** en el panel de Comercios Wompi -> Desarrolladores -> URL de eventos, pega:
   `https://yabi-store-api.onrender.com/api/wompi/webhook`
2. **Cron diario de Agentes IA (opcional):** programa un cron externo (por ejemplo cada 24h) haciendo `POST` a:
   `https://yabi-store-api.onrender.com/api/ai-ecosystem/cron`
   con header `x-cron-secret: <TU_CRON_SECRET>`.

---

## Paso 6: Verificación en 10 segundos
Abre en tu navegador:
`https://yabi-store-api.onrender.com/health`

Debe responder JSON con `"ok": true` y `true` en los módulos que hayas activado:
- `supabaseConfigured: true`
- `aiConfigured: true`
- `wompiConfigured: true`
- `emailConfigured: true`
- `cronConfigured: true`
- `corsConfigured: true`
