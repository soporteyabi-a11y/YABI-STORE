import type {
  Customer,
  EmpresaConfig,
  Product,
  Purchase,
  Sale,
  StoreBanner,
  StoreReview,
  Supplier,
  SupportTicket,
} from '../types/yabi';

export const DEV_PREVIEW_EMPRESA: EmpresaConfig = {
  id: 'EMP001',
  nombre: "DIGITAL YA'BI",
  iva: 0,
  plan: 'Oro',
  color: '#00C8FF',
  activa: true,
  pagoContraEntrega: false,
};

export const DEV_PREVIEW_PRODUCTS: Product[] = [];
export const DEV_PREVIEW_BANNERS: StoreBanner[] = [];
export const DEV_PREVIEW_CUSTOMERS: Customer[] = [];
export const DEV_PREVIEW_SUPPLIERS: Supplier[] = [];
export const DEV_PREVIEW_PURCHASES: Purchase[] = [];
export const DEV_PREVIEW_SALES: Sale[] = [];
export const DEV_PREVIEW_REVIEWS: StoreReview[] = [];
export const DEV_PREVIEW_TICKETS: SupportTicket[] = [];
