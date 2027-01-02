import React from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  ExternalLink,
  Mail,
  MessageCircle,
  Printer,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react';
import type {EmpresaConfig, Sale} from '../types/yabi';
import {formatCOP} from '../utils/format';
import {resolveEmpresaLogo} from '../utils/storeLogo';
import {sanitizePaymentUrl} from '../services/wompiCheckout';

interface ReceiptModalProps {
  sale: Sale | null;
  empresa: EmpresaConfig;
  cashReceived?: number;
  customerEmail?: string;
  onSendEmail?: (email: string, receiptText: string) => Promise<void> | void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  sale,
  empresa,
  cashReceived,
  customerEmail,
  onSendEmail,
  onClose,
  onNotify,
}) => {
  if (!sale) return null;

  const storeLogo = resolveEmpresaLogo(empresa);
  const ivaPct = Number(empresa.iva ?? 0);
  const baseGravable = ivaPct > 0 ? Math.round(sale.total / (1 + ivaPct / 100)) : sale.total;
  const ivaValor = ivaPct > 0 ? Math.max(0, sale.total - baseGravable) : 0;
  const change = cashReceived && cashReceived > sale.total ? cashReceived - sale.total : 0;

  const isPending = sale.estado === 'Pendiente';
  const isReturned = sale.estado === 'Devuelta';
  const isCanceled = sale.estado === 'Cancelada';

  const totalLabel = isPending
    ? 'TOTAL A PAGAR'
    : isReturned
    ? 'TOTAL DEVUELTO'
    : isCanceled
    ? 'TOTAL CANCELADO'
    : 'TOTAL PAGADO';

  const shippingFee = Number(sale.envio || 0);
  const productsSubtotal =
    sale.items && sale.items.length > 0
      ? sale.items.reduce((sum, it) => sum + it.precio * it.qty, 0)
      : Math.max(0, sale.total - shippingFee + sale.desc);

  const receiptText = [
    `${empresa.nombre}`,
    empresa.nit ? `NIT: ${empresa.nit}` : '',
    empresa.direccion ? `Dir: ${empresa.direccion}` : '',
    empresa.ciudad ? empresa.ciudad : '',
    empresa.telefono ? `Tel: ${empresa.telefono}` : '',
    `Comprobante ${sale.orden} · ${sale.fecha} ${sale.hora || ''}`,
    `Canal: ${sale.origen || 'POS'}`,
    `Cliente: ${sale.cliente}`,
    isPending
      ? sale.pago === 'Efectivo'
        ? 'Pago: Contra entrega / al recoger en tienda (Por cobrar)'
        : `Pago: ${sale.pago} (Pendiente - Enviar soporte)`
      : `Pago: ${sale.pago} (${sale.estado})`,
    (isReturned || isCanceled) && sale.motivoDevolucion
      ? `Motivo: ${sale.motivoDevolucion}`
      : '',
    sale.notas ? `Entrega: ${sale.notas}` : '',
    sale.transportadora
      ? `Envío: ${sale.transportadora}${sale.guia ? ` · Guía ${sale.guia}` : ''}`
      : '',
    '----------------------------',
    ...(sale.items && sale.items.length > 0
      ? sale.items.map((it) => `${it.qty}x ${it.nombre} - ${formatCOP(it.precio * it.qty)}`)
      : [`${sale.qty}x ${sale.producto} - ${formatCOP(productsSubtotal)}`]),
    '----------------------------',
    sale.desc > 0 ? `Descuento: -${formatCOP(sale.desc)}` : '',
    shippingFee > 0
      ? `Domicilio / Envío${sale.ciudadDestino ? ` (${sale.ciudadDestino})` : ''}: ${formatCOP(shippingFee)}`
      : '',
    ...(ivaPct > 0
      ? [`Base gravable: ${formatCOP(baseGravable)}`, `IVA (${ivaPct}%): ${formatCOP(ivaValor)}`]
      : ['Régimen: No responsable de IVA']),
    `${totalLabel}: ${formatCOP(sale.total)}`,
    ...(cashReceived && cashReceived > 0 && sale.pago === 'Efectivo' && !isPending
      ? [
          `Efectivo recibido: ${formatCOP(cashReceived)}`,
          `Valor a devolver (Cambio): ${formatCOP(change)}`,
        ]
      : []),
  ]
    .filter(Boolean)
    .join('\n');

  const rawWaDigits = (empresa.whatsapp || empresa.telefono || '').replace(/\D/g, '');
  const waDigits =
    rawWaDigits.length === 10 && rawWaDigits.startsWith('3') ? `57${rawWaDigits}` : rawWaDigits;
  const waMessage =
    isPending && sale.pago === 'Efectivo'
      ? `Hola ${empresa.nombre}, confirmo mi pedido contra entrega / retiro en tienda:\n\n${receiptText}`
      : isPending
      ? `Hola ${empresa.nombre}, adjunto soporte de pago para confirmar mi pedido:\n\n${receiptText}`
      : `Hola ${empresa.nombre}, adjunto confirmación de mi pedido:\n\n${receiptText}`;
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(waMessage)}`
    : null;
  const safePayLink = isPending ? sanitizePaymentUrl(empresa.wompiLink) : null;
  const payLinkLabel = safePayLink
    ? /bold\.co/i.test(safePayLink)
      ? 'Pagar en línea con Bold'
      : /mercadopago|mpago/i.test(safePayLink)
      ? 'Pagar en línea con Mercado Pago'
      : /wompi/i.test(safePayLink)
      ? 'Pagar ahora por Wompi'
      : 'Pagar en línea ahora'
    : 'Pagar en línea ahora';

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(receiptText);
      onNotify('Recibo copiado para compartir por WhatsApp');
    } catch {
      onNotify('Recibo listo para imprimir');
    }
  };

  const handlePrintReceipt = () => {
    document.body.classList.add('yabi-printing-doc');
    const cleanup = () => {
      document.body.classList.remove('yabi-printing-doc');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#233345]/55 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-[#FBF8F3] dark:bg-[#1E2A38] border border-[#DFD4C3] dark:border-[#324256] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DFD4C3] dark:border-[#324256] bg-[#F3ECE1]/65">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                isPending
                  ? 'bg-amber-500/15 text-amber-700'
                  : isReturned
                  ? 'bg-purple-500/15 text-purple-700'
                  : isCanceled
                  ? 'bg-rose-500/15 text-rose-700'
                  : 'bg-[#2E6F56]/15 text-[#2E6F56]'
              }`}
            >
              {isPending ? (
                <Clock className="w-4 h-4" />
              ) : isReturned ? (
                <RotateCcw className="w-4 h-4" />
              ) : isCanceled ? (
                <AlertCircle className="w-4 h-4" />
              ) : (
                <Check className="w-4 h-4" />
              )}
            </div>
            <div>
              <h3 className="text-base font-bold text-[#233345] dark:text-[#FBF8F3]">
                {isPending
                  ? `Pedido reservado ${sale.orden}`
                  : isReturned
                  ? `Devolución ${sale.orden}`
                  : isCanceled
                  ? `Orden cancelada ${sale.orden}`
                  : `Comprobante ${sale.orden}`}
              </h3>
              <p className="text-xs text-[#556577] dark:text-[#B8C6D6] font-mono tabular-nums">
                {sale.origen || 'POS'} · {sale.estado}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#556577] hover:bg-[#E8DEC9]/60 transition-colors"
            aria-label="Cerrar recibo"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
          <div
            id="yabi-print-target"
            className="bg-[#F7F3EC] dark:bg-[#16202C] border border-[#DFD4C3] dark:border-[#324256] rounded-xl p-4 space-y-3 font-mono text-xs"
          >
            <div className="text-center border-b border-dashed border-[#DFD4C3] dark:border-[#324256] pb-3">
              {storeLogo && (
                <div className="w-20 h-20 mx-auto mb-2.5 rounded-full border-2 border-[#DFD4C3] bg-[#FBF8F3] shadow-sm overflow-hidden flex items-center justify-center">
                  <img
                    src={storeLogo}
                    alt={`Logo ${empresa.nombre}`}
                    className="w-full h-full object-cover scale-[1.06]"
                  />
                </div>
              )}
              <p className="text-sm font-bold text-[#233345] dark:text-[#FBF8F3] font-sans">
                {empresa.nombre}
              </p>
              {empresa.nit && (
                <p className="text-[#556577] dark:text-[#B8C6D6]">NIT {empresa.nit}</p>
              )}
              {empresa.direccion && (
                <p className="text-[#556577] dark:text-[#B8C6D6]">{empresa.direccion}</p>
              )}
              {empresa.ciudad && (
                <p className="text-[#556577] dark:text-[#B8C6D6]">{empresa.ciudad}</p>
              )}
              {empresa.telefono && (
                <p className="text-[#556577] dark:text-[#B8C6D6]">Tel {empresa.telefono}</p>
              )}
              <p className="text-[#556577] dark:text-[#B8C6D6] mt-1">
                Comprobante {sale.orden} · {sale.fecha} {sale.hora ? `· ${sale.hora}` : ''}
              </p>
            </div>

            <div className="space-y-1 text-[#556577] dark:text-[#D5E2F0]">
              <div className="flex justify-between gap-2">
                <span>Cliente</span>
                <span className="font-medium text-[#233345] dark:text-[#FBF8F3] truncate max-w-[200px]">
                  {sale.cliente}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Medio de pago</span>
                <span className="font-medium text-[#233345] dark:text-[#FBF8F3]">{sale.pago}</span>
              </div>
              {sale.notas && (
                <div className="flex justify-between gap-2">
                  <span>Entrega</span>
                  <span className="font-medium text-[#5A738E] dark:text-[#D5E2F0] text-right max-w-[210px]">
                    {sale.notas}
                  </span>
                </div>
              )}
              {(sale.transportadora || sale.guia) && (
                <div className="flex justify-between gap-2">
                  <span>Guía envío</span>
                  <span className="font-medium text-[#233345] dark:text-[#FBF8F3] text-right">
                    {sale.transportadora || ''} {sale.guia ? `· ${sale.guia}` : ''}
                  </span>
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-[#DFD4C3] dark:border-[#324256] pt-3 space-y-2">
              {sale.items && sale.items.length > 0 ? (
                sale.items.map((item, idx) => (
                  <div key={`${item.productoId}-${idx}`} className="flex justify-between gap-2">
                    <span className="text-[#233345] dark:text-[#E7EEF6]">
                      {item.qty}x {item.nombre}
                    </span>
                    <span className="tabular-nums font-medium text-[#233345] dark:text-[#FBF8F3] shrink-0">
                      {formatCOP(item.precio * item.qty)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="flex justify-between gap-2">
                  <span className="text-[#233345] dark:text-[#E7EEF6]">
                    {sale.qty}x {sale.producto}
                  </span>
                  <span className="tabular-nums font-medium text-[#233345] dark:text-[#FBF8F3] shrink-0">
                    {formatCOP(sale.total)}
                  </span>
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-[#DFD4C3] dark:border-[#324256] pt-3 space-y-1">
              {sale.desc > 0 && (
                <div className="flex justify-between text-[#556577]">
                  <span>Descuento</span>
                  <span className="tabular-nums">-{formatCOP(sale.desc)}</span>
                </div>
              )}
              {shippingFee > 0 && (
                <>
                  <div className="flex justify-between text-[#556577]">
                    <span>Subtotal productos</span>
                    <span className="tabular-nums">{formatCOP(productsSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-[#233345] font-medium">
                    <span>
                      Domicilio / Envío
                      {sale.ciudadDestino ? ` (${sale.ciudadDestino})` : ''}
                      {sale.distanciaKm && sale.distanciaKm > 0
                        ? ` · ~${sale.distanciaKm} km`
                        : ''}
                    </span>
                    <span className="tabular-nums">{formatCOP(shippingFee)}</span>
                  </div>
                </>
              )}
              {ivaPct > 0 ? (
                <>
                  <div className="flex justify-between text-[#556577]">
                    <span>Base gravable</span>
                    <span className="tabular-nums">{formatCOP(baseGravable)}</span>
                  </div>
                  <div className="flex justify-between text-[#556577]">
                    <span>IVA ({ivaPct}%)</span>
                    <span className="tabular-nums">{formatCOP(ivaValor)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-[#556577]">
                  <span>Régimen fiscal</span>
                  <span className="font-medium text-[#233345]">
                    No responsable de IVA
                  </span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-[#233345] dark:text-[#FBF8F3] pt-1">
                <span>{totalLabel}</span>
                <span className="tabular-nums">{formatCOP(sale.total)}</span>
              </div>
              {cashReceived && cashReceived > 0 && !isPending && (
                <>
                  <div className="flex justify-between text-[#556577]">
                    <span>Efectivo recibido</span>
                    <span className="tabular-nums">{formatCOP(cashReceived)}</span>
                  </div>
                  <div className="flex justify-between text-[#2E6F56] font-semibold">
                    <span>Valor a devolver (Cambio)</span>
                    <span className="tabular-nums">{formatCOP(change)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#DFD4C3] bg-[#E7EEF6]/65 px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#556577]">
                Código para seguimiento del pedido
              </p>
              <p className="font-mono font-bold text-sm text-[#233345] tabular-nums">
                {sale.orden}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(sale.orden);
                  onNotify(`Código ${sale.orden} copiado`);
                } catch {
                  onNotify(sale.orden);
                }
              }}
              className="min-h-[32px] px-3 rounded-lg bg-[#FBF8F3] border border-[#DFD4C3] text-[11px] font-semibold text-[#233345] hover:border-[#8AA1B8] shrink-0"
            >
              Copiar código
            </button>
          </div>

          {(isReturned || isCanceled) && (
            <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-purple-700">
                {isReturned ? 'Devolución registrada' : 'Orden cancelada'}
                {sale.stockReingresado ? ' · Unidades devueltas al inventario' : ''}
              </p>
              {sale.motivoDevolucion && (
                <p className="text-[#556577]">
                  Motivo: {sale.motivoDevolucion}
                </p>
              )}
            </div>
          )}

          {isPending && sale.pago === 'Efectivo' && (
            <div className="rounded-xl border border-[#2E6F56]/30 bg-[#2E6F56]/10 p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold text-[#2E6F56]">
                Pedido confirmado · Pago al recibir o retirar ({formatCOP(sale.total)})
              </p>
              <p className="text-[11px] leading-relaxed text-[#233345]">
                Pagarás <strong>{formatCOP(sale.total)}</strong> al momento de la entrega o retiro en tienda. Conserva el código <strong>{sale.orden}</strong> para consultar el estado de tu despacho en <strong>Seguir pedido</strong>.
              </p>
            </div>
          )}

          {isPending && sale.pago !== 'Efectivo' && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2 text-xs">
              <p className="font-semibold text-amber-800">
                Pago requerido para despachar ({formatCOP(sale.total)})
              </p>
              <p className="text-[11px] leading-relaxed text-[#233345]">
                Para procesar y hacer el envío de tu pedido, realiza el pago con los datos de abajo (o usa el enlace de pago en línea) y pulsa <strong>Enviar ticket por WhatsApp</strong>.
              </p>
              {empresa.nequiNumero && (
                <div className="flex items-center justify-between gap-2 text-[#233345] pt-1">
                  <span>
                    <strong>Nequi:</strong> {empresa.nequiNumero}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(empresa.nequiNumero || '');
                        onNotify('Nequi copiado');
                      } catch {
                        onNotify(empresa.nequiNumero || '');
                      }
                    }}
                    className="px-2 py-1 rounded-md bg-[#FBF8F3] border border-[#DFD4C3] text-[10px] font-semibold shrink-0"
                  >
                    Copiar
                  </button>
                </div>
              )}
              {empresa.llaveBreB && (
                <div className="flex items-center justify-between gap-2 text-[#233345]">
                  <span>
                    <strong>Llave Nequi / Bre-B:</strong> {empresa.llaveBreB}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(empresa.llaveBreB || '');
                        onNotify('Llave copiada');
                      } catch {
                        onNotify(empresa.llaveBreB || '');
                      }
                    }}
                    className="px-2 py-1 rounded-md bg-[#FBF8F3] border border-[#DFD4C3] text-[10px] font-semibold shrink-0"
                  >
                    Copiar
                  </button>
                </div>
              )}
              {empresa.bancoInfo && (
                <div className="flex items-center justify-between gap-2 text-[#233345]">
                  <span>
                    <strong>Bancolombia / Cuenta:</strong> {empresa.bancoInfo}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(empresa.bancoInfo || '');
                        onNotify('Cuenta copiada');
                      } catch {
                        onNotify(empresa.bancoInfo || '');
                      }
                    }}
                    className="px-2 py-1 rounded-md bg-[#FBF8F3] border border-[#DFD4C3] text-[10px] font-semibold shrink-0"
                  >
                    Copiar
                  </button>
                </div>
              )}
              {safePayLink && (
                <a
                  href={safePayLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[42px] px-4 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  {payLinkLabel}
                </a>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[#DFD4C3] bg-[#F3ECE1]/60 flex flex-wrap gap-2 pb-safe">
          <button
            type="button"
            onClick={handleCopyText}
            className="flex-1 min-w-[96px] min-h-[44px] px-3 py-2.5 rounded-full border border-[#DFD4C3] bg-[#FBF8F3] text-xs sm:text-sm font-medium text-[#233345] hover:bg-[#E8DEC9] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            Copiar
          </button>
          {onSendEmail && customerEmail && customerEmail.includes('@') && (
            <button
              type="button"
              onClick={() => onSendEmail(customerEmail, receiptText)}
              className="flex-1 min-w-[96px] min-h-[44px] px-3 py-2.5 rounded-full border border-[#8AA1B8]/50 bg-[#E7EEF6] text-[#233345] text-xs sm:text-sm font-semibold hover:bg-[#D5E2F0] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Mail className="w-4 h-4" />
              Correo
            </button>
          )}
          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[140px] min-h-[44px] px-3 py-2.5 rounded-full bg-[#2E6F56] hover:bg-[#245844] text-[#FBF8F3] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              {isPending && sale.pago !== 'Efectivo' ? 'Enviar ticket WhatsApp' : 'WhatsApp'}
            </a>
          )}
          <button
            type="button"
            onClick={handlePrintReceipt}
            className="flex-1 min-w-[100px] min-h-[44px] px-3 py-2.5 rounded-full bg-[#233345] hover:bg-[#5A738E] text-[#FBF8F3] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Imprimir
          </button>
        </div>
      </div>
    </div>
  );
};
