import React, { useState } from 'react';
import { PenTool, X } from 'lucide-react';
import type { Invoice, RepairOrder, WorkshopSettings } from '../types/workshop';
import { formatAmountInput, parseAmountInput } from './EditablePngRemisionSheet';
import { SignaturePad } from './SignaturePad';
import {
  WarrantyShieldBadge,
  inferDefaultWarrantyTypeLabel,
  resolveWarrantyDisplay,
} from './WarrantyShieldBadge';
import notaPagoAssetUrl from '../assets/images/nota_pago_teknovant_clean_1796441224761.jpg';

export const PNG_PAYMENT_NOTE_ASSET_URL = notaPagoAssetUrl;

export interface EditablePngPaymentNoteFields {
  folio: string;
  day: string;
  month: string;
  year: string;
  clientName: string;
  clientPhone: string;
  clientExtra: string;
  deviceType: string;
  brand: string;
  model: string;
  serialOrImei: string;
  technician: string;
  repairDetails: string;
  totalCost: string;
  previousDeposit: string;
  paymentMade: string;
  remainingBalance: string;
  paymentMethod: string;
  paymentStatus: string;
  clientSignatureUrl?: string;
  clientSignatureText: string;
  deliveredBy: string;
  warrantyDays: number;
  warrantyTypeLabel: string;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  deposito: 'Depósito Bancario',
  tarjeta: 'Tarjeta',
  nequi_daviplata: 'Billetera Digital',
  otro: 'Otro',
};

const DEVICE_TYPE_LABELS: Record<string, string> = {
  celular: 'Celular',
  computador: 'Computador',
  laptop: 'Laptop',
  tablet: 'Tablet',
  consola: 'Consola',
  smartwatch: 'Smartwatch',
  audio_tv: 'Audio / TV',
  otro: 'Otro Equipo',
};

export function buildInitialPngPaymentNoteFields(params: {
  order?: RepairOrder;
  invoice?: Invoice;
  totalAmount?: number;
  balanceDueAmount?: number;
  settings?: WorkshopSettings;
}): EditablePngPaymentNoteFields {
  const { order, invoice, totalAmount, balanceDueAmount, settings } = params;
  const now = new Date();

  if (!order && !invoice) {
    const defaultDays = Math.max(0, Math.round(Number(settings?.defaultWarrantyDays ?? 30) || 0));
    return {
      folio: '',
      day: String(now.getDate()).padStart(2, '0'),
      month: String(now.getMonth() + 1).padStart(2, '0'),
      year: String(now.getFullYear()),
      clientName: '',
      clientPhone: '',
      clientExtra: '',
      deviceType: '',
      brand: '',
      model: '',
      serialOrImei: '',
      technician: settings?.technicians?.[0] || 'TEKNOVANT',
      repairDetails: '',
      totalCost: '',
      previousDeposit: '',
      paymentMade: '',
      remainingBalance: '',
      paymentMethod: 'Efectivo',
      paymentStatus: 'PAGADO / LIQUIDADO',
      clientSignatureUrl: undefined,
      clientSignatureText: '',
      deliveredBy: settings?.name || 'TEKNOVANT',
      warrantyDays: defaultDays,
      warrantyTypeLabel: inferDefaultWarrantyTypeLabel(defaultDays),
    };
  }

  if (invoice && !order) {
    const d = new Date(invoice.createdAt);
    const validDate = Number.isNaN(d.getTime()) ? now : d;
    const isPaid = invoice.paymentStatus === 'pagada';
    const total = Number(invoice.total) || 0;
    const paidNow = isPaid ? total : 0;
    const remaining = isPaid ? 0 : total;
    const matchDays = invoice.warrantyText?.match(/(\d+)\s*d[ií]as/i);
    const invDays = matchDays
      ? Math.max(0, Number.parseInt(matchDays[1], 10))
      : Math.max(0, Math.round(Number(settings?.defaultWarrantyDays ?? 30) || 0));

    const lines = invoice.items.map(
      (it) => `• ${it.quantity}x ${it.description} ($${formatAmountInput(it.total)} MXN)`
    );
    if (invoice.discount > 0) {
      lines.push(`• Descuento aplicado: -$${formatAmountInput(invoice.discount)} MXN`);
    }
    if (invoice.warrantyText) {
      lines.push(`• ${invoice.warrantyText}`);
    }

    return {
      folio: invoice.invoiceNumber || invoice.orderNumber || '',
      day: String(validDate.getDate()).padStart(2, '0'),
      month: String(validDate.getMonth() + 1).padStart(2, '0'),
      year: String(validDate.getFullYear()),
      clientName: invoice.clientName || '',
      clientPhone: invoice.clientPhone || '',
      clientExtra: invoice.clientDocId ? `ID: ${invoice.clientDocId}` : '',
      deviceType: 'Servicio Técnico',
      brand: invoice.orderNumber ? `Orden ${invoice.orderNumber}` : 'Servicio Directo',
      model: '',
      serialOrImei: invoice.orderNumber || 'N/A',
      technician: settings?.technicians?.[0] || 'TEKNOVANT',
      repairDetails: lines.join('\n'),
      totalCost: formatAmountInput(total),
      previousDeposit: formatAmountInput(0),
      paymentMade: formatAmountInput(paidNow),
      remainingBalance: formatAmountInput(remaining),
      paymentMethod:
        PAYMENT_METHOD_LABELS[invoice.paymentMethod] || invoice.paymentMethod || 'Efectivo',
      paymentStatus: isPaid
        ? 'PAGADO / LIQUIDADO'
        : invoice.paymentStatus === 'anulada'
        ? 'ANULADA'
        : 'PENDIENTE DE PAGO',
      clientSignatureUrl: undefined,
      clientSignatureText: invoice.clientName || '',
      deliveredBy: settings?.technicians?.[0] || settings?.name || 'TEKNOVANT',
      warrantyDays: invDays,
      warrantyTypeLabel: inferDefaultWarrantyTypeLabel(invDays),
    };
  }

  // Order-backed (with optional invoice)
  const activeOrder = order!;
  const d = new Date(
    activeOrder.deliveredAt || invoice?.createdAt || activeOrder.createdAt || now.toISOString()
  );
  const validDate = Number.isNaN(d.getTime()) ? now : d;

  const total = invoice?.total ?? totalAmount ?? 0;
  const deposit = Number(activeOrder.depositPaid) || 0;
  const isPaid =
    invoice?.paymentStatus === 'pagada' ||
    activeOrder.status === 'entregado' ||
    balanceDueAmount === 0;

  const paidNow = isPaid
    ? Math.max(0, total - deposit)
    : 0;
  const remaining = isPaid
    ? 0
    : Math.max(0, balanceDueAmount ?? Math.max(0, total - deposit));

  const clientExtras = [
    activeOrder.clientDocId ? `ID: ${activeOrder.clientDocId}` : '',
    activeOrder.clientAddress ? `Dir: ${activeOrder.clientAddress}` : '',
    activeOrder.clientEmail ? `Email: ${activeOrder.clientEmail}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const detailLines: string[] = [];
  if (activeOrder.technicalDiagnostic?.trim()) {
    detailLines.push(`• Servicio: ${activeOrder.technicalDiagnostic.trim()}`);
  } else if (activeOrder.reportedFault?.trim()) {
    detailLines.push(`• Falla atendida: ${activeOrder.reportedFault.trim()}`);
  }
  for (const part of activeOrder.parts || []) {
    detailLines.push(
      `• ${part.quantity}x ${part.name} — $${formatAmountInput(part.price * part.quantity)} MXN`
    );
  }
  if ((activeOrder.laborCost || 0) > 0) {
    detailLines.push(
      `• Mano de obra especializada — $${formatAmountInput(activeOrder.laborCost)} MXN`
    );
  }
  if ((activeOrder.discount || 0) > 0) {
    detailLines.push(`• Descuento aplicado — -$${formatAmountInput(activeOrder.discount)} MXN`);
  }
  if (activeOrder.priceAdjustmentNote?.trim()) {
    detailLines.push(`• Nota: ${activeOrder.priceAdjustmentNote.trim()}`);
  }
  const resolvedDays =
    activeOrder.warrantyDays !== undefined && activeOrder.warrantyDays !== null
      ? Math.max(0, Math.round(Number(activeOrder.warrantyDays) || 0))
      : Math.max(0, Math.round(Number(settings?.defaultWarrantyDays ?? 30) || 0));
  const resolvedTypeLabel = inferDefaultWarrantyTypeLabel(resolvedDays);
  detailLines.push(
    resolvedDays === 0
      ? '• Garantía acordada: Sin garantía (0 días)'
      : `• Garantía acordada: ${resolvedDays} días (${resolvedTypeLabel})`
  );

  const methodKey = invoice?.paymentMethod || activeOrder.paymentMethod || 'efectivo';

  return {
    folio: invoice?.invoiceNumber
      ? `${invoice.invoiceNumber} / ${activeOrder.orderNumber}`
      : activeOrder.orderNumber || '',
    day: String(validDate.getDate()).padStart(2, '0'),
    month: String(validDate.getMonth() + 1).padStart(2, '0'),
    year: String(validDate.getFullYear()),
    clientName: invoice?.clientName || activeOrder.clientName || '',
    clientPhone: invoice?.clientPhone || activeOrder.clientPhone || '',
    clientExtra: clientExtras,
    deviceType: DEVICE_TYPE_LABELS[activeOrder.deviceType] || activeOrder.deviceType || '',
    brand: activeOrder.brand || '',
    model: activeOrder.model || '',
    serialOrImei: activeOrder.serialOrImei || 'No visible',
    technician: activeOrder.technicianAssigned || 'TEKNOVANT',
    repairDetails: detailLines.join('\n'),
    totalCost: formatAmountInput(total),
    previousDeposit: formatAmountInput(deposit),
    paymentMade: formatAmountInput(paidNow),
    remainingBalance: formatAmountInput(remaining),
    paymentMethod: PAYMENT_METHOD_LABELS[methodKey] || methodKey || 'Efectivo',
    paymentStatus: remaining <= 0.01 ? 'PAGADO / LIQUIDADO' : 'SALDO PENDIENTE',
    clientSignatureUrl: activeOrder.signatureDeliveryUrl || activeOrder.signatureEntryUrl,
    clientSignatureText:
      activeOrder.signatureDeliveryUrl || activeOrder.signatureEntryUrl
        ? ''
        : activeOrder.clientName || '',
    deliveredBy: activeOrder.technicianAssigned || settings?.name || 'TEKNOVANT',
    warrantyDays: resolvedDays,
    warrantyTypeLabel: resolvedTypeLabel,
  };
}

interface EditablePngPaymentNoteSheetProps {
  fields: EditablePngPaymentNoteFields;
  onChange: (next: EditablePngPaymentNoteFields) => void;
}

const fieldBaseClass =
  'absolute bg-transparent hover:bg-cyan-500/10 focus:bg-cyan-500/15 focus:outline-none focus:ring-1 focus:ring-cyan-500/70 rounded-[2px] text-slate-900 font-semibold leading-none px-1 transition-colors print:bg-transparent print:ring-0';

export const EditablePngPaymentNoteSheet: React.FC<EditablePngPaymentNoteSheetProps> = ({
  fields,
  onChange,
}) => {
  const [signatureDrawerOpen, setSignatureDrawerOpen] = useState(false);

  const updateField = (key: keyof EditablePngPaymentNoteFields, value: string) => {
    onChange({ ...fields, [key]: value });
  };

  const handleAmountChange = (
    key: 'totalCost' | 'previousDeposit' | 'paymentMade',
    value: string
  ) => {
    const next = { ...fields, [key]: value };
    const totalNum = parseAmountInput(key === 'totalCost' ? value : fields.totalCost);
    const depNum = parseAmountInput(key === 'previousDeposit' ? value : fields.previousDeposit);
    const paidNum = parseAmountInput(key === 'paymentMade' ? value : fields.paymentMade);
    const remNum = Math.max(0, totalNum - depNum - paidNum);
    next.remainingBalance = formatAmountInput(remNum);
    next.paymentStatus = remNum <= 0.01 ? 'PAGADO / LIQUIDADO' : 'SALDO PENDIENTE';
    onChange(next);
  };

  const remainingNum = parseAmountInput(fields.remainingBalance);

  return (
    <div className="relative w-full max-w-[780px] mx-auto select-none print:max-w-none print:w-full print:h-full">
      <div
        className="relative w-full overflow-hidden bg-white"
        style={{
          aspectRatio: '848 / 1264',
          containerType: 'inline-size',
        }}
      >
        <img
          src={PNG_PAYMENT_NOTE_ASSET_URL}
          alt="Nota de Pago y Entrega de Equipo TEKNOVANT"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        />

        {/* Folio */}
        <input
          type="text"
          aria-label="Folio"
          placeholder="FAC-2026-001"
          value={fields.folio}
          onChange={(e) => updateField('folio', e.target.value)}
          style={{
            left: '14.0%',
            top: '20.75%',
            width: '26.6%',
            height: '1.75%',
            fontSize: '1.7cqw',
          }}
          className={`${fieldBaseClass} font-mono font-extrabold text-blue-950`}
        />

        {/* Fecha: Día / Mes / Año */}
        <input
          type="text"
          aria-label="Día"
          placeholder="DD"
          value={fields.day}
          onChange={(e) => updateField('day', e.target.value)}
          style={{
            left: '70.2%',
            top: '20.75%',
            width: '6.8%',
            height: '1.75%',
            fontSize: '1.65cqw',
          }}
          className={`${fieldBaseClass} font-mono text-center`}
        />
        <input
          type="text"
          aria-label="Mes"
          placeholder="MM"
          value={fields.month}
          onChange={(e) => updateField('month', e.target.value)}
          style={{
            left: '79.3%',
            top: '20.75%',
            width: '4.9%',
            height: '1.75%',
            fontSize: '1.65cqw',
          }}
          className={`${fieldBaseClass} font-mono text-center`}
        />
        <input
          type="text"
          aria-label="Año"
          placeholder="AAAA"
          value={fields.year}
          onChange={(e) => updateField('year', e.target.value)}
          style={{
            left: '86.2%',
            top: '20.75%',
            width: '8.5%',
            height: '1.75%',
            fontSize: '1.65cqw',
          }}
          className={`${fieldBaseClass} font-mono text-center`}
        />

        {/* 1. DATOS DEL CLIENTE */}
        <input
          type="text"
          aria-label="Nombre del cliente"
          placeholder="Nombre completo del cliente"
          value={fields.clientName}
          onChange={(e) => updateField('clientName', e.target.value)}
          style={{
            left: '13.4%',
            top: '27.05%',
            width: '29.4%',
            height: '1.75%',
            fontSize: '1.6cqw',
          }}
          className={fieldBaseClass}
        />
        <input
          type="text"
          aria-label="Teléfono del cliente"
          placeholder="Teléfono / WhatsApp"
          value={fields.clientPhone}
          onChange={(e) => updateField('clientPhone', e.target.value)}
          style={{
            left: '13.4%',
            top: '29.55%',
            width: '29.4%',
            height: '1.75%',
            fontSize: '1.6cqw',
          }}
          className={`${fieldBaseClass} font-mono`}
        />
        <input
          type="text"
          aria-label="Datos adicionales del cliente"
          placeholder="Dirección / Identificación / Correo"
          value={fields.clientExtra}
          onChange={(e) => updateField('clientExtra', e.target.value)}
          style={{
            left: '4.1%',
            top: '32.8%',
            width: '38.7%',
            height: '1.75%',
            fontSize: '1.45cqw',
          }}
          className={fieldBaseClass}
        />

        {/* 2. DATOS DEL EQUIPO */}
        <input
          type="text"
          aria-label="Tipo de equipo"
          placeholder="Celular / Laptop / Consola"
          value={fields.deviceType}
          onChange={(e) => updateField('deviceType', e.target.value)}
          style={{
            left: '61.2%',
            top: '26.6%',
            width: '34.5%',
            height: '1.75%',
            fontSize: '1.55cqw',
          }}
          className={fieldBaseClass}
        />
        <input
          type="text"
          aria-label="Marca"
          placeholder="Marca"
          value={fields.brand}
          onChange={(e) => updateField('brand', e.target.value)}
          style={{
            left: '54.8%',
            top: '28.58%',
            width: '16.5%',
            height: '1.75%',
            fontSize: '1.55cqw',
          }}
          className={fieldBaseClass}
        />
        <input
          type="text"
          aria-label="Modelo"
          placeholder="Modelo"
          value={fields.model}
          onChange={(e) => updateField('model', e.target.value)}
          style={{
            left: '80.0%',
            top: '28.58%',
            width: '15.7%',
            height: '1.75%',
            fontSize: '1.5cqw',
          }}
          className={fieldBaseClass}
        />
        <input
          type="text"
          aria-label="Número de serie / IMEI"
          placeholder="Número de serie o IMEI"
          value={fields.serialOrImei}
          onChange={(e) => updateField('serialOrImei', e.target.value)}
          style={{
            left: '67.4%',
            top: '30.65%',
            width: '28.4%',
            height: '1.75%',
            fontSize: '1.45cqw',
          }}
          className={`${fieldBaseClass} font-mono`}
        />
        <input
          type="text"
          aria-label="Técnico responsable"
          placeholder="Técnico especialista"
          value={fields.technician}
          onChange={(e) => updateField('technician', e.target.value)}
          style={{
            left: '66.0%',
            top: '32.65%',
            width: '29.8%',
            height: '1.75%',
            fontSize: '1.45cqw',
          }}
          className={fieldBaseClass}
        />

        {/* 3. DETALLE DE REPARACIÓN Y REFACCIONES (multiline aligned over ruled lines) */}
        <textarea
          aria-label="Servicios y refacciones"
          placeholder="Detalle de reparación, refacciones instaladas, mano de obra y garantía..."
          rows={9}
          value={fields.repairDetails}
          onChange={(e) => updateField('repairDetails', e.target.value)}
          style={{
            left: '4.1%',
            top: '41.05%',
            width: '46.5%',
            height: '18.1%',
            fontSize: '1.38cqw',
            lineHeight: '1.82',
          }}
          className={`${fieldBaseClass} resize-none overflow-hidden py-0`}
        />

        {/* 4. DESGLOSE DE PAGO */}
        <input
          type="text"
          aria-label="Costo total"
          placeholder="0.00"
          value={fields.totalCost}
          onChange={(e) => handleAmountChange('totalCost', e.target.value)}
          style={{
            left: '74.5%',
            top: '38.9%',
            width: '14.5%',
            height: '1.7%',
            fontSize: '1.6cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-bold tabular-nums`}
        />
        <input
          type="text"
          aria-label="Anticipo previo"
          placeholder="0.00"
          value={fields.previousDeposit}
          onChange={(e) => handleAmountChange('previousDeposit', e.target.value)}
          style={{
            left: '74.5%',
            top: '40.88%',
            width: '14.5%',
            height: '1.7%',
            fontSize: '1.6cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-bold text-blue-900 tabular-nums`}
        />
        <input
          type="text"
          aria-label="Pago realizado"
          placeholder="0.00"
          value={fields.paymentMade}
          onChange={(e) => handleAmountChange('paymentMade', e.target.value)}
          style={{
            left: '74.5%',
            top: '42.85%',
            width: '14.5%',
            height: '1.7%',
            fontSize: '1.6cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-extrabold text-emerald-700 tabular-nums`}
        />
        <input
          type="text"
          aria-label="Saldo restante"
          placeholder="0.00"
          value={fields.remainingBalance}
          onChange={(e) => updateField('remainingBalance', e.target.value)}
          style={{
            left: '74.5%',
            top: '44.82%',
            width: '14.5%',
            height: '1.7%',
            fontSize: '1.6cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-extrabold tabular-nums ${
            remainingNum <= 0.01 ? 'text-emerald-700' : 'text-red-700'
          }`}
        />
        <input
          type="text"
          aria-label="Método de pago"
          placeholder="Efectivo / Transferencia"
          value={fields.paymentMethod}
          onChange={(e) => updateField('paymentMethod', e.target.value)}
          style={{
            left: '71.2%',
            top: '46.85%',
            width: '23.8%',
            height: '1.75%',
            fontSize: '1.5cqw',
          }}
          className={fieldBaseClass}
        />
        <input
          type="text"
          aria-label="Estado del pago"
          placeholder="PAGADO / LIQUIDADO"
          value={fields.paymentStatus}
          onChange={(e) => updateField('paymentStatus', e.target.value)}
          style={{
            left: '73.5%',
            top: '48.85%',
            width: '21.5%',
            height: '1.75%',
            fontSize: '1.48cqw',
          }}
          className={`${fieldBaseClass} font-extrabold ${
            remainingNum <= 0.01 ? 'text-emerald-700' : 'text-amber-700'
          }`}
        />

        {/* Visual Paid Stamp badge inside lower space of Card 4 */}
        {remainingNum <= 0.01 && (
          <div
            style={{
              left: '61.5%',
              top: '53.2%',
              width: '26%',
              height: '4.2%',
              fontSize: '1.9cqw',
            }}
            className="pointer-events-none absolute border-2 border-emerald-600/80 rounded-lg bg-emerald-50/75 text-emerald-700 font-black tracking-widest flex items-center justify-center -rotate-3 shadow-xs"
          >
            PAGADO ✓
          </div>
        )}

        {/* 5. CLÁUSULA #2: GARANTÍA ACORDADA DINÁMICA + DIBUJO GRANDE */}
        {(() => {
          const warrantyInfo = resolveWarrantyDisplay(
            fields.warrantyDays,
            fields.warrantyTypeLabel
          );
          return (
            <>
              <div
                style={{
                  left: '8.2%',
                  top: '71.15%',
                  width: '71.8%',
                  height: '6.7%',
                }}
                className="pointer-events-none absolute flex flex-col justify-center pr-1 overflow-hidden"
              >
                <div
                  style={{ fontSize: '1.28cqw', lineHeight: '1.18' }}
                  className="font-extrabold text-blue-950 tracking-tight uppercase truncate"
                >
                  {warrantyInfo.paymentHeading}
                </div>
                <p
                  style={{ fontSize: '1.13cqw', lineHeight: '1.26' }}
                  className="text-slate-900 font-semibold mt-[0.3cqw]"
                >
                  {warrantyInfo.paymentBody}
                </p>
              </div>

              <div
                style={{
                  left: '81.2%',
                  top: '70.85%',
                  width: '15.6%',
                  height: '7.05%',
                }}
                className="pointer-events-none absolute flex items-center justify-center"
              >
                <WarrantyShieldBadge
                  warrantyDays={fields.warrantyDays}
                  warrantyTypeLabel={fields.warrantyTypeLabel}
                />
              </div>
            </>
          );
        })()}

        {/* 6. AUTORIZACIÓN Y FIRMAS - FIRMA DEL CLIENTE (RECIBE) */}
        <div
          style={{
            left: '5.5%',
            top: '86.4%',
            width: '28.7%',
            height: '2.9%',
          }}
          className="absolute flex items-center justify-center group"
        >
          {fields.clientSignatureUrl ? (
            <>
              <img
                src={fields.clientSignatureUrl}
                alt="Firma del cliente"
                className="max-h-full max-w-full object-contain pointer-events-none"
              />
              <button
                type="button"
                onClick={() => onChange({ ...fields, clientSignatureUrl: undefined })}
                title="Quitar firma digital"
                className="print:hidden opacity-0 group-hover:opacity-100 absolute -top-2 -right-1 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center text-[10px] shadow transition cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </>
          ) : (
            <div className="w-full h-full flex items-end justify-center relative">
              <input
                type="text"
                aria-label="Firma del cliente"
                placeholder=""
                value={fields.clientSignatureText}
                onChange={(e) => updateField('clientSignatureText', e.target.value)}
                style={{ fontSize: '1.5cqw' }}
                className="w-full h-full bg-transparent hover:bg-cyan-500/10 focus:bg-cyan-500/15 focus:outline-none text-center font-semibold text-slate-900 px-1 print:bg-transparent"
              />
              <button
                type="button"
                onClick={() => setSignatureDrawerOpen(true)}
                className="print:hidden opacity-85 hover:opacity-100 absolute right-0 top-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-600/90 text-white text-[10px] font-bold shadow cursor-pointer"
                title="Capturar firma digital del cliente"
              >
                <PenTool className="w-2.5 h-2.5" />
                Firmar
              </button>
            </div>
          )}
        </div>

        {/* 6. AUTORIZACIÓN Y FIRMAS - ENTREGA / COBRA TEKNOVANT */}
        <input
          type="text"
          aria-label="Entrega / Cobra TEKNOVANT"
          placeholder="Técnico / Receptor"
          value={fields.deliveredBy}
          onChange={(e) => updateField('deliveredBy', e.target.value)}
          style={{
            left: '41.4%',
            top: '86.75%',
            width: '30.5%',
            height: '2.5%',
            fontSize: '1.6cqw',
          }}
          className={`${fieldBaseClass} text-center font-bold text-blue-950`}
        />
      </div>

      {/* Inline Digital Signature Pad Popover */}
      {signatureDrawerOpen && (
        <div className="print:hidden fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
              <h4 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
                <PenTool className="w-4 h-4 text-emerald-600" />
                Firma del Cliente (Recibe Equipo & Nota de Pago)
              </h4>
              <button
                type="button"
                onClick={() => setSignatureDrawerOpen(false)}
                className="text-zinc-400 hover:text-zinc-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <SignaturePad
              title="Dibuja la firma del cliente"
              initialSignature={fields.clientSignatureUrl}
              onSave={(url) => {
                onChange({ ...fields, clientSignatureUrl: url });
                setSignatureDrawerOpen(false);
              }}
              height={160}
            />
          </div>
        </div>
      )}
    </div>
  );
};
