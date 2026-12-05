import React, { useState } from 'react';
import { PenTool, X } from 'lucide-react';
import type { Quote, WorkshopSettings } from '../types/workshop';
import { formatAmountInput, parseAmountInput } from './EditablePngRemisionSheet';
import { SignaturePad } from './SignaturePad';
import cotizacionOficialAssetUrl from '../assets/images/cotizacion_oficial_teknovant_1796445098406.jpg';

export const PNG_QUOTE_ASSET_URL = cotizacionOficialAssetUrl;

export interface EditablePngQuoteFields {
  folio: string;
  day: string;
  month: string;
  year: string;
  clientName: string;
  clientPhone: string;
  clientExtra: string;
  deviceOrService: string;
  quoteType: string;
  faultOrRequest: string;
  validUntil: string;
  itemsBreakdown: string;
  partsSubtotal: string;
  laborCost: string;
  discount: string;
  totalCost: string;
  estimatedTime: string;
  originOrWarranty: string;
  clientSignatureUrl?: string;
  clientSignatureText: string;
  preparedBy: string;
}

const QUOTE_SOURCE_LABELS: Record<'servicio' | 'ia' | 'manual', string> = {
  servicio: 'Cotización de Servicio Técnico',
  ia: 'Cotización IA de Mercado',
  manual: 'Cotización Formal de Taller',
};

export function inferQuoteSource(quote?: Quote): 'servicio' | 'ia' | 'manual' {
  if (!quote) return 'manual';
  if (quote.quoteSource) return quote.quoteSource;
  const hay = `${quote.issueDescription || ''} ${quote.notes || ''}`.toLowerCase();
  if (hay.includes('opción') || hay.includes('mercado') || hay.includes('notas técnicas')) {
    return 'ia';
  }
  if (
    hay.includes('minisplit') ||
    hay.includes('cctv') ||
    hay.includes('instalación') ||
    hay.includes('recarga') ||
    hay.includes('servicio')
  ) {
    return 'servicio';
  }
  return 'manual';
}

export function buildInitialPngQuoteFields(params: {
  quote?: Quote;
  settings?: WorkshopSettings;
}): EditablePngQuoteFields {
  const { quote, settings } = params;
  const now = new Date();

  if (!quote) {
    const validDate = new Date(now.getTime() + 15 * 86400 * 1000);
    return {
      folio: '',
      day: String(now.getDate()).padStart(2, '0'),
      month: String(now.getMonth() + 1).padStart(2, '0'),
      year: String(now.getFullYear()),
      clientName: '',
      clientPhone: '',
      clientExtra: '',
      deviceOrService: '',
      quoteType: 'Cotización de Servicio / IA',
      faultOrRequest: '',
      validUntil: `15 días (hasta ${validDate.toLocaleDateString('es-MX')})`,
      itemsBreakdown: '',
      partsSubtotal: '',
      laborCost: '',
      discount: '',
      totalCost: '',
      estimatedTime: 'Por confirmar al autorizar',
      originOrWarranty: `Garantía ${settings?.defaultWarrantyDays || 60} días`,
      clientSignatureUrl: undefined,
      clientSignatureText: '',
      preparedBy: settings?.name || 'TEKNOVANT',
    };
  }

  const created = new Date(quote.createdAt);
  const validCreated = Number.isNaN(created.getTime()) ? now : created;
  const expiry = new Date(quote.validUntil);
  const validExpiry = Number.isNaN(expiry.getTime())
    ? new Date(validCreated.getTime() + 15 * 86400 * 1000)
    : expiry;

  const diffDays = Math.max(
    1,
    Math.round((validExpiry.getTime() - validCreated.getTime()) / 86400000)
  );

  const source = inferQuoteSource(quote);
  const partsSum = (quote.items || []).reduce(
    (sum, item) => sum + (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1),
    0
  );
  const labor = Number(quote.laborCost) || 0;
  const discount = Number(quote.discount) || 0;
  const total =
    Number.isFinite(Number(quote.total)) && Number(quote.total) > 0
      ? Number(quote.total)
      : Math.max(0, partsSum + labor - discount);

  const issueText = (quote.issueDescription || '').trim();
  const issueShort =
    issueText.length > 44 ? `${issueText.slice(0, 41).trimEnd()}...` : issueText;

  const breakdownLines: string[] = [];
  if (issueText.length > 44) {
    breakdownLines.push(`• Solicitud: ${issueText}`);
  }
  for (const item of quote.items || []) {
    const lineTotal = (Number(item.unitPrice) || 0) * (Number(item.quantity) || 1);
    breakdownLines.push(
      `• ${item.quantity || 1}x ${item.description} — $${formatAmountInput(lineTotal)} MXN`
    );
  }
  if (labor > 0) {
    breakdownLines.push(`• Mano de obra / Instalación técnica — $${formatAmountInput(labor)} MXN`);
  }
  if (discount > 0) {
    breakdownLines.push(`• Descuento especial — -$${formatAmountInput(discount)} MXN`);
  }
  if (quote.notes?.trim()) {
    breakdownLines.push(`• Nota técnica: ${quote.notes.trim()}`);
  }

  const warrantyDays = settings?.defaultWarrantyDays || 60;
  const originLabel =
    source === 'ia'
      ? `IA Mercado · Garantía ${warrantyDays}d`
      : source === 'servicio'
      ? `Servicio Técnico · ${warrantyDays}d`
      : `Taller · Garantía ${warrantyDays} días`;

  return {
    folio: quote.quoteNumber || '',
    day: String(validCreated.getDate()).padStart(2, '0'),
    month: String(validCreated.getMonth() + 1).padStart(2, '0'),
    year: String(validCreated.getFullYear()),
    clientName: quote.clientName || '',
    clientPhone: quote.clientPhone || '',
    clientExtra: quote.clientEmail ? `Email: ${quote.clientEmail}` : '',
    deviceOrService: quote.deviceDescription || '',
    quoteType: QUOTE_SOURCE_LABELS[source],
    faultOrRequest: issueShort || 'Diagnóstico y presupuesto',
    validUntil: `${diffDays} días (hasta ${validExpiry.toLocaleDateString('es-MX')})`,
    itemsBreakdown: breakdownLines.join('\n'),
    partsSubtotal: formatAmountInput(partsSum),
    laborCost: formatAmountInput(labor),
    discount: formatAmountInput(discount),
    totalCost: formatAmountInput(total),
    estimatedTime: quote.estimatedTime?.trim() || 'Según disponibilidad',
    originOrWarranty: originLabel,
    clientSignatureUrl: undefined,
    clientSignatureText: quote.status === 'aprobada' ? quote.clientName : '',
    preparedBy: settings?.technicians?.[0] || settings?.name || 'TEKNOVANT',
  };
}

interface EditablePngQuoteSheetProps {
  fields: EditablePngQuoteFields;
  onChange: (next: EditablePngQuoteFields) => void;
}

const fieldBaseClass =
  'absolute bg-transparent hover:bg-cyan-500/10 focus:bg-cyan-500/15 focus:outline-none focus:ring-1 focus:ring-cyan-500/70 rounded-[2px] text-slate-900 font-semibold leading-none px-1 transition-colors print:bg-transparent print:ring-0';

export const EditablePngQuoteSheet: React.FC<EditablePngQuoteSheetProps> = ({
  fields,
  onChange,
}) => {
  const [signatureDrawerOpen, setSignatureDrawerOpen] = useState(false);

  const updateField = (key: keyof EditablePngQuoteFields, value: string) => {
    onChange({ ...fields, [key]: value });
  };

  const handleAmountChange = (
    key: 'partsSubtotal' | 'laborCost' | 'discount',
    value: string
  ) => {
    const next = { ...fields, [key]: value };
    const partsNum = parseAmountInput(key === 'partsSubtotal' ? value : fields.partsSubtotal);
    const laborNum = parseAmountInput(key === 'laborCost' ? value : fields.laborCost);
    const discNum = parseAmountInput(key === 'discount' ? value : fields.discount);
    const totalNum = Math.max(0, partsNum + laborNum - discNum);
    next.totalCost = formatAmountInput(totalNum);
    onChange(next);
  };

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
          src={PNG_QUOTE_ASSET_URL}
          alt="Cotización Oficial de Servicio y Presupuesto TEKNOVANT"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        />

        {/* Folio */}
        <input
          type="text"
          aria-label="Folio"
          placeholder="COT-2026-001"
          value={fields.folio}
          onChange={(e) => updateField('folio', e.target.value)}
          style={{
            left: '17.8%',
            top: '20.65%',
            width: '22.8%',
            height: '1.8%',
            fontSize: '1.68cqw',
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
            left: '70.6%',
            top: '20.65%',
            width: '7.4%',
            height: '1.8%',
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
            left: '79.1%',
            top: '20.65%',
            width: '5.9%',
            height: '1.8%',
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
            left: '86.0%',
            top: '20.65%',
            width: '8.4%',
            height: '1.8%',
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
            left: '12.6%',
            top: '26.85%',
            width: '30.2%',
            height: '1.8%',
            fontSize: '1.58cqw',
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
            left: '12.9%',
            top: '29.40%',
            width: '29.9%',
            height: '1.8%',
            fontSize: '1.58cqw',
          }}
          className={`${fieldBaseClass} font-mono`}
        />
        <input
          type="text"
          aria-label="Correo o notas del cliente"
          placeholder="Correo electrónico / Dirección (opcional)"
          value={fields.clientExtra}
          onChange={(e) => updateField('clientExtra', e.target.value)}
          style={{
            left: '4.5%',
            top: '32.75%',
            width: '38.3%',
            height: '1.8%',
            fontSize: '1.42cqw',
          }}
          className={fieldBaseClass}
        />

        {/* 2. EQUIPO O SERVICIO A COTIZAR */}
        <input
          type="text"
          aria-label="Equipo o servicio"
          placeholder="iPhone / Laptop / Minisplit / Consola..."
          value={fields.deviceOrService}
          onChange={(e) => updateField('deviceOrService', e.target.value)}
          style={{
            left: '64.5%',
            top: '26.6%',
            width: '30.8%',
            height: '1.75%',
            fontSize: '1.48cqw',
          }}
          className={fieldBaseClass}
        />
        <input
          type="text"
          aria-label="Tipo de cotización"
          placeholder="Cotización de Servicio / Cotización IA"
          value={fields.quoteType}
          onChange={(e) => updateField('quoteType', e.target.value)}
          style={{
            left: '65.5%',
            top: '28.6%',
            width: '29.8%',
            height: '1.75%',
            fontSize: '1.45cqw',
          }}
          className={`${fieldBaseClass} text-blue-900 font-bold`}
        />
        <input
          type="text"
          aria-label="Falla o solicitud"
          placeholder="Falla, mantenimiento o servicio requerido"
          value={fields.faultOrRequest}
          onChange={(e) => updateField('faultOrRequest', e.target.value)}
          style={{
            left: '63.3%',
            top: '30.55%',
            width: '32.0%',
            height: '1.75%',
            fontSize: '1.42cqw',
          }}
          className={fieldBaseClass}
        />
        <input
          type="text"
          aria-label="Vigencia de la cotización"
          placeholder="15 días (hasta DD/MM/AAAA)"
          value={fields.validUntil}
          onChange={(e) => updateField('validUntil', e.target.value)}
          style={{
            left: '57.4%',
            top: '32.55%',
            width: '37.9%',
            height: '1.75%',
            fontSize: '1.45cqw',
          }}
          className={`${fieldBaseClass} font-mono`}
        />

        {/* 3. DESGLOSE DE CONCEPTOS Y REFACCIONES (multiline aligned over ruled lines) */}
        <textarea
          aria-label="Desglose de conceptos y refacciones"
          placeholder="Detalla refacciones, insumos, mano de obra, opciones IA o notas técnicas..."
          rows={10}
          value={fields.itemsBreakdown}
          onChange={(e) => updateField('itemsBreakdown', e.target.value)}
          style={{
            left: '4.6%',
            top: '40.95%',
            width: '44.6%',
            height: '18.6%',
            fontSize: '1.36cqw',
            lineHeight: '1.80',
          }}
          className={`${fieldBaseClass} resize-none overflow-hidden py-0`}
        />

        {/* 4. RESUMEN ECONÓMICO */}
        <input
          type="text"
          aria-label="Refacciones e insumos"
          placeholder="0.00"
          value={fields.partsSubtotal}
          onChange={(e) => handleAmountChange('partsSubtotal', e.target.value)}
          style={{
            left: '77.5%',
            top: '39.65%',
            width: '12.2%',
            height: '1.75%',
            fontSize: '1.58cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-bold tabular-nums`}
        />
        <input
          type="text"
          aria-label="Mano de obra"
          placeholder="0.00"
          value={fields.laborCost}
          onChange={(e) => handleAmountChange('laborCost', e.target.value)}
          style={{
            left: '77.5%',
            top: '42.25%',
            width: '12.2%',
            height: '1.75%',
            fontSize: '1.58cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-bold text-blue-900 tabular-nums`}
        />
        <input
          type="text"
          aria-label="Descuento"
          placeholder="0.00"
          value={fields.discount}
          onChange={(e) => handleAmountChange('discount', e.target.value)}
          style={{
            left: '77.5%',
            top: '44.8%',
            width: '12.2%',
            height: '1.75%',
            fontSize: '1.58cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-bold text-emerald-700 tabular-nums`}
        />
        <input
          type="text"
          aria-label="Total cotizado"
          placeholder="0.00"
          value={fields.totalCost}
          onChange={(e) => updateField('totalCost', e.target.value)}
          style={{
            left: '77.5%',
            top: '47.4%',
            width: '12.2%',
            height: '1.75%',
            fontSize: '1.65cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-black text-blue-950 tabular-nums`}
        />
        <input
          type="text"
          aria-label="Tiempo estimado"
          placeholder="Ej: Mismo día / 2-3 horas"
          value={fields.estimatedTime}
          onChange={(e) => updateField('estimatedTime', e.target.value)}
          style={{
            left: '72.1%',
            top: '49.7%',
            width: '23.0%',
            height: '1.75%',
            fontSize: '1.45cqw',
          }}
          className={fieldBaseClass}
        />
        <input
          type="text"
          aria-label="Origen o garantía"
          placeholder="Servicio / IA · Garantía 60d"
          value={fields.originOrWarranty}
          onChange={(e) => updateField('originOrWarranty', e.target.value)}
          style={{
            left: '72.1%',
            top: '51.92%',
            width: '23.0%',
            height: '1.75%',
            fontSize: '1.42cqw',
          }}
          className={fieldBaseClass}
        />

        {/* 6. ACEPTACIÓN Y FIRMAS - APROBACIÓN DEL CLIENTE */}
        <div
          style={{
            left: '5.9%',
            top: '86.8%',
            width: '28.0%',
            height: '2.6%',
          }}
          className="absolute flex items-center justify-center group"
        >
          {fields.clientSignatureUrl ? (
            <>
              <img
                src={fields.clientSignatureUrl}
                alt="Firma de aprobación del cliente"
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
                aria-label="Aprobación del cliente"
                placeholder=""
                value={fields.clientSignatureText}
                onChange={(e) => updateField('clientSignatureText', e.target.value)}
                style={{ fontSize: '1.48cqw' }}
                className="w-full h-full bg-transparent hover:bg-cyan-500/10 focus:bg-cyan-500/15 focus:outline-none text-center font-semibold text-slate-900 px-1 print:bg-transparent"
              />
              <button
                type="button"
                onClick={() => setSignatureDrawerOpen(true)}
                className="print:hidden opacity-85 hover:opacity-100 absolute right-0 top-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-600/90 text-white text-[10px] font-bold shadow cursor-pointer"
                title="Capturar firma de aprobación del cliente"
              >
                <PenTool className="w-2.5 h-2.5" />
                Firmar
              </button>
            </div>
          )}
        </div>

        {/* 6. ACEPTACIÓN Y FIRMAS - ELABORA TEKNOVANT */}
        <input
          type="text"
          aria-label="Elabora TEKNOVANT"
          placeholder="Asesor / Técnico"
          value={fields.preparedBy}
          onChange={(e) => updateField('preparedBy', e.target.value)}
          style={{
            left: '42.0%',
            top: '86.8%',
            width: '27.0%',
            height: '2.6%',
            fontSize: '1.58cqw',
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
                <PenTool className="w-4 h-4 text-blue-600" />
                Firma de Aprobación del Cliente (Cotización)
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
