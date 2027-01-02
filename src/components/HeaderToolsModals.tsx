import React, {useMemo, useState} from 'react';
import {Camera, Mail, Search, ShoppingCart, X} from 'lucide-react';
import type {EmailLog, Product} from '../types/yabi';
import {formatCOP} from '../utils/format';
import {CameraBarcodeScanner} from './CameraBarcodeScanner';
import {ProductImage} from './ProductImage';

interface ScannerModalProps {
  open: boolean;
  products: Product[];
  onClose: () => void;
  onSelectProductToPos: (product: Product) => void;
}

export const ScannerModal: React.FC<ScannerModalProps> = ({
  open,
  products,
  onClose,
  onSelectProductToPos,
}) => {
  const [code, setCode] = useState('');

  const matches = useMemo(() => {
    const q = code.trim().toLowerCase();
    if (!q) return products.slice(0, 5);
    return products.filter(
      (p) =>
        p.sku.toLowerCase().includes(q) ||
        p.nombre.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
    );
  }, [code, products]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/45 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1]/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#5A738E]" />
            <h3 className="font-display text-base font-bold text-[#233345]">
              Escáner de cámara y SKU
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#556577] hover:text-[#233345]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 pb-safe">
          <CameraBarcodeScanner
            onDetected={(scanned) => {
              setCode(scanned);
              const exact = products.find(
                (p) =>
                  p.sku.toLowerCase() === scanned.toLowerCase() ||
                  p.id.toLowerCase() === scanned.toLowerCase()
              );
              if (exact) {
                onSelectProductToPos(exact);
                onClose();
              }
            }}
          />

          <div className="relative">
            <Search className="w-4 h-4 text-[#556577] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Escanea código de barras o escribe SKU (ej. ROP-001)…"
              className="w-full h-11 pl-10 pr-4 rounded-xl border border-[#DFD4C3] bg-[#F7F3EC] font-mono text-sm text-[#233345] placeholder:text-[#556577] focus:outline-none focus:border-[#8AA1B8]"
            />
          </div>

          <div className="divide-y divide-[#DFD4C3] max-h-64 overflow-y-auto">
            {matches.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#556577]">
                No se encontró ningún producto con ese código.
              </p>
            ) : (
              matches.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProductImage
                      src={p.imgs?.[0] || p.img}
                      alt={p.nombre}
                      category={p.cat}
                      className="w-10 h-10 rounded-lg shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#233345] truncate">
                        {p.nombre}
                      </p>
                      <p className="text-xs font-mono text-[#556577]">
                        {p.sku} · Stock {p.stock} · {formatCOP(p.precio)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onSelectProductToPos(p);
                      onClose();
                    }}
                    className="min-h-[38px] px-3 rounded-xl bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <ShoppingCart className="w-3.5 h-3.5" />
                    Ir a POS
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface EmailsModalProps {
  open: boolean;
  emails: EmailLog[];
  onClose: () => void;
}

export const EmailsModal: React.FC<EmailsModalProps> = ({open, emails, onClose}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/45 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-lg bg-[#FBF8F3] border border-[#DFD4C3] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-[#DFD4C3] bg-[#F3ECE1]/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 text-[#5A738E]" />
            <h3 className="font-display text-base font-bold text-[#233345]">
              Registro de correos enviados ({emails.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center text-[#556577] hover:text-[#233345]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 divide-y divide-[#DFD4C3] max-h-96 overflow-y-auto pb-safe">
          {emails.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#556577]">
              No hay correos enviados recientemente.
            </p>
          ) : (
            emails.map((em) => (
              <div key={em.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#233345] truncate">
                    {em.asunto}
                  </p>
                  <p className="text-xs font-mono text-[#556577] truncate mt-0.5">
                    Para: {em.para} · {em.fecha}
                  </p>
                  {em.detalle && (
                    <p className="text-[11px] text-[#556577] truncate mt-0.5">
                      {em.detalle}
                    </p>
                  )}
                </div>
                <div className="shrink-0 flex flex-col items-end gap-1">
                  <span className="px-2 py-0.5 rounded border border-[#8AA1B8]/40 bg-[#E7EEF6] text-[#233345] text-[10px] font-bold uppercase">
                    {em.tipo}
                  </span>
                  {em.estado && (
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                        em.estado === 'enviado'
                          ? 'bg-[#2E6F56]/15 text-[#2E6F56]'
                          : em.estado === 'error'
                          ? 'bg-[#BA1A1A]/15 text-[#BA1A1A]'
                          : 'bg-[#E8DEC9] text-[#556577]'
                      }`}
                    >
                      {em.estado === 'enviado'
                        ? 'Enviado'
                        : em.estado === 'error'
                        ? 'Error'
                        : 'Bitácora'}
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
