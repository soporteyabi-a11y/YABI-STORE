import type {
  Customer,
  EmailLog,
  EmpresaConfig,
  OperatingExpense,
  Product,
  Purchase,
  Sale,
  StoreBanner,
  StoreReview,
  Supplier,
  SupportTicket,
  UserProfile,
} from '../types/yabi';

export const DEMO_EMPRESA: EmpresaConfig = {
  id: 'EMP001',
  nombre: "DIGITAL YA'BI",
  logoUrl: '/assets/aistudio/WhatsApp_Image_2026-12-14_at_10.23.45_AM_d948642d.jpeg',
  iva: 0,
  plan: 'Oro',
  color: '#00C8FF',
  activa: true,
  pagoContraEntrega: false,
};

export const DEMO_PRODUCT_IDS = [
  'P001',
  'P002',
  'P003',
  'P004',
  'P005',
  'P006',
  'DEV-P001',
  'DEV-P002',
  'DEV-P003',
  'DEV-P004',
  'DEV-P005',
  'DEV-P006',
];
export const DEMO_PRODUCT_NAMES = [
  'Camiseta Básica Algodón 240g',
  'Tenis Running Urban Stride',
  'Café Especial Huila 250g',
  'Morral Ejecutivo Impermeable',
  'Gorra Drill Minimalista',
  'Termo Acero Térmico 500ml',
  'Kit Molino Manual + Café 250g',
  'Pack Dúo Camisetas Esenciales',
  'Kit Café Origen 500g (2x250g)',
];
export const DEMO_PRODUCT_SKUS = [
  'YB-TEE-01',
  'YB-SNK-02',
  'YB-CAF-03',
  'YB-BAG-04',
  'YB-DUO-05',
  'YB-KIT-06',
];

export const DEMO_CUSTOMER_IDS = [
  'C001',
  'C002',
  'C003',
  'DEV-C001',
  'DEV-C002',
  'DEV-C003',
];
export const DEMO_CUSTOMER_EMAILS = [
  'laura.gomez@ejemplo.co',
  'andres.morales@ejemplo.co',
  'camila.restrepo@ejemplo.co',
];
export const DEMO_CUSTOMER_NAMES = [
  'Laura Gómez',
  'Andrés Morales',
  'Camila Restrepo',
];
export const DEMO_CUSTOMER_TELS = ['3115550101', '3205550202', '3015550303'];
export const DEMO_CUSTOMER_DIRS = [
  'Av. Roosevelt # 28-40',
  'Cra 15 # 82-19',
  'Calle 10 # 38-12',
];

export const DEMO_SUPPLIER_IDS = ['PR01', 'PR02', 'DEV-PR01', 'DEV-PR02'];
export const DEMO_SUPPLIER_NAMES = [
  'Textiles del Valle S.A.S.',
  'Tostadora Origen Sur',
];
export const DEMO_SUPPLIER_NITS = ['900.221.410-2', '890.512.008-9'];

export const DEMO_PURCHASE_IDS = ['OC-201', 'DEV-OC-001'];
export const DEMO_PURCHASE_ORDERS = ['OC-201'];

export const DEMO_BANNER_IDS = ['B001', 'DEV-B001'];
export const DEMO_BANNER_TITLES = ['Nueva Colección Urbana & Café de Origen'];

export const DEMO_EMPLOYEE_IDS = ['demo-admin', 'demo-vendedor'];

export const DEMO_SALE_IDS = [
  'V-1001',
  'V-1002',
  'V-1003',
  'V-1004',
  'V-1005',
  'DEV-V001',
  'DEV-V002',
  'DEV-V003',
  'DEV-V004',
  'DEV-V005',
];
export const DEMO_SALE_ORDERS = ['#1001', '#1002', '#1003', '#1004', '#1005'];

export const DEMO_REVIEW_IDS = ['DEV-REV-1', 'DEV-REV-2', 'REV-1', 'REV-2'];
export const DEMO_REVIEW_COMMENTS = [
  'La tela es súper gruesa y cómoda, llegó el mismo día en Cali.',
  'Excelente acabado y súper práctico para el computador.',
];

export const DEMO_TICKET_IDS = ['TK-001', 'DEV-TK-001'];
export const DEMO_TICKET_SUBJECTS = ['Consulta de tallas disponibles'];

export const DEMO_EMAIL_IDS = ['EM-01', 'EM-02', 'DEV-EM-01', 'DEV-EM-02'];

export const DEMO_EXPENSE_IDS = ['DEV-EXP-1', 'DEV-EXP-2'];
export const DEMO_EXPENSE_CONCEPTS = [
  'Internet fibra y telefonía local',
  'Guías mensajería nacional',
];

export const DEMO_PRODUCTS: Product[] = [];
export const DEMO_CUSTOMERS: Customer[] = [];
export const DEMO_SUPPLIERS: Supplier[] = [];
export const DEMO_PURCHASES: Purchase[] = [];
export const DEMO_BANNERS: StoreBanner[] = [];
export const DEMO_EMPLOYEES: UserProfile[] = [];
export const DEMO_SALES: Sale[] = [];
export const DEMO_TICKETS: SupportTicket[] = [];
export const DEMO_EMAIL_LOGS: EmailLog[] = [];

const norm = (val?: string | null) => String(val || '').trim().toLowerCase();

function matchesDemoProductName(name?: string | null): boolean {
  const clean = norm(name);
  if (!clean) return false;
  return DEMO_PRODUCT_NAMES.some((demoName) => clean === norm(demoName));
}

export function isDemoProduct(p: Pick<Product, 'id' | 'nombre' | 'sku'>): boolean {
  if (DEMO_PRODUCT_IDS.includes(p.id)) return true;
  if (DEMO_PRODUCT_NAMES.some((n) => norm(n) === norm(p.nombre))) return true;
  if (p.sku && DEMO_PRODUCT_SKUS.some((s) => norm(s) === norm(p.sku))) return true;
  return false;
}

export function isDemoBanner(b: Pick<StoreBanner, 'id' | 'titulo'>): boolean {
  return (
    DEMO_BANNER_IDS.includes(b.id) ||
    DEMO_BANNER_TITLES.some((t) => norm(t) === norm(b.titulo))
  );
}

export function isDemoCustomer(
  c: Pick<Customer, 'id' | 'nombre' | 'email' | 'tel' | 'dir'>
): boolean {
  if (DEMO_CUSTOMER_IDS.includes(c.id)) return true;
  const email = norm(c.email);
  if (email && (DEMO_CUSTOMER_EMAILS.includes(email) || email.endsWith('@ejemplo.co'))) {
    return true;
  }
  const tel = String(c.tel || '').replace(/\D/g, '');
  const dir = norm(c.dir);
  if (DEMO_CUSTOMER_NAMES.some((n) => norm(n) === norm(c.nombre))) {
    if (!email || DEMO_CUSTOMER_TELS.includes(tel) || DEMO_CUSTOMER_DIRS.some((d) => norm(d) === dir)) {
      return true;
    }
  }
  return false;
}

export function isDemoSupplier(
  s: Pick<Supplier, 'id' | 'empresa' | 'nit'>
): boolean {
  if (DEMO_SUPPLIER_IDS.includes(s.id)) return true;
  if (DEMO_SUPPLIER_NAMES.some((n) => norm(n) === norm(s.empresa))) return true;
  if (s.nit && DEMO_SUPPLIER_NITS.some((nit) => norm(nit) === norm(s.nit))) return true;
  return false;
}

export function isDemoPurchase(
  p: Pick<Purchase, 'id' | 'orden' | 'proveedor' | 'productoId' | 'producto'>
): boolean {
  if (DEMO_PURCHASE_IDS.includes(p.id)) return true;
  const isDemoSupp = DEMO_SUPPLIER_NAMES.some((n) => norm(n) === norm(p.proveedor));
  const isDemoProd =
    (p.productoId ? DEMO_PRODUCT_IDS.includes(p.productoId) : false) ||
    matchesDemoProductName(p.producto);
  if (DEMO_PURCHASE_ORDERS.includes((p.orden || '').trim().toUpperCase()) && (isDemoSupp || isDemoProd)) {
    return true;
  }
  if (isDemoSupp && isDemoProd) return true;
  return false;
}

export function isDemoSale(
  s: Pick<Sale, 'id' | 'orden' | 'clienteId' | 'cliente' | 'productoId' | 'producto' | 'items'>
): boolean {
  if (DEMO_SALE_IDS.includes(s.id)) return true;
  if (s.clienteId && DEMO_CUSTOMER_IDS.includes(s.clienteId)) return true;
  if (s.productoId && DEMO_PRODUCT_IDS.includes(s.productoId)) return true;

  const hasDemoItem =
    Array.isArray(s.items) &&
    s.items.some(
      (it) =>
        (it.productoId && DEMO_PRODUCT_IDS.includes(it.productoId)) ||
        (it.sku && DEMO_PRODUCT_SKUS.some((sku) => norm(sku) === norm(it.sku))) ||
        matchesDemoProductName(it.nombre)
    );
  const hasDemoCustName = DEMO_CUSTOMER_NAMES.some((n) => norm(n) === norm(s.cliente));
  const hasDemoProdName = matchesDemoProductName(s.producto) || hasDemoItem;

  if (hasDemoCustName && hasDemoProdName) return true;
  if (DEMO_SALE_ORDERS.includes((s.orden || '').trim()) && (hasDemoCustName || hasDemoProdName)) {
    return true;
  }
  return false;
}

export function isDemoReview(
  r: Pick<StoreReview, 'id' | 'productoId' | 'productoNombre' | 'clienteNombre' | 'comentario'>
): boolean {
  if (DEMO_REVIEW_IDS.includes(r.id)) return true;
  if (r.productoId && DEMO_PRODUCT_IDS.includes(r.productoId)) return true;
  if (r.productoNombre && matchesDemoProductName(r.productoNombre)) return true;
  if (
    DEMO_CUSTOMER_NAMES.some((n) => norm(n) === norm(r.clienteNombre)) &&
    DEMO_REVIEW_COMMENTS.some((c) => norm(c) === norm(r.comentario))
  ) {
    return true;
  }
  return false;
}

export function isDemoTicket(t: Pick<SupportTicket, 'id' | 'asunto'>): boolean {
  return (
    DEMO_TICKET_IDS.includes(t.id) ||
    DEMO_TICKET_SUBJECTS.some((a) => norm(a) === norm(t.asunto))
  );
}

export function isDemoExpense(g: Pick<OperatingExpense, 'id' | 'concepto'>): boolean {
  return (
    DEMO_EXPENSE_IDS.includes(g.id) ||
    DEMO_EXPENSE_CONCEPTS.some((c) => norm(c) === norm(g.concepto))
  );
}

export function stripDemoFromEmpresaConfig(emp: EmpresaConfig): {
  empresa: EmpresaConfig;
  changed: boolean;
} {
  let changed = false;
  let next: EmpresaConfig = emp;

  if (
    emp.nit === '901.482.310-4' ||
    emp.direccion === 'Calle 10 # 43A-20' ||
    emp.direccion === 'Calle 10 # 43A-20, Local 104' ||
    emp.telefono === '+57 300 412 8890'
  ) {
    changed = true;
    next = {
      ...next,
      nit: emp.nit === '901.482.310-4' ? undefined : emp.nit,
      direccion:
        emp.direccion === 'Calle 10 # 43A-20' || emp.direccion === 'Calle 10 # 43A-20, Local 104'
          ? undefined
          : emp.direccion,
      ciudad:
        emp.ciudad === 'Medellín, Antioquia' || emp.ciudad === 'Cali, Valle del Cauca'
          ? undefined
          : emp.ciudad,
      telefono: emp.telefono === '+57 300 412 8890' ? undefined : emp.telefono,
    };
  }

  const gastos = next.shippingConfig?.gastosOperativos;
  if (Array.isArray(gastos) && gastos.some((g) => isDemoExpense(g))) {
    changed = true;
    next = {
      ...next,
      shippingConfig: {
        ...next.shippingConfig!,
        gastosOperativos: gastos.filter((g) => !isDemoExpense(g)),
      },
    };
  }

  return {empresa: next, changed};
}
