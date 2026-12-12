import React, {useRef, useState} from 'react';
import {Check, Eye, EyeOff, Image as ImageIcon, Link2, Pencil, Plus, Trash2, Upload, X} from 'lucide-react';
import {uploadImageToStorage} from '../services/yabiDb';
import type {StoreBanner} from '../types/yabi';
import {genId} from '../utils/format';
import {
  fileToDataUrl,
  formatBytesShort,
  optimizeImageForUpload,
} from '../utils/imageOptimizer';
import {sanitizeImageSrc} from './ProductImage';

interface BannersViewProps {
  empresaId: string;
  isCloudConnected: boolean;
  banners: StoreBanner[];
  onSaveBanner: (banner: StoreBanner) => Promise<void>;
  onDeleteBanner: (bannerId: string) => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export const BannersView: React.FC<BannersViewProps> = ({
  empresaId,
  isCloudConnected,
  banners,
  onSaveBanner,
  onDeleteBanner,
  onNotify,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingEstado, setEditingEstado] = useState<'Activo' | 'Inactivo'>('Activo');
  const [titulo, setTitulo] = useState('');
  const [subtitulo, setSubtitulo] = useState('');
  const [cta, setCta] = useState('Explorar catálogo');
  const [img, setImg] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const resetForm = () => {
    setEditingId(null);
    setEditingEstado('Activo');
    setTitulo('');
    setSubtitulo('');
    setCta('Explorar catálogo');
    setImg('');
  };

  const handleStartEdit = (banner: StoreBanner) => {
    setEditingId(banner.id);
    setEditingEstado(banner.estado);
    setTitulo(banner.titulo);
    setSubtitulo(banner.subtitulo || '');
    setCta(banner.cta || 'Explorar catálogo');
    setImg(banner.img || '');
    formRef.current?.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const optimized = await optimizeImageForUpload(file, 'banners');
      const savingsNote = optimized.wasOptimized
        ? ` (${formatBytesShort(optimized.originalBytes)} → ${formatBytesShort(optimized.optimizedBytes)})`
        : '';
      if (isCloudConnected) {
        const url = await uploadImageToStorage(empresaId, 'banners', optimized.file);
        setImg(url);
        onNotify(`Banner optimizado y subido a Supabase${savingsNote}`, 'success');
      } else {
        const dataUrl = await fileToDataUrl(optimized.file);
        setImg(dataUrl);
        onNotify(`Banner optimizado en modo local${savingsNote}`, 'info');
      }
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Error al subir imagen a Storage',
        'error'
      );
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titulo.trim()) return;
    setSaving(true);
    try {
      await onSaveBanner({
        id: editingId || genId('B'),
        titulo: titulo.trim(),
        subtitulo: subtitulo.trim() || 'Promoción destacada en tienda online',
        cta: cta.trim() || 'Ver colección',
        img: img.trim() || '/src/assets/images/product_running_sneakers_1795380206507.jpg',
        estado: editingId ? editingEstado : 'Activo',
      });
      resetForm();
    } finally {
      setSaving(false);
    }
  };

  const toggleBannerStatus = async (banner: StoreBanner) => {
    await onSaveBanner({
      ...banner,
      estado: banner.estado === 'Activo' ? 'Inactivo' : 'Activo',
    });
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-8 max-w-5xl">
      {/* Create / Edit Banner Form */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className={`rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border p-5 space-y-4 transition-colors ${
          editingId
            ? 'border-sky-500/60 dark:border-[#00C8FF]/60'
            : 'border-slate-200/80 dark:border-[#0D1E35]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              {editingId ? 'Editar Banner de Tienda' : 'Publicidad Activa y Banners de Tienda'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Los banners activos se muestran en la cabecera de tu Tienda Online en formato panorámico 16:9 (recomendado 1280×720 o 1920×1080 px).
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#070E1A] inline-flex items-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" />
              Cancelar edición
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <input
            required
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Título principal del banner"
            className="h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
          />
          <input
            value={subtitulo}
            onChange={(e) => setSubtitulo(e.target.value)}
            placeholder="Subtítulo o descuento"
            className="h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
          />
          <div className="flex gap-2">
            <input
              value={cta}
              onChange={(e) => setCta(e.target.value)}
              placeholder="Texto del botón"
              className="flex-1 min-w-0 h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
            />
            {editingId && (
              <select
                value={editingEstado}
                onChange={(e) => setEditingEstado(e.target.value as 'Activo' | 'Inactivo')}
                aria-label="Estado del banner"
                className="h-11 px-2.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-xs font-semibold text-slate-900 dark:text-white"
              >
                <option value="Activo">Activo</option>
                <option value="Inactivo">Oculto</option>
              </select>
            )}
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={img}
                onChange={(e) => setImg(e.target.value)}
                placeholder="Enlace de imagen (https://...) o sube tu archivo (se optimiza automáticamente)"
                className="w-full h-11 pl-9 pr-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
              />
            </div>
            <label className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer shrink-0">
              <Upload className="w-4 h-4 text-[#00C8FF]" />
              <span>{uploading ? 'Optimizando…' : 'Subir foto'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                onChange={handleUploadFile}
                className="hidden"
              />
            </label>
            <button
              type="submit"
              disabled={uploading || saving}
              className="min-h-[44px] px-4 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60"
            >
              {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {saving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Publicar'}
            </button>
          </div>
        </div>

        {sanitizeImageSrc(img) && (
          <div className="flex items-center gap-3 pt-1">
            <img
              src={sanitizeImageSrc(img) || ''}
              alt="Vista previa de banner"
              referrerPolicy="no-referrer"
              className="w-28 aspect-video rounded-lg object-contain bg-slate-100 dark:bg-[#070E1A] border border-slate-200 dark:border-[#0D1E35]"
            />
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Vista previa actual del banner
            </span>
          </div>
        )}
      </form>

      {/* Banners List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {banners.length === 0 ? (
          <div className="md:col-span-2 rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] py-12 text-center">
            <ImageIcon className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No hay banners configurados para tu tienda.
            </p>
          </div>
        ) : (
          banners.map((b) => (
            <div
              key={b.id}
              className={`rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border overflow-hidden flex flex-col transition-colors ${
                editingId === b.id
                  ? 'border-sky-500 dark:border-[#00C8FF]'
                  : 'border-slate-200/80 dark:border-[#0D1E35]'
              }`}
            >
              <div className="relative aspect-video bg-slate-100 dark:bg-[#070E1A] overflow-hidden flex items-center justify-center">
                {sanitizeImageSrc(b.img) ? (
                  <img
                    src={sanitizeImageSrc(b.img) || ''}
                    alt={b.titulo}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <ImageIcon className="w-8 h-8 text-slate-400" />
                )}
              </div>
              <div className="px-4 pt-3 pb-1">
                <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{b.titulo}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{b.subtitulo}</p>
              </div>
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-xs font-semibold ${
                    b.estado === 'Activo'
                      ? 'text-emerald-600 dark:text-[#00E87C]'
                      : 'text-slate-400'
                  }`}
                >
                  {b.estado === 'Activo' ? 'Visible en Tienda' : 'Oculto'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStartEdit(b)}
                    className="min-h-[36px] px-3 rounded-lg border border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-[#00C8FF] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-sky-500/20 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBannerStatus(b)}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-[#0D1E35] text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
                  >
                    {b.estado === 'Activo' ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        Pausar
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-[#00C8FF]" />
                        Activar
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (editingId === b.id) resetForm();
                      void onDeleteBanner(b.id);
                    }}
                    aria-label="Eliminar banner"
                    className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-[#0D1E35] text-slate-400 hover:text-rose-500 inline-flex items-center justify-center"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
