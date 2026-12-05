import type {
  Customer,
  EmailLog,
  EmpresaConfig,
  Product,
  Purchase,
  Sale,
  StoreBanner,
  Supplier,
  SupportTicket,
  UserProfile,
} from '../types/yabi';

export const DEMO_EMPRESA: EmpresaConfig = {
  id: 'EMP001',
  nombre: "DIGITAL YA'BI",
  iva: 0,
  plan: 'Oro',
  color: '#00C8FF',
  activa: true,
  pagoContraEntrega: true,
};

export const DEMO_PRODUCT_IDS = ['P001', 'P002', 'P003', 'P004', 'P005', 'P006'];
export const DEMO_PRODUCT_NAMES = [
  'Camiseta Básica Algodón 240g',
  'Tenis Running Urban Stride',
  'Café Especial Huila 250g',
  'Morral Ejecutivo Impermeable',
  'Gorra Drill Minimalista',
  'Termo Acero Térmico 500ml',
  'Kit Molino Manual + Café 250g',
];
export const DEMO_CUSTOMER_IDS = ['C001', 'C002', 'C003'];
export const DEMO_SUPPLIER_IDS = ['PR01', 'PR02'];
export const DEMO_PURCHASE_IDS = ['OC-201'];
export const DEMO_BANNER_IDS = ['B001'];
export const DEMO_BANNER_TITLES = ['Nueva Colección Urbana & Café de Origen'];
export const DEMO_EMPLOYEE_IDS = ['demo-admin', 'demo-vendedor'];
export const DEMO_SALE_IDS = ['V-1001', 'V-1002'];
export const DEMO_TICKET_IDS = ['TK-001'];
export const DEMO_EMAIL_IDS = ['EM-01', 'EM-02'];

export const DEMO_PRODUCTS: Product[] = [];
export const DEMO_CUSTOMERS: Customer[] = [];
export const DEMO_SUPPLIERS: Supplier[] = [];
export const DEMO_PURCHASES: Purchase[] = [];
export const DEMO_BANNERS: StoreBanner[] = [];
export const DEMO_EMPLOYEES: UserProfile[] = [];
export const DEMO_SALES: Sale[] = [];
export const DEMO_TICKETS: SupportTicket[] = [];
export const DEMO_EMAIL_LOGS: EmailLog[] = [];
