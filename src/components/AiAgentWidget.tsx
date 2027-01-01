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
  hasMobileBottomBar?: boolean;
  hidden?: boolean;
  storeTheme?: 'azul' | 'gris';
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
  hasMobileBottomBar = false,
  hidden = false,
  storeTheme = 'azul',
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

  const isStore = mode === 'storefront';
  const quickPrompts = isStore ? STOREFRONT_QUICK_PROMPTS : ADMIN_QUICK_PROMPTS;

  const handleSend = async (rawText?: string) => {
    const trimmed = (rawText ?? input).trim();
    if (!trimmed || loading) return;

    const contextPayload = isStore ? storefrontContext : adminContext;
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
        className={`fixed right-4 ${
          hasMobileBottomBar
            ? hasFloatingWhatsapp
              ? 'bottom-[132px] lg:bottom-[76px]'
              : 'bottom-[76px] lg:bottom-5'
            : hasFloatingWhatsapp
            ? 'bottom-[74px] sm:bottom-[76px]'
            : 'bottom-5'
        } z-30 min-h-[42px] px-4 rounded-xl shadow-lg text-xs font-bold inline-flex items-center gap-2 hover:scale-[1.02] active:scale-95 transition-all duration-200 ${
          storeTheme === 'azul'
            ? 'bg-[#073568] hover:bg-[#1266C5] text-white border border-[#1684E8]/40 shadow-[#073568]/25'
            : 'bg-white hover:bg-[#F3F7FC] text-[#073568] border border-[#DCE5F0] shadow-[#073568]/12'
        }`}
      >
        <Sparkles className={`w-4 h-4 ${storeTheme === 'azul' ? 'text-[#22A875]' : 'text-[#1266C5]'}`} />
        <span>Asistente {empresaNombre || "Digital Ya'bi"}</span>
      </button>
    );

  return (
    <div ref={panelRef} className={mode === 'admin' ? 'relative' : ''}>
      {triggerButton}

      {open && (
        <div
          role="dialog"
          aria-label={
            isStore
              ? `Asistente de tienda ${empresaNombre}`
              : `Copiloto operativo ${empresaNombre}`
          }
          className={`fixed z-50 flex flex-col overflow-hidden shadow-2xl ${
            isStore
              ? `right-3 sm:right-4 bottom-24 sm:bottom-24 w-[calc(100vw-24px)] sm:w-[390px] max-h-[72vh] rounded-2xl bg-white border ${
                  storeTheme === 'azul' ? 'border-[#9ED8FB]' : 'border-[#DCE5F0]'
                }`
              : 'right-3 sm:right-5 top-16 w-[calc(100vw-24px)] sm:w-[410px] max-h-[calc(100vh-88px)] rounded-2xl bg-white dark:bg-[#0B1525] border border-slate-200 dark:border-[#0D1E35]'
          }`}
        >
          {/* Header */}
          <div
            className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
              isStore
                ? storeTheme === 'azul'
                  ? 'border-[#073568]/15 bg-gradient-to-r from-[#073568] via-[#1266C5] to-[#1684E8] text-white'
                  : 'border-[#DCE5F0] bg-[#F3F7FC] text-[#073568]'
                : 'border-slate-200 dark:border-[#0D1E35] bg-slate-50/90 dark:bg-[#070E1A]/90'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                  isStore
                    ? storeTheme === 'azul'
                      ? 'bg-white/15 border border-white/25 text-white'
                      : 'bg-[#1266C5]/10 border border-[#1266C5]/20 text-[#1266C5]'
                    : 'bg-sky-500/15 border border-sky-500/30'
                }`}
              >
                <Bot className={`w-4 h-4 ${isStore ? '' : 'text-sky-600 dark:text-[#00C8FF]'}`} />
              </div>
              <div className="min-w-0">
                <p
                  className={`text-xs font-bold truncate ${
                    isStore
                      ? storeTheme === 'azul'
                        ? 'text-white'
                        : 'text-[#073568]'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {isStore
                    ? `Asistente Virtual · ${empresaNombre}`
                    : `Copiloto IA · ${empresaNombre}`}
                </p>
                <p
                  className={`text-[11px] truncate ${
                    isStore
                      ? storeTheme === 'azul'
                        ? 'text-white/80'
                        : 'text-[#556E8A]'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isStore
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
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                    isStore && storeTheme === 'azul'
                      ? 'text-white/80 hover:text-white hover:bg-white/15'
                      : 'text-slate-400 hover:text-rose-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar asistente"
                className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                  isStore && storeTheme === 'azul'
                    ? 'text-white/85 hover:text-white hover:bg-white/15'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                }`}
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
                <div
                  className={`p-3 rounded-xl border text-xs leading-relaxed ${
                    isStore
                      ? 'bg-[#F3F7FC] border-[#DCE5F0] text-[#1E3A5F]'
                      : 'bg-slate-50 dark:bg-[#070E1A] border-slate-200/80 dark:border-[#0D1E35] text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isStore
                    ? `Hola, te ayudo a encontrar productos en ${empresaNombre}, calcular cuánto falta para envío gratis o revisar el cupón vigente.`
                    : `Hola, puedo analizar tus ventas, flujo neto, productos con stock bajo o redactar textos listos para redes sociales de ${empresaNombre}.`}
                </div>

                <div className="space-y-1.5">
                  <p
                    className={`text-[10px] font-bold uppercase tracking-wider px-0.5 ${
                      isStore ? 'text-[#556E8A]' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    Consultas rápidas
                  </p>
                  <div className="grid grid-cols-1 gap-1.5">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => handleSend(prompt)}
                        className={`w-full text-left px-3 py-2 rounded-xl border text-xs font-medium transition-colors ${
                          isStore
                            ? 'border-[#DCE5F0] bg-white hover:border-[#1266C5] hover:bg-[#F3F7FC] text-[#073568]'
                            : 'border-slate-200/80 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A]/60 hover:border-[#00C8FF] text-slate-700 dark:text-slate-200'
                        }`}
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
                        ? isStore
                          ? 'bg-[#1266C5] text-white font-medium rounded-br-sm'
                          : 'bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14] font-medium rounded-br-sm'
                        : msg.isError
                        ? 'bg-rose-50 border border-rose-200 text-rose-700 rounded-bl-sm'
                        : isStore
                        ? 'bg-[#F3F7FC] border border-[#DCE5F0] text-[#073568] rounded-bl-sm'
                        : 'bg-slate-100 dark:bg-[#070E1A] border border-slate-200/80 dark:border-[#0D1E35] text-slate-800 dark:text-slate-100 rounded-bl-sm'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {/* Storefront recommended products */}
                  {isStore &&
                    msg.recommendedProductIds &&
                    msg.recommendedProductIds.length > 0 && (
                      <div className="w-full space-y-1.5">
                        {msg.recommendedProductIds.map((pid) => {
                          const prod = productMap.get(pid);
                          if (!prod) return null;
                          return (
                            <div
                              key={prod.id}
                              className="flex items-center gap-2.5 p-2 rounded-xl border border-[#DCE5F0] bg-white"
                            >
                              <ProductImage
                                src={prod.img || prod.imgs?.[0]}
                                alt={prod.nombre}
                                category={prod.cat}
                                className="w-11 h-11 rounded-lg shrink-0"
                                fit="contain"
                                tone="studio"
                                flush
                              />
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-[#073568] truncate">
                                  {prod.nombre}
                                </p>
                                <p className="text-[11px] font-mono font-bold text-[#1266C5] tabular-nums">
                                  {formatCOP(prod.precio)}
                                  <span className="ml-1.5 font-sans font-normal text-[#556E8A]">
                                    · {prod.stock > 0 ? `${prod.stock} disp.` : 'Agotado'}
                                  </span>
                                </p>
                              </div>
                              {onAddToCart && prod.stock > 0 && (
                                <button
                                  type="button"
                                  onClick={() => onAddToCart(prod)}
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#1266C5] hover:bg-[#1684E8] text-white text-[11px] font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition-all"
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
                            className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium text-left transition-colors ${
                              isStore
                                ? 'border-[#DCE5F0] bg-white hover:border-[#1266C5] text-[#073568]'
                                : 'border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#070E1A] hover:border-[#00C8FF] text-slate-600 dark:text-slate-300'
                            }`}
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
              <div
                className={`flex items-center gap-2 text-xs px-1 py-1 ${
                  isStore ? 'text-[#556E8A]' : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Loader2 className={`w-3.5 h-3.5 animate-spin ${isStore ? 'text-[#1266C5]' : 'text-[#00C8FF]'}`} />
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
            className={`p-3 border-t flex items-center gap-2 shrink-0 ${
              isStore
                ? 'border-[#DCE5F0] bg-[#F3F7FC]'
                : 'border-slate-200 dark:border-[#0D1E35] bg-slate-50/70 dark:bg-[#070E1A]/80'
            }`}
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isStore
                  ? 'Pregunta por productos, envíos o cupón…'
                  : 'Pregunta por flujo, stock o pide un texto…'
              }
              maxLength={600}
              className={`flex-1 h-10 px-3 rounded-xl border text-xs focus:outline-none ${
                isStore
                  ? 'border-[#DCE5F0] bg-white text-[#073568] placeholder:text-[#556E8A] focus:border-[#1266C5]'
                  : 'border-slate-200 dark:border-[#0D1E35] bg-white dark:bg-[#0B1525] text-slate-900 dark:text-white placeholder:text-slate-400 focus:border-[#00C8FF]'
              }`}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Enviar consulta"
              className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 disabled:opacity-40 active:scale-95 transition-all ${
                isStore
                  ? 'bg-[#1266C5] hover:bg-[#1684E8] text-white'
                  : 'bg-sky-600 dark:bg-[#00C8FF] text-white dark:text-[#050A14]'
              }`}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
