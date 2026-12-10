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

En **Environment -> Environment Variables** agrega:

| Variable | Para qué fase / módulo | Valor ejemplo |
|---|---|---|
| `NODE_VERSION` | Node 22 en Render | `22` |
| `SUPABASE_URL` | Base de datos y Auth | `https://TU_PROYECTO.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Validación de sesiones, Wompi y Cron | Llave `service_role` de Supabase |
| `ALLOWED_ORIGIN` | Seguridad CORS (qué webs pueden llamar la API) | `https://yabi-store-web.onrender.com` |
| `GEMINI_API_KEY` | Asistente tienda + 7 Agentes IA | Tu API Key de Google AI Studio |
| `WOMPI_INTEGRITY_SECRET` | Firma SHA-256 de pagos Wompi | Secreto de integridad producción |
| `WOMPI_EVENTS_SECRET` | Verificación de webhook Wompi | Secreto de eventos producción |
| `WOMPI_PRIVATE_KEY` | Verificación automática al volver del pago | Llave `prv_prod_...` de Wompi |
| `WOMPI_ALLOW_SANDBOX` | Pruebas Wompi (dejar `false` en producción) | `false` |
| `RESEND_API_KEY` | Correos reales de recibos y soporte | `re_...` de Resend |
| `EMAIL_FROM` | Remitente verificado en Resend | `YA'BI Store <notificaciones@tudominio.com>` |
| `CRON_SECRET` | Protección de tareas automáticas IA | Texto largo aleatorio |
| `ALLOW_LOCAL_OPERATOR` | Seguridad (siempre `false` en producción) | `false` |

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
