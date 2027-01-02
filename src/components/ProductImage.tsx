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
            ? 'bg-gradient-to-br from-[#F3ECE1] to-[#E7EEF6] text-[#5A738E]'
            : 'bg-gradient-to-br from-[#F7F3EC] to-[#E7EEF6] dark:from-[#233345] dark:to-[#1A2431] text-[#5A738E] dark:text-[#8AA1B8]'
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
          className={`relative overflow-hidden flex items-center justify-center bg-gradient-to-b from-[#FBF8F3] to-[#F3ECE1] ${className}`}
        >
          <img
            src={safeSrc}
            alt={alt}
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className={`relative z-10 w-full h-full object-contain ${flush ? 'p-2' : 'p-3 sm:p-3.5'} transition-transform duration-300 ease-out yabi-hover-zoom ${imgClassName}`}
            loading="lazy"
            decoding="async"
          />
        </div>
      );
    }

    return (
      <div
        className={`relative overflow-hidden flex items-center justify-center bg-gradient-to-b from-[#FBF8F3] to-[#F3ECE1] dark:from-[#233345] dark:to-[#1A2431] ${className}`}
      >
        <img
          src={safeSrc}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover scale-125 blur-xl opacity-30 dark:opacity-25 pointer-events-none select-none"
          loading="lazy"
          decoding="async"
        />
        <img
          src={safeSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`relative z-10 w-full h-full object-contain ${flush ? '' : 'p-2 sm:p-2.5'} drop-shadow-[0_10px_18px_rgba(35,51,69,0.16)] transition-all duration-300 ease-out yabi-hover-zoom ${imgClassName}`}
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
