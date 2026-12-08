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

export interface YabiBackupBundle {
  exportedAt?: string;
  sourceProject?: string;
  sourceEmpresaId?: string;
  sourceEmpresaNombre?: string;
  empresa?: Partial<EmpresaConfig>;
  collections: {
    productos: Product[];
    clientes: Customer[];
    proveedores: Supplier[];
    compras: Purchase[];
    ventas: Sale[];
    banners: StoreBanner[];
    soporte: SupportTicket[];
    resenas: StoreReview[];
  };
}

function asValidList<T extends {id?: unknown}>(raw: unknown): T[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item): item is T =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as {id?: unknown}).id === 'string' &&
      String((item as {id: string}).id).trim().length > 0
  );
}

export function parseYabiBackupJson(rawText: string): YabiBackupBundle {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('El archivo seleccionado no es un JSON válido.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Estructura de respaldo inválida.');
  }

  const root = parsed as Record<string, unknown>;
  const cols =
    root.collections && typeof root.collections === 'object'
      ? (root.collections as Record<string, unknown>)
      : root;

  const productos = asValidList<Product>(cols.productos);
  const clientes = asValidList<Customer>(cols.clientes);
  const proveedores = asValidList<Supplier>(cols.proveedores);
  const compras = asValidList<Purchase>(cols.compras);
  const ventas = asValidList<Sale>(cols.ventas);
  const banners = asValidList<StoreBanner>(cols.banners);
  const soporte = asValidList<SupportTicket>(cols.soporte);
  const resenas = asValidList<StoreReview>(cols.resenas);

  const totalItems =
    productos.length +
    clientes.length +
    proveedores.length +
    compras.length +
    ventas.length +
    banners.length +
    soporte.length +
    resenas.length;

  const empRaw =
    root.empresa && typeof root.empresa === 'object'
      ? (root.empresa as Partial<EmpresaConfig>)
      : undefined;

  if (totalItems === 0 && !empRaw) {
    throw new Error('El respaldo JSON no contiene registros reconocibles de YA’BI Store.');
  }

  return {
    exportedAt: typeof root.exportedAt === 'string' ? root.exportedAt : undefined,
    sourceProject: typeof root.sourceProject === 'string' ? root.sourceProject : undefined,
    sourceEmpresaId: typeof empRaw?.id === 'string' ? empRaw.id : undefined,
    sourceEmpresaNombre: typeof empRaw?.nombre === 'string' ? empRaw.nombre : undefined,
    empresa: empRaw,
    collections: {
      productos,
      clientes,
      proveedores,
      compras,
      ventas,
      banners,
      soporte,
      resenas,
    },
  };
}

export function mergeRecordsById<T extends {id: string}>(current: T[], incoming: T[]): T[] {
  if (incoming.length === 0) return current;
  const map = new Map<string, T>();
  for (const item of current) {
    map.set(item.id, item);
  }
  for (const item of incoming) {
    map.set(item.id, item);
  }
  return Array.from(map.values());
}
