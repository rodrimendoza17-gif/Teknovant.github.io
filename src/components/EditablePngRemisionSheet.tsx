import React, { useState } from 'react';
import { PenTool, X } from 'lucide-react';
import { RepairOrder } from '../types/workshop';
import { SignaturePad } from './SignaturePad';
import {
  WarrantyShieldBadge,
  inferDefaultWarrantyTypeLabel,
  resolveWarrantyDisplay,
} from './WarrantyShieldBadge';

export const PNG_FORM_ASSET_URL =
  '/assets/aistudio/Formulario_de_servicio_t_cnico_TEKNOVANT_3f172a5e.png';

export interface EditablePngRemisionFields {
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
  accessories: string;
  reportedFault: string;
  physicalCondition: string;
  requestedService: string;
  estimatedCost: string;
  depositPaid: string;
  balanceDue: string;
  paymentMethod: string;
  clientSignatureUrl?: string;
  clientSignatureText: string;
  receivedBy: string;
  warrantyDays: number;
  warrantyTypeLabel: string;
}

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  deposito: 'Depósito',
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

export function formatAmountInput(value: number): string {
  const num = Number(value) || 0;
  return num.toLocaleString('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function parseAmountInput(raw: string): number {
  const cleaned = raw.replace(/[^0-9.,-]/g, '').replace(/,/g, '');
  const parsed = Number.parseFloat(cleaned);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

export function buildInitialPngRemisionFields(
  order?: RepairOrder,
  totalAmount?: number,
  balanceDueAmount?: number,
  defaultWarrantyDays = 30
): EditablePngRemisionFields {
  if (!order) {
    const now = new Date();
    const safeDefaultDays = Math.max(0, Math.round(Number(defaultWarrantyDays) || 0));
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
      accessories: '',
      reportedFault: '',
      physicalCondition: '',
      requestedService: '',
      estimatedCost: '',
      depositPaid: '',
      balanceDue: '',
      paymentMethod: 'Efectivo',
      clientSignatureUrl: undefined,
      clientSignatureText: '',
      receivedBy: 'TEKNOVANT',
      warrantyDays: safeDefaultDays,
      warrantyTypeLabel: inferDefaultWarrantyTypeLabel(safeDefaultDays),
    };
  }

  const d = new Date(order.createdAt);
  const validDate = Number.isNaN(d.getTime()) ? new Date() : d;
  const total = totalAmount ?? 0;
  const deposit = Number(order.depositPaid) || 0;
  const balance = balanceDueAmount ?? Math.max(0, total - deposit);

  const clientExtras = [
    order.clientDocId ? `ID: ${order.clientDocId}` : '',
    order.clientAddress ? `Dir: ${order.clientAddress}` : '',
    order.clientEmail ? `Email: ${order.clientEmail}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const rawService =
    order.technicalDiagnostic?.trim() ||
    (order.parts.length > 0
      ? order.parts.map((p) => p.name).join(', ')
      : order.reportedFault || 'Revisión y servicio técnico');
  const serviceSummary =
    rawService.length > 42 ? `${rawService.slice(0, 39).trim()}...` : rawService;

  return {
    folio: order.orderNumber || '',
    day: String(validDate.getDate()).padStart(2, '0'),
    month: String(validDate.getMonth() + 1).padStart(2, '0'),
    year: String(validDate.getFullYear()),
    clientName: order.clientName || '',
    clientPhone: order.clientPhone || '',
    clientExtra: clientExtras,
    deviceType: DEVICE_TYPE_LABELS[order.deviceType] || order.deviceType || '',
    brand: order.brand || '',
    model: order.model || '',
    serialOrImei: order.serialOrImei || '',
    accessories:
      order.accessories && order.accessories.length > 0
        ? order.accessories.join(', ')
        : 'Ninguno',
    reportedFault: order.reportedFault || '',
    physicalCondition: order.physicalCondition || 'Normal de uso',
    requestedService: serviceSummary,
    estimatedCost: formatAmountInput(total),
    depositPaid: formatAmountInput(deposit),
    balanceDue: formatAmountInput(balance),
    paymentMethod:
      PAYMENT_METHOD_LABELS[order.paymentMethod || 'efectivo'] ||
      order.paymentMethod ||
      'Efectivo',
    clientSignatureUrl: order.signatureEntryUrl,
    clientSignatureText: order.signatureEntryUrl ? '' : '',
    receivedBy: order.technicianAssigned || 'TEKNOVANT',
    warrantyDays:
      order.warrantyDays !== undefined && order.warrantyDays !== null
        ? Math.max(0, Math.round(Number(order.warrantyDays) || 0))
        : Math.max(0, Math.round(Number(defaultWarrantyDays) || 30)),
    warrantyTypeLabel: inferDefaultWarrantyTypeLabel(
      order.warrantyDays !== undefined && order.warrantyDays !== null
        ? Math.max(0, Math.round(Number(order.warrantyDays) || 0))
        : Math.max(0, Math.round(Number(defaultWarrantyDays) || 30))
    ),
  };
}

interface EditablePngRemisionSheetProps {
  fields: EditablePngRemisionFields;
  onChange: (next: EditablePngRemisionFields) => void;
}

const fieldBaseClass =
  'absolute bg-transparent hover:bg-cyan-500/10 focus:bg-cyan-500/15 focus:outline-none focus:ring-1 focus:ring-cyan-500/70 rounded-[2px] text-slate-900 font-semibold leading-none px-1 transition-colors print:bg-transparent print:ring-0';

export const EditablePngRemisionSheet: React.FC<EditablePngRemisionSheetProps> = ({
  fields,
  onChange,
}) => {
  const [signatureDrawerOpen, setSignatureDrawerOpen] = useState(false);

  const updateField = (key: keyof EditablePngRemisionFields, value: string) => {
    onChange({ ...fields, [key]: value });
  };

  const handleCostOrDepositChange = (key: 'estimatedCost' | 'depositPaid', value: string) => {
    const next = { ...fields, [key]: value };
    const costNum = parseAmountInput(key === 'estimatedCost' ? value : fields.estimatedCost);
    const depNum = parseAmountInput(key === 'depositPaid' ? value : fields.depositPaid);
    next.balanceDue = formatAmountInput(Math.max(0, costNum - depNum));
    onChange(next);
  };

  return (
    <div className="relative w-full max-w-[780px] mx-auto select-none print:max-w-none print:w-full print:h-full">
      {/* Container locked cleanly to exact PNG 1024x1536 aspect ratio */}
      <div
        className="relative w-full overflow-hidden bg-white"
        style={{
          aspectRatio: '1024 / 1536',
          containerType: 'inline-size',
        }}
      >
        <img
          src={PNG_FORM_ASSET_URL}
          alt="Nota de Recepción de Equipo y Contrato de Servicio TEKNOVANT"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        />

        {/* Folio */}
        <input
          type="text"
          aria-label="Folio"
          placeholder="REC-2026-001"
          value={fields.folio}
          onChange={(e) => updateField('folio', e.target.value)}
          style={{
            left: '14.0%',
            top: '20.95%',
            width: '26.5%',
            height: '1.75%',
            fontSize: '1.8cqw',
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
            left: '72.3%',
            top: '20.95%',
            width: '5.0%',
            height: '1.75%',
            fontSize: '1.7cqw',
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
            top: '20.95%',
            width: '4.9%',
            height: '1.75%',
            fontSize: '1.7cqw',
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
            left: '86.1%',
            top: '20.95%',
            width: '7.7%',
            height: '1.75%',
            fontSize: '1.7cqw',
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
            top: '27.2%',
            width: '29.4%',
            height: '1.78%',
            fontSize: '1.65cqw',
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
            left: '13.5%',
            top: '29.7%',
            width: '29.3%',
            height: '1.78%',
            fontSize: '1.65cqw',
          }}
          className={`${fieldBaseClass} font-mono`}
        />
        <input
          type="text"
          aria-label="Datos adicionales del cliente"
          placeholder="Dirección / Identificación / Correo (opcional)"
          value={fields.clientExtra}
          onChange={(e) => updateField('clientExtra', e.target.value)}
          style={{
            left: '4.2%',
            top: '32.85%',
            width: '38.6%',
            height: '1.78%',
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
            top: '26.75%',
            width: '34.4%',
            height: '1.75%',
            fontSize: '1.6cqw',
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
            left: '54.7%',
            top: '28.75%',
            width: '16.8%',
            height: '1.75%',
            fontSize: '1.6cqw',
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
            left: '80.3%',
            top: '28.75%',
            width: '15.5%',
            height: '1.75%',
            fontSize: '1.55cqw',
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
            left: '66.8%',
            top: '30.78%',
            width: '28.8%',
            height: '1.75%',
            fontSize: '1.5cqw',
          }}
          className={`${fieldBaseClass} font-mono`}
        />
        <input
          type="text"
          aria-label="Accesorios que entrega"
          placeholder="Cargador, funda, cable..."
          value={fields.accessories}
          onChange={(e) => updateField('accessories', e.target.value)}
          style={{
            left: '67.4%',
            top: '32.78%',
            width: '28.2%',
            height: '1.75%',
            fontSize: '1.45cqw',
          }}
          className={fieldBaseClass}
        />

        {/* 3. CONDICIONES Y FALLA REPORTADA */}
        <textarea
          aria-label="Descripción de la falla"
          placeholder="Describe la falla reportada por el cliente..."
          rows={2}
          value={fields.reportedFault}
          onChange={(e) => updateField('reportedFault', e.target.value)}
          style={{
            left: '4.2%',
            top: '41.05%',
            width: '46.5%',
            height: '3.65%',
            fontSize: '1.5cqw',
            lineHeight: '1.6',
          }}
          className={`${fieldBaseClass} resize-none overflow-hidden py-0`}
        />
        <input
          type="text"
          aria-label="Estado físico del equipo"
          placeholder="Golpes, rayones, piezas faltantes..."
          value={fields.physicalCondition}
          onChange={(e) => updateField('physicalCondition', e.target.value)}
          style={{
            left: '4.2%',
            top: '46.7%',
            width: '46.5%',
            height: '1.75%',
            fontSize: '1.5cqw',
          }}
          className={fieldBaseClass}
        />

        {/* 4. SERVICIO Y PAGOS */}
        <input
          type="text"
          aria-label="Servicio solicitado"
          placeholder="Diagnóstico / Cambio de pieza"
          value={fields.requestedService}
          onChange={(e) => updateField('requestedService', e.target.value)}
          style={{
            left: '71.7%',
            top: '39.05%',
            width: '22.8%',
            height: '1.75%',
            fontSize: '1.5cqw',
          }}
          className={fieldBaseClass}
        />
        <input
          type="text"
          aria-label="Costo estimado"
          placeholder="0.00"
          value={fields.estimatedCost}
          onChange={(e) => handleCostOrDepositChange('estimatedCost', e.target.value)}
          style={{
            left: '74.4%',
            top: '41.02%',
            width: '14.9%',
            height: '1.7%',
            fontSize: '1.65cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-bold tabular-nums`}
        />
        <input
          type="text"
          aria-label="Anticipo recibido"
          placeholder="0.00"
          value={fields.depositPaid}
          onChange={(e) => handleCostOrDepositChange('depositPaid', e.target.value)}
          style={{
            left: '74.4%',
            top: '42.98%',
            width: '14.9%',
            height: '1.7%',
            fontSize: '1.65cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-extrabold text-blue-900 tabular-nums`}
        />
        <input
          type="text"
          aria-label="Saldo pendiente"
          placeholder="0.00"
          value={fields.balanceDue}
          onChange={(e) => updateField('balanceDue', e.target.value)}
          style={{
            left: '74.4%',
            top: '44.95%',
            width: '14.9%',
            height: '1.7%',
            fontSize: '1.65cqw',
          }}
          className={`${fieldBaseClass} font-mono text-right font-extrabold text-red-700 tabular-nums`}
        />
        <input
          type="text"
          aria-label="Método de pago"
          placeholder="Efectivo / Transferencia"
          value={fields.paymentMethod}
          onChange={(e) => updateField('paymentMethod', e.target.value)}
          style={{
            left: '69.8%',
            top: '46.9%',
            width: '24.5%',
            height: '1.75%',
            fontSize: '1.55cqw',
          }}
          className={fieldBaseClass}
        />

        {/* 5. CLÁUSULA #4: GARANTÍA ACORDADA DINÁMICA + DIBUJO GRANDE */}
        {(() => {
          const warrantyInfo = resolveWarrantyDisplay(
            fields.warrantyDays,
            fields.warrantyTypeLabel
          );
          return (
            <>
              <div
                style={{
                  left: '8.3%',
                  top: '64.45%',
                  width: '72.5%',
                  height: '5.9%',
                }}
                className="pointer-events-none absolute flex flex-col justify-center pr-1 overflow-hidden"
              >
                <div
                  style={{ fontSize: '1.30cqw', lineHeight: '1.18' }}
                  className="font-extrabold text-blue-950 tracking-tight uppercase truncate"
                >
                  {warrantyInfo.remisionHeading}
                </div>
                <p
                  style={{ fontSize: '1.11cqw', lineHeight: '1.24' }}
                  className="text-slate-900 font-semibold mt-[0.25cqw]"
                >
                  {warrantyInfo.remisionBody}
                </p>
              </div>

              <div
                style={{
                  left: '82.2%',
                  top: '63.95%',
                  width: '14.2%',
                  height: '6.8%',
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

        {/* 6. AUTORIZACIÓN Y FIRMAS - FIRMA DEL CLIENTE */}
        <div
          style={{
            left: '5.5%',
            top: '86.1%',
            width: '28.8%',
            height: '3.0%',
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
                aria-label="Firma o nombre del cliente"
                placeholder=""
                value={fields.clientSignatureText}
                onChange={(e) => updateField('clientSignatureText', e.target.value)}
                style={{ fontSize: '1.55cqw' }}
                className="w-full h-full bg-transparent hover:bg-cyan-500/10 focus:bg-cyan-500/15 focus:outline-none text-center font-semibold text-slate-900 px-1 print:bg-transparent"
              />
              <button
                type="button"
                onClick={() => setSignatureDrawerOpen(true)}
                className="print:hidden opacity-85 hover:opacity-100 absolute right-0 top-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-600/90 text-white text-[10px] font-bold shadow cursor-pointer"
                title="Capturar firma digital del cliente"
              >
                <PenTool className="w-2.5 h-2.5" />
                Firmar
              </button>
            </div>
          )}
        </div>

        {/* 6. AUTORIZACIÓN Y FIRMAS - RECIBE TEKNOVANT */}
        <input
          type="text"
          aria-label="Recibe TEKNOVANT"
          placeholder="Técnico / Receptor"
          value={fields.receivedBy}
          onChange={(e) => updateField('receivedBy', e.target.value)}
          style={{
            left: '41.4%',
            top: '86.6%',
            width: '28.0%',
            height: '2.4%',
            fontSize: '1.65cqw',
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
                Firma del Cliente para Remisión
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
