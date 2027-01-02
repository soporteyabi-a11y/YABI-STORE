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
        img: img.trim() || '/images/banner_cozy_collection.jpg',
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

  const COZY_PRESETS = [
    {label: 'Setup Minimalista', path: '/images/hero_cozy_minimalist_setup.jpg'},
    {label: 'Colección Cozy', path: '/images/banner_cozy_collection.jpg'},
    {label: 'Tecnología Crema', path: '/images/cat_tecnologia_cream.jpg'},
    {label: 'Hogar Cálido', path: '/images/cat_hogar_cream.jpg'},
    {label: 'Esenciales Varios', path: '/images/cat_varios_cream.jpg'},
  ];

  return (
    <div className="space-y-6 pb-24 lg:pb-8 max-w-5xl">
      {/* Create / Edit Banner Form */}
      <form
        ref={formRef}
        onSubmit={handleSubmit}
        className={`rounded-2xl bg-[#F7F3EC] border p-5 space-y-4 transition-colors shadow-xs ${
          editingId ? 'border-[#8AA1B8]' : 'border-[#DFD4C3]'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-display font-bold text-[#233345]">
              {editingId ? 'Editar Banner de Tienda' : 'Publicidad Activa y Banners de Tienda'}
            </h2>
            <p className="text-xs text-[#556577] mt-0.5">
              Los banners activos se muestran en la cabecera de tu Tienda Online en formato panorámico 16:9 (recomendado 1280×720 o 1920×1080 px).
            </p>
          </div>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[36px] px-3 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-semibold text-[#233345] hover:border-[#8AA1B8] inline-flex items-center gap-1.5"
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
            className="h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
          />
          <input
            value={subtitulo}
            onChange={(e) => setSubtitulo(e.target.value)}
            placeholder="Subtítulo o descuento"
            className="h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
          />
          <div className="flex gap-2">
            <input
              value={cta}
              onChange={(e) => setCta(e.target.value)}
              placeholder="Texto del botón"
              className="flex-1 min-w-0 h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
            />
            {editingId && (
              <select
                value={editingEstado}
                onChange={(e) => setEditingEstado(e.target.value as 'Activo' | 'Inactivo')}
                aria-label="Estado del banner"
                className="h-11 px-2.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-semibold text-[#233345]"
              >
                <option value="Activo">Activo</option>
                <option value="Inactivo">Oculto</option>
              </select>
            )}
          </div>
          <div className="sm:col-span-2 lg:col-span-3 flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Link2 className="w-4 h-4 text-[#556577] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={img}
                onChange={(e) => setImg(e.target.value)}
                placeholder="Enlace de imagen (https://...) o sube tu archivo (se optimiza automáticamente)"
                className="w-full h-11 pl-9 pr-3.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8] focus:ring-2 focus:ring-[#E7EEF6]"
              />
            </div>
            <label className="min-h-[44px] px-3.5 rounded-xl border border-[#DFD4C3] bg-[#F3ECE1] hover:border-[#8AA1B8] text-xs font-semibold text-[#233345] flex items-center justify-center gap-1.5 cursor-pointer shrink-0 transition-colors">
              <Upload className="w-4 h-4 text-[#5A738E]" />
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
              className="min-h-[44px] px-4 rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-60 transition-colors"
            >
              {editingId ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              {saving ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Publicar'}
            </button>
          </div>
        </div>

        {/* Cozy Curated Image Quick Picks */}
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-semibold text-[#556577]">
            Galería curada Crema Azul & Beige (clic para usar):
          </p>
          <div className="flex flex-wrap gap-2">
            {COZY_PRESETS.map((preset) => {
              const selected = img.trim() === preset.path;
              return (
                <button
                  key={preset.path}
                  type="button"
                  onClick={() => setImg(preset.path)}
                  className={`inline-flex items-center gap-2 pr-3 pl-1.5 py-1 rounded-xl border text-xs font-medium transition-colors ${
                    selected
                      ? 'bg-[#233345] border-[#233345] text-[#FBF8F3]'
                      : 'bg-[#FBF8F3] border-[#DFD4C3] text-[#233345] hover:border-[#8AA1B8]'
                  }`}
                >
                  <img
                    src={preset.path}
                    alt={preset.label}
                    className="w-7 h-5 rounded object-cover shrink-0"
                  />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {sanitizeImageSrc(img) && (
          <div className="flex items-center gap-3 pt-1">
            <img
              src={sanitizeImageSrc(img) || ''}
              alt="Vista previa de banner"
              referrerPolicy="no-referrer"
              className="w-28 aspect-video rounded-lg object-cover bg-[#F3ECE1] border border-[#DFD4C3]"
            />
            <span className="text-[11px] text-[#556577]">Vista previa actual del banner</span>
          </div>
        )}
      </form>

      {/* Banners List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {banners.length === 0 ? (
          <div className="md:col-span-2 rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] py-12 text-center">
            <ImageIcon className="w-8 h-8 text-[#8AA1B8] mx-auto mb-2" />
            <p className="text-sm text-[#556577]">No hay banners configurados para tu tienda.</p>
          </div>
        ) : (
          banners.map((b) => (
            <div
              key={b.id}
              className={`rounded-2xl bg-[#F7F3EC] border overflow-hidden flex flex-col transition-colors shadow-xs ${
                editingId === b.id ? 'border-[#5A738E]' : 'border-[#DFD4C3]'
              }`}
            >
              <div className="relative aspect-video bg-[#F3ECE1] overflow-hidden flex items-center justify-center">
                {sanitizeImageSrc(b.img) ? (
                  <img
                    src={sanitizeImageSrc(b.img) || ''}
                    alt={b.titulo}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ImageIcon className="w-8 h-8 text-[#8AA1B8]" />
                )}
              </div>
              <div className="px-4 pt-3 pb-1">
                <p className="text-sm font-bold text-[#233345] truncate">{b.titulo}</p>
                <p className="text-xs text-[#556577] truncate">{b.subtitulo}</p>
              </div>
              <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`text-xs font-semibold ${
                    b.estado === 'Activo' ? 'text-[#2E6F56]' : 'text-[#556577]'
                  }`}
                >
                  {b.estado === 'Activo' ? 'Visible en Tienda' : 'Oculto'}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleStartEdit(b)}
                    className="min-h-[36px] px-3 rounded-lg border border-[#8AA1B8]/40 bg-[#E7EEF6] text-[#233345] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[#D5E2F0] transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleBannerStatus(b)}
                    className="min-h-[36px] px-3 rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-xs font-medium text-[#233345] hover:border-[#8AA1B8] inline-flex items-center gap-1.5"
                  >
                    {b.estado === 'Activo' ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        Pausar
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-[#5A738E]" />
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
                    className="min-h-[36px] min-w-[36px] rounded-lg border border-[#DFD4C3] bg-[#FBF8F3] text-[#556577] hover:text-[#BA1A1A] inline-flex items-center justify-center"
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
