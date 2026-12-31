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
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#073568]/55 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full sm:max-w-md bg-white dark:bg-[#0B1525] border border-[#DCE5F0] dark:border-[#0D1E35] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#DCE5F0] dark:border-[#0D1E35]">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                isPending
                  ? 'bg-amber-500/15 text-amber-600'
                  : isReturned
                  ? 'bg-purple-500/15 text-purple-600'
                  : isCanceled
                  ? 'bg-rose-500/15 text-rose-600'
                  : 'bg-[#22A875]/15 text-[#22A875]'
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
              <h3 className="text-base font-bold text-[#073568] dark:text-white">
                {isPending
                  ? `Pedido reservado ${sale.orden}`
                  : isReturned
                  ? `Devolución ${sale.orden}`
                  : isCanceled
                  ? `Orden cancelada ${sale.orden}`
                  : `Comprobante ${sale.orden}`}
              </h3>
              <p className="text-xs text-[#556E8A] dark:text-slate-400 font-mono tabular-nums">
                {sale.origen || 'POS'} · {sale.estado}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#556E8A] hover:bg-[#F3F7FC] dark:hover:bg-[#070E1A] transition-colors"
            aria-label="Cerrar recibo"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[65vh] overflow-y-auto">
          <div
            id="yabi-print-target"
            className="bg-[#F3F7FC] dark:bg-[#070E1A] border border-[#DCE5F0] dark:border-[#0D1E35] rounded-xl p-4 space-y-3 font-mono text-xs"
          >
            <div className="text-center border-b border-dashed border-[#DCE5F0] dark:border-[#0D1E35] pb-3">
              {storeLogo && (
                <div className="w-20 h-20 mx-auto mb-2.5 rounded-full border-2 border-[#BCE3FA] bg-white shadow-sm overflow-hidden flex items-center justify-center">
                  <img
                    src={storeLogo}
                    alt={`Logo ${empresa.nombre}`}
                    className="w-full h-full object-cover scale-[1.06]"
                  />
                </div>
              )}
              <p className="text-sm font-bold text-[#073568] dark:text-white font-sans">
                {empresa.nombre}
              </p>
              {empresa.nit && (
                <p className="text-[#556E8A] dark:text-slate-400">NIT {empresa.nit}</p>
              )}
              {empresa.direccion && (
                <p className="text-[#556E8A] dark:text-slate-400">{empresa.direccion}</p>
              )}
              {empresa.ciudad && (
                <p className="text-[#556E8A] dark:text-slate-400">{empresa.ciudad}</p>
              )}
              {empresa.telefono && (
                <p className="text-[#556E8A] dark:text-slate-400">Tel {empresa.telefono}</p>
              )}
              <p className="text-[#556E8A] dark:text-slate-400 mt-1">
                Comprobante {sale.orden} · {sale.fecha} {sale.hora ? `· ${sale.hora}` : ''}
              </p>
            </div>

            <div className="space-y-1 text-[#1E3A5F] dark:text-slate-300">
              <div className="flex justify-between gap-2">
                <span>Cliente</span>
                <span className="font-medium text-[#073568] dark:text-white truncate max-w-[200px]">
                  {sale.cliente}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span>Medio de pago</span>
                <span className="font-medium text-[#073568] dark:text-white">{sale.pago}</span>
              </div>
              {sale.notas && (
                <div className="flex justify-between gap-2">
                  <span>Entrega</span>
                  <span className="font-medium text-[#1266C5] dark:text-[#00C8FF] text-right max-w-[210px]">
                    {sale.notas}
                  </span>
                </div>
              )}
              {(sale.transportadora || sale.guia) && (
                <div className="flex justify-between gap-2">
                  <span>Guía envío</span>
                  <span className="font-medium text-[#073568] dark:text-white text-right">
                    {sale.transportadora || ''} {sale.guia ? `· ${sale.guia}` : ''}
                  </span>
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-[#DCE5F0] dark:border-[#0D1E35] pt-3 space-y-2">
              {sale.items && sale.items.length > 0 ? (
                sale.items.map((item, idx) => (
                  <div key={`${item.productoId}-${idx}`} className="flex justify-between gap-2">
                    <span className="text-[#1E3A5F] dark:text-slate-200">
                      {item.qty}x {item.nombre}
                    </span>
                    <span className="tabular-nums font-medium text-[#073568] dark:text-white shrink-0">
                      {formatCOP(item.precio * item.qty)}
                    </span>
                  </div>
                ))
              ) : (
                <div className="flex justify-between gap-2">
                  <span className="text-[#1E3A5F] dark:text-slate-200">
                    {sale.qty}x {sale.producto}
                  </span>
                  <span className="tabular-nums font-medium text-[#073568] dark:text-white shrink-0">
                    {formatCOP(sale.total)}
                  </span>
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-[#DCE5F0] dark:border-[#0D1E35] pt-3 space-y-1">
              {sale.desc > 0 && (
                <div className="flex justify-between text-[#556E8A] dark:text-slate-400">
                  <span>Descuento</span>
                  <span className="tabular-nums">-{formatCOP(sale.desc)}</span>
                </div>
              )}
              {shippingFee > 0 && (
                <>
                  <div className="flex justify-between text-[#556E8A] dark:text-slate-400">
                    <span>Subtotal productos</span>
                    <span className="tabular-nums">{formatCOP(productsSubtotal)}</span>
                  </div>
                  <div className="flex justify-between text-[#1E3A5F] dark:text-slate-300 font-medium">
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
                  <div className="flex justify-between text-[#556E8A] dark:text-slate-400">
                    <span>Base gravable</span>
                    <span className="tabular-nums">{formatCOP(baseGravable)}</span>
                  </div>
                  <div className="flex justify-between text-[#556E8A] dark:text-slate-400">
                    <span>IVA ({ivaPct}%)</span>
                    <span className="tabular-nums">{formatCOP(ivaValor)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between text-[#556E8A] dark:text-slate-400">
                  <span>Régimen fiscal</span>
                  <span className="font-medium text-[#073568] dark:text-slate-300">
                    No responsable de IVA
                  </span>
                </div>
              )}
              <div className="flex justify-between text-sm font-bold text-[#073568] dark:text-white pt-1">
                <span>{totalLabel}</span>
                <span className="tabular-nums">{formatCOP(sale.total)}</span>
              </div>
              {cashReceived && cashReceived > 0 && !isPending && (
                <>
                  <div className="flex justify-between text-[#556E8A] dark:text-slate-400">
                    <span>Efectivo recibido</span>
                    <span className="tabular-nums">{formatCOP(cashReceived)}</span>
                  </div>
                  <div className="flex justify-between text-[#22A875] dark:text-[#00E87C] font-semibold">
                    <span>Valor a devolver (Cambio)</span>
                    <span className="tabular-nums">{formatCOP(change)}</span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#C3C6D7] dark:border-[#1B3357] bg-[#F2F3FE] dark:bg-[#0F1E34] px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#424654] dark:text-slate-400">
                Código para seguimiento del pedido
              </p>
              <p className="font-mono font-bold text-sm text-[#001848] dark:text-white tabular-nums">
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
              className="min-h-[32px] px-3 rounded-lg bg-white dark:bg-[#0B1525] border border-[#C3C6D7] dark:border-[#1B3357] text-[11px] font-semibold text-[#0041A7] dark:text-[#41BEFD] hover:border-[#0041A7] shrink-0"
            >
              Copiar código
            </button>
          </div>

          {(isReturned || isCanceled) && (
            <div className="rounded-xl border border-purple-500/30 bg-purple-500/10 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-purple-700 dark:text-purple-300">
                {isReturned ? 'Devolución registrada' : 'Orden cancelada'}
                {sale.stockReingresado ? ' · Unidades devueltas al inventario' : ''}
              </p>
              {sale.motivoDevolucion && (
                <p className="text-[#1E3A5F] dark:text-slate-200">
                  Motivo: {sale.motivoDevolucion}
                </p>
              )}
            </div>
          )}

          {isPending && sale.pago === 'Efectivo' && (
            <div className="rounded-xl border border-[#22A875]/35 bg-[#22A875]/10 p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold text-[#177853] dark:text-[#00E87C]">
                Pedido confirmado · Pago al recibir o retirar ({formatCOP(sale.total)})
              </p>
              <p className="text-[11px] leading-relaxed text-[#1E3A5F] dark:text-slate-200">
                Pagarás <strong>{formatCOP(sale.total)}</strong> al momento de la entrega o retiro en tienda. Conserva el código <strong>{sale.orden}</strong> para consultar el estado de tu despacho en <strong>Seguir pedido</strong>.
              </p>
            </div>
          )}

          {isPending && sale.pago !== 'Efectivo' && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 space-y-2 text-xs">
              <p className="font-semibold text-amber-800 dark:text-amber-300">
                Pago pendiente de validación ({formatCOP(sale.total)})
              </p>
              <p className="text-[11px] leading-relaxed text-[#1E3A5F] dark:text-slate-200">
                Este pedido no descuenta dinero automáticamente de tu Nequi o cuenta. Realiza la transferencia con los datos de abajo (o usa el enlace de pago si elegiste pasarela en línea) y pulsa <strong>WhatsApp</strong> para enviar el comprobante.
              </p>
              {empresa.nequiNumero && (
                <div className="flex items-center justify-between gap-2 text-[#073568] dark:text-slate-200 pt-1">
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
                    className="px-2 py-1 rounded-md bg-white dark:bg-[#0B1525] border border-[#DCE5F0] dark:border-sky-500/30 text-[10px] font-semibold shrink-0"
                  >
                    Copiar
                  </button>
                </div>
              )}
              {empresa.llaveBreB && (
                <div className="flex items-center justify-between gap-2 text-[#073568] dark:text-slate-200">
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
                    className="px-2 py-1 rounded-md bg-white dark:bg-[#0B1525] border border-[#DCE5F0] dark:border-sky-500/30 text-[10px] font-semibold shrink-0"
                  >
                    Copiar
                  </button>
                </div>
              )}
              {empresa.bancoInfo && (
                <div className="flex items-center justify-between gap-2 text-[#073568] dark:text-slate-200">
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
                    className="px-2 py-1 rounded-md bg-white dark:bg-[#0B1525] border border-[#DCE5F0] dark:border-sky-500/30 text-[10px] font-semibold shrink-0"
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
                  className="w-full min-h-[42px] px-4 rounded-xl bg-[#1266C5] hover:bg-[#1684E8] dark:bg-[#00C8FF] text-white dark:text-[#050A14] font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <ExternalLink className="w-4 h-4" />
                  {payLinkLabel}
                </a>
              )}
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[#DCE5F0] dark:border-[#0D1E35] flex flex-wrap gap-2 pb-safe">
          <button
            type="button"
            onClick={handleCopyText}
            className="flex-1 min-w-[96px] min-h-[44px] px-3 py-2.5 rounded-xl border border-[#DCE5F0] dark:border-[#0D1E35] text-xs sm:text-sm font-medium text-[#073568] dark:text-slate-200 hover:bg-[#F3F7FC] dark:hover:bg-[#070E1A] flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Share2 className="w-4 h-4" />
            Copiar
          </button>
          {onSendEmail && customerEmail && customerEmail.includes('@') && (
            <button
              type="button"
              onClick={() => onSendEmail(customerEmail, receiptText)}
              className="flex-1 min-w-[96px] min-h-[44px] px-3 py-2.5 rounded-xl border border-[#1266C5]/35 bg-[#1266C5]/10 text-[#1266C5] dark:text-[#00C8FF] text-xs sm:text-sm font-semibold hover:bg-[#1266C5]/15 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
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
              className="flex-1 min-w-[112px] min-h-[44px] px-3 py-2.5 rounded-xl bg-[#22A875] hover:bg-[#1C9164] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              {isPending && sale.pago !== 'Efectivo' ? 'Enviar soporte' : 'WhatsApp'}
            </a>
          )}
          <button
            type="button"
            onClick={handlePrintReceipt}
            className="flex-1 min-w-[100px] min-h-[44px] px-3 py-2.5 rounded-xl bg-[#1266C5] hover:bg-[#1684E8] dark:bg-[#00C8FF] text-white dark:text-[#050A14] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            Imprimir
          </button>
        </div>
      </div>
    </div>
  );
};
