import React, {useEffect, useState} from 'react';
import {Coffee, Footprints, Home, Package, Shirt, Watch} from 'lucide-react';

interface ProductImageProps {
  src?: string;
  alt: string;
  category: string;
  className?: string;
  imgClassName?: string;
  fit?: 'cover' | 'contain';
  flush?: boolean;
  tone?: 'auto' | 'studio';
}

function getCategoryIcon(category: string) {
  const cat = category.toLowerCase();
  if (cat.includes('ropa')) return Shirt;
  if (cat.includes('calzado')) return Footprints;
  if (cat.includes('alimento') || cat.includes('café')) return Coffee;
  if (cat.includes('hogar')) return Home;
  if (cat.includes('accesorio')) return Watch;
  return Package;
}

export function sanitizeImageSrc(raw?: string): string | null {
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

export const ProductImage: React.FC<ProductImageProps> = ({
  src,
  alt,
  category,
  className = '',
  imgClassName = '',
  fit = 'cover',
  flush = false,
  tone = 'auto',
}) => {
  const [failed, setFailed] = useState(false);
  const Icon = getCategoryIcon(category);
  const safeSrc = sanitizeImageSrc(src);

  useEffect(() => {
    setFailed(false);
  }, [safeSrc]);

  if (!safeSrc || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center ${
          tone === 'studio'
            ? 'bg-gradient-to-br from-[#F3F7FC] to-[#E6EFFA] text-[#556E8A]'
            : 'bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 text-slate-400 dark:text-slate-500'
        } ${className}`}
        aria-label={alt}
      >
        <Icon className="w-7 h-7 stroke-[1.5]" />
      </div>
    );
  }

  if (fit === 'contain') {
    if (tone === 'studio') {
      return (
        <div
          className={`relative overflow-hidden flex items-center justify-center bg-gradient-to-b from-[#F9FBFE] to-[#EEF4FC] ${className}`}
        >
          <img
            src={safeSrc}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className={`relative z-10 w-full h-full object-contain ${flush ? 'p-2' : 'p-3 sm:p-3.5'} transition-transform duration-200 ease-out ${imgClassName}`}
            loading="lazy"
            decoding="async"
          />
        </div>
      );
    }

    return (
      <div
        className={`relative overflow-hidden flex items-center justify-center bg-gradient-to-b from-slate-100 to-slate-200/80 dark:from-[#0B172A] dark:to-[#070E1A] ${className}`}
      >
        <img
          src={safeSrc}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-125 blur-xl opacity-35 dark:opacity-25 pointer-events-none select-none"
          loading="lazy"
          decoding="async"
        />
        <img
          src={safeSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`relative z-10 w-full h-full object-contain ${flush ? '' : 'p-2 sm:p-2.5'} drop-shadow-[0_10px_18px_rgba(2,6,23,0.22)] transition-all duration-200 ease-out ${imgClassName}`}
          loading="lazy"
          decoding="async"
        />
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className} ${imgClassName}`}
      loading="lazy"
      decoding="async"
    />
  );
};
