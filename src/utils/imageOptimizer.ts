export type ImageUploadFolder = 'productos' | 'banners' | 'logos';

export interface OptimizedImageResult {
  file: File;
  originalBytes: number;
  optimizedBytes: number;
  wasOptimized: boolean;
  width?: number;
  height?: number;
}

interface PresetConfig {
  maxWidth: number;
  maxHeight: number;
  targetBytes: number;
}

const FOLDER_PRESETS: Record<ImageUploadFolder, PresetConfig> = {
  productos: {
    maxWidth: 1280,
    maxHeight: 1280,
    targetBytes: 220 * 1024,
  },
  banners: {
    maxWidth: 1600,
    maxHeight: 900,
    targetBytes: 280 * 1024,
  },
  logos: {
    maxWidth: 640,
    maxHeight: 640,
    targetBytes: 140 * 1024,
  },
};

export function formatBytesShort(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function replaceFileExtension(name: string, ext: string): string {
  const base = name.replace(/\.[^/.]+$/, '') || 'imagen';
  return `${base}.${ext}`;
}

async function decodeImageSource(
  file: File
): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo decodificar la imagen'));
      el.src = objectUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function canvasToBlobAsync(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mimeType, quality);
    } catch {
      resolve(null);
    }
  });
}

export async function optimizeImageForUpload(
  file: File,
  folder: ImageUploadFolder = 'productos'
): Promise<OptimizedImageResult> {
  const originalBytes = file.size;
  const lowerType = (file.type || '').toLowerCase();

  if (lowerType === 'image/svg+xml' || /\.svg$/i.test(file.name || '')) {
    throw new Error('Formato SVG no permitido por seguridad. Usa PNG, JPG o WebP.');
  }

  // Preserve animated GIFs or non-browser environments untouched
  if (
    typeof document === 'undefined' ||
    !lowerType.startsWith('image/') ||
    lowerType === 'image/gif'
  ) {
    return {
      file,
      originalBytes,
      optimizedBytes: originalBytes,
      wasOptimized: false,
    };
  }

  const preset = FOLDER_PRESETS[folder];
  let source: Awaited<ReturnType<typeof decodeImageSource>> | null = null;

  try {
    source = await decodeImageSource(file);
    const {width: srcW, height: srcH} = source;
    if (!srcW || !srcH) {
      return {
        file,
        originalBytes,
        optimizedBytes: originalBytes,
        wasOptimized: false,
      };
    }

    const scale = Math.min(1, preset.maxWidth / srcW, preset.maxHeight / srcH);
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    // Skip re-encoding if already lightweight WebP/JPEG within target dimensions
    if (
      scale === 1 &&
      originalBytes <= 120 * 1024 &&
      (lowerType === 'image/webp' || lowerType === 'image/jpeg')
    ) {
      return {
        file,
        originalBytes,
        optimizedBytes: originalBytes,
        wasOptimized: false,
        width: srcW,
        height: srcH,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        file,
        originalBytes,
        optimizedBytes: originalBytes,
        wasOptimized: false,
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    source.draw(ctx, targetW, targetH);

    // Prefer WebP (supports transparency & yields smallest size), fallback to JPEG
    const qualitySteps = [0.84, 0.76, 0.68];
    let bestBlob: Blob | null = null;
    let outMime = 'image/webp';
    let outExt = 'webp';

    for (const q of qualitySteps) {
      const candidate = await canvasToBlobAsync(canvas, 'image/webp', q);
      if (!candidate || candidate.type !== 'image/webp') {
        bestBlob = null;
        break;
      }
      bestBlob = candidate;
      if (candidate.size <= preset.targetBytes) break;
    }

    if (!bestBlob) {
      outMime = 'image/jpeg';
      outExt = 'jpg';
      for (const q of qualitySteps) {
        const candidate = await canvasToBlobAsync(canvas, 'image/jpeg', q);
        if (!candidate) break;
        bestBlob = candidate;
        if (candidate.size <= preset.targetBytes) break;
      }
    }

    if (!bestBlob) {
      return {
        file,
        originalBytes,
        optimizedBytes: originalBytes,
        wasOptimized: false,
        width: srcW,
        height: srcH,
      };
    }

    // Keep original if it was already smaller and didn't require resizing
    if (scale === 1 && bestBlob.size >= originalBytes) {
      return {
        file,
        originalBytes,
        optimizedBytes: originalBytes,
        wasOptimized: false,
        width: srcW,
        height: srcH,
      };
    }

    const optimizedFile = new File([bestBlob], replaceFileExtension(file.name, outExt), {
      type: outMime,
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      originalBytes,
      optimizedBytes: optimizedFile.size,
      wasOptimized: true,
      width: targetW,
      height: targetH,
    };
  } catch {
    return {
      file,
      originalBytes,
      optimizedBytes: originalBytes,
      wasOptimized: false,
    };
  } finally {
    source?.cleanup();
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen'));
    reader.readAsDataURL(file);
  });
}
