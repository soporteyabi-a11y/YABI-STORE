import React, {useMemo, useState} from 'react';
import {
  CheckCircle2,
  EyeOff,
  MessageSquareReply,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import type {StoreReview} from '../types/yabi';

interface ReviewsViewProps {
  reviews: StoreReview[];
  onSaveReview: (review: StoreReview) => Promise<void>;
  onDeleteReview: (reviewId: string) => Promise<void>;
}

type StatusFilter = 'Pendiente' | 'Aprobada' | 'Oculta' | 'Todas';

export const ReviewsView: React.FC<ReviewsViewProps> = ({
  reviews,
  onSaveReview,
  onDeleteReview,
}) => {
  const [filterStatus, setFilterStatus] = useState<StatusFilter>('Pendiente');
  const [search, setSearch] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const counts = useMemo(() => {
    const pendientes = reviews.filter((r) => r.estado === 'Pendiente').length;
    const aprobadas = reviews.filter((r) => r.estado === 'Aprobada').length;
    const ocultas = reviews.filter((r) => r.estado === 'Oculta').length;
    const approvedList = reviews.filter((r) => r.estado === 'Aprobada');
    const avgRating =
      approvedList.length > 0
        ? approvedList.reduce((acc, r) => acc + r.calificacion, 0) / approvedList.length
        : 0;
    return {
      pendientes,
      aprobadas,
      ocultas,
      total: reviews.length,
      avgRating,
    };
  }, [reviews]);

  const filteredReviews = useMemo(() => {
    const q = search.trim().toLowerCase();
    return reviews
      .filter((r) => filterStatus === 'Todas' || r.estado === filterStatus)
      .filter((r) => {
        if (!q) return true;
        return (
          r.clienteNombre.toLowerCase().includes(q) ||
          r.comentario.toLowerCase().includes(q) ||
          (r.productoNombre || '').toLowerCase().includes(q) ||
          (r.respuestaAdmin || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.fecha || '').localeCompare(a.fecha || ''));
  }, [reviews, filterStatus, search]);

  const handleStatusChange = async (
    review: StoreReview,
    nextEstado: StoreReview['estado']
  ) => {
    setSavingId(review.id);
    try {
      const draftReply =
        replyDrafts[review.id] !== undefined
          ? replyDrafts[review.id].trim()
          : review.respuestaAdmin;
      await onSaveReview({
        ...review,
        estado: nextEstado,
        respuestaAdmin: draftReply || undefined,
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveReply = async (review: StoreReview) => {
    setSavingId(review.id);
    try {
      const text = (replyDrafts[review.id] ?? review.respuestaAdmin ?? '').trim();
      await onSaveReview({
        ...review,
        respuestaAdmin: text || undefined,
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (reviewId: string) => {
    setSavingId(reviewId);
    try {
      await onDeleteReview(reviewId);
      setConfirmDeleteId(null);
    } finally {
      setSavingId(null);
    }
  };

  const filterTabs: {id: StatusFilter; label: string; count: number}[] = [
    {id: 'Pendiente', label: 'Pendientes', count: counts.pendientes},
    {id: 'Aprobada', label: 'Aprobadas', count: counts.aprobadas},
    {id: 'Oculta', label: 'Ocultas', count: counts.ocultas},
    {id: 'Todas', label: 'Todas', count: counts.total},
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white">
            Moderación de Reseñas
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Solo las reseñas aprobadas se muestran públicamente en tu página web y productos.
          </p>
        </div>
      </div>

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200/80 dark:border-[#0D1E35] rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 divide-y lg:divide-y-0 lg:divide-x divide-slate-200/70 dark:divide-[#0D1E35]">
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Calificación pública</p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white flex items-center gap-1.5">
            <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
            {counts.aprobadas > 0 ? counts.avgRating.toFixed(1) : '—'}
            <span className="text-xs font-normal text-slate-400">/ 5.0</span>
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Pendientes por aprobar</p>
          <p className="text-lg font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {counts.pendientes}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Publicadas en web</p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-[#00E87C]">
            {counts.aprobadas}
          </p>
        </div>
        <div className="p-4 space-y-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">Ocultas</p>
          <p className="text-lg font-bold font-mono tabular-nums text-slate-700 dark:text-slate-300">
            {counts.ocultas}
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {filterTabs.map((tab) => {
            const active = filterStatus === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 ${
                  active
                    ? 'bg-sky-600 dark:bg-[#00C8FF] border-sky-600 dark:border-[#00C8FF] text-white dark:text-[#050A14]'
                    : 'bg-white/65 dark:bg-[#0B1525]/45 border-slate-200/80 dark:border-[#0D1E35] text-slate-700 dark:text-slate-200 hover:border-[#00C8FF]'
                }`}
              >
                <span>{tab.label}</span>
                <span className="font-mono tabular-nums opacity-85">{tab.count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente, comentario o producto…"
            className="w-full h-10 pl-10 pr-4 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/45 text-sm text-slate-900 dark:text-white"
          />
        </div>
      </div>

      {/* Reviews List */}
      {filteredReviews.length === 0 ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/55 dark:bg-[#0B1525]/35 p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800 dark:text-white">
            No hay reseñas en {filterStatus === 'Todas' ? 'el historial' : `estado "${filterStatus}"`}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cuando tus clientes envíen opiniones desde la tienda web, aparecerán aquí para revisión.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredReviews.map((review) => {
            const isBusy = savingId === review.id;
            const draftValue =
              replyDrafts[review.id] !== undefined
                ? replyDrafts[review.id]
                : review.respuestaAdmin || '';
            const statusColor =
              review.estado === 'Aprobada'
                ? 'text-emerald-600 dark:text-[#00E87C]'
                : review.estado === 'Pendiente'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-slate-500 dark:text-slate-400';

            return (
              <article
                key={review.id}
                className="rounded-2xl border border-slate-200/80 dark:border-[#0D1E35] bg-white/70 dark:bg-[#0B1525]/50 p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <div className="flex items-center gap-0.5" aria-label={`${review.calificacion} de 5 estrellas`}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`w-4 h-4 ${
                              star <= review.calificacion
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-300 dark:text-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {review.clienteNombre}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-slate-400">
                        {review.fecha}
                      </span>
                      <span className={`text-xs font-semibold ${statusColor}`}>
                        · {review.estado}
                      </span>
                    </div>
                    <p className="text-xs text-sky-600 dark:text-[#00C8FF] font-medium">
                      {review.productoNombre
                        ? `Producto: ${review.productoNombre}`
                        : 'Opinión general sobre la tienda'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {review.estado !== 'Aprobada' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(review, 'Aprobada')}
                        className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Aprobar y publicar
                      </button>
                    )}
                    {review.estado !== 'Oculta' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusChange(review, 'Oculta')}
                        className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] text-slate-700 dark:text-slate-200 hover:border-slate-400 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <EyeOff className="w-3.5 h-3.5" />
                        Ocultar
                      </button>
                    )}
                    {confirmDeleteId === review.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleDelete(review.id)}
                          className="min-h-[38px] px-3 rounded-xl bg-rose-600 text-white text-xs font-bold"
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] text-xs text-slate-600 dark:text-slate-300"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(review.id)}
                        aria-label="Eliminar reseña"
                        className="min-h-[38px] px-2.5 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed max-w-[65ch]">
                  {review.comentario}
                </p>

                {/* Optional Admin Reply */}
                <div className="pt-3 border-t border-slate-200/70 dark:border-[#0D1E35] flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <MessageSquareReply className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={draftValue}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({...prev, [review.id]: e.target.value}))
                      }
                      placeholder="Escribe una respuesta pública de la tienda (opcional)…"
                      className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/60 text-xs text-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleSaveReply(review)}
                    className="min-h-[40px] px-4 rounded-xl border border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-[#00C8FF] text-xs font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    Guardar respuesta
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
