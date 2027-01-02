import React, {useState} from 'react';
import {ExternalLink, Headphones, Mail, MessageSquare, Send} from 'lucide-react';
import type {EmpresaConfig, SupportTicket, UserProfile} from '../types/yabi';
import {genId, todayISO} from '../utils/format';

interface SupportViewProps {
  empresaId: string;
  empresa?: EmpresaConfig;
  userProfile: UserProfile | null;
  tickets: SupportTicket[];
  onCreateTicket: (ticket: SupportTicket) => Promise<void>;
}

export const SupportView: React.FC<SupportViewProps> = ({
  empresaId,
  empresa,
  userProfile,
  tickets,
  onCreateTicket,
}) => {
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

  return (
    <div className="space-y-6 pb-24 lg:pb-8 max-w-5xl">
      {/* Direct Channels */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <a
          href={`https://wa.me/${waDigits}?text=${encodeURIComponent(`Hola, necesito soporte con ${empresa?.nombre || 'YA’BI Store'} (${empresaId}).`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] hover:border-[#2E6F56] p-5 flex items-center justify-between gap-4 transition-colors shadow-xs"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#2E6F56]/12 text-[#2E6F56] flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#233345]">
                WhatsApp directo de atención
              </p>
              <p className="text-xs text-[#556577] truncate">
                {rawPhone} · Abrir chat en WhatsApp
              </p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-[#2E6F56] shrink-0" />
        </a>

        <a
          href="mailto:soporteyabi@gmail.com?subject=Soporte%20YA%27BI%20Store"
          className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] hover:border-[#8AA1B8] p-5 flex items-center justify-between gap-4 transition-colors shadow-xs"
        >
          <div className="flex items-center gap-4 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#E7EEF6] border border-[#8AA1B8]/40 text-[#233345] flex items-center justify-center shrink-0">
              <Mail className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#233345]">
                Correo de soporte técnico
              </p>
              <p className="text-xs font-mono text-[#556577] truncate">
                soporteyabi@gmail.com
              </p>
            </div>
          </div>
          <ExternalLink className="w-4 h-4 text-[#5A738E] shrink-0" />
        </a>
      </div>

      {/* New Ticket Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] p-5 space-y-4 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Headphones className="w-4 h-4 text-[#5A738E]" />
          <h2 className="font-display text-base font-bold text-[#233345]">
            Nuevo ticket de soporte
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            required
            value={asunto}
            onChange={(e) => setAsunto(e.target.value)}
            placeholder="Asunto de la solicitud"
            className="sm:col-span-2 h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
          />
          <select
            value={prioridad}
            onChange={(e) => setPrioridad(e.target.value as SupportTicket['prioridad'])}
            className="h-11 px-3.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] focus:outline-none focus:border-[#8AA1B8]"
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
          className="w-full p-3.5 rounded-xl border border-[#DFD4C3] bg-[#FBF8F3] text-sm text-[#233345] placeholder:text-[#556577] resize-none focus:outline-none focus:border-[#8AA1B8]"
        />

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={sending}
            className="min-h-[44px] px-5 rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
          >
            <Send className="w-4 h-4" />
            {sending ? 'Enviando…' : 'Enviar ticket'}
          </button>
        </div>
      </form>

      {/* Tickets History */}
      <div className="rounded-2xl bg-[#F7F3EC] border border-[#DFD4C3] overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1]/60">
          <h3 className="font-display text-sm font-bold text-[#233345]">
            Historial de tickets ({tickets.length})
          </h3>
        </div>
        <div className="divide-y divide-[#DFD4C3]">
          {tickets.length === 0 ? (
            <p className="py-10 text-center text-sm text-[#556577]">
              No has enviado tickets de soporte todavía.
            </p>
          ) : (
            tickets.map((t) => (
              <div key={t.id} className="p-4 sm:p-5 space-y-2 bg-[#FBF8F3]/60">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#233345]">
                      {t.asunto}
                    </p>
                    <p className="text-xs text-[#556577] font-mono">
                      {t.id} · {t.fecha} · Prioridad {t.prioridad}
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded border text-[10px] font-bold uppercase tracking-wider ${
                      t.estado === 'Resuelto' || t.estado === 'Cerrado'
                        ? 'border-[#2E6F56]/35 bg-[#2E6F56]/10 text-[#2E6F56]'
                        : t.estado === 'En Proceso'
                        ? 'border-[#8AA1B8]/50 bg-[#E7EEF6] text-[#233345]'
                        : 'border-[#9A6B26]/35 bg-[#9A6B26]/10 text-[#9A6B26]'
                    }`}
                  >
                    {t.estado}
                  </span>
                </div>
                <p className="text-xs text-[#556577]">{t.mensaje}</p>
                {t.respuesta && (
                  <div className="mt-2 p-3 rounded-xl bg-[#F3ECE1]/60 border border-[#DFD4C3] text-xs text-[#233345]">
                    <span className="font-semibold text-[#5A738E]">Respuesta: </span>
                    {t.respuesta}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
