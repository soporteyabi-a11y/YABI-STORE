import React, {useState} from 'react';
import {ExternalLink, Headphones, Mail, MessageSquare, Send, TrendingUp} from 'lucide-react';
import type {
  Customer,
  EmpresaConfig,
  Product,
  Purchase,
  Sale,
  SupportTicket,
  UserProfile,
} from '../types/yabi';
import {genId, todayISO} from '../utils/format';
import {FlowTrendAnalyticsView} from './FlowTrendAnalyticsView';

interface SupportViewProps {
  empresaId: string;
  empresa?: EmpresaConfig;
  userProfile: UserProfile | null;
  tickets: SupportTicket[];
  sales?: Sale[];
  purchases?: Purchase[];
  products?: Product[];
  customers?: Customer[];
  onCreateTicket: (ticket: SupportTicket) => Promise<void>;
  onInspectSale?: (sale: Sale) => void;
  onSaveEmpresa?: (empresa: EmpresaConfig) => Promise<void>;
  onNotify?: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export const SupportView: React.FC<SupportViewProps> = ({
  empresaId,
  empresa,
  userProfile,
  tickets,
  sales = [],
  purchases = [],
  products = [],
  customers = [],
  onCreateTicket,
  onInspectSale,
  onSaveEmpresa,
  onNotify,
}) => {
  const [subTab, setSubTab] = useState<'tickets' | 'flow'>('tickets');
  const [asunto, setAsunto] = useState('');
  const [prioridad, setPrioridad] = useState<SupportTicket['prioridad']>('Media');
  const [mensaje, setMensaje] = useState('');
  const [sending, setSending] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asunto.trim() || !mensaje.trim()) return;
    setSending(true);
    try {
      await onCreateTicket({
        id: genId('TK'),
        empresaId,
        asunto: asunto.trim(),
        mensaje: mensaje.trim(),
        prioridad,
        estado: 'Abierto',
        fecha: todayISO(),
        creadoPor: userProfile?.email || 'administracion@yabistore.co',
      });
      setAsunto('');
      setMensaje('');
    } finally {
      setSending(false);
    }
  };

  const rawPhone = empresa?.whatsapp || empresa?.telefono || '+57 300 412 8890';
  const waDigits = (() => {
    const d = rawPhone.replace(/\D/g, '');
    if (!d) return '573004128890';
    return d.length === 10 && d.startsWith('3') ? `57${d}` : d;
  })();

  const resolvedEmpresa: EmpresaConfig = empresa || {
    id: empresaId,
    nombre: "YA'BI Store",
    iva: 0,
    plan: 'Pro',
    color: '#00C8FF',
    activa: true,
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-8 max-w-6xl">
      {/* Sub-module Navigation (2 Prominent Options inside Soporte) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => setSubTab('tickets')}
          className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-colors ${
            subTab === 'tickets'
              ? 'bg-white dark:bg-[#0F1E34] border-sky-500/50 dark:border-[#00C8FF]/50 shadow-sm'
              : 'bg-white/55 dark:bg-[#0B1525]/45 border-slate-200/80 dark:border-[#0D1E35] hover:border-slate-300 dark:hover:border-[#1B3357]'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-[#00C8FF] flex items-center justify-center shrink-0">
            <Headphones className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Canales y Tickets ({tickets.length})
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              WhatsApp directo, correo técnico e historial de casos
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSubTab('flow')}
          className={`p-4 rounded-2xl border text-left flex items-center gap-3.5 transition-colors ${
            subTab === 'flow'
              ? 'bg-white dark:bg-[#0F1E34] border-emerald-500/50 dark:border-[#00E87C]/50 shadow-sm'
              : 'bg-white/55 dark:bg-[#0B1525]/45 border-slate-200/80 dark:border-[#0D1E35] hover:border-emerald-500/35 dark:hover:border-[#00E87C]/35'
          }`}
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-[#00E87C] flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Tendencia de Flujo y Clientes
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Control interno (no DIAN) · $ y %, gastos, cliente top y venta récord
            </p>
          </div>
        </button>
      </div>

      {subTab === 'flow' ? (
        <FlowTrendAnalyticsView
          empresa={resolvedEmpresa}
          sales={sales}
          purchases={purchases}
          products={products}
          customers={customers}
          onInspectSale={onInspectSale}
          onSaveEmpresa={onSaveEmpresa}
          onNotify={onNotify}
        />
      ) : (
        <>
      {/* Direct Channels */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <a
          href={`https://wa.me/${waDigits}?text=${encodeURIComponent(`Hola, necesito soporte con ${empresa?.nombre || 'YA’BI Store'} (${empresaId}).`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] hover:border-emerald-500/50 p-5 flex items-center justify-between gap-4 transition-colors"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-emerald-500/10 text-emerald-500 dark:text-[#00E87C] flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                WhatsApp directo de atención
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {rawPhone} · Abrir chat en WhatsApp
              </p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-emerald-500 shrink-0" />
        </a>

        <a
          href="mailto:soporteyabi@gmail.com?subject=Soporte%20YA%27BI%20Store"
          className="rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] hover:border-[#00C8FF]/50 p-5 flex items-center justify-between gap-4 transition-colors"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#00C8FF]/10 text-[#00C8FF] flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Correo de soporte técnico
              </p>
              <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                soporteyabi@gmail.com
              </p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-[#00C8FF] shrink-0" />
        </a>
      </div>

      {/* New Ticket Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] p-5 space-y-4"
      >
        <div className="flex items-center gap-2">
          <Headphones className="w-4 h-4 text-[#00C8FF]" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">
            Nuevo ticket de soporte
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            required
            value={asunto}
            onChange={(e) => setAsunto(e.target.value)}
            placeholder="Asunto de la solicitud"
            className="sm:col-span-2 h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
          />
          <select
            value={prioridad}
            onChange={(e) => setPrioridad(e.target.value as SupportTicket['prioridad'])}
            className="h-11 px-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white"
          >
            <option value="Baja">Prioridad Baja</option>
            <option value="Media">Prioridad Media</option>
            <option value="Alta">Prioridad Alta</option>
          </select>
        </div>

        <textarea
          required
          rows={3}
          value={mensaje}
          onChange={(e) => setMensaje(e.target.value)}
          placeholder="Describe el caso o requerimiento (ej. migración a Supabase, impresora térmica, inventario)…"
          className="w-full p-3.5 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-slate-50/65 dark:bg-[#070E1A]/50 text-sm text-slate-900 dark:text-white resize-none"
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={sending}
            className="min-h-[44px] px-5 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-sm font-semibold inline-flex items-center gap-2"
          >
            <Send className="w-4 h-4" />
            {sending ? 'Enviando…' : 'Enviar ticket'}
          </button>
        </div>
      </form>

      {/* Tickets History */}
      <div className="rounded-2xl bg-white/65 dark:bg-[#0B1525]/45 border border-slate-200/80 dark:border-[#0D1E35] overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-[#0D1E35]">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Historial de tickets ({tickets.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-[#0D1E35]">
          {tickets.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No has enviado tickets de soporte todavía.
            </p>
          ) : (
            tickets.map((t) => (
              <div key={t.id} className="p-4 sm:p-5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {t.asunto}
                    </p>
                    <p className="text-xs text-slate-400 font-mono">
                      {t.id} · {t.fecha} · Prioridad {t.prioridad}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wider ${
                      t.estado === 'Resuelto' || t.estado === 'Cerrado'
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-[#00E87C]'
                        : t.estado === 'En Proceso'
                        ? 'border-[#00C8FF]/40 bg-[#00C8FF]/10 text-[#00C8FF]'
                        : 'border-amber-500/40 bg-amber-500/10 text-amber-500'
                    }`}
                  >
                    {t.estado}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{t.mensaje}</p>
                {t.respuesta && (
                  <div className="mt-2 p-3 rounded-xl bg-slate-50/65 dark:bg-[#070E1A]/50 border border-slate-200/80 dark:border-[#0D1E35] text-xs text-slate-700 dark:text-slate-300">
                    <span className="font-semibold text-sky-600 dark:text-[#00C8FF]">Respuesta: </span>
                    {t.respuesta}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
};
