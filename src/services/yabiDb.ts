import type {
  Customer,
  EmailLog,
  EmpresaConfig,
  Product,
  Purchase,
  Sale,
  StoreBanner,
  StoreReview,
  Supplier,
  SupportTicket,
  UserProfile,
} from '../types/yabi';
import {idbStore, type IdbEmpresaSnapshot} from './indexedDbStore';
import {isSupabaseConfigured} from './supabaseClient';
import {
  adjustAiProductStockSupabase,
  changeSaleStatusSupabase,
  checkFirstPurchaseCouponSupabase,
  commitSaleSupabase,
  createAiPurchaseDraftSupabase,
  createEmployeeSupabase,
  deleteAllSalesSupabase,
  deleteBannerSupabase,
  deleteCustomerSupabase,
  deleteEmployeeSupabase,
  deleteProductSupabase,
  deletePurchaseSupabase,
  deleteReviewSupabase,
  deleteSaleSupabase,
  deleteSupplierSupabase,
  loadPublicStorefrontSupabase,
  loadUserContextSupabase,
  purgeDemoRecordsSupabase,
  receivePurchaseSupabase,
  restoreCompanyBackupSupabase,
  saveBannerSupabase,
  saveCustomerSupabase,
  saveEmpresaConfigSupabase,
  saveProductSupabase,
  savePurchaseSupabase,
  saveReviewSupabase,
  saveSaleSupabase,
  saveSupplierSupabase,
  saveTicketSupabase,
  submitPublicReviewSupabase,
  subscribeEmpresaRealtimeSupabase,
  subscribeEmpresasListSupabase,
  supabaseAuth,
  updateAiProductPriceSupabase,
  updateEmployeeSupabase,
  uploadImageToSupabaseStorage,
  warmUpRenderApi,
  wipeCompanyOperationsSupabase,
  type AuthSessionUser,
  type ChangeSaleStatusResult,
  type CouponValidationResult,
  type SaleStockDelta,
} from './supabaseDb';
export type {ChangeSaleStatusResult, CouponValidationResult, SaleStockDelta};
import {
  DEMO_EMAIL_IDS,
  DEMO_EMPLOYEE_IDS,
  DEMO_EMPRESA,
  DEMO_PRODUCT_IDS,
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

export const activeBackend = 'supabase' as const;
export {isSupabaseConfigured};

const LOCAL_KEYS = {
  empresasList: 'yabi_v2_empresas_list',
  activeEmpresaId: 'yabi_v2_active_empresa_id',
  offlineQueue: 'yabi_v2_offline_queue',
  products: 'yabi_v2_products',
  customers: 'yabi_v2_customers',
  suppliers: 'yabi_v2_suppliers',
  purchases: 'yabi_v2_purchases',
  banners: 'yabi_v2_banners',
  employees: 'yabi_v2_employees',
  sales: 'yabi_v2_sales',
  tickets: 'yabi_v2_tickets',
  reviews: 'yabi_v2_reviews',
  emails: 'yabi_v2_emails',
  wishlist: 'yabi_v2_wishlist',
  empresa: 'yabi_v2_empresa',
};

function scopedKey(
  collectionKey: keyof Omit<
    typeof LOCAL_KEYS,
    'empresasList' | 'activeEmpresaId' | 'offlineQueue'
  >,
  empresaId?: string
): string {
  const id = (empresaId || 'EMP001').trim() || 'EMP001';
  if (id === 'EMP001') {
    return LOCAL_KEYS[collectionKey];
  }
  return `yabi_v2_emp_${id}_${collectionKey}`;
}

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, data: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

function assertSupabaseConfigured() {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY para conectar en la nube.'
    );
  }
}

export const yabiAuth = {
  subscribe: (
    cb: (user: AuthSessionUser | null) => void,
    onPasswordRecovery?: () => void
  ): (() => void) => {
    if (!isSupabaseConfigured) {
      cb(null);
      return () => {};
    }
    return supabaseAuth.subscribe(cb, onPasswordRecovery);
  },
  login: async (email: string, pass: string) => {
    assertSupabaseConfigured();
    return supabaseAuth.login(email, pass);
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
  }) => {
    assertSupabaseConfigured();
    return supabaseAuth.registerOwner(payload);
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
  }) => {
    assertSupabaseConfigured();
    return supabaseAuth.registerSubscriber(payload);
  },
  resendConfirmation: async (email: string) => {
    assertSupabaseConfigured();
    await supabaseAuth.resendConfirmation(email);
  },
  logout: async () => {
    if (!isSupabaseConfigured) return;
    await supabaseAuth.logout();
  },
  resetPassword: async (email: string) => {
    assertSupabaseConfigured();
    await supabaseAuth.resetPassword(email);
  },
  updatePassword: async (newPassword: string) => {
    assertSupabaseConfigured();
    await supabaseAuth.updatePassword(newPassword);
  },
  claimOwnerAccount: async (payload: {
    nombreTienda?: string;
    nombreDueno?: string;
    nit?: string;
    direccion?: string;
    ciudad?: string;
    telefono?: string;
    iva?: number;
  }) => {
    assertSupabaseConfigured();
    await supabaseAuth.claimOwnerAccount(payload);
  },
};

export async function loadUserContext(uid: string): Promise<{
  profile: UserProfile | null;
  empresa: EmpresaConfig;
  setupWarning?: string;
  ownerSuggested?: boolean;
  unlinkedAccount?: boolean;
}> {
  if (!isSupabaseConfigured) {
    return {profile: null, empresa: localStore.getEmpresa()};
  }
  try {
    return await loadUserContextSupabase(uid);
  } catch {
    return {profile: null, empresa: localStore.getEmpresa()};
  }
}

export interface LiveSyncCallbacks {
  onEmpresa: (empresa: EmpresaConfig) => void;
  onProducts: (products: Product[]) => void;
  onCustomers: (customers: Customer[]) => void;
  onSuppliers: (suppliers: Supplier[]) => void;
  onPurchases: (purchases: Purchase[]) => void;
  onBanners: (banners: StoreBanner[]) => void;
  onSales: (sales: Sale[]) => void;
  onEmployees: (employees: UserProfile[]) => void;
  onTickets: (tickets: SupportTicket[]) => void;
  onReviews: (reviews: StoreReview[]) => void;
  onSyncStatus: (connected: boolean) => void;
}

export function subscribeEmpresasListCloud(
  isSuperAdmin: boolean,
  assignedEmpresaId: string,
  onEmpresas: (list: EmpresaConfig[]) => void
): () => void {
  if (!isSupabaseConfigured) {
    return () => {};
  }
  return subscribeEmpresasListSupabase(isSuperAdmin, assignedEmpresaId, onEmpresas);
}

export function subscribeEmpresaRealtime(
  empresaId: string,
  isSuperAdmin: boolean,
  callbacks: LiveSyncCallbacks
): () => void {
  if (!isSupabaseConfigured) {
    callbacks.onSyncStatus(false);
    return () => {};
  }
  return subscribeEmpresaRealtimeSupabase(empresaId, isSuperAdmin, callbacks);
}

export interface LocalEmpresaSnapshot {
  empresa: EmpresaConfig;
  productsCount: number;
  customersCount: number;
  salesCount: number;
  revenue: number;
}

export type OfflineQueueItem =
  | {
      id: string;
      empresaId: string;
      type: 'saveSaleCommit';
      sale: Sale;
      updatedStocks: {id: string; stock: number}[];
      customerInfo?: {tel?: string; email?: string; ciudad?: string; dir?: string};
    }
  | {id: string; empresaId: string; type: 'saveSale'; sale: Sale}
  | {
      id: string;
      empresaId: string;
      type: 'changeSaleStatus';
      sale: Sale;
      restock: boolean;
      motivo?: string;
      updatedStocks?: {id: string; stock: number}[];
      stockDeltas?: SaleStockDelta[];
    }
  | {id: string; empresaId: string; type: 'saveProduct'; product: Product}
  | {id: string; empresaId: string; type: 'deleteProduct'; productId: string}
  | {id: string; empresaId: string; type: 'saveCustomer'; customer: Customer}
  | {id: string; empresaId: string; type: 'deleteCustomer'; customerId: string}
  | {id: string; empresaId: string; type: 'saveSupplier'; supplier: Supplier}
  | {id: string; empresaId: string; type: 'deleteSupplier'; supplierId: string}
  | {id: string; empresaId: string; type: 'savePurchase'; purchase: Purchase}
  | {id: string; empresaId: string; type: 'deletePurchase'; purchaseId: string}
  | {id: string; empresaId: string; type: 'receivePurchase'; purchaseId: string; productId: string; newStock: number}
  | {id: string; empresaId: string; type: 'saveBanner'; banner: StoreBanner}
  | {id: string; empresaId: string; type: 'deleteBanner'; bannerId: string}
  | {id: string; empresaId: string; type: 'saveTicket'; ticket: SupportTicket}
  | {id: string; empresaId: string; type: 'saveReview'; review: StoreReview}
  | {id: string; empresaId: string; type: 'deleteReview'; reviewId: string}
  | {id: string; empresaId: string; type: 'deleteSale'; saleId: string}
  | {id: string; empresaId: string; type: 'saveEmpresa'; empresa: EmpresaConfig};

function isDemoOfflineOp(op: OfflineQueueItem): boolean {
  if (op.type === 'saveProduct') return isDemoProduct(op.product);
  if (op.type === 'saveBanner') return isDemoBanner(op.banner);
  if (op.type === 'saveCustomer') return isDemoCustomer(op.customer);
  if (op.type === 'saveSupplier') return isDemoSupplier(op.supplier);
  if (op.type === 'savePurchase') return isDemoPurchase(op.purchase);
  if (op.type === 'saveSaleCommit' || op.type === 'saveSale' || op.type === 'changeSaleStatus') {
    return isDemoSale(op.sale);
  }
  if (op.type === 'saveTicket') return isDemoTicket(op.ticket);
  if (op.type === 'saveReview') return isDemoReview(op.review);
  return false;
}

export async function initOfflinePersistence(): Promise<void> {
  await idbStore.migrateFromLocalStorage();
}

export async function hydrateEmpresaFromIndexedDb(
  empresaId: string
): Promise<IdbEmpresaSnapshot | null> {
  return idbStore.getEmpresaSnapshot(empresaId);
}

export async function getOfflineQueueCountAsync(): Promise<number> {
  const idbCount = await idbStore.getOfflineQueueCount();
  const lsCount = localStore.getOfflineQueue().length;
  return Math.max(idbCount, lsCount);
}

export const localStore = {
  getActiveEmpresaId: (): string => {
    try {
      return localStorage.getItem(LOCAL_KEYS.activeEmpresaId) || 'EMP001';
    } catch {
      return 'EMP001';
    }
  },
  saveActiveEmpresaId: (empresaId: string) => {
    const id = empresaId || 'EMP001';
    try {
      localStorage.setItem(LOCAL_KEYS.activeEmpresaId, id);
    } catch {
      // ignore
    }
    void idbStore.putKv('active_empresa_id', id);
  },
  getEmpresas: (): EmpresaConfig[] => {
    const legacyMain = readLocal<EmpresaConfig>(LOCAL_KEYS.empresa, DEMO_EMPRESA);
    const list = readLocal<EmpresaConfig[]>(LOCAL_KEYS.empresasList, []);
    if (list.length === 0) {
      const initial = [{...legacyMain, id: legacyMain.id || 'EMP001'}];
      writeLocal(LOCAL_KEYS.empresasList, initial);
      return initial;
    }
    return list;
  },
  saveEmpresas: (list: EmpresaConfig[]) => {
    writeLocal(LOCAL_KEYS.empresasList, list);
    void idbStore.putKv('empresas_list', list);
    const emp001 = list.find((e) => e.id === 'EMP001');
    if (emp001) {
      writeLocal(LOCAL_KEYS.empresa, emp001);
      void idbStore.putCollection('EMP001', 'empresa', emp001);
    }
  },
  upsertEmpresa: (data: EmpresaConfig): EmpresaConfig[] => {
    const list = localStore.getEmpresas();
    const exists = list.some((e) => e.id === data.id);
    const next = exists ? list.map((e) => (e.id === data.id ? data : e)) : [...list, data];
    localStore.saveEmpresas(next);
    if (data.id === 'EMP001') {
      writeLocal(LOCAL_KEYS.empresa, data);
    } else {
      writeLocal(scopedKey('empresa', data.id), data);
    }
    void idbStore.putCollection(data.id, 'empresa', data);
    return next;
  },
  getEmpresa: (empresaId?: string): EmpresaConfig => {
    const id = empresaId || localStore.getActiveEmpresaId();
    const fromList = localStore.getEmpresas().find((e) => e.id === id);
    if (fromList) return fromList;
    return readLocal<EmpresaConfig>(
      scopedKey('empresa', id),
      id === 'EMP001' ? DEMO_EMPRESA : {...DEMO_EMPRESA, id, nombre: `Empresa ${id}`, iva: 0}
    );
  },
  saveEmpresa: (data: EmpresaConfig) => {
    localStore.upsertEmpresa(data);
  },
  getProducts: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<Product[]>(scopedKey('products', id), []);
  },
  saveProducts: (data: Product[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('products', id), data);
    void idbStore.putCollection(id, 'products', data);
  },
  getCustomers: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<Customer[]>(scopedKey('customers', id), []);
  },
  saveCustomers: (data: Customer[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('customers', id), data);
    void idbStore.putCollection(id, 'customers', data);
  },
  getSuppliers: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<Supplier[]>(scopedKey('suppliers', id), []);
  },
  saveSuppliers: (data: Supplier[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('suppliers', id), data);
    void idbStore.putCollection(id, 'suppliers', data);
  },
  getPurchases: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<Purchase[]>(scopedKey('purchases', id), []);
  },
  savePurchases: (data: Purchase[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('purchases', id), data);
    void idbStore.putCollection(id, 'purchases', data);
  },
  getBanners: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<StoreBanner[]>(scopedKey('banners', id), []);
  },
  saveBanners: (data: StoreBanner[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('banners', id), data);
    void idbStore.putCollection(id, 'banners', data);
  },
  getEmployees: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<UserProfile[]>(scopedKey('employees', id), []);
  },
  saveEmployees: (data: UserProfile[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('employees', id), data);
    void idbStore.putCollection(id, 'employees', data);
  },
  getSales: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<Sale[]>(scopedKey('sales', id), []);
  },
  saveSales: (data: Sale[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('sales', id), data);
    void idbStore.putCollection(id, 'sales', data);
  },
  getTickets: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<SupportTicket[]>(scopedKey('tickets', id), []);
  },
  saveTickets: (data: SupportTicket[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('tickets', id), data);
    void idbStore.putCollection(id, 'tickets', data);
  },
  getReviews: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<StoreReview[]>(scopedKey('reviews', id), []);
  },
  saveReviews: (data: StoreReview[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('reviews', id), data);
    void idbStore.putCollection(id, 'reviews', data);
  },
  getEmails: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<EmailLog[]>(scopedKey('emails', id), []);
  },
  saveEmails: (data: EmailLog[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('emails', id), data);
    void idbStore.putCollection(id, 'emails', data);
  },
  getWishlist: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    return readLocal<string[]>(scopedKey('wishlist', id), []);
  },
  saveWishlist: (data: string[], empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    writeLocal(scopedKey('wishlist', id), data);
    void idbStore.putCollection(id, 'wishlist', data);
  },
  getOfflineQueue: (): OfflineQueueItem[] =>
    readLocal<OfflineQueueItem[]>(LOCAL_KEYS.offlineQueue, []),
  saveOfflineQueue: (items: OfflineQueueItem[]) =>
    writeLocal(LOCAL_KEYS.offlineQueue, items),
  enqueueOfflineOp: (item: OfflineQueueItem): OfflineQueueItem[] => {
    const current = localStore.getOfflineQueue();
    const next = [...current.filter((x) => x.id !== item.id), item];
    localStore.saveOfflineQueue(next);
    void idbStore.enqueueOfflineOp(item);
    return next;
  },
  seedEmpresaCollections: (
    targetEmpresa: EmpresaConfig,
    template?: {
      products: Product[];
      customers: Customer[];
      banners: StoreBanner[];
    }
  ) => {
    localStore.upsertEmpresa(targetEmpresa);
    const id = targetEmpresa.id;
    if (template) {
      localStore.saveProducts(
        template.products.map((p, idx) => ({
          ...p,
          id: `${id}-P${String(idx + 1).padStart(3, '0')}`,
        })),
        id
      );
      localStore.saveCustomers(
        template.customers.map((c, idx) => ({
          ...c,
          id: `${id}-C${String(idx + 1).padStart(3, '0')}`,
        })),
        id
      );
      localStore.saveBanners(
        template.banners.map((b, idx) => ({
          ...b,
          id: `${id}-B${String(idx + 1).padStart(3, '0')}`,
        })),
        id
      );
    } else {
      localStore.saveProducts([], id);
      localStore.saveCustomers([], id);
      localStore.saveBanners([], id);
    }
    localStore.saveSuppliers([], id);
    localStore.savePurchases([], id);
    localStore.saveEmployees([], id);
    localStore.saveSales([], id);
    localStore.saveTickets([], id);
    localStore.saveReviews([], id);
    localStore.saveEmails([], id);
    localStore.saveWishlist([], id);
  },
  getEmpresaSnapshot: (emp: EmpresaConfig): LocalEmpresaSnapshot => {
    const prods = localStore.getProducts(emp.id);
    const custs = localStore.getCustomers(emp.id);
    const empSales = localStore
      .getSales(emp.id)
      .filter((s) => s.estado !== 'Cancelada' && s.estado !== 'Devuelta');
    return {
      empresa: emp,
      productsCount: prods.length,
      customersCount: custs.length,
      salesCount: empSales.length,
      revenue: empSales.reduce((acc, s) => acc + (Number(s.total) || 0), 0),
    };
  },
  resetDemo: () => {
    localStore.saveActiveEmpresaId('EMP001');
    localStore.saveEmpresas([DEMO_EMPRESA]);
    localStore.saveOfflineQueue([]);
    void idbStore.clearOfflineQueue();
    writeLocal(LOCAL_KEYS.empresa, DEMO_EMPRESA);
    writeLocal(LOCAL_KEYS.products, []);
    writeLocal(LOCAL_KEYS.customers, []);
    writeLocal(LOCAL_KEYS.suppliers, []);
    writeLocal(LOCAL_KEYS.purchases, []);
    writeLocal(LOCAL_KEYS.banners, []);
    writeLocal(LOCAL_KEYS.employees, []);
    writeLocal(LOCAL_KEYS.sales, []);
    writeLocal(LOCAL_KEYS.tickets, []);
    writeLocal(LOCAL_KEYS.reviews, []);
    writeLocal(LOCAL_KEYS.emails, []);
  },
  clearSensitiveLocalData: async (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    const [idbCount, lsCount] = [
      await idbStore.getOfflineQueueCount(),
      localStore.getOfflineQueue().length,
    ];
    if (idbCount > 0 || lsCount > 0) return;
    const keys: (keyof Omit<typeof LOCAL_KEYS, 'empresasList' | 'activeEmpresaId' | 'offlineQueue'>)[] = [
      'customers',
      'suppliers',
      'purchases',
      'employees',
      'sales',
      'tickets',
      'emails',
    ];
    try {
      for (const k of keys) {
        localStorage.removeItem(scopedKey(k, id));
      }
    } catch {
      // ignore
    }
    await idbStore.clearSensitiveCollections(id);
  },
  purgeDemoLocalData: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    const cleanProducts = localStore.getProducts(id).filter((p) => !isDemoProduct(p));
    const cleanBanners = localStore.getBanners(id).filter((b) => !isDemoBanner(b));
    const cleanCustomers = localStore.getCustomers(id).filter((c) => !isDemoCustomer(c));
    const cleanSuppliers = localStore.getSuppliers(id).filter((s) => !isDemoSupplier(s));
    const cleanPurchases = localStore.getPurchases(id).filter((p) => !isDemoPurchase(p));
    const cleanEmployees = localStore
      .getEmployees(id)
      .filter((e) => !DEMO_EMPLOYEE_IDS.includes(e.uid));
    const cleanSales = localStore.getSales(id).filter((s) => !isDemoSale(s));
    const cleanTickets = localStore.getTickets(id).filter((t) => !isDemoTicket(t));
    const cleanReviews = localStore.getReviews(id).filter((r) => !isDemoReview(r));
    const cleanEmails = localStore.getEmails(id).filter((m) => !DEMO_EMAIL_IDS.includes(m.id));
    const cleanWishlist = localStore
      .getWishlist(id)
      .filter((pid) => !DEMO_PRODUCT_IDS.includes(pid));

    localStore.saveProducts(cleanProducts, id);
    localStore.saveBanners(cleanBanners, id);
    localStore.saveCustomers(cleanCustomers, id);
    localStore.saveSuppliers(cleanSuppliers, id);
    localStore.savePurchases(cleanPurchases, id);
    localStore.saveEmployees(cleanEmployees, id);
    localStore.saveSales(cleanSales, id);
    localStore.saveTickets(cleanTickets, id);
    localStore.saveReviews(cleanReviews, id);
    localStore.saveEmails(cleanEmails, id);
    localStore.saveWishlist(cleanWishlist, id);

    // Discard any pending offline operations that would re-upload demo records
    const currentQueue = localStore.getOfflineQueue();
    const cleanQueue = currentQueue.filter((op) => {
      if (op.empresaId === id && isDemoOfflineOp(op)) {
        void idbStore.removeOfflineOp(op.id);
        return false;
      }
      return true;
    });
    if (cleanQueue.length !== currentQueue.length) {
      localStore.saveOfflineQueue(cleanQueue);
    }

    const curEmp = localStore.getEmpresa(id);
    const {empresa: cleanedEmp, changed} = stripDemoFromEmpresaConfig(curEmp);
    if (changed) {
      localStore.saveEmpresa(cleanedEmp);
    }

    return {
      empresa: cleanedEmp,
      products: cleanProducts,
      banners: cleanBanners,
      customers: cleanCustomers,
      suppliers: cleanSuppliers,
      purchases: cleanPurchases,
      employees: cleanEmployees,
      sales: cleanSales,
      tickets: cleanTickets,
      reviews: cleanReviews,
      emails: cleanEmails,
      wishlist: cleanWishlist,
    };
  },
  wipeCompanyLocalData: (empresaId?: string) => {
    const id = empresaId || localStore.getActiveEmpresaId();
    localStore.saveProducts([], id);
    localStore.saveBanners([], id);
    localStore.saveCustomers([], id);
    localStore.saveSuppliers([], id);
    localStore.savePurchases([], id);
    localStore.saveSales([], id);
    localStore.saveTickets([], id);
    localStore.saveReviews([], id);
    localStore.saveEmails([], id);
    localStore.saveWishlist([], id);
  },
  clearSalesAndReportsData: (empresaId?: string): EmpresaConfig => {
    const id = empresaId || localStore.getActiveEmpresaId();
    localStore.saveSales([], id);

    const currentQueue = localStore.getOfflineQueue();
    const cleanQueue = currentQueue.filter((op) => {
      const isSaleOp =
        op.type === 'saveSaleCommit' ||
        op.type === 'saveSale' ||
        op.type === 'deleteSale' ||
        op.type === 'changeSaleStatus';
      if (op.empresaId === id && isSaleOp) {
        void idbStore.removeOfflineOp(op.id);
        return false;
      }
      return true;
    });
    if (cleanQueue.length !== currentQueue.length) {
      localStore.saveOfflineQueue(cleanQueue);
    }

    const curEmp = localStore.getEmpresa(id);
    if (curEmp.shippingConfig?.gastosOperativos && curEmp.shippingConfig.gastosOperativos.length > 0) {
      const updatedEmp: EmpresaConfig = {
        ...curEmp,
        shippingConfig: {
          ...curEmp.shippingConfig,
          gastosOperativos: [],
        },
      };
      localStore.saveEmpresa(updatedEmp);
      return updatedEmp;
    }
    return curEmp;
  },
};

export interface FlushOfflineQueueResult {
  syncedCount: number;
  syncedSaleIds: string[];
  remainingSaleIds: string[];
}

export async function flushOfflineQueueCloud(): Promise<FlushOfflineQueueResult> {
  if (!isSupabaseConfigured) {
    return {syncedCount: 0, syncedSaleIds: [], remainingSaleIds: []};
  }

  const [idbQueue, lsQueue] = await Promise.all([
    idbStore.getOfflineQueue<OfflineQueueItem>(),
    Promise.resolve(localStore.getOfflineQueue()),
  ]);

  const mergedMap = new Map<string, OfflineQueueItem>();
  for (const op of idbQueue) mergedMap.set(op.id, op);
  for (const op of lsQueue) {
    if (!mergedMap.has(op.id)) mergedMap.set(op.id, op);
  }

  const queue = Array.from(mergedMap.values());
  if (queue.length === 0) {
    return {syncedCount: 0, syncedSaleIds: [], remainingSaleIds: []};
  }

  let syncedCount = 0;
  const syncedSaleIds: string[] = [];
  const remainingSaleIds: string[] = [];
  const remaining: OfflineQueueItem[] = [];

  for (const op of queue) {
    if (isDemoOfflineOp(op)) {
      await idbStore.removeOfflineOp(op.id);
      continue;
    }
    try {
      if (op.type === 'saveSaleCommit') {
        await commitSaleSupabase(
          op.empresaId,
          {...op.sale, pendingSync: false},
          op.updatedStocks,
          op.customerInfo
        );
        syncedSaleIds.push(op.sale.id);
      } else if (op.type === 'saveSale') {
        await saveSaleSupabase(op.empresaId, {...op.sale, pendingSync: false});
        syncedSaleIds.push(op.sale.id);
      } else if (op.type === 'deleteSale') {
        await deleteSaleSupabase(op.empresaId, op.saleId);
      } else if (op.type === 'changeSaleStatus') {
        await changeSaleStatusSupabase(
          op.empresaId,
          {...op.sale, pendingSync: false},
          op.restock,
          op.motivo,
          op.updatedStocks,
          op.stockDeltas
        );
        syncedSaleIds.push(op.sale.id);
      } else if (op.type === 'saveProduct') {
        await saveProductSupabase(op.empresaId, op.product);
      } else if (op.type === 'deleteProduct') {
        await deleteProductSupabase(op.empresaId, op.productId);
      } else if (op.type === 'saveCustomer') {
        await saveCustomerSupabase(op.empresaId, op.customer);
      } else if (op.type === 'deleteCustomer') {
        await deleteCustomerSupabase(op.empresaId, op.customerId);
      } else if (op.type === 'saveSupplier') {
        await saveSupplierSupabase(op.empresaId, op.supplier);
      } else if (op.type === 'deleteSupplier') {
        await deleteSupplierSupabase(op.empresaId, op.supplierId);
      } else if (op.type === 'savePurchase') {
        await savePurchaseSupabase(op.empresaId, op.purchase);
      } else if (op.type === 'deletePurchase') {
        await deletePurchaseSupabase(op.empresaId, op.purchaseId);
      } else if (op.type === 'receivePurchase') {
        await receivePurchaseSupabase(op.empresaId, op.purchaseId, op.productId, op.newStock);
      } else if (op.type === 'saveBanner') {
        await saveBannerSupabase(op.empresaId, op.banner);
      } else if (op.type === 'deleteBanner') {
        await deleteBannerSupabase(op.empresaId, op.bannerId);
      } else if (op.type === 'saveTicket') {
        await saveTicketSupabase(op.ticket);
      } else if (op.type === 'saveReview') {
        await saveReviewSupabase(op.review);
      } else if (op.type === 'deleteReview') {
        await deleteReviewSupabase(op.empresaId, op.reviewId);
      } else if (op.type === 'saveEmpresa') {
        await saveEmpresaConfigSupabase(op.empresa);
      }
      await idbStore.removeOfflineOp(op.id);
      syncedCount++;
    } catch {
      if (op.type === 'saveSaleCommit' || op.type === 'saveSale' || op.type === 'changeSaleStatus') {
        remainingSaleIds.push(op.sale.id);
      }
      remaining.push(op);
    }
  }

  localStore.saveOfflineQueue(remaining);
  return {syncedCount, syncedSaleIds, remainingSaleIds};
}

export async function saveSaleCloud(empresaId: string, sale: Sale): Promise<void> {
  assertSupabaseConfigured();
  return saveSaleSupabase(empresaId, sale);
}

export async function changeSaleStatusCloud(
  empresaId: string,
  sale: Sale,
  restock: boolean,
  motivo?: string,
  updatedStocks?: {id: string; stock: number}[],
  stockDeltas?: SaleStockDelta[],
  actionId?: string
): Promise<ChangeSaleStatusResult> {
  assertSupabaseConfigured();
  return changeSaleStatusSupabase(
    empresaId,
    sale,
    restock,
    motivo,
    updatedStocks,
    stockDeltas,
    actionId
  );
}

export async function saveTicketCloud(ticket: SupportTicket): Promise<void> {
  assertSupabaseConfigured();
  return saveTicketSupabase(ticket);
}

export async function submitPublicReviewCloud(review: StoreReview): Promise<void> {
  assertSupabaseConfigured();
  return submitPublicReviewSupabase(review);
}

export async function saveReviewCloud(review: StoreReview): Promise<void> {
  assertSupabaseConfigured();
  return saveReviewSupabase(review);
}

export async function deleteReviewCloud(empresaId: string, reviewId: string): Promise<void> {
  assertSupabaseConfigured();
  return deleteReviewSupabase(empresaId, reviewId);
}

export async function saveEmpresaConfigCloud(empresa: EmpresaConfig): Promise<void> {
  assertSupabaseConfigured();
  return saveEmpresaConfigSupabase(empresa);
}

export async function cloneEmpresaStarterCloud(
  targetEmpresaId: string,
  template: {
    products: Product[];
    customers: Customer[];
    banners: StoreBanner[];
  }
): Promise<void> {
  assertSupabaseConfigured();
  const tasks: Promise<void>[] = [];
  template.products.forEach((p, idx) => {
    tasks.push(
      saveProductCloud(targetEmpresaId, {
        ...p,
        id: `${targetEmpresaId}-P${String(idx + 1).padStart(3, '0')}`,
      })
    );
  });
  template.customers.forEach((c, idx) => {
    tasks.push(
      saveCustomerCloud(targetEmpresaId, {
        ...c,
        id: `${targetEmpresaId}-C${String(idx + 1).padStart(3, '0')}`,
      })
    );
  });
  template.banners.forEach((b, idx) => {
    tasks.push(
      saveBannerCloud(targetEmpresaId, {
        ...b,
        id: `${targetEmpresaId}-B${String(idx + 1).padStart(3, '0')}`,
      })
    );
  });
  await Promise.all(tasks);
}

export async function saveProductCloud(empresaId: string, product: Product): Promise<void> {
  assertSupabaseConfigured();
  return saveProductSupabase(empresaId, product);
}

export async function deleteProductCloud(empresaId: string, productId: string): Promise<void> {
  assertSupabaseConfigured();
  return deleteProductSupabase(empresaId, productId);
}

export async function deleteSaleCloud(empresaId: string, saleId: string): Promise<void> {
  assertSupabaseConfigured();
  return deleteSaleSupabase(empresaId, saleId);
}

export async function deleteAllSalesCloud(empresaId: string): Promise<void> {
  assertSupabaseConfigured();
  return deleteAllSalesSupabase(empresaId);
}

export async function saveCustomerCloud(empresaId: string, customer: Customer): Promise<void> {
  assertSupabaseConfigured();
  return saveCustomerSupabase(empresaId, customer);
}

export async function deleteCustomerCloud(empresaId: string, customerId: string): Promise<void> {
  assertSupabaseConfigured();
  return deleteCustomerSupabase(empresaId, customerId);
}

export async function saveSupplierCloud(empresaId: string, supplier: Supplier): Promise<void> {
  assertSupabaseConfigured();
  return saveSupplierSupabase(empresaId, supplier);
}

export async function deleteSupplierCloud(empresaId: string, supplierId: string): Promise<void> {
  assertSupabaseConfigured();
  return deleteSupplierSupabase(empresaId, supplierId);
}

export async function savePurchaseCloud(empresaId: string, purchase: Purchase): Promise<void> {
  assertSupabaseConfigured();
  return savePurchaseSupabase(empresaId, purchase);
}

export async function deletePurchaseCloud(empresaId: string, purchaseId: string): Promise<void> {
  assertSupabaseConfigured();
  return deletePurchaseSupabase(empresaId, purchaseId);
}

export async function receivePurchaseCloud(
  empresaId: string,
  purchaseId: string,
  productId: string,
  newStock: number
): Promise<void> {
  assertSupabaseConfigured();
  return receivePurchaseSupabase(empresaId, purchaseId, productId, newStock);
}

export async function createAiPurchaseDraftCloud(params: {
  actionId: string;
  empresaId: string;
  purchase: Purchase;
}): Promise<{purchase: Purchase; alreadyExists: boolean}> {
  assertSupabaseConfigured();
  return createAiPurchaseDraftSupabase(params);
}

export async function updateAiProductPriceCloud(params: {
  actionId: string;
  empresaId: string;
  productId: string;
  newPrice: number;
}): Promise<{product: Product | null; alreadyExecuted: boolean; summary?: string}> {
  assertSupabaseConfigured();
  return updateAiProductPriceSupabase(params);
}

export async function adjustAiProductStockCloud(params: {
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
  assertSupabaseConfigured();
  return adjustAiProductStockSupabase(params);
}

export async function saveBannerCloud(empresaId: string, banner: StoreBanner): Promise<void> {
  assertSupabaseConfigured();
  return saveBannerSupabase(empresaId, banner);
}

export async function deleteBannerCloud(empresaId: string, bannerId: string): Promise<void> {
  assertSupabaseConfigured();
  return deleteBannerSupabase(empresaId, bannerId);
}

export async function commitSaleCloud(
  empresaId: string,
  sale: Sale,
  updatedStocks: {id: string; stock: number}[],
  customerInfo?: {tel?: string; email?: string; ciudad?: string; dir?: string}
): Promise<void> {
  assertSupabaseConfigured();
  return commitSaleSupabase(empresaId, sale, updatedStocks, customerInfo);
}

export function warmUpBackendCloud(): void {
  if (isSupabaseConfigured) {
    warmUpRenderApi();
  }
}

export async function createEmployeeCloud(payload: {
  email: string;
  pass: string;
  nombre: string;
  rol: 'admin' | 'vendedor' | 'bodega';
  empresaId: string;
}): Promise<string> {
  assertSupabaseConfigured();
  return createEmployeeSupabase(payload);
}

export async function updateEmployeeCloud(payload: {
  uid: string;
  nombre: string;
  email: string;
  rol: UserProfile['rol'];
  pass?: string;
}): Promise<void> {
  assertSupabaseConfigured();
  return updateEmployeeSupabase(payload);
}

export async function deleteEmployeeCloud(uid: string): Promise<void> {
  assertSupabaseConfigured();
  return deleteEmployeeSupabase(uid);
}

export function uploadImageToStorage(
  empresaId: string,
  folder: 'productos' | 'banners' | 'logos',
  file: File,
  onProgress?: (pct: number) => void
): Promise<string> {
  assertSupabaseConfigured();
  return uploadImageToSupabaseStorage(empresaId, folder, file, onProgress);
}

export async function loadPublicStorefrontCloud(empresaId: string) {
  assertSupabaseConfigured();
  return loadPublicStorefrontSupabase(empresaId);
}

export async function purgeDemoDataCloud(empresaId: string): Promise<number> {
  assertSupabaseConfigured();
  return purgeDemoRecordsSupabase(empresaId);
}

export async function wipeCompanyOperationsCloud(empresaId: string): Promise<void> {
  assertSupabaseConfigured();
  return wipeCompanyOperationsSupabase(empresaId);
}

export async function restoreCompanyBackupCloud(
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
  assertSupabaseConfigured();
  return restoreCompanyBackupSupabase(empresaId, payload);
}

export async function checkFirstPurchaseCouponCloud(params: {
  empresaId: string;
  codigo: string;
  tel?: string;
  email?: string;
}): Promise<CouponValidationResult> {
  if (!isSupabaseConfigured) {
    const cleanTel = (params.tel || '').replace(/\D/g, '');
    const cleanEmail = (params.email || '').trim().toLowerCase();
    const sales = localStore.getSales(params.empresaId);
    const customers = localStore.getCustomers(params.empresaId);
    const prior = sales.some((s) => {
      if (s.estado === 'Cancelada' || s.estado === 'Devuelta') return false;
      const cust = customers.find((c) => c.id === s.clienteId);
      const custTel = (cust?.tel || '').replace(/\D/g, '');
      const custEmail = (cust?.email || '').trim().toLowerCase();
      if (cleanTel.length >= 7 && custTel) {
        if (cleanTel.length >= 10 && custTel.slice(-10) === cleanTel.slice(-10)) return true;
        if (cleanTel.length < 10 && custTel === cleanTel) return true;
      }
      if (cleanEmail && custEmail === cleanEmail) return true;
      return false;
    });
    if (prior) {
      return {eligible: false, reason: 'Este cupón aplica únicamente para tu primera compra web.'};
    }
    return {eligible: true, codigo: params.codigo.trim().toUpperCase()};
  }
  return checkFirstPurchaseCouponSupabase(params);
}
