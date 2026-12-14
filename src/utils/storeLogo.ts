import type {EmpresaConfig} from '../types/yabi';

export const DIGITAL_YABI_OFFICIAL_LOGO =
  '/assets/aistudio/WhatsApp_Image_2026-12-14_at_10.23.45_AM_d948642d.jpeg';

export function sanitizeStoreLogoSrc(raw?: string): string | null {
  const val = (raw || '').trim();
  if (!val) return null;
  if (/\.svg(?:$|[?#])/i.test(val)) return null;
  if (val.startsWith('/') && !val.startsWith('//')) return val;
  if (/^data:image\/(png|jpe?g|gif|webp|avif);base64,[a-z0-9+/=]+$/i.test(val)) {
    return val;
  }
  if (val.startsWith('blob:')) return val;
  try {
    const parsed = new URL(val);
    if (/\.svg$/i.test(parsed.pathname)) return null;
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function resolveEmpresaLogo(
  empresa?: Pick<EmpresaConfig, 'id' | 'nombre' | 'logoUrl' | 'shippingConfig'> | null
): string | null {
  if (!empresa) return null;
  const rawExplicit =
    empresa.logoUrl !== undefined ? empresa.logoUrl : empresa.shippingConfig?.logoUrl;
  // Empty string means user explicitly cleared/removed the store logo
  if (rawExplicit !== undefined) {
    return sanitizeStoreLogoSrc(rawExplicit);
  }
  const isDigitalYabi =
    empresa.id === 'EMP001' || /digital\s*ya['’]?bi|ya['’]?bi/i.test(empresa.nombre || '');
  return isDigitalYabi ? DIGITAL_YABI_OFFICIAL_LOGO : null;
}

export function withPersistedLogo(empresa: EmpresaConfig): EmpresaConfig {
  if (empresa.logoUrl === undefined && empresa.shippingConfig?.logoUrl === undefined) {
    return empresa;
  }
  const resolved =
    empresa.logoUrl !== undefined ? empresa.logoUrl : empresa.shippingConfig?.logoUrl;
  return {
    ...empresa,
    logoUrl: resolved,
    shippingConfig: empresa.shippingConfig
      ? {
          ...empresa.shippingConfig,
          logoUrl: resolved,
        }
      : resolved !== undefined
      ? ({logoUrl: resolved} as EmpresaConfig['shippingConfig'])
      : undefined,
  };
}
