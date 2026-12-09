import type {EmpresaConfig, EmpresaShippingConfig} from '../types/yabi';

export interface ColombiaCity {
  ciudad: string;
  departamento: string;
  lat: number;
  lng: number;
  especial?: boolean;
}

export interface ShippingQuote {
  costoEnvio: number;
  distanciaKm: number;
  zona: 'recoger' | 'local' | 'cercana' | 'media' | 'lejana' | 'especial' | 'personalizada';
  etiqueta: string;
  esGratisPorMonto: boolean;
  envioGratisDisponibleEnZona: boolean;
  alCobro: boolean;
  ciudadNormalizada: string;
  departamentoNormalizado: string;
}

export const DEFAULT_SHIPPING_CONFIG: EmpresaShippingConfig = {
  activo: true,
  modo: 'hibrido',
  ciudadBase: 'Cali',
  domicilioLocal: 12000,
  tarifaCercana: 15000,
  tarifaMedia: 19000,
  tarifaLejana: 25000,
  tarifaEspecial: 35000,
  especialAlCobro: false,
  envioGratisDesde: 0,
  envioGratisSoloCiudadBase: true,
  cuponActivo: false,
  cuponCodigo: 'BIENVENIDO10',
  cuponPorcentaje: 10,
  cuponMinimo: 60000,
  cuponSoloPrimeraCompra: true,
  acumularCuponYEnvioGratis: false,
  departamentoTarifas: {},
  gastosOperativos: [],
};

export const COLOMBIA_CITIES: ColombiaCity[] = [
  // Valle del Cauca
  {ciudad: 'Cali', departamento: 'Valle del Cauca', lat: 3.4516, lng: -76.532},
  {ciudad: 'Palmira', departamento: 'Valle del Cauca', lat: 3.5394, lng: -76.3036},
  {ciudad: 'Jamundí', departamento: 'Valle del Cauca', lat: 3.2607, lng: -76.5347},
  {ciudad: 'Yumbo', departamento: 'Valle del Cauca', lat: 3.5823, lng: -76.4915},
  {ciudad: 'Candelaria', departamento: 'Valle del Cauca', lat: 3.4067, lng: -76.3481},
  {ciudad: 'Buga', departamento: 'Valle del Cauca', lat: 3.9009, lng: -76.2978},
  {ciudad: 'Tuluá', departamento: 'Valle del Cauca', lat: 4.0847, lng: -76.1954},
  {ciudad: 'Cartago', departamento: 'Valle del Cauca', lat: 4.7464, lng: -75.9117},
  {ciudad: 'Buenaventura', departamento: 'Valle del Cauca', lat: 3.8801, lng: -77.0312},
  {ciudad: 'Zarzal', departamento: 'Valle del Cauca', lat: 4.3947, lng: -76.0706},
  {ciudad: 'Sevilla', departamento: 'Valle del Cauca', lat: 4.2647, lng: -75.9369},
  {ciudad: 'Caicedonia', departamento: 'Valle del Cauca', lat: 4.3324, lng: -75.8266},
  {ciudad: 'Roldanillo', departamento: 'Valle del Cauca', lat: 4.4125, lng: -76.1544},
  {ciudad: 'Dagua', departamento: 'Valle del Cauca', lat: 3.657, lng: -76.6889},
  {ciudad: 'Pradera', departamento: 'Valle del Cauca', lat: 3.4212, lng: -76.2442},
  {ciudad: 'Florida', departamento: 'Valle del Cauca', lat: 3.3275, lng: -76.2348},

  // Cauca
  {ciudad: 'Popayán', departamento: 'Cauca', lat: 2.4448, lng: -76.6147},
  {ciudad: 'Santander de Quilichao', departamento: 'Cauca', lat: 3.0095, lng: -76.4849},
  {ciudad: 'Puerto Tejada', departamento: 'Cauca', lat: 3.2356, lng: -76.4167},
  {ciudad: 'Miranda', departamento: 'Cauca', lat: 3.2494, lng: -76.2281},
  {ciudad: 'Patía (El Bordo)', departamento: 'Cauca', lat: 2.1114, lng: -76.9858},

  // Nariño
  {ciudad: 'Pasto', departamento: 'Nariño', lat: 1.2136, lng: -77.2811},
  {ciudad: 'Ipiales', departamento: 'Nariño', lat: 0.8247, lng: -77.6419},
  {ciudad: 'Tumaco', departamento: 'Nariño', lat: 1.7986, lng: -78.8156},

  // Eje Cafetero (Risaralda, Quindío, Caldas)
  {ciudad: 'Armenia', departamento: 'Quindío', lat: 4.5339, lng: -75.6811},
  {ciudad: 'Calarcá', departamento: 'Quindío', lat: 4.5293, lng: -75.6408},
  {ciudad: 'Montenegro', departamento: 'Quindío', lat: 4.5664, lng: -75.7511},
  {ciudad: 'Pereira', departamento: 'Risaralda', lat: 4.8133, lng: -75.6961},
  {ciudad: 'Dosquebradas', departamento: 'Risaralda', lat: 4.8364, lng: -75.6722},
  {ciudad: 'Santa Rosa de Cabal', departamento: 'Risaralda', lat: 4.8686, lng: -75.6214},
  {ciudad: 'Manizales', departamento: 'Caldas', lat: 5.0703, lng: -75.5138},
  {ciudad: 'Chinchiná', departamento: 'Caldas', lat: 4.9831, lng: -75.6036},
  {ciudad: 'La Dorada', departamento: 'Caldas', lat: 5.4519, lng: -74.6644},

  // Bogotá D.C. & Cundinamarca
  {ciudad: 'Bogotá D.C.', departamento: 'Bogotá D.C.', lat: 4.711, lng: -74.0721},
  {ciudad: 'Soacha', departamento: 'Cundinamarca', lat: 4.5794, lng: -74.2168},
  {ciudad: 'Chía', departamento: 'Cundinamarca', lat: 4.8588, lng: -74.0587},
  {ciudad: 'Zipaquirá', departamento: 'Cundinamarca', lat: 5.0221, lng: -74.0048},
  {ciudad: 'Facatativá', departamento: 'Cundinamarca', lat: 4.8137, lng: -74.3545},
  {ciudad: 'Fusagasugá', departamento: 'Cundinamarca', lat: 4.3365, lng: -74.3638},
  {ciudad: 'Girardot', departamento: 'Cundinamarca', lat: 4.3008, lng: -74.8075},
  {ciudad: 'Mosquera', departamento: 'Cundinamarca', lat: 4.7059, lng: -74.2302},
  {ciudad: 'Madrid', departamento: 'Cundinamarca', lat: 4.7325, lng: -74.2642},
  {ciudad: 'Funza', departamento: 'Cundinamarca', lat: 4.7164, lng: -74.212},

  // Antioquia
  {ciudad: 'Medellín', departamento: 'Antioquia', lat: 6.2442, lng: -75.5812},
  {ciudad: 'Envigado', departamento: 'Antioquia', lat: 6.1719, lng: -75.5866},
  {ciudad: 'Itagüí', departamento: 'Antioquia', lat: 6.1846, lng: -75.5991},
  {ciudad: 'Bello', departamento: 'Antioquia', lat: 6.3373, lng: -75.5579},
  {ciudad: 'Sabaneta', departamento: 'Antioquia', lat: 6.1515, lng: -75.6166},
  {ciudad: 'Rionegro', departamento: 'Antioquia', lat: 6.1552, lng: -75.3737},
  {ciudad: 'Apartadó', departamento: 'Antioquia', lat: 7.883, lng: -76.6259},
  {ciudad: 'Turbo', departamento: 'Antioquia', lat: 8.0926, lng: -76.7282},

  // Tolima & Huila
  {ciudad: 'Ibagué', departamento: 'Tolima', lat: 4.4389, lng: -75.2322},
  {ciudad: 'Espinal', departamento: 'Tolima', lat: 4.1492, lng: -74.8843},
  {ciudad: 'Melgar', departamento: 'Tolima', lat: 4.2048, lng: -74.6408},
  {ciudad: 'Neiva', departamento: 'Huila', lat: 2.9273, lng: -75.2819},
  {ciudad: 'Pitalito', departamento: 'Huila', lat: 1.8537, lng: -76.0507},
  {ciudad: 'Garzón', departamento: 'Huila', lat: 2.1959, lng: -75.6278},

  // Santander & Norte de Santander
  {ciudad: 'Bucaramanga', departamento: 'Santander', lat: 7.1193, lng: -73.1227},
  {ciudad: 'Floridablanca', departamento: 'Santander', lat: 7.0622, lng: -73.0864},
  {ciudad: 'Girón', departamento: 'Santander', lat: 7.0683, lng: -73.1698},
  {ciudad: 'Piedecuesta', departamento: 'Santander', lat: 6.9879, lng: -73.05},
  {ciudad: 'Barrancabermeja', departamento: 'Santander', lat: 7.0653, lng: -73.8547},
  {ciudad: 'San Gil', departamento: 'Santander', lat: 6.5547, lng: -73.1336},
  {ciudad: 'Cúcuta', departamento: 'Norte de Santander', lat: 7.8939, lng: -72.5078},
  {ciudad: 'Ocaña', departamento: 'Norte de Santander', lat: 8.2377, lng: -73.356},
  {ciudad: 'Pamplona', departamento: 'Norte de Santander', lat: 7.3756, lng: -72.6479},

  // Boyacá
  {ciudad: 'Tunja', departamento: 'Boyacá', lat: 5.5353, lng: -73.3678},
  {ciudad: 'Duitama', departamento: 'Boyacá', lat: 5.8245, lng: -73.0341},
  {ciudad: 'Sogamoso', departamento: 'Boyacá', lat: 5.7143, lng: -72.9339},

  // Costa Caribe
  {ciudad: 'Barranquilla', departamento: 'Atlántico', lat: 10.9685, lng: -74.7813},
  {ciudad: 'Soledad', departamento: 'Atlántico', lat: 10.9184, lng: -74.7646},
  {ciudad: 'Cartagena', departamento: 'Bolívar', lat: 10.391, lng: -75.4794},
  {ciudad: 'Magangué', departamento: 'Bolívar', lat: 9.242, lng: -74.7547},
  {ciudad: 'Santa Marta', departamento: 'Magdalena', lat: 11.2408, lng: -74.199},
  {ciudad: 'Ciénaga', departamento: 'Magdalena', lat: 11.007, lng: -74.2477},
  {ciudad: 'Montería', departamento: 'Córdoba', lat: 8.748, lng: -75.8814},
  {ciudad: 'Lorica', departamento: 'Córdoba', lat: 9.2365, lng: -75.8135},
  {ciudad: 'Sincelejo', departamento: 'Sucre', lat: 9.3047, lng: -75.3978},
  {ciudad: 'Valledupar', departamento: 'Cesar', lat: 10.4631, lng: -73.2532},
  {ciudad: 'Aguachica', departamento: 'Cesar', lat: 8.3084, lng: -73.6117},
  {ciudad: 'Riohacha', departamento: 'La Guajira', lat: 11.5444, lng: -72.9072},
  {ciudad: 'Maicao', departamento: 'La Guajira', lat: 11.3774, lng: -72.2389},

  // Meta, Casanare, Arauca, Caquetá, Putumayo, Chocó
  {ciudad: 'Villavicencio', departamento: 'Meta', lat: 4.142, lng: -73.6266},
  {ciudad: 'Acacías', departamento: 'Meta', lat: 3.987, lng: -73.7579},
  {ciudad: 'Yopal', departamento: 'Casanare', lat: 5.3378, lng: -72.3959},
  {ciudad: 'Arauca', departamento: 'Arauca', lat: 7.0847, lng: -70.7591},
  {ciudad: 'Florencia', departamento: 'Caquetá', lat: 1.6144, lng: -75.6062},
  {ciudad: 'Mocoa', departamento: 'Putumayo', lat: 1.1528, lng: -76.6475},
  {ciudad: 'Quibdó', departamento: 'Chocó', lat: 5.6947, lng: -76.6611},

  // Trayectos Especiales (Insular / Amazonía / Orinoquía profunda)
  {ciudad: 'San Andrés', departamento: 'San Andrés y Providencia', lat: 12.5847, lng: -81.7006, especial: true},
  {ciudad: 'Providencia', departamento: 'San Andrés y Providencia', lat: 13.3494, lng: -81.3747, especial: true},
  {ciudad: 'Leticia', departamento: 'Amazonas', lat: -4.2153, lng: -69.9406, especial: true},
  {ciudad: 'San José del Guaviare', departamento: 'Guaviare', lat: 2.5729, lng: -72.6459, especial: true},
  {ciudad: 'Inírida', departamento: 'Guainía', lat: 3.8653, lng: -67.9239, especial: true},
  {ciudad: 'Mitú', departamento: 'Vaupés', lat: 1.2578, lng: -70.2347, especial: true},
  {ciudad: 'Puerto Carreño', departamento: 'Vichada', lat: 6.189, lng: -67.4859, especial: true},
];

export const COLOMBIA_DEPARTMENTS: string[] = Array.from(
  new Set(COLOMBIA_CITIES.map((c) => c.departamento))
).sort((a, b) => a.localeCompare(b, 'es'));

function normalizeText(value?: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function resolveCityEntry(
  ciudadInput?: string,
  departamentoInput?: string
): ColombiaCity | null {
  const normCity = normalizeText(ciudadInput);
  const normDept = normalizeText(departamentoInput);

  if (normCity) {
    const exact = COLOMBIA_CITIES.find(
      (c) =>
        normalizeText(c.ciudad) === normCity &&
        (!normDept || normalizeText(c.departamento) === normDept)
    );
    if (exact) return exact;

    const cityOnly = COLOMBIA_CITIES.find(
      (c) =>
        normalizeText(c.ciudad) === normCity ||
        normalizeText(c.ciudad).includes(normCity) ||
        normCity.includes(normalizeText(c.ciudad))
    );
    if (cityOnly) return cityOnly;
  }

  if (normDept) {
    const deptCap = COLOMBIA_CITIES.find(
      (c) => normalizeText(c.departamento) === normDept
    );
    if (deptCap) return deptCap;
  }

  return null;
}

export function resolveShippingConfig(empresa?: EmpresaConfig): EmpresaShippingConfig {
  const raw = empresa?.shippingConfig;
  const baseCityFromEmpresa = resolveCityEntry(empresa?.ciudad || undefined)?.ciudad;
  const ciudadBase =
    (raw?.ciudadBase && raw.ciudadBase.trim()) || baseCityFromEmpresa || 'Cali';

  return {
    activo: raw?.activo !== false,
    modo: raw?.modo || 'hibrido',
    ciudadBase,
    domicilioLocal: Math.max(
      0,
      Number(raw?.domicilioLocal ?? DEFAULT_SHIPPING_CONFIG.domicilioLocal)
    ),
    tarifaCercana: Math.max(
      0,
      Number(raw?.tarifaCercana ?? DEFAULT_SHIPPING_CONFIG.tarifaCercana)
    ),
    tarifaMedia: Math.max(
      0,
      Number(raw?.tarifaMedia ?? DEFAULT_SHIPPING_CONFIG.tarifaMedia)
    ),
    tarifaLejana: Math.max(
      0,
      Number(raw?.tarifaLejana ?? DEFAULT_SHIPPING_CONFIG.tarifaLejana)
    ),
    tarifaEspecial: Math.max(
      0,
      Number(raw?.tarifaEspecial ?? DEFAULT_SHIPPING_CONFIG.tarifaEspecial)
    ),
    especialAlCobro: Boolean(raw?.especialAlCobro),
    envioGratisDesde: Math.max(0, Number(raw?.envioGratisDesde ?? 0)),
    envioGratisSoloCiudadBase: raw?.envioGratisSoloCiudadBase !== false,
    cuponActivo: Boolean(raw?.cuponActivo),
    cuponCodigo:
      (raw?.cuponCodigo && raw.cuponCodigo.trim().toUpperCase()) ||
      DEFAULT_SHIPPING_CONFIG.cuponCodigo,
    cuponPorcentaje: Math.min(
      50,
      Math.max(0, Number(raw?.cuponPorcentaje ?? DEFAULT_SHIPPING_CONFIG.cuponPorcentaje))
    ),
    cuponMinimo: Math.max(
      0,
      Number(raw?.cuponMinimo ?? DEFAULT_SHIPPING_CONFIG.cuponMinimo)
    ),
    cuponSoloPrimeraCompra: raw?.cuponSoloPrimeraCompra !== false,
    acumularCuponYEnvioGratis: Boolean(raw?.acumularCuponYEnvioGratis),
    departamentoTarifas: raw?.departamentoTarifas || {},
    gastosOperativos: Array.isArray(raw?.gastosOperativos) ? raw.gastosOperativos : [],
  };
}

export function getCitiesByDepartment(departamento: string): ColombiaCity[] {
  const normDept = normalizeText(departamento);
  return COLOMBIA_CITIES.filter(
    (c) => normalizeText(c.departamento) === normDept
  );
}

export function calculateShippingQuote(params: {
  subtotal: number;
  deliveryType: 'Envío a domicilio' | 'Recoger en tienda física';
  destinationCity?: string;
  destinationDepartment?: string;
  empresa?: EmpresaConfig;
  skipFreeShipping?: boolean;
}): ShippingQuote {
  const {
    subtotal,
    deliveryType,
    destinationCity,
    destinationDepartment,
    empresa,
    skipFreeShipping = false,
  } = params;

  if (deliveryType === 'Recoger en tienda física') {
    return {
      costoEnvio: 0,
      distanciaKm: 0,
      zona: 'recoger',
      etiqueta: 'Retiro en tienda física',
      esGratisPorMonto: false,
      envioGratisDisponibleEnZona: false,
      alCobro: false,
      ciudadNormalizada: empresa?.ciudad || 'Tienda física',
      departamentoNormalizado: '',
    };
  }

  const cfg = resolveShippingConfig(empresa);
  if (!cfg.activo) {
    return {
      costoEnvio: 0,
      distanciaKm: 0,
      zona: 'local',
      etiqueta: 'Envío coordinado sin cargo en pedido',
      esGratisPorMonto: false,
      envioGratisDisponibleEnZona: false,
      alCobro: false,
      ciudadNormalizada: destinationCity?.trim() || cfg.ciudadBase,
      departamentoNormalizado: destinationDepartment?.trim() || '',
    };
  }

  const originEntry =
    resolveCityEntry(cfg.ciudadBase) ||
    resolveCityEntry('Cali') ||
    COLOMBIA_CITIES[0];
  const destEntry = resolveCityEntry(destinationCity, destinationDepartment);

  const ciudadNormalizada =
    destinationCity?.trim() || destEntry?.ciudad || cfg.ciudadBase;
  const departamentoNormalizado =
    destinationDepartment?.trim() || destEntry?.departamento || '';

  const isLocal =
    normalizeText(ciudadNormalizada) === normalizeText(originEntry.ciudad) ||
    (destEntry !== null &&
      normalizeText(destEntry.ciudad) === normalizeText(originEntry.ciudad));

  const distanciaKm = isLocal
    ? 0
    : destEntry
    ? haversineKm(originEntry.lat, originEntry.lng, destEntry.lat, destEntry.lng)
    : 350;

  const envioGratisDesde = Number(cfg.envioGratisDesde || 0);
  const soloCiudadBase = cfg.envioGratisSoloCiudadBase !== false;
  const envioGratisDisponibleEnZona =
    envioGratisDesde > 0 && (!soloCiudadBase || isLocal);

  if (!skipFreeShipping && envioGratisDisponibleEnZona && subtotal >= envioGratisDesde) {
    return {
      costoEnvio: 0,
      distanciaKm,
      zona: isLocal ? 'local' : 'media',
      etiqueta: isLocal
        ? `Envío gratis en ${originEntry.ciudad} (desde $${envioGratisDesde.toLocaleString('es-CO')})`
        : `Envío gratis (compras desde $${envioGratisDesde.toLocaleString('es-CO')})`,
      esGratisPorMonto: true,
      envioGratisDisponibleEnZona: true,
      alCobro: false,
      ciudadNormalizada: isLocal ? originEntry.ciudad : ciudadNormalizada,
      departamentoNormalizado: isLocal ? originEntry.departamento : departamentoNormalizado,
    };
  }

  if (isLocal) {
    return {
      costoEnvio: cfg.domicilioLocal,
      distanciaKm: 0,
      zona: 'local',
      etiqueta: `Domicilio en ${originEntry.ciudad}`,
      esGratisPorMonto: false,
      envioGratisDisponibleEnZona,
      alCobro: false,
      ciudadNormalizada: originEntry.ciudad,
      departamentoNormalizado: originEntry.departamento,
    };
  }

  // Hybrid / Zones: Check explicit department override when mode allows zones
  const deptKey = Object.keys(cfg.departamentoTarifas || {}).find(
    (k) => normalizeText(k) === normalizeText(departamentoNormalizado)
  );
  const deptOverride = deptKey
    ? Number(cfg.departamentoTarifas?.[deptKey])
    : undefined;

  if (
    (cfg.modo === 'hibrido' || cfg.modo === 'zonas') &&
    deptOverride !== undefined &&
    Number.isFinite(deptOverride) &&
    deptOverride >= 0
  ) {
    return {
      costoEnvio: deptOverride,
      distanciaKm,
      zona: 'personalizada',
      etiqueta: `Envío a ${ciudadNormalizada} (${departamentoNormalizado} · tarifa zona)`,
      esGratisPorMonto: false,
      envioGratisDisponibleEnZona,
      alCobro: false,
      ciudadNormalizada,
      departamentoNormalizado,
    };
  }

  if (destEntry?.especial) {
    if (cfg.especialAlCobro) {
      return {
        costoEnvio: 0,
        distanciaKm,
        zona: 'especial',
        etiqueta: `Trayecto especial a ${ciudadNormalizada} (${distanciaKm} km) · Flete al cobro`,
        esGratisPorMonto: false,
        envioGratisDisponibleEnZona,
        alCobro: true,
        ciudadNormalizada,
        departamentoNormalizado,
      };
    }
    return {
      costoEnvio: cfg.tarifaEspecial,
      distanciaKm,
      zona: 'especial',
      etiqueta: `Trayecto especial a ${ciudadNormalizada} (~${distanciaKm} km)`,
      esGratisPorMonto: false,
      envioGratisDisponibleEnZona,
      alCobro: false,
      ciudadNormalizada,
      departamentoNormalizado,
    };
  }

  if (distanciaKm <= 120) {
    return {
      costoEnvio: cfg.tarifaCercana,
      distanciaKm,
      zona: 'cercana',
      etiqueta: `Envío regional a ${ciudadNormalizada} (~${distanciaKm} km)`,
      esGratisPorMonto: false,
      envioGratisDisponibleEnZona,
      alCobro: false,
      ciudadNormalizada,
      departamentoNormalizado,
    };
  }

  if (distanciaKm <= 420) {
    return {
      costoEnvio: cfg.tarifaMedia,
      distanciaKm,
      zona: 'media',
      etiqueta: `Envío nacional a ${ciudadNormalizada} (~${distanciaKm} km)`,
      esGratisPorMonto: false,
      envioGratisDisponibleEnZona,
      alCobro: false,
      ciudadNormalizada,
      departamentoNormalizado,
    };
  }

  return {
    costoEnvio: cfg.tarifaLejana,
    distanciaKm,
    zona: 'lejana',
    etiqueta: `Envío nacional larga distancia a ${ciudadNormalizada} (~${distanciaKm} km)`,
    esGratisPorMonto: false,
    envioGratisDisponibleEnZona,
    alCobro: false,
    ciudadNormalizada,
    departamentoNormalizado,
  };
}
