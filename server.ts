import express, {type Request, type Response} from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import dotenv from 'dotenv';
import {GoogleGenAI, Type, type GenerateContentResponse} from '@google/genai';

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

interface HistoryTurn {
  role: 'user' | 'model';
  text: string;
}

interface StorefrontProductBrief {
  id: string;
  nombre: string;
  cat: string;
  precio: number;
  stock: number;
  desc?: string;
}

interface StorefrontContextPayload {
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
  productos?: StorefrontProductBrief[];
}

interface AdminContextPayload {
  empresaId?: string;
  empresaNombre?: string;
  ciudad?: string;
  plan?: string;
  periodLabel?: string;
  totalSalesCount?: number;
  pendingOrdersCount?: number;
  periodRevenueCOP?: number;
  posRevenueCOP?: number;
  webRevenueCOP?: number;
  purchasesTotalCOP?: number;
  operatingExpensesCOP?: number;
  netFlowCOP?: number;
  netMarginPct?: number;
  lowStockProducts?: Array<{nombre: string; sku: string; stock: number; minStock: number}>;
  topProducts?: Array<{nombre: string; precio: number; stock: number}>;
  topClient?: {nombre: string; orders: number; totalCOP: number; sharePct: number} | null;
  highestSale?: {orden: string; cliente: string; producto: string; totalCOP: number} | null;
}

function sanitizeText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, maxLen);
}

function sanitizeNumber(val: unknown): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : 0;
}

function formatCOPServer(amount: number): string {
  return `$${Math.round(amount).toLocaleString('es-CO')}`;
}

async function verifyAdminBearerIfSupabase(req: Request): Promise<{ok: boolean; status?: number; error?: string}> {
  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonOrService = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();
  if (!supabaseUrl || !supabaseAnonOrService) {
    return {ok: true};
  }
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return {ok: false, status: 401, error: 'Inicia sesión en tu cuenta de equipo para usar el Copiloto Admin.'};
  }
  try {
    const userResp = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonOrService,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!userResp.ok) {
      return {ok: false, status: 401, error: 'Sesión expirada o inválida para usar el Copiloto Admin.'};
    }
    return {ok: true};
  } catch {
    return {ok: false, status: 503, error: 'No se pudo validar la sesión con Supabase.'};
  }
}

function buildStorefrontPrompt(ctx: StorefrontContextPayload): {systemInstruction: string; validIds: Set<string>} {
  const products = Array.isArray(ctx.productos) ? ctx.productos.slice(0, 60) : [];
  const validIds = new Set<string>();
  const catalogLines = products
    .filter((p) => p && typeof p.id === 'string' && typeof p.nombre === 'string')
    .map((p) => {
      const id = sanitizeText(p.id, 64);
      validIds.add(id);
      return `- [ID:${id}] ${sanitizeText(p.nombre, 90)} | Cat: ${sanitizeText(p.cat, 40)} | Precio: ${formatCOPServer(sanitizeNumber(p.precio))} COP | Stock: ${Math.max(0, Math.round(sanitizeNumber(p.stock)))} ud(s)${p.desc ? ` | ${sanitizeText(p.desc, 140)}` : ''}`;
    });

  const paymentMethods: string[] = [];
  if (ctx.pagoContraEntrega) paymentMethods.push('Pago contra entrega');
  if (ctx.nequi) paymentMethods.push(`Nequi (${sanitizeText(ctx.nequi, 30)})`);
  if (ctx.llaveBreB) paymentMethods.push(`Llave Bre-B (${sanitizeText(ctx.llaveBreB, 40)})`);
  if (ctx.bancoCuenta) paymentMethods.push(`Transferencia bancaria`);
  if (paymentMethods.length === 0) paymentMethods.push('Acordar por WhatsApp / Transferencia');

  const couponRule = ctx.cuponActivo
    ? `Cupón activo: "${sanitizeText(ctx.cuponCodigo, 30)}" (${sanitizeNumber(ctx.cuponPorcentaje)}% de descuento desde ${formatCOPServer(sanitizeNumber(ctx.cuponMinimo))} COP${ctx.cuponSoloPrimeraCompra ? ', solo primera compra' : ''}). ${ctx.acumularCuponYEnvioGratis ? 'Se puede combinar con envío gratis.' : 'NO se acumula con envío gratis: el cliente elige uno por pedido.'}`
    : 'No hay cupón promocional activo actualmente.';

  const freeShippingRule =
    sanitizeNumber(ctx.envioGratisDesde) > 0
      ? `Envío gratis desde ${formatCOPServer(sanitizeNumber(ctx.envioGratisDesde))} COP${ctx.envioGratisSoloCiudadBase ? ` únicamente en ${sanitizeText(ctx.ciudadBase || ctx.ciudad || 'la ciudad base', 40)}` : ' a todo el país'}.`
      : 'NO hay envío gratis automático configurado; aplican las tarifas de envío indicadas (o valor según ciudad destino).';

  const systemInstruction = [
    `Eres el Asistente Virtual de Ventas de la tienda "${sanitizeText(ctx.empresaNombre || "YA'BI Store", 80)}" ubicada en ${sanitizeText(ctx.ciudad || 'Colombia', 60)}.`,
    `Atiendes a clientes en la tienda online en español claro, cercano, respetuoso y directo (máximo 90 palabras por respuesta salvo que pidan comparar varios productos).`,
    `REGLAS ESTRICTAS:`,
    `1. Usa EXCLUSIVAMENTE los productos, precios, stock, envíos, cupones y pagos listados abajo. Si algo no existe o tiene stock 0, dilo con honestidad y sugiere alternativas disponibles.`,
    `2. NUNCA inventes productos, descuentos, ni datos internos de administración, costos o ventas de la empresa.`,
    `3. Cuando recomiendes 1 a 3 productos concretos del catálogo, incluye sus IDs exactos en "recommendedProductIds" (solo IDs válidos de la lista).`,
    `4. Si el cliente pregunta cuánto falta para envío gratis o cupón, calcula el valor exacto en COP.`,
    `5. Responde en texto plano sin usar formato Markdown complejo (sin asteriscos dobles ni tablas).`,
    ``,
    `DATOS PÚBLICOS DE LA TIENDA:`,
    `- Ciudad base: ${sanitizeText(ctx.ciudadBase || ctx.ciudad || 'Colombia', 50)}`,
    `- Tarifas de envío: Domicilio local ${formatCOPServer(sanitizeNumber(ctx.domicilioLocal))} · Cercana ${formatCOPServer(sanitizeNumber(ctx.tarifaCercana))} · Nacional estándar ${formatCOPServer(sanitizeNumber(ctx.tarifaMedia))} · Lejana ${formatCOPServer(sanitizeNumber(ctx.tarifaLejana))} · Especial ${formatCOPServer(sanitizeNumber(ctx.tarifaEspecial))}`,
    `- Regla de envío gratis: ${freeShippingRule}`,
    `- Regla de cupón: ${couponRule}`,
    `- Medios de pago: ${paymentMethods.join(', ')}`,
    `- WhatsApp de atención: ${sanitizeText(ctx.whatsapp || 'disponible en el botón de WhatsApp', 30)}`,
    ``,
    `CATÁLOGO ACTIVO:`,
    catalogLines.length > 0 ? catalogLines.join('\n') : '(Sin productos cargados en este momento)',
  ].join('\n');

  return {systemInstruction, validIds};
}

function buildAdminPrompt(ctx: AdminContextPayload): string {
  const lowStock = Array.isArray(ctx.lowStockProducts) ? ctx.lowStockProducts.slice(0, 15) : [];
  const topProducts = Array.isArray(ctx.topProducts) ? ctx.topProducts.slice(0, 12) : [];

  const systemInstruction = [
    `Eres el Copiloto Operativo y Comercial para el dueño/administrador de "${sanitizeText(ctx.empresaNombre || "YA'BI Store", 80)}" (${sanitizeText(ctx.empresaId || 'EMP001', 20)}, ${sanitizeText(ctx.ciudad || 'Colombia', 50)}).`,
    `Tu misión es ayudar con análisis operativo interno (NO contabilidad DIAN), alertas de inventario, lectura de flujo neto y redacción comercial lista para publicar en Instagram, Facebook o WhatsApp.`,
    `REGLAS:`,
    `1. Basa cada cifra estrictamente en el resumen operativo adjunto. No inventes números que no estén en el contexto.`,
    `2. Habla en español práctico, directo y orientado a acción (máximo 110 palabras en "reply").`,
    `3. Si te piden redactar un anuncio, publicación o descripción para redes/clientes, coloca el texto listo para copiar en "copyDraft" y deja un resumen breve en "reply". De lo contrario deja "copyDraft" como cadena vacía.`,
    `4. "recommendedProductIds" debe ir vacío [] en modo admin.`,
    `5. Responde sin asteriscos dobles de Markdown en "reply".`,
    ``,
    `RESUMEN OPERATIVO ACTUAL (${sanitizeText(ctx.periodLabel || 'Mes actual', 40)}):`,
    `- Plan activo: ${sanitizeText(ctx.plan || 'Pro', 20)}`,
    `- Ventas del período: ${Math.round(sanitizeNumber(ctx.totalSalesCount))} órdenes (${Math.round(sanitizeNumber(ctx.pendingOrdersCount))} pendientes por validar)`,
    `- Facturación total: ${formatCOPServer(sanitizeNumber(ctx.periodRevenueCOP))} (Caja POS: ${formatCOPServer(sanitizeNumber(ctx.posRevenueCOP))} · Tienda Online: ${formatCOPServer(sanitizeNumber(ctx.webRevenueCOP))})`,
    `- Compras de inventario: ${formatCOPServer(sanitizeNumber(ctx.purchasesTotalCOP))}`,
    `- Gastos operativos internos: ${formatCOPServer(sanitizeNumber(ctx.operatingExpensesCOP))}`,
    `- Flujo operativo neto: ${formatCOPServer(sanitizeNumber(ctx.netFlowCOP))} (${sanitizeNumber(ctx.netMarginPct).toFixed(1)}% sobre ventas)`,
    ctx.topClient
      ? `- Cliente con más compras: ${sanitizeText(ctx.topClient.nombre, 60)} (${Math.round(sanitizeNumber(ctx.topClient.orders))} compras · ${formatCOPServer(sanitizeNumber(ctx.topClient.totalCOP))} · ${sanitizeNumber(ctx.topClient.sharePct).toFixed(1)}%)`
      : `- Cliente con más compras: Sin registros en el período`,
    ctx.highestSale
      ? `- Venta más alta: ${sanitizeText(ctx.highestSale.orden, 20)} por ${formatCOPServer(sanitizeNumber(ctx.highestSale.totalCOP))} (${sanitizeText(ctx.highestSale.producto, 60)} — ${sanitizeText(ctx.highestSale.cliente, 50)})`
      : `- Venta más alta: Sin ventas en el período`,
    `- Productos con stock bajo (${lowStock.length}): ${
      lowStock.length > 0
        ? lowStock.map((p) => `${sanitizeText(p.nombre, 50)} (${p.stock}/${p.minStock} min)`).join('; ')
        : 'Ninguno por debajo del mínimo'
    }`,
    `- Catálogo de referencia: ${
      topProducts.length > 0
        ? topProducts.map((p) => `${sanitizeText(p.nombre, 50)} (${formatCOPServer(sanitizeNumber(p.precio))}, stock ${p.stock})`).join('; ')
        : 'Sin productos activos'
    }`,
  ].join('\n');

  return systemInstruction;
}

const app = express();
app.use(express.json({limit: '512kb'}));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(aiClient),
  });
});

app.post('/api/ai-agent', async (req: Request, res: Response) => {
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

    if (mode === 'admin') {
      const authCheck = await verifyAdminBearerIfSupabase(req);
      if (!authCheck.ok) {
        return res.status(authCheck.status || 401).json({error: authCheck.error});
      }
    }

    const rawHistory = Array.isArray(body.history) ? body.history.slice(-8) : [];
    const history: HistoryTurn[] = rawHistory
      .filter(
        (h: unknown): h is {role: unknown; text: unknown} =>
          Boolean(h && typeof h === 'object')
      )
      .map((h: {role: unknown; text: unknown}): HistoryTurn => ({
        role: h.role === 'model' ? 'model' : 'user',
        text: sanitizeText(h.text, 700),
      }))
      .filter((h: HistoryTurn) => Boolean(h.text));

    let systemInstruction = '';
    let validIds = new Set<string>();
    if (mode === 'storefront') {
      const built = buildStorefrontPrompt((body.context || {}) as StorefrontContextPayload);
      systemInstruction = built.systemInstruction;
      validIds = built.validIds;
    } else {
      systemInstruction = buildAdminPrompt((body.context || {}) as AdminContextPayload);
    }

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

    const generateWithModel = async (
      modelName: string,
      timeoutMs?: number
    ): Promise<GenerateContentResponse> =>
      aiClient.models.generateContent({
        model: modelName,
        contents,
        config: {
          systemInstruction,
          abortSignal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              reply: {
                type: Type.STRING,
                description: 'Respuesta clara al usuario en español.',
              },
              recommendedProductIds: {
                type: Type.ARRAY,
                items: {type: Type.STRING},
                description:
                  'IDs exactos de hasta 3 productos recomendados (solo en modo storefront).',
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
          },
        },
      });

    let response: GenerateContentResponse;
    try {
      response = await generateWithModel('gemini-4-hydrogen', 12000);
    } catch (primaryErr: unknown) {
      const primaryMsg = primaryErr instanceof Error ? `${primaryErr.name} ${primaryErr.message}` : '';
      if (/503|UNAVAILABLE|high demand|overloaded|TimeoutError|AbortError|timed out/i.test(primaryMsg)) {
        response = await generateWithModel('gemini-3.5-flash-lite');
      } else {
        throw primaryErr;
      }
    }

    const rawJson = (response.text ?? '{}').trim();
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
    const copyDraft =
      mode === 'admin' ? sanitizeText(parsed.copyDraft, 1600) : '';
    const suggestedFollowUps = Array.isArray(parsed.suggestedFollowUps)
      ? parsed.suggestedFollowUps
          .map((q) => sanitizeText(q, 90))
          .filter(Boolean)
          .slice(0, 3)
      : [];

    return res.json({
      reply,
      recommendedProductIds,
      copyDraft,
      suggestedFollowUps,
    });
  } catch (err: unknown) {
    const rawMsg = err instanceof Error ? err.message : 'Error consultando el servicio de IA';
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
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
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
