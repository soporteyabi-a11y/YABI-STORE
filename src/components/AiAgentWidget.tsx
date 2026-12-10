import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  Bot,
  Check,
  Copy,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {Product} from '../types/yabi';
import {
  askAiAgent,
  type AdminAiContext,
  type AiAgentMode,
  type AiHistoryTurn,
  type StorefrontAiContext,
} from '../services/aiAgent';
import {formatCOP} from '../utils/format';
import {ProductImage} from './ProductImage';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  recommendedProductIds?: string[];
  copyDraft?: string;
  suggestedFollowUps?: string[];
  isError?: boolean;
}

interface AiAgentWidgetProps {
  mode: AiAgentMode;
  empresaNombre: string;
  storefrontContext?: StorefrontAiContext;
  adminContext?: AdminAiContext;
  products?: Product[];
  onAddToCart?: (product: Product) => void;
  onOpenAiCenter?: () => void;
  onNotify?: (msg: string, tone?: 'success' | 'info' | 'error') => void;
  hasFloatingWhatsapp?: boolean;
  hidden?: boolean;
}

const STOREFRONT_QUICK_PROMPTS = [
  '¿Qué productos me recomiendas?',
  'Compara dos productos disponibles de la tienda',
  '¿Cuánto vale el envío y desde cuánto es gratis?',
  '¿Tienen cupón de descuento activo?',
];

const ADMIN_QUICK_PROMPTS = [
  'Resume mis ventas y flujo neto del mes',
  '¿Qué productos tienen stock bajo para reponer?',
  'Redacta un post corto para Instagram y WhatsApp',
  '¿Quién es mi cliente estrella y cuál fue la venta más alta?',
];

export const AiAgentWidget: React.FC<AiAgentWidgetProps> = ({
  mode,
  empresaNombre,
  storefrontContext,
  adminContext,
  products = [],
  onAddToCart,
  onOpenAiCenter,
  onNotify,
  hasFloatingWhatsapp = false,
  hidden = false,
}) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      map.set(p.id, p);
    }
    return map;
  }, [products]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (panelRef.current && !panelRef.current.contains(target)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  if (hidden) return null;

  const quickPrompts =
    mode === 'storefront' ? STOREFRONT_QUICK_PROMPTS : ADMIN_QUICK_PROMPTS;

  const handleSend = async (rawText?: string) => {
    const trimmed = (rawText ?? input).trim();
    if (!trimmed || loading) return;

    const contextPayload = mode === 'storefront' ? storefrontContext : adminContext;
    if (!contextPayload) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    const history: AiHistoryTurn[] = messages
      .filter((m) => !m.isError)
      .slice(-8)
      .map((m) => ({role: m.role, text: m.text}));

    setMessages((prev) => [...prev, userMsg]);
    if (!rawText) setInput('');
    setLoading(true);

    try {
      const resp = await askAiAgent({
        mode,
        message: trimmed,
        history,
        context: contextPayload,
      });

      const modelMsg: ChatMessage = {
        id: `m_${Date.now()}`,
        role: 'model',
        text: resp.reply,
        recommendedProductIds: resp.recommendedProductIds,
        copyDraft: resp.copyDraft,
        suggestedFollowUps: resp.suggestedFollowUps,
      };
      setMessages((prev) => [...prev, modelMsg]);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No se pudo consultar al asistente en este momento.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'model',
          text: msg,
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyDraft = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(msgId);
      onNotify?.('Texto copiado al portapapeles', 'success');
      setTimeout(() => setCopiedId((prev) => (prev === msgId ? null : prev)), 2000);
    } catch {
      onNotify?.('No se pudo copiar automáticamente', 'error');
    }
  };

  const triggerButton =
    mode === 'admin' ? (
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Abrir Copiloto IA de negocio"
        className={`min-h-[36px] px-3 rounded-lg border text-[11px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
          open
            ? 'border-[#00C8FF] bg-sky-500/15 text-sky-700 dark:text-[#00C8FF]'
            : 'border-slate-200/80 dark:border-[#0D1E35] bg-white/65 dark:bg-[#0B1525]/50 text-slate-700 dark:text-slate-200 hover:border-[#00C8FF]'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5 text-[#00C8FF]" />
        <span className="hidden sm:inline">Copiloto IA</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Abrir asistente de compras"
        className={`fixed right-3.5 ${
          hasFloatingWhatsapp ? 'bottom-32 lg:bottom-16' : 'bottom-20 lg:bottom-5'
        } z-30 h-10 px-3.5 rounded-full bg-slate-900 dark:bg-[#00C8FF] text-white dark:text-[#050A14] shadow-lg shadow-slate-950/25 border border-slate-700/60 dark:border-[#00C8FF]/40 text-xs font-bold inline-flex items-center gap-1.5 hover:scale-[1.02] active:scale-95 transition-transform`}
      >
        <Sparkles className="w-3.5 h-3.5 text-[#00C8FF] dark:text-[#050A14]" />
        <span>Asistente</span>
      </button>
    );

  return (
    <div ref={panelRef} className={mode === 'admin' ? 'relative' : ''}>
      {triggerButton}

      {open && (
        <div
          role="dialog"
          aria-label={
            mode === 'storefront'
              ? `Asistente de tienda ${empresaNombre}`
              : `Copiloto operativo ${empresaNombre}`
          }
          className={`fixed z-50 flex flex-col bg-white dark:bg-[#0B1525] border border-slate-200 dark:border-[#0D1E35] shadow-2xl overflow-hidden ${
            mode === 'admin'
              ? 'right-3 sm:right-5 top-16 w-[calc(100vw-24px)] sm:w-[410px] max-h-[calc(100vh-88px)] rounded-2xl'
              : 'right-3 sm:right-4 bottom-32 lg:bottom-20 w-[calc(100vw-24px)] sm:w-[390px] max-h-[72vh] rounded-2xl'
          }`}
        >
          {/* Header */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#0D1E35] bg-slate-50/90 dark:bg-[#070E1A]/90 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
                <Bot className="w-4 h-4 text-sky-600 dark:text-[#00C8FF]" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {mode === 'storefront'
                    ? `Vendedor Virtual · ${empresaNombre}`
                    : `Copiloto IA · ${empresaNombre}`}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {mode === 'storefront'
                    ? 'Atención 24/7 · Catálogo real, envíos y cupones'
                    : 'Operación, flujo neto y textos comerciales'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {mode === 'admin' && onOpenAiCenter && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenAiCenter();
                  }}
                  className="h-7 px-2 rounded-lg border border-sky-500/35 bg-sky-500/10 text-[10px] font-bold text-sky-700 dark:text-[#00C8FF] whitespace-nowrap"
                >
                  Centro IA
                </button>
              )}
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  title="Limpiar conversación"
                  aria-label="Limpiar conversación"
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar asistente"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Messages Body */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-3.5 space-y-3 min-h-[220px] max-h-[420px]"
          >
            {messages.length === 0 ? (
              <div className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#070E1A] border border-slate-200/80 dark:border-[#0D1E35] text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {mode === 'storefront'
                    ? `Hola, te ayudo a encontrar productos en ${empresaNombre}, calcular cuánto falta para envío gratis o revisar el cupón vigente.`
                    : `Hola, puedo analizar tus ventas, flujo neto, productos con stock bajo o redactar textos listos para redes sociales de ${empresaNombre}.`}
                </div>

                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-0.5">
                    Consultas rápidas
                  </p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSend(prompt)}
                        className="w-full text-left px-3 py-2 rounded-xl border border-slate-200/80 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A]/60 hover:border-[#00C8FF] text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-2 ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] font-medium rounded-br-sm'
                        : msg.isError
                        ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300 rounded-bl-sm'
                        : 'bg-slate-100 dark:bg-[#070E1A] border border-slate-200/80 dark:border-[#0D1E35] text-slate-800 dark:text-slate-100 rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {/* Storefront recommended products */}
                  {mode === 'storefront' &&
                    msg.recommendedProductIds &&
                    msg.recommendedProductIds.length > 0 && (
                      <div className="w-full space-y-1.5">
                        {msg.recommendedProductIds.map((pid) => {
                          const prod = productMap.get(pid);
                          if (!prod) return null;
                          return (
                            <div
                              key={prod.id}
                              className="flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A]"
                            >
                              <ProductImage
                                src={prod.img || prod.imgs?.[0]}
                                alt={prod.nombre}
                                category={prod.cat}
                                className="w-11 h-11 rounded-lg shrink-0"
                                fit="contain"
                                flush
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                                  {prod.nombre}
                                </p>
                                <p className="text-[11px] font-mono font-bold text-sky-600 dark:text-[#00C8FF]">
                                  {formatCOP(prod.precio)}
                                  <span className="ml-1.5 font-sans font-normal text-slate-400">
                                    · {prod.stock > 0 ? `${prod.stock} disp.` : 'Agotado'}
                                  </span>
                                </p>
                              </div>
                              {onAddToCart && prod.stock > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onAddToCart(prod)}
                                  className="min-h-[32px] px-2.5 rounded-lg bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-[11px] font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition-transform"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Agregar
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                  {/* Admin copyDraft card */}
                  {mode === 'admin' && msg.copyDraft && (
                    <div className="w-full rounded-xl border border-sky-500/30 bg-sky-500/5 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-sky-700 dark:text-[#00C8FF]">
                          Texto sugerido para publicar
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyDraft(msg.id, msg.copyDraft || '')}
                          className="min-h-[28px] px-2.5 rounded-lg border border-sky-500/30 bg-white dark:bg-[#0B1525] text-[11px] font-bold text-sky-700 dark:text-[#00C8FF] inline-flex items-center gap-1"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check className="w-3 h-3" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copiar
                            </>
                          )}
                        </button>
                      </div>
                      <p className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {msg.copyDraft}
                      </p>
                    </div>
                  )}

                  {/* Follow-up suggestions */}
                  {msg.suggestedFollowUps &&
                    msg.suggestedFollowUps.length > 0 &&
                    !loading && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {msg.suggestedFollowUps.map((q) => (
                          <button
                            key={q}
                            type="button"
                            onClick={() => handleSend(q)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A] hover:border-[#00C8FF] text-[11px] font-medium text-slate-600 dark:text-slate-300 text-left transition-colors"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-1 py-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00C8FF]" />
                <span>Consultando…</span>
              </div>
            )}
          </div>

          {/* Input Footer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-3 border-t border-slate-200 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/80 flex items-center gap-2 shrink-0"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                mode === 'storefront'
                  ? 'Pregunta por productos, envíos o cupón…'
                  : 'Pregunta por flujo, stock o pide un texto…'
              }
              maxLength={600}
              className="flex-1 h-10 px-3 rounded-xl border border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#00C8FF]"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Enviar consulta"
              className="h-10 w-10 rounded-xl bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] flex items-center justify-center shrink-0 disabled:opacity-40 active:scale-95 transition-all"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
