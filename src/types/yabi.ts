export type AppTab =
  | 'dashboard'
  | 'empresas'
  | 'team'
  | 'customers'
  | 'inventory'
  | 'suppliers'
  | 'banners'
  | 'sales'
  | 'purchases'
  | 'pos'
  | 'reports'
  | 'subscription'
  | 'config'
  | 'reviews'
  | 'support'
  | 'ai_center'
  | 'storefront';

export type PaymentMethod =
  | 'Efectivo'
  | 'Nequi'
  | 'Daviplata'
  | 'Transferencia'
  | 'Tarjeta'
  | 'Bold'
  | 'MercadoPago'
  | 'Wompi'
  | 'PSE';

export interface Product {
  id: string;
  nombre: string;
  sku: string;
  cat: string;
  precio: number;
  costo: number;
  stock: number;
  minStock: number;
  proveedor?: string;
  img?: string;
  imgs?: string[];
  estado: 'Activo' | 'Inactivo';
  desc?: string;
  destacado?: boolean;
}

export interface Customer {
  id: string;
  nombre: string;
  email: string;
  tel: string;
  ciudad: string;
  dir: string;
  estado: 'Activo' | 'Inactivo';
}

export interface Supplier {
  id: string;
  empresa: string;
  nit: string;
  contacto: string;
  email: string;
  tel: string;
  dir?: string;
  cat: string;
  plazo: string;
  saldo: number;
  estado: 'Activo' | 'Inactivo';
}

export interface Purchase {
  id: string;
  orden: string;
  proveedor: string;
  productoId: string;
  producto: string;
  qty: number;
  costo: number;
  total: number;
  fecha: string;
  estado: 'Pendiente' | 'Recibida';
  notas?: string;
}

export interface StoreBanner {
  id: string;
  titulo: string;
  subtitulo: string;
  img: string;
  cta?: string;
  estado: 'Activo' | 'Inactivo';
}

export interface SaleItem {
  productoId: string;
  nombre: string;
  sku: string;
  precio: number;
  costo: number;
  qty: number;
}

export interface Sale {
  id: string;
  orden: string;
  clienteId?: string;
  cliente: string;
  productoId: string;
  producto: string;
  items?: SaleItem[];
  precio: number;
  qty: number;
  desc: number;
  envio?: number;
  ciudadDestino?: string;
  distanciaKm?: number;
  total: number;
  costoTotal?: number;
  pago: PaymentMethod;
  fecha: string;
  hora?: string;
  estado: 'Pagada' | 'Pendiente' | 'Cancelada' | 'Devuelta';
  motivoDevolucion?: string;
  stockReingresado?: boolean;
  transportadora?: string;
  guia?: string;
  vendedor?: string;
  notas?: string;
  origen?: 'POS' | 'Tienda Online';
  cuponCodigo?: string;
  pendingSync?: boolean;
}

export interface SupportTicket {
  id: string;
  empresaId: string;
  asunto: string;
  mensaje: string;
  prioridad: 'Alta' | 'Media' | 'Baja';
  estado: 'Abierto' | 'En Proceso' | 'Resuelto' | 'Cerrado';
  fecha: string;
  creadoPor?: string;
  respuesta?: string;
}

export interface StoreReview {
  id: string;
  empresaId: string;
  productoId?: string;
  productoNombre?: string;
  clienteNombre: string;
  calificacion: 1 | 2 | 3 | 4 | 5;
  comentario: string;
  estado: 'Pendiente' | 'Aprobada' | 'Oculta';
  respuestaAdmin?: string;
  fecha: string;
}

export interface EmailLog {
  id: string;
  para: string;
  asunto: string;
  tipo: 'Recibo' | 'Alerta' | 'Soporte';
  fecha: string;
  estado?: 'enviado' | 'bitacora' | 'error';
  detalle?: string;
}

export interface CartItem {
  product: Product;
  qty: number;
}

export interface UserProfile {
  uid: string;
  id?: string;
  nombre: string;
  email: string;
  rol: 'superadmin' | 'admin' | 'vendedor' | 'bodega';
  empresaId: string;
}

export interface OperatingExpense {
  id: string;
  concepto: string;
  categoria:
    | 'Arriendo'
    | 'Servicios'
    | 'Nómina'
    | 'Envíos y Logística'
    | 'Marketing'
    | 'Otro';
  monto: number;
  fecha: string;
  notas?: string;
}

export interface EmpresaShippingConfig {
  activo: boolean;
  modo: 'hibrido' | 'distancia' | 'zonas';
  ciudadBase: string;
  domicilioLocal: number;
  tarifaCercana: number;
  tarifaMedia: number;
  tarifaLejana: number;
  tarifaEspecial: number;
  especialAlCobro?: boolean;
  envioGratisDesde?: number;
  envioGratisSoloCiudadBase?: boolean;
  cuponActivo?: boolean;
  cuponCodigo?: string;
  cuponPorcentaje?: number;
  cuponMinimo?: number;
  cuponSoloPrimeraCompra?: boolean;
  acumularCuponYEnvioGratis?: boolean;
  departamentoTarifas?: Record<string, number>;
  gastosOperativos?: OperatingExpense[];
  logoUrl?: string;
}

export interface EmpresaConfig {
  id: string;
  nombre: string;
  logoUrl?: string;
  nit?: string;
  direccion?: string;
  ciudad?: string;
  telefono?: string;
  whatsapp?: string;
  instagram?: string;
  facebook?: string;
  wompiPublicKey?: string;
  wompiLink?: string;
  nequiNumero?: string;
  llaveBreB?: string;
  bancoInfo?: string;
  pagoContraEntrega?: boolean;
  shippingConfig?: EmpresaShippingConfig;
  iva?: number;
  plan?: 'Básico' | 'Plata' | 'Pro' | 'Oro';
  color?: string;
  activa?: boolean;
  suscripcionEstado?: 'activa' | 'prueba' | 'pausada';
  pruebaFin?: string;
  pagadoHasta?: string;
  createdAt?: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'success' | 'info' | 'error';
}

export type AiAgentId =
  | 'director'
  | 'vendedor'
  | 'inventario'
  | 'pedidos'
  | 'comercial'
  | 'marketing'
  | 'seguridad';

export type AiPermissionLevel = 1 | 2 | 3;

export type AiPendingActionType =
  | 'update_product_price'
  | 'adjust_product_stock'
  | 'confirm_sale_payment'
  | 'cancel_sale'
  | 'mark_sale_returned'
  | 'create_purchase_draft'
  | 'launch_promo_campaign';

export interface AiAgentPolicy {
  id: string;
  empresaId: string;
  agentId: AiAgentId;
  enabled: boolean;
  maxPermissionLevel: AiPermissionLevel;
  dailyQueryLimit: number;
  autoRunEnabled: boolean;
  updatedAt: string;
}

export interface AiPendingAction {
  id: string;
  empresaId: string;
  proposedByAgent: AiAgentId;
  permissionLevel: 2 | 3;
  actionType: AiPendingActionType;
  title: string;
  rationale: string;
  targetId?: string;
  targetLabel?: string;
  payload: Record<string, unknown>;
  status: 'pendiente' | 'aprobada' | 'en_ejecucion' | 'ejecutada' | 'fallida' | 'rechazada';
  requestedBy: string;
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
  executionResult?: string;
  operationKey?: string;
  claimedBy?: string;
  claimedAt?: string;
  leaseExpiresAt?: string;
  executionAttempts?: number;
  commercialRefId?: string;
  executionError?: string;
}

export interface AiAuditLog {
  id: string;
  empresaId: string;
  agentId: AiAgentId;
  permissionLevel: AiPermissionLevel;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  summary: string;
  status: 'ok' | 'blocked' | 'pending_approval' | 'error';
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  createdAt: string;
}

export interface AiAlert {
  id: string;
  empresaId: string;
  agentId: AiAgentId;
  severity: 'alta' | 'media' | 'baja';
  category: 'inventario' | 'pedidos' | 'comercial' | 'seguridad' | 'marketing';
  title: string;
  detail: string;
  metricValue?: string;
  relatedId?: string;
  createdAt: string;
  acknowledged?: boolean;
}

export interface AiConversationMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  delegatedAgents?: AiAgentId[];
  copyDraft?: string;
  suggestedFollowUps?: string[];
  proposedActionIds?: string[];
  modelUsed?: string;
  cachedResponse?: boolean;
  orchestrationMode?: 'direct' | 'routed' | 'multi_agent';
  contradictionsDetected?: string[];
  createdAt: string;
}

export interface AiConversationRecord {
  id: string;
  empresaId: string;
  agentId: AiAgentId;
  title: string;
  messages: AiConversationMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AiAutomationRun {
  id: string;
  empresaId: string;
  taskKey:
    | 'stock_alerts'
    | 'daily_sales_brief'
    | 'pending_orders_check'
    | 'slow_rotation_scan'
    | 'security_anomaly_scan';
  runWindow: string;
  status: 'ok' | 'skipped_duplicate' | 'error';
  alertsGenerated: number;
  summary: string;
  executedBy: string;
  createdAt: string;
}

