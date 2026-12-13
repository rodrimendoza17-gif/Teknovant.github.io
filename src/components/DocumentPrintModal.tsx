import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  Share2,
  FileText,
  ShieldCheck,
  CheckCircle,
  Smartphone,
  Calendar,
  User,
  Wrench,
  Receipt,
  Layers,
  Landmark,
  CreditCard,
  RotateCcw,
  Save,
  Eraser,
  Image as ImageIcon,
  Check,
  Eye,
  Edit3,
  Download,
  Loader2
} from 'lucide-react';
import { RepairOrder, Quote, Invoice, WorkshopSettings } from '../types/workshop';
import {
  calculateOrderTotals,
  formatCurrency,
  openWhatsApp,
  generateWhatsAppMessage,
  generateInvoiceWhatsAppMessage
} from '../utils/whatsapp';
import type { SendWhatsAppPayload } from './WhatsAppSessionView';
import {
  EditablePngRemisionSheet,
  EditablePngRemisionFields,
  buildInitialPngRemisionFields,
  parseAmountInput
} from './EditablePngRemisionSheet';
import {
  EditablePngPaymentNoteSheet,
  EditablePngPaymentNoteFields,
  buildInitialPngPaymentNoteFields
} from './EditablePngPaymentNoteSheet';
import {
  EditablePngQuoteSheet,
  EditablePngQuoteFields,
  buildInitialPngQuoteFields
} from './EditablePngQuoteSheet';
import { inferDefaultWarrantyTypeLabel } from './WarrantyShieldBadge';
import {
  renderPngRemisionComposite,
  generatePngRemisionPdf,
  renderPngPaymentNoteComposite,
  generatePngPaymentNotePdf,
  renderPngQuoteComposite,
  generatePngQuotePdf,
  generateStandardDocumentPdf,
  triggerBlobDownload,
  printCompositeImageCleanly
} from '../utils/pdfExport';

export type DocumentType = 'remision_entrada' | 'recibo_entrega' | 'factura' | 'cotizacion';

interface DocumentPrintModalProps {
  type: DocumentType;
  order?: RepairOrder;
  orders?: RepairOrder[];
  quote?: Quote;
  invoice?: Invoice;
  settings: WorkshopSettings;
  onUpdateOrder?: (updatedOrder: RepairOrder) => Promise<void> | void;
  onUpdateQuote?: (updatedQuote: Quote) => Promise<void> | void;
  whatsappConnected?: boolean;
  onSendWhatsApp?: (payload: SendWhatsAppPayload) => Promise<void>;
  onClose: () => void;
}

const REVERSE_PAYMENT_METHOD: Record<string, NonNullable<RepairOrder['paymentMethod']>> = {
  efectivo: 'efectivo',
  transferencia: 'transferencia',
  deposito: 'deposito',
  'depósito': 'deposito',
  tarjeta: 'tarjeta',
  'billetera digital': 'nequi_daviplata',
  nequi_daviplata: 'nequi_daviplata',
  otro: 'otro',
};

export const DocumentPrintModal: React.FC<DocumentPrintModalProps> = ({
  type,
  order,
  orders = [],
  quote,
  invoice,
  settings,
  onUpdateOrder,
  onUpdateQuote,
  whatsappConnected = false,
  onSendWhatsApp,
  onClose
}) => {
  const isIntakeRemisionPng = type === 'remision_entrada';
  const isPaymentNotePng = type === 'recibo_entrega' || type === 'factura';
  const isQuotePng = type === 'cotizacion';
  const isOfficialPngType = isIntakeRemisionPng || isPaymentNotePng || isQuotePng;

  const linkedOrder =
    order ||
    (invoice
      ? orders.find(
          (o) =>
            (invoice.orderId && o.id === invoice.orderId) ||
            (invoice.orderNumber && o.orderNumber === invoice.orderNumber)
        )
      : undefined);

  const [printFormat, setPrintFormat] = useState<'png_oficial' | 'a4' | 'ticket'>(
    isOfficialPngType ? 'png_oficial' : 'a4'
  );
  const currency = settings.currency || '$';
  const totals = linkedOrder ? calculateOrderTotals(linkedOrder) : null;

  const [pngFields, setPngFields] = useState<EditablePngRemisionFields>(() =>
    buildInitialPngRemisionFields(
      linkedOrder,
      totals?.total,
      totals?.balanceDue,
      settings.defaultWarrantyDays
    )
  );
  const [paymentNoteFields, setPaymentNoteFields] = useState<EditablePngPaymentNoteFields>(() =>
    buildInitialPngPaymentNoteFields({
      order: linkedOrder,
      invoice,
      totalAmount: totals?.total,
      balanceDueAmount: totals?.balanceDue,
      settings,
    })
  );
  const [quoteFields, setQuoteFields] = useState<EditablePngQuoteFields>(() =>
    buildInitialPngQuoteFields({ quote, settings })
  );
  const [pngDirty, setPngDirty] = useState(false);
  const [savingPngOrder, setSavingPngOrder] = useState(false);
  const [savedPngFeedback, setSavedPngFeedback] = useState(false);

  // Print preview & PDF export state
  const [isPrintPreview, setIsPrintPreview] = useState(false);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState<'preview' | 'download' | 'print' | 'whatsapp' | null>(null);
  const [pdfNotice, setPdfNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setPrintFormat(isOfficialPngType ? 'png_oficial' : 'a4');
    const nextTotals = linkedOrder ? calculateOrderTotals(linkedOrder) : null;
    setPngFields(
      buildInitialPngRemisionFields(
        linkedOrder,
        nextTotals?.total,
        nextTotals?.balanceDue,
        settings.defaultWarrantyDays
      )
    );
    setPaymentNoteFields(
      buildInitialPngPaymentNoteFields({
        order: linkedOrder,
        invoice,
        totalAmount: nextTotals?.total,
        balanceDueAmount: nextTotals?.balanceDue,
        settings,
      })
    );
    setQuoteFields(buildInitialPngQuoteFields({ quote, settings }));
    setPngDirty(false);
    setSavedPngFeedback(false);
    setIsPrintPreview(false);
    setPreviewImageUrl(null);
    setPdfNotice(null);
  }, [
    type,
    isOfficialPngType,
    linkedOrder?.id,
    linkedOrder?.status,
    linkedOrder?.deliveredAt,
    linkedOrder?.createdAt,
    linkedOrder?.depositPaid,
    linkedOrder?.laborCost,
    linkedOrder?.paymentMethod,
    linkedOrder?.warrantyDays,
    linkedOrder?.signatureEntryUrl,
    linkedOrder?.signatureDeliveryUrl,
    linkedOrder?.reportedFault,
    linkedOrder?.physicalCondition,
    linkedOrder?.clientName,
    linkedOrder?.clientPhone,
    linkedOrder?.brand,
    linkedOrder?.model,
    linkedOrder?.serialOrImei,
    linkedOrder?.technicianAssigned,
    settings.defaultWarrantyDays,
    invoice?.id,
    invoice?.paymentStatus,
    invoice?.total,
    quote?.id,
    quote?.quoteNumber,
    quote?.total,
    quote?.laborCost,
    quote?.discount,
    quote?.clientName,
    quote?.clientPhone,
    quote?.deviceDescription,
    quote?.issueDescription,
    quote?.notes,
    quote?.quoteSource,
    quote?.estimatedTime,
  ]);

  const effectiveFormat: 'png_oficial' | 'a4' | 'ticket' =
    isOfficialPngType && printFormat === 'a4' ? 'png_oficial' : printFormat;

  const buildCurrentPdfResult = async () => {
    if (isIntakeRemisionPng && effectiveFormat === 'png_oficial') {
      return generatePngRemisionPdf(pngFields);
    }
    if (isPaymentNotePng && effectiveFormat === 'png_oficial') {
      return generatePngPaymentNotePdf(paymentNoteFields);
    }
    if (isQuotePng && effectiveFormat === 'png_oficial') {
      return generatePngQuotePdf(quoteFields);
    }
    return generateStandardDocumentPdf({
      type,
      format: effectiveFormat === 'ticket' ? 'ticket' : 'a4',
      order: linkedOrder,
      quote,
      invoice,
      settings,
    });
  };

  const handleTogglePreview = async () => {
    if (isPrintPreview) {
      setIsPrintPreview(false);
      return;
    }
    setPdfNotice(null);
    if (effectiveFormat === 'png_oficial' && isOfficialPngType) {
      setPdfBusy('preview');
      try {
        const { previewPngUrl } = isPaymentNotePng
          ? await renderPngPaymentNoteComposite(paymentNoteFields)
          : isQuotePng
          ? await renderPngQuoteComposite(quoteFields)
          : await renderPngRemisionComposite(pngFields);
        setPreviewImageUrl(previewPngUrl);
        setIsPrintPreview(true);
      } catch (err: unknown) {
        setPdfNotice({
          kind: 'err',
          text: err instanceof Error ? err.message : 'No se pudo generar la vista previa.',
        });
      } finally {
        setPdfBusy(null);
      }
    } else {
      setIsPrintPreview(true);
    }
  };

  const handleDownloadPdf = async () => {
    setPdfBusy('download');
    setPdfNotice(null);
    try {
      const pdf = await buildCurrentPdfResult();
      if (pdf.previewImageUrl) {
        setPreviewImageUrl(pdf.previewImageUrl);
      }
      triggerBlobDownload(pdf.blob, pdf.filename);
      URL.revokeObjectURL(pdf.blobUrl);
      setPdfNotice({
        kind: 'ok',
        text: `PDF guardado en tu PC: ${pdf.filename}`,
      });
    } catch (err: unknown) {
      setPdfNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : 'No se pudo generar el archivo PDF.',
      });
    } finally {
      setPdfBusy(null);
    }
  };

  const handlePrint = async () => {
    setPdfNotice(null);
    if (effectiveFormat === 'png_oficial' && isOfficialPngType) {
      setPdfBusy('print');
      try {
        const { previewPngUrl } = isPaymentNotePng
          ? await renderPngPaymentNoteComposite(paymentNoteFields)
          : isQuotePng
          ? await renderPngQuoteComposite(quoteFields)
          : await renderPngRemisionComposite(pngFields);
        setPreviewImageUrl(previewPngUrl);
        const printed = await printCompositeImageCleanly(previewPngUrl, docTitle);
        if (!printed) {
          window.print();
        }
      } catch {
        window.print();
      } finally {
        setPdfBusy(null);
      }
      return;
    }

    // Standard A4 or 80mm Ticket print via @media print isolated rules
    window.print();
  };

  const handleShareWhatsApp = async () => {
    setPdfNotice(null);
    let targetPhone = '';
    let targetName = 'Cliente';
    let msg = '';
    let category: 'cotizacion' | 'factura' | 'seguimiento' | 'manual' = 'seguimiento';
    let referenceNumber = docNumber;

    if (type === 'cotizacion' && quote) {
      targetPhone = quoteFields.clientPhone || quote.clientPhone;
      targetName = quoteFields.clientName || quote.clientName;
      msg = generateWhatsAppMessage('cotizacion', undefined, quote, settings);
      category = 'cotizacion';
      referenceNumber = quoteFields.folio || quote.quoteNumber;
    } else if (type === 'remision_entrada' && linkedOrder) {
      targetPhone = pngFields.clientPhone || linkedOrder.clientPhone;
      targetName = pngFields.clientName || linkedOrder.clientName;
      msg = generateWhatsAppMessage('remision_entrada', linkedOrder, undefined, settings);
      category = 'seguimiento';
      referenceNumber = pngFields.folio || linkedOrder.orderNumber;
    } else if (type === 'recibo_entrega' && linkedOrder) {
      targetPhone = paymentNoteFields.clientPhone || linkedOrder.clientPhone;
      targetName = paymentNoteFields.clientName || linkedOrder.clientName;
      msg = generateWhatsAppMessage('entrega_recibo', linkedOrder, undefined, settings);
      category = 'seguimiento';
      referenceNumber = paymentNoteFields.folio || linkedOrder.orderNumber;
    } else if (type === 'factura' && invoice) {
      targetPhone = paymentNoteFields.clientPhone || invoice.clientPhone;
      targetName = paymentNoteFields.clientName || invoice.clientName;
      msg = generateInvoiceWhatsAppMessage(invoice, settings);
      category = 'factura';
      referenceNumber = invoice.invoiceNumber;
    } else if (linkedOrder) {
      targetPhone = linkedOrder.clientPhone;
      targetName = linkedOrder.clientName;
      msg = generateWhatsAppMessage('actualizacion_estado', linkedOrder, undefined, settings);
      category = 'seguimiento';
      referenceNumber = linkedOrder.orderNumber;
    }

    if (!targetPhone) return;

    if (whatsappConnected && onSendWhatsApp) {
      setPdfBusy('whatsapp');
      try {
        const pdf = await buildCurrentPdfResult();
        URL.revokeObjectURL(pdf.blobUrl);
        await onSendWhatsApp({
          toPhone: targetPhone,
          clientName: targetName,
          message: msg,
          category,
          referenceNumber,
          pdfBase64: pdf.base64,
          pdfFileName: pdf.filename,
        });
        setPdfNotice({
          kind: 'ok',
          text: `PDF ${pdf.filename} enviado por WhatsApp a ${targetName}.`,
        });
      } catch (err: unknown) {
        setPdfNotice({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Error enviando PDF por WhatsApp.',
        });
      } finally {
        setPdfBusy(null);
      }
    } else {
      try {
        const pdf = await buildCurrentPdfResult();
        triggerBlobDownload(pdf.blob, pdf.filename);
        URL.revokeObjectURL(pdf.blobUrl);
        setPdfNotice({
          kind: 'ok',
          text: `PDF descargado (${pdf.filename}) para adjuntarlo en el chat de WhatsApp.`,
        });
      } catch {
        // continue to open WhatsApp text
      }
      openWhatsApp(targetPhone, msg);
    }
  };

  // Determine title and subtitle
  let docTitle = 'Remisión de Entrada & Orden de Servicio';
  let docBadge = 'REMISIÓN DE ENTRADA';
  let docNumber = order?.orderNumber || 'ORD-000';
  let docDate = order ? new Date(order.createdAt).toLocaleDateString() : new Date().toLocaleDateString();

  if (type === 'recibo_entrega') {
    docTitle = 'Comprobante de Entrega & Garantía';
    docBadge = 'COMPROBANTE DE ENTREGA';
    docDate = order?.deliveredAt ? new Date(order.deliveredAt).toLocaleDateString() : new Date().toLocaleDateString();
  } else if (type === 'cotizacion') {
    docTitle = 'Cotización Técnica de Laboratorio';
    docBadge = 'COTIZACIÓN FORMAL';
    docNumber = quote?.quoteNumber || 'COT-000';
    docDate = quote ? new Date(quote.createdAt).toLocaleDateString() : new Date().toLocaleDateString();
  } else if (type === 'factura') {
    docTitle = 'Factura de Venta / Servicio';
    docBadge = 'FACTURA DE SERVICIO';
    docNumber = invoice?.invoiceNumber || 'FAC-000';
    docDate = invoice ? new Date(invoice.createdAt).toLocaleDateString() : new Date().toLocaleDateString();
  }

  const handlePngFieldsChange = (next: EditablePngRemisionFields) => {
    setPngFields(next);
    setPngDirty(true);
    setSavedPngFeedback(false);
  };

  const handlePaymentNoteFieldsChange = (next: EditablePngPaymentNoteFields) => {
    setPaymentNoteFields(next);
    setPngDirty(true);
    setSavedPngFeedback(false);
  };

  const handleQuoteFieldsChange = (next: EditablePngQuoteFields) => {
    setQuoteFields(next);
    setPngDirty(true);
    setSavedPngFeedback(false);
  };

  const handleWarrantyChange = (nextDaysRaw: number, customTypeLabel?: string) => {
    const safeDays = Math.max(0, Math.round(Number(nextDaysRaw) || 0));
    const resolvedType =
      customTypeLabel !== undefined
        ? customTypeLabel
        : inferDefaultWarrantyTypeLabel(safeDays);

    if (isPaymentNotePng) {
      const warrantyBullet =
        safeDays === 0
          ? '• Garantía acordada: Sin garantía (0 días)'
          : `• Garantía acordada: ${safeDays} días (${resolvedType || inferDefaultWarrantyTypeLabel(safeDays)})`;
      const existingLines = paymentNoteFields.repairDetails.split(/\r?\n/);
      const idx = existingLines.findIndex((line) =>
        /^•?\s*garant[ií]a/i.test(line.trim())
      );
      let nextDetails = paymentNoteFields.repairDetails;
      if (idx >= 0) {
        existingLines[idx] = warrantyBullet;
        nextDetails = existingLines.join('\n');
      } else if (nextDetails.trim()) {
        nextDetails = `${nextDetails.trimEnd()}\n${warrantyBullet}`;
      } else {
        nextDetails = warrantyBullet;
      }

      setPaymentNoteFields((prev) => ({
        ...prev,
        warrantyDays: safeDays,
        warrantyTypeLabel: resolvedType,
        repairDetails: nextDetails,
      }));
    } else if (isIntakeRemisionPng) {
      setPngFields((prev) => ({
        ...prev,
        warrantyDays: safeDays,
        warrantyTypeLabel: resolvedType,
      }));
    }

    setPngDirty(true);
    setSavedPngFeedback(false);
  };

  const handleResetPngFromOrder = () => {
    if (isPaymentNotePng) {
      setPaymentNoteFields(
        buildInitialPngPaymentNoteFields({
          order: linkedOrder,
          invoice,
          totalAmount: totals?.total,
          balanceDueAmount: totals?.balanceDue,
          settings,
        })
      );
    } else if (isQuotePng) {
      setQuoteFields(buildInitialPngQuoteFields({ quote, settings }));
    } else {
      setPngFields(
        buildInitialPngRemisionFields(
          linkedOrder,
          totals?.total,
          totals?.balanceDue,
          settings.defaultWarrantyDays
        )
      );
    }
    setPngDirty(false);
  };

  const handleClearPngToBlank = () => {
    if (isPaymentNotePng) {
      setPaymentNoteFields(buildInitialPngPaymentNoteFields({ settings }));
    } else if (isQuotePng) {
      setQuoteFields(buildInitialPngQuoteFields({ settings }));
    } else {
      setPngFields(
        buildInitialPngRemisionFields(
          undefined,
          undefined,
          undefined,
          settings.defaultWarrantyDays
        )
      );
    }
    setPngDirty(false);
  };

  const handleSavePngEditsToOrder = async () => {
    if (isQuotePng && quote && onUpdateQuote) {
      setSavingPngOrder(true);
      try {
        const nextLabor = parseAmountInput(quoteFields.laborCost);
        const nextDiscount = parseAmountInput(quoteFields.discount);
        const nextTotal = parseAmountInput(quoteFields.totalCost);
        const updatedQuote: Quote = {
          ...quote,
          quoteNumber: quoteFields.folio.trim() || quote.quoteNumber,
          clientName: quoteFields.clientName.trim() || quote.clientName,
          clientPhone: quoteFields.clientPhone.trim() || quote.clientPhone,
          deviceDescription: quoteFields.deviceOrService.trim() || quote.deviceDescription,
          issueDescription: quoteFields.faultOrRequest.trim() || quote.issueDescription,
          laborCost: nextLabor,
          discount: nextDiscount,
          total: nextTotal,
          estimatedTime: quoteFields.estimatedTime.trim() || quote.estimatedTime,
        };
        await onUpdateQuote(updatedQuote);
        setPngDirty(false);
        setSavedPngFeedback(true);
      } finally {
        setSavingPngOrder(false);
      }
      return;
    }

    if (!linkedOrder || !onUpdateOrder) return;
    setSavingPngOrder(true);
    try {
      if (isPaymentNotePng) {
        const normalizedPaymentKey = paymentNoteFields.paymentMethod.trim().toLowerCase();
        const mappedPayment =
          REVERSE_PAYMENT_METHOD[normalizedPaymentKey] || linkedOrder.paymentMethod || 'efectivo';
        const nextDeposit = parseAmountInput(paymentNoteFields.previousDeposit);
        const updatedOrder: RepairOrder = {
          ...linkedOrder,
          clientName: paymentNoteFields.clientName.trim() || linkedOrder.clientName,
          clientPhone: paymentNoteFields.clientPhone.trim() || linkedOrder.clientPhone,
          brand: paymentNoteFields.brand.trim() || linkedOrder.brand,
          model: paymentNoteFields.model.trim() || linkedOrder.model,
          serialOrImei: paymentNoteFields.serialOrImei.trim(),
          depositPaid: nextDeposit,
          paymentMethod: mappedPayment,
          warrantyDays: Math.max(0, Math.round(Number(paymentNoteFields.warrantyDays) || 0)),
          signatureDeliveryUrl: paymentNoteFields.clientSignatureUrl,
          technicianAssigned: paymentNoteFields.technician.trim() || linkedOrder.technicianAssigned,
        };
        await onUpdateOrder(updatedOrder);
        setPngDirty(false);
        setSavedPngFeedback(true);
        return;
      }

      const nextDeposit = parseAmountInput(pngFields.depositPaid);
      const nextEstimatedTotal = parseAmountInput(pngFields.estimatedCost);
      const partsSubtotal = (linkedOrder.parts || []).reduce((s, p) => s + p.price * p.quantity, 0);
      const taxFactor = 1 + (linkedOrder.taxPercent || 0) / 100;
      const targetPreTaxSubtotal = taxFactor > 0 ? nextEstimatedTotal / taxFactor : nextEstimatedTotal;
      const nextLaborCost = Math.max(
        0,
        Math.round((targetPreTaxSubtotal + (linkedOrder.discount || 0) - partsSubtotal) * 100) / 100
      );

      const normalizedPaymentKey = pngFields.paymentMethod.trim().toLowerCase();
      const mappedPayment =
        REVERSE_PAYMENT_METHOD[normalizedPaymentKey] || linkedOrder.paymentMethod || 'efectivo';

      const parsedAccessories = pngFields.accessories
        .split(',')
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && s.toLowerCase() !== 'ninguno');

      const updatedOrder: RepairOrder = {
        ...linkedOrder,
        orderNumber: pngFields.folio.trim() || linkedOrder.orderNumber,
        clientName: pngFields.clientName.trim() || linkedOrder.clientName,
        clientPhone: pngFields.clientPhone.trim() || linkedOrder.clientPhone,
        brand: pngFields.brand.trim() || linkedOrder.brand,
        model: pngFields.model.trim() || linkedOrder.model,
        serialOrImei: pngFields.serialOrImei.trim(),
        accessories: parsedAccessories,
        reportedFault: pngFields.reportedFault.trim() || linkedOrder.reportedFault,
        physicalCondition: pngFields.physicalCondition.trim(),
        technicalDiagnostic: pngFields.requestedService.trim() || linkedOrder.technicalDiagnostic,
        laborCost: nextLaborCost,
        depositPaid: nextDeposit,
        paymentMethod: mappedPayment,
        warrantyDays: Math.max(0, Math.round(Number(pngFields.warrantyDays) || 0)),
        signatureEntryUrl: pngFields.clientSignatureUrl,
        technicianAssigned: pngFields.receivedBy.trim() || linkedOrder.technicianAssigned,
      };

      await onUpdateOrder(updatedOrder);
      setPngDirty(false);
      setSavedPngFeedback(true);
    } finally {
      setSavingPngOrder(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto print:p-0 print:bg-white print:static print:backdrop-blur-none print:overflow-visible">
      <div className="relative w-full max-w-4xl bg-white dark:bg-zinc-900 rounded-xl shadow-2xl flex flex-col max-h-[96vh] print:max-h-none print:shadow-none print:w-full print:rounded-none print:overflow-visible">
        
        {/* Modal Toolbar (hidden when printing) */}
        <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 px-4 py-2.5 bg-zinc-50 dark:bg-zinc-950 rounded-t-xl print:hidden">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-blue-100 dark:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded-lg">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-zinc-900 dark:text-white text-sm">{docTitle}</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400 rounded">
                  1 Hoja Breve
                </span>
              </div>
              <p className="text-[11px] text-zinc-500">Folio: <span className="font-mono font-medium">{docNumber}</span></p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
            {/* Format toggle: Official PNG + Ticket on Remision & Nota de Pago; Hoja Carta + Ticket on Cotizacion */}
            <div className="flex items-center bg-zinc-200 dark:bg-zinc-800 rounded-lg p-0.5 text-xs font-medium">
              {isOfficialPngType ? (
                <button
                  type="button"
                  onClick={() => {
                    setPrintFormat('png_oficial');
                    setIsPrintPreview(false);
                  }}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition cursor-pointer ${
                    effectiveFormat === 'png_oficial'
                      ? 'bg-blue-600 text-white shadow-xs font-semibold'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  {isPaymentNotePng
                    ? 'Nota de Pago PNG'
                    : isQuotePng
                    ? 'Cotización Oficial PNG'
                    : 'Formato Oficial PNG'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPrintFormat('a4');
                    setIsPrintPreview(false);
                  }}
                  className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                    effectiveFormat === 'a4'
                      ? 'bg-white dark:bg-zinc-750 text-zinc-900 dark:text-white shadow-xs'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Hoja Carta / A4
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setPrintFormat('ticket');
                  setIsPrintPreview(false);
                }}
                className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                  effectiveFormat === 'ticket'
                    ? 'bg-white dark:bg-zinc-750 text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Ticket 80mm
              </button>
            </div>

            <button
              type="button"
              onClick={handleTogglePreview}
              disabled={pdfBusy === 'preview'}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition shadow-xs cursor-pointer ${
                isPrintPreview
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-cyan-300 border border-cyan-500/30'
              }`}
              title="Vista previa exacta del archivo a imprimir o guardar"
            >
              {pdfBusy === 'preview' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : isPrintPreview ? (
                <Edit3 className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              <span>{isPrintPreview ? 'Seguir Editando' : 'Vista Previa'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={pdfBusy === 'download'}
              className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition shadow-xs cursor-pointer"
              title="Descargar archivo PDF en tu PC como prueba"
            >
              {pdfBusy === 'download' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Guardar PDF</span>
            </button>

            <button
              type="button"
              onClick={handleShareWhatsApp}
              disabled={pdfBusy === 'whatsapp'}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-medium transition shadow-xs cursor-pointer"
              title={whatsappConnected ? 'Enviar PDF directo por WhatsApp' : 'Descargar PDF y abrir WhatsApp'}
            >
              {pdfBusy === 'whatsapp' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {whatsappConnected ? 'Enviar PDF WhatsApp' : 'WhatsApp'}
              </span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              disabled={pdfBusy === 'print'}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition shadow-xs cursor-pointer"
            >
              {pdfBusy === 'print' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>Imprimir</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 rounded-lg hover:bg-zinc-200 dark:hover:bg-zinc-800 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Status notice banner (PDF saved / sent / error) */}
        {pdfNotice && (
          <div
            className={`px-4 py-2 border-b text-xs font-medium flex items-center justify-between gap-2 print:hidden ${
              pdfNotice.kind === 'ok'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-950/90 border-rose-500/40 text-rose-200'
            }`}
          >
            <span>{pdfNotice.text}</span>
            <button
              type="button"
              onClick={() => setPdfNotice(null)}
              className="text-xs opacity-75 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        {/* Editable PNG Controls Bar */}
        {isOfficialPngType && effectiveFormat === 'png_oficial' && !isPrintPreview && (
          <div className="px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-blue-50/90 dark:bg-[#091229] flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
            <span className="text-blue-900 dark:text-cyan-200 font-medium">
              {isPaymentNotePng
                ? 'Haz clic sobre cualquier campo de la Nota de Pago para editar montos, método o firma antes de guardar o enviar PDF.'
                : isQuotePng
                ? 'Haz clic sobre cualquier campo de la Cotización Oficial para editar conceptos, montos, vigencia o firma antes de guardar o enviar PDF.'
                : 'Haz clic sobre cualquier línea del formato para editar datos, anticipo o firma. Usa "Vista Previa" para ver el archivo final antes de imprimir o guardar PDF.'}
            </span>
            <div className="flex items-center gap-2">
              {(linkedOrder || invoice || quote) && (
                <button
                  type="button"
                  onClick={handleResetPngFromOrder}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Restaurar Datos
                </button>
              )}
              <button
                type="button"
                onClick={handleClearPngToBlank}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition cursor-pointer"
              >
                <Eraser className="w-3 h-3" />
                Dejar en Blanco
              </button>
              {((linkedOrder && onUpdateOrder) || (isQuotePng && quote && onUpdateQuote)) &&
                (pngDirty || savedPngFeedback) && (
                  <button
                    type="button"
                    disabled={savingPngOrder || !pngDirty}
                    onClick={handleSavePngEditsToOrder}
                    className={`inline-flex items-center gap-1 px-3 py-1 rounded-md font-bold transition cursor-pointer ${
                      savedPngFeedback && !pngDirty
                        ? 'bg-emerald-600 text-white'
                        : 'bg-cyan-600 hover:bg-cyan-500 text-white'
                    }`}
                  >
                    {savedPngFeedback && !pngDirty ? (
                      <>
                        <Check className="w-3 h-3" />
                        {isQuotePng ? 'Cotización Guardada' : 'Guardado en Orden'}
                      </>
                    ) : (
                      <>
                        <Save className="w-3 h-3" />
                        {savingPngOrder
                          ? 'Guardando...'
                          : isQuotePng
                          ? 'Guardar Cambios en Cotización'
                          : 'Guardar Cambios en Orden'}
                      </>
                    )}
                  </button>
                )}
            </div>

            {(isIntakeRemisionPng || isPaymentNotePng) && (() => {
              const activeWarrantyDays = isPaymentNotePng
                ? paymentNoteFields.warrantyDays
                : pngFields.warrantyDays;
              const activeWarrantyType = isPaymentNotePng
                ? paymentNoteFields.warrantyTypeLabel
                : pngFields.warrantyTypeLabel;
              const presets: Array<{ days: number; label: string; short: string }> = [
                { days: 0, label: 'Sin garantía', short: 'Sin garantía (0d)' },
                { days: 15, label: 'Incell - Económico', short: '15d Incell / Econ.' },
                { days: 30, label: 'OLED - Original', short: '30d OLED / Orig.' },
                { days: 60, label: 'Acordada en taller', short: '60 días' },
                { days: 90, label: 'Acordada en taller', short: '90 días' },
              ];
              return (
                <div className="w-full pt-1.5 mt-0.5 border-t border-blue-200/80 dark:border-cyan-500/20 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 font-bold text-blue-950 dark:text-cyan-200">
                      <ShieldCheck className="w-3.5 h-3.5 text-cyan-500" />
                      Garantía acordada:
                    </span>
                    {presets.map((p) => {
                      const isActive =
                        activeWarrantyDays === p.days &&
                        (p.days === 0 ||
                          p.days === 60 ||
                          p.days === 90 ||
                          activeWarrantyType === p.label);
                      return (
                        <button
                          key={p.short}
                          type="button"
                          onClick={() => handleWarrantyChange(p.days, p.label)}
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-bold transition cursor-pointer ${
                            isActive
                              ? p.days === 0
                                ? 'bg-amber-600 border-amber-500 text-white shadow-xs'
                                : p.days === 30
                                ? 'bg-emerald-600 border-emerald-500 text-white shadow-xs'
                                : 'bg-cyan-600 border-cyan-500 text-white shadow-xs'
                              : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                          }`}
                        >
                          {p.short}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                      Días:
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={365}
                      value={activeWarrantyDays}
                      onChange={(e) => handleWarrantyChange(Number(e.target.value) || 0)}
                      className="w-16 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5 text-xs font-mono font-bold text-zinc-900 dark:text-white outline-none focus:border-cyan-500"
                    />
                    <label className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 ml-1">
                      Tipo:
                    </label>
                    <input
                      type="text"
                      value={activeWarrantyType}
                      placeholder="Ej. Incell / OLED / General"
                      onChange={(e) =>
                        handleWarrantyChange(activeWarrantyDays, e.target.value)
                      }
                      className="w-36 sm:w-40 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-2 py-0.5 text-xs font-medium text-zinc-900 dark:text-white outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* Print Preview Bar */}
        {isPrintPreview && (
          <div className="px-4 py-2 border-b border-amber-500/30 bg-amber-950/80 text-amber-100 flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
            <span className="flex items-center gap-1.5 font-medium">
              <Eye className="w-4 h-4 text-amber-300" />
              Vista Previa Final — Así exactamente saldrá impresa la hoja o el archivo PDF en tu PC.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={pdfBusy === 'download'}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Guardar PDF
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
              >
                <Printer className="w-3 h-3" />
                Imprimir Ahora
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Printable Document Container */}
        <div className="p-3 sm:p-5 overflow-y-auto flex-1 bg-zinc-200 dark:bg-zinc-950 flex justify-center print:p-0 print:bg-white print:overflow-visible">
          {isOfficialPngType && effectiveFormat === 'png_oficial' ? (
            isPrintPreview && previewImageUrl ? (
              <div
                id="printable-document"
                className="printable-png-sheet bg-white shadow-2xl border border-zinc-300 print:border-none print:shadow-none w-full max-w-[780px] p-2 sm:p-4 flex items-center justify-center"
              >
                <img
                  src={previewImageUrl}
                  alt="Vista Previa Oficial TEKNOVANT"
                  className="w-full h-auto block border border-zinc-200 print:border-none"
                />
              </div>
            ) : (
              <div
                id="printable-document"
                className="printable-png-sheet bg-white shadow-xl border border-zinc-300 print:border-none print:shadow-none w-full max-w-[780px]"
              >
                {isPaymentNotePng ? (
                  <EditablePngPaymentNoteSheet
                    fields={paymentNoteFields}
                    onChange={handlePaymentNoteFieldsChange}
                  />
                ) : isQuotePng ? (
                  <EditablePngQuoteSheet
                    fields={quoteFields}
                    onChange={handleQuoteFieldsChange}
                  />
                ) : (
                  <EditablePngRemisionSheet fields={pngFields} onChange={handlePngFieldsChange} />
                )}
              </div>
            )
          ) : (
          /* Printable Sheet: strictly bounded for clean single-page letter/A4 printing */
          <div
            id="printable-document"
            className={`bg-white text-zinc-900 shadow-lg border border-zinc-200 print:border-none print:shadow-none transition-all ${
              effectiveFormat === 'ticket'
                ? 'w-full max-w-[380px] p-4 text-xs font-mono'
                : 'w-full max-w-3xl p-5 sm:p-6 print:p-2 text-xs leading-normal'
            }`}
          >
            {/* Header: Shop branding & document summary */}
            <div className="flex flex-row justify-between items-start gap-3 border-b-2 border-zinc-900 pb-2.5">
              <div className="flex items-center gap-2.5">
                {settings.logoUrl ? (
                  <img
                    src={settings.logoUrl}
                    alt={settings.name}
                    className="w-11 h-11 object-contain rounded-md border border-zinc-200"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-zinc-900 border border-cyan-500/50 flex items-center justify-center text-cyan-400 font-bold shadow-xs shrink-0">
                    <Wrench className="w-5 h-5 text-cyan-400" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-1.5">
                    <h1 className="font-mono font-black text-base text-zinc-900 tracking-tight leading-none">
                      {settings.name}
                    </h1>
                    <span className="text-[8.5px] font-mono font-bold px-1 py-0.2 bg-zinc-900 text-cyan-300 rounded uppercase">
                      TEKNOVANT
                    </span>
                  </div>
                  <p className="text-[10px] text-zinc-600 font-medium leading-tight">{settings.slogan}</p>
                  <p className="text-[9.5px] text-zinc-500 leading-tight">
                    <span className="font-mono font-medium">{settings.nitRfc}</span> • Tel/WA: <span className="font-mono">{settings.phone}</span>
                  </p>
                  <p className="text-[9px] text-zinc-500 leading-tight">
                    {settings.address} — {settings.city}
                  </p>
                </div>
              </div>

              <div className="text-right bg-zinc-50 border border-zinc-200 px-3 py-1.5 rounded-lg shrink-0">
                <span className="inline-block px-1.5 py-0.5 bg-blue-900 text-white text-[9.5px] font-bold tracking-wider rounded uppercase">
                  {docBadge}
                </span>
                <div className="text-base font-mono font-black text-blue-950 leading-tight mt-0.5">
                  {docNumber}
                </div>
                <div className="text-[9.5px] text-zinc-600 mt-0.5">
                  <strong>Emisión:</strong> {docDate}
                </div>
                {order?.estimatedDeliveryDate && type === 'remision_entrada' && (
                  <div className="text-[9.5px] text-zinc-600">
                    <strong>Entrega est:</strong> {new Date(order.estimatedDeliveryDate).toLocaleDateString()}
                  </div>
                )}
                {type === 'recibo_entrega' && (
                  <div className="text-[9.5px] text-emerald-800 font-bold bg-emerald-50 px-1 py-0.2 rounded border border-emerald-200 mt-0.5">
                    Garantía:{' '}
                    {(order?.warrantyDays ?? settings.defaultWarrantyDays ?? 30) === 0
                      ? 'Sin garantía (0 días)'
                      : `${order?.warrantyDays ?? settings.defaultWarrantyDays ?? 30} días`}
                  </div>
                )}
              </div>
            </div>

            {/* Document Content based on Type */}
            {type === 'cotizacion' && quote ? (
              /* Quotation View */
              <div className="mt-2.5 space-y-2.5">
                {/* Client info */}
                <div className="grid grid-cols-2 gap-2 bg-zinc-50 p-2 rounded border border-zinc-200 text-[10.5px]">
                  <div>
                    <span className="text-zinc-500 block text-[9.5px]">Cliente:</span>
                    <strong className="text-zinc-900 text-xs">{quote.clientName}</strong>
                    <span className="block text-zinc-600">Tel: {quote.clientPhone}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[9.5px]">Equipo / Vigencia:</span>
                    <strong className="text-zinc-900">{quote.deviceDescription}</strong>
                    <span className="block text-zinc-600">Vigencia hasta: {new Date(quote.validUntil).toLocaleDateString()}</span>
                  </div>
                </div>

                <div className="p-2 bg-zinc-50 rounded border border-zinc-200 text-[10px]">
                  <strong className="text-zinc-700 block uppercase tracking-wider text-[9px] mb-0.5">Diagnóstico y Falla Reportada:</strong>
                  <p className="text-zinc-800 italic leading-snug">"{quote.issueDescription}"</p>
                </div>

                {/* Items Table */}
                <table className="w-full text-left text-[10px] border border-zinc-200">
                  <thead className="bg-zinc-100 text-zinc-700 font-bold border-b border-zinc-200 uppercase text-[9px]">
                    <tr>
                      <th className="py-1 px-2">Concepto / Repuesto</th>
                      <th className="py-1 px-2 text-center w-12">Cant.</th>
                      <th className="py-1 px-2 text-right w-20">Unit.</th>
                      <th className="py-1 px-2 text-right w-20">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {quote.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-1 px-2 font-medium">{item.description}</td>
                        <td className="py-1 px-2 text-center">{item.quantity}</td>
                        <td className="py-1 px-2 text-right">{formatCurrency(item.unitPrice, currency)}</td>
                        <td className="py-1 px-2 text-right font-semibold">{formatCurrency(item.unitPrice * item.quantity, currency)}</td>
                      </tr>
                    ))}
                    {quote.laborCost > 0 && (
                      <tr>
                        <td className="py-1 px-2 font-medium">Mano de obra técnica especializada</td>
                        <td className="py-1 px-2 text-center">1</td>
                        <td className="py-1 px-2 text-right">{formatCurrency(quote.laborCost, currency)}</td>
                        <td className="py-1 px-2 text-right font-semibold">{formatCurrency(quote.laborCost, currency)}</td>
                      </tr>
                    )}
                  </tbody>
                </table>

                {/* Side-by-side Bank & Payment Methods + Totals */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] items-stretch">
                  {/* Bank & payment methods box */}
                  <div className="bg-blue-50/70 border border-blue-200 rounded p-2 text-zinc-800 space-y-1">
                    <div className="font-bold text-blue-900 flex items-center gap-1 text-[10px] uppercase">
                      <Landmark className="w-3.5 h-3.5 text-blue-700" />
                      Medios de Pago, Depósito y Transferencia
                    </div>
                    <div className="flex flex-wrap gap-1 text-[8.5px] font-bold">
                      {settings.acceptedPaymentMethods?.depositoBancario !== false && (
                        <span className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-blue-900">Depósito Bancario</span>
                      )}
                      {settings.acceptedPaymentMethods?.transferencia !== false && (
                        <span className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-blue-900">Transferencia</span>
                      )}
                      {settings.acceptedPaymentMethods?.tarjeta !== false && (
                        <span className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-blue-900">Tarjeta Débito/Crédito</span>
                      )}
                      {settings.acceptedPaymentMethods?.efectivo !== false && (
                        <span className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-blue-900">Efectivo</span>
                      )}
                    </div>
                    <p className="text-[10px]">
                      <strong>Banco:</strong> {settings.bankName || 'Bancolombia'} ({settings.bankAccountType || 'Ahorros'})
                    </p>
                    <p className="text-[10.5px] font-mono font-bold text-zinc-900">
                      <strong>No:</strong> {settings.bankAccountNumber || '458-921478-33'}
                    </p>
                    <p className="text-[9.5px] text-zinc-600">
                      <strong>Titular:</strong> {settings.bankAccountHolder || settings.name}
                    </p>
                    {settings.bankPaymentNotes && (
                      <p className="text-[9px] text-blue-800 italic">
                        {settings.bankPaymentNotes}
                      </p>
                    )}
                    {settings.acceptedPaymentMethods?.tarjeta !== false && settings.cardPaymentNotes && (
                      <p className="text-[9px] text-zinc-700">
                        <CreditCard className="w-3 h-3 inline mr-1 text-blue-700" />
                        {settings.cardPaymentNotes}
                      </p>
                    )}
                  </div>

                  {/* Totals */}
                  <div className="bg-zinc-50 border border-zinc-200 rounded p-2 text-[10px] space-y-1">
                    {quote.discount > 0 && (
                      <div className="flex justify-between text-zinc-600">
                        <span>Descuento aplicado:</span>
                        <span>-{formatCurrency(quote.discount, currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-extrabold text-xs border-t border-zinc-900 pt-1 text-blue-950">
                      <span>Total Cotizado:</span>
                      <span>{formatCurrency(quote.total, currency)}</span>
                    </div>
                    {quote.notes && (
                      <div className="text-[9px] text-zinc-600 pt-1 italic">
                        <strong>Nota:</strong> {quote.notes}
                      </div>
                    )}
                  </div>
                </div>

                {settings.invoiceTerms && (
                  <div className="text-[8.5px] text-zinc-600 bg-zinc-50 px-2 py-1.5 rounded border border-zinc-200 leading-snug whitespace-pre-line">
                    <strong className="block text-zinc-800 text-[9px] font-bold uppercase mb-0.5">Condiciones de Cotización:</strong>
                    {settings.invoiceTerms}
                  </div>
                )}
              </div>
            ) : type === 'factura' && invoice ? (
              /* Invoice View */
              <div className="mt-2.5 space-y-2.5">
                <div className="grid grid-cols-2 gap-2 bg-zinc-50 p-2 rounded border border-zinc-200 text-[10.5px]">
                  <div>
                    <span className="text-zinc-500 block text-[9.5px]">Facturado a:</span>
                    <strong className="text-zinc-900 text-xs">{invoice.clientName}</strong>
                    {invoice.clientDocId && <span className="block text-zinc-600">{invoice.clientDocId}</span>}
                    <span className="block text-zinc-600">Tel: {invoice.clientPhone}</span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block text-[9.5px]">Método & Estado de Pago:</span>
                    <strong className="uppercase text-zinc-900">{invoice.paymentMethod}</strong>
                    <div>
                      <span className="inline-block px-1.5 py-0.2 bg-emerald-100 text-emerald-800 font-bold rounded text-[9.5px] uppercase mt-0.5">
                        {invoice.paymentStatus}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Invoice Table */}
                <table className="w-full text-left text-[10px] border border-zinc-200">
                  <thead className="bg-zinc-100 text-zinc-700 font-bold border-b border-zinc-200 uppercase text-[9px]">
                    <tr>
                      <th className="py-1 px-2">Descripción</th>
                      <th className="py-1 px-2 text-center w-12">Cant.</th>
                      <th className="py-1 px-2 text-right w-20">Unit.</th>
                      <th className="py-1 px-2 text-right w-20">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {invoice.items.map((item, idx) => (
                      <tr key={idx}>
                        <td className="py-1 px-2 font-medium">{item.description}</td>
                        <td className="py-1 px-2 text-center">{item.quantity}</td>
                        <td className="py-1 px-2 text-right">{formatCurrency(item.unitPrice, currency)}</td>
                        <td className="py-1 px-2 text-right font-semibold">{formatCurrency(item.total, currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Bank & Payment Methods + Totals */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10px] items-stretch">
                  <div className="bg-blue-50/70 border border-blue-200 rounded p-2 text-zinc-800 space-y-1">
                    <div className="font-bold text-blue-900 flex items-center gap-1 text-[10px] uppercase">
                      <Landmark className="w-3.5 h-3.5 text-blue-700" />
                      Medios de Cobro & Cuentas Bancarias
                    </div>
                    <div className="flex flex-wrap gap-1 text-[8.5px] font-bold">
                      {settings.acceptedPaymentMethods?.depositoBancario !== false && (
                        <span className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-blue-900">Depósito Bancario</span>
                      )}
                      {settings.acceptedPaymentMethods?.transferencia !== false && (
                        <span className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-blue-900">Transferencia</span>
                      )}
                      {settings.acceptedPaymentMethods?.tarjeta !== false && (
                        <span className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-blue-900">Pago con Tarjeta</span>
                      )}
                      {settings.acceptedPaymentMethods?.efectivo !== false && (
                        <span className="px-1.5 py-0.5 bg-white border border-blue-200 rounded text-blue-900">Efectivo</span>
                      )}
                    </div>
                    <p className="text-[10px]">
                      <strong>Banco:</strong> {settings.bankName || 'Bancolombia'} ({settings.bankAccountType || 'Ahorros'})
                    </p>
                    <p className="text-[10.5px] font-mono font-bold text-zinc-900">
                      <strong>No:</strong> {settings.bankAccountNumber || '458-921478-33'}
                    </p>
                    <p className="text-[9.5px] text-zinc-600">
                      <strong>Titular:</strong> {settings.bankAccountHolder || settings.name}
                    </p>
                    {settings.bankPaymentNotes && (
                      <p className="text-[9px] text-blue-800 italic">
                        {settings.bankPaymentNotes}
                      </p>
                    )}
                    {settings.acceptedPaymentMethods?.tarjeta !== false && settings.cardPaymentNotes && (
                      <p className="text-[9px] text-zinc-700">
                        <CreditCard className="w-3 h-3 inline mr-1 text-blue-700" />
                        {settings.cardPaymentNotes}
                      </p>
                    )}
                  </div>

                  <div className="bg-zinc-50 border border-zinc-200 rounded p-2 text-[10px] space-y-1">
                    <div className="flex justify-between text-zinc-600">
                      <span>Subtotal:</span>
                      <span>{formatCurrency(invoice.subtotal, currency)}</span>
                    </div>
                    {invoice.discount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Descuento:</span>
                        <span>-{formatCurrency(invoice.discount, currency)}</span>
                      </div>
                    )}
                    {invoice.tax > 0 && (
                      <div className="flex justify-between text-zinc-600">
                        <span>IVA:</span>
                        <span>{formatCurrency(invoice.tax, currency)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-extrabold text-xs border-t border-zinc-900 pt-1 text-zinc-950">
                      <span>Total Facturado:</span>
                      <span>{formatCurrency(invoice.total, currency)}</span>
                    </div>
                    {invoice.warrantyText && (
                      <p className="text-[8.5px] text-zinc-600 pt-1 italic">
                        {invoice.warrantyText}
                      </p>
                    )}
                  </div>
                </div>

                {settings.invoiceTerms && (
                  <div className="text-[8.5px] text-zinc-600 bg-zinc-50 px-2 py-1.5 rounded border border-zinc-200 leading-snug whitespace-pre-line">
                    <strong className="block text-zinc-800 text-[9px] font-bold uppercase mb-0.5">Términos y Condiciones de Facturación:</strong>
                    {settings.invoiceTerms}
                  </div>
                )}
              </div>
            ) : order ? (
              /* Remisión de Entrada / Comprobante de Entrega */
              <div className="mt-2 space-y-2">
                {/* Client & Device Grid (Ultra-compact 2-Column Matrix) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-zinc-50 p-2.5 rounded border border-zinc-200 text-[10.5px]">
                  <div>
                    <h4 className="font-bold text-zinc-800 text-[10px] uppercase tracking-wider mb-0.5 flex items-center gap-1">
                      <User className="w-3 h-3 text-blue-600" />
                      Datos del Cliente
                    </h4>
                    <p className="font-bold text-xs text-zinc-950">{order.clientName}</p>
                    <p className="text-zinc-600 leading-tight"><strong>Doc/ID:</strong> {order.clientDocId || 'N/A'}</p>
                    <p className="text-zinc-600 leading-tight"><strong>Teléfono / WhatsApp:</strong> {order.clientPhone}</p>
                    {order.clientAddress && <p className="text-zinc-600 leading-tight"><strong>Dirección:</strong> {order.clientAddress}</p>}
                  </div>

                  <div>
                    <h4 className="font-bold text-zinc-800 text-[10px] uppercase tracking-wider mb-0.5 flex items-center gap-1">
                      <Smartphone className="w-3 h-3 text-blue-600" />
                      Dispositivo & Responsable
                    </h4>
                    <p className="font-bold text-xs text-zinc-950 capitalize">{order.deviceType}: {order.brand} {order.model}</p>
                    <p className="text-zinc-600 font-mono leading-tight"><strong>Serial / IMEI:</strong> {order.serialOrImei || 'No visible'}</p>
                    <div className="flex items-center gap-2 leading-tight">
                      <span className="text-zinc-600"><strong>Color:</strong> {order.color || 'N/A'}</span>
                      {order.passcode && (
                        <span className="text-zinc-800 font-mono bg-zinc-200 px-1 py-0.2 rounded text-[9.5px]">
                          <strong>PIN:</strong> {order.passcode}
                        </span>
                      )}
                    </div>
                    <p className="text-zinc-600 leading-tight"><strong>Técnico:</strong> {order.technicianAssigned}</p>
                  </div>
                </div>

                {/* Technical Diagnostic & Physical condition row */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10px]">
                  <div className="border border-zinc-200 p-2 rounded bg-white sm:col-span-1">
                    <strong className="text-zinc-800 block text-[9.5px] uppercase tracking-wider">Falla Reportada:</strong>
                    <p className="text-zinc-700 italic mt-0.5 leading-snug">"{order.reportedFault}"</p>
                  </div>

                  <div className="border border-zinc-200 p-2 rounded bg-white sm:col-span-1">
                    <strong className="text-zinc-800 block text-[9.5px] uppercase tracking-wider">Informe / Diagnóstico:</strong>
                    <p className="text-zinc-700 mt-0.5 leading-snug">{order.technicalDiagnostic || 'En revisión y diagnóstico de laboratorio.'}</p>
                  </div>

                  <div className="border border-zinc-200 p-2 rounded bg-white sm:col-span-1">
                    <strong className="text-zinc-800 block text-[9.5px] uppercase tracking-wider">Estado & Accesorios:</strong>
                    <p className="text-zinc-700 text-[9.5px] leading-snug">
                      <strong>Estético:</strong> {order.physicalCondition || 'Normal de uso.'}
                    </p>
                    <p className="text-zinc-700 text-[9.5px] mt-0.5 leading-snug">
                      <strong>Accesorios:</strong> {order.accessories && order.accessories.length > 0 ? order.accessories.join(', ') : 'Ninguno dejado'}
                    </p>
                  </div>
                </div>

                {/* Checklist de entrega if recibo_entrega */}
                {type === 'recibo_entrega' && (
                  <div className="border border-emerald-200 bg-emerald-50/60 p-2 rounded text-[10px]">
                    <div className="font-bold text-emerald-900 text-[10px] mb-1 flex items-center gap-1">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                      Pruebas Técnicas de Salida (Control de Calidad):
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-1 text-[9.5px] text-zinc-700 font-medium">
                      <span>✓ Pantalla</span>
                      <span>✓ Táctil</span>
                      <span>✓ Carga</span>
                      <span>✓ Batería</span>
                      <span>✓ Audio</span>
                      <span>✓ Señal</span>
                      <span>✓ Cámaras</span>
                      <span>✓ Sellos OK</span>
                    </div>
                  </div>
                )}

                {/* Costs breakdown table (compact) */}
                <div>
                  <div className="flex justify-between items-center mb-1">
                    <h4 className="text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                      {type === 'remision_entrada' ? 'Presupuesto de Repuestos y Servicio:' : 'Liquidación Final de Costos:'}
                    </h4>
                  </div>
                  <table className="w-full text-left text-[10px] border border-zinc-200">
                    <thead className="bg-zinc-100 text-zinc-700 font-bold border-b border-zinc-200 uppercase text-[9px]">
                      <tr>
                        <th className="py-1 px-2">Concepto / Repuesto</th>
                        <th className="py-1 px-2 text-center w-12">Cant.</th>
                        <th className="py-1 px-2 text-right w-20">Unit.</th>
                        <th className="py-1 px-2 text-right w-20">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {order.parts && order.parts.length > 0 ? (
                        order.parts.map((p, idx) => (
                          <tr key={idx}>
                            <td className="py-0.8 px-2 font-medium">{p.name}</td>
                            <td className="py-0.8 px-2 text-center">{p.quantity}</td>
                            <td className="py-0.8 px-2 text-right">{formatCurrency(p.price, currency)}</td>
                            <td className="py-0.8 px-2 text-right font-semibold">{formatCurrency(p.price * p.quantity, currency)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="py-0.8 px-2 text-zinc-500 italic">No se agregaron repuestos adicionales</td>
                        </tr>
                      )}
                      {order.laborCost > 0 && (
                        <tr>
                          <td className="py-0.8 px-2 font-medium">Mano de obra técnica y diagnóstico especializado</td>
                          <td className="py-0.8 px-2 text-center">1</td>
                          <td className="py-0.8 px-2 text-right">{formatCurrency(order.laborCost, currency)}</td>
                          <td className="py-0.8 px-2 text-right font-semibold">{formatCurrency(order.laborCost, currency)}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Side-by-Side: Bank Account Details for Deposit & Financial Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[10.5px] items-stretch">
                  
                  {/* Left Box: Accepted Payment Methods & Bank Account to Deposit */}
                  <div className="bg-blue-50/70 border border-blue-200 rounded p-2 text-zinc-800 flex flex-col justify-between space-y-1">
                    <div>
                      <div className="font-bold text-blue-900 flex items-center gap-1.5 text-[10px] uppercase mb-1">
                        <Landmark className="w-3.5 h-3.5 text-blue-700" />
                        Formas de Cobro, Depósito y Transferencia
                      </div>
                      <div className="flex flex-wrap gap-1 text-[8.5px] font-bold mb-1">
                        {settings.acceptedPaymentMethods?.depositoBancario !== false && (
                          <span className="px-1.5 py-0.2 bg-white border border-blue-200 rounded text-blue-900">Depósito</span>
                        )}
                        {settings.acceptedPaymentMethods?.transferencia !== false && (
                          <span className="px-1.5 py-0.2 bg-white border border-blue-200 rounded text-blue-900">Transferencia</span>
                        )}
                        {settings.acceptedPaymentMethods?.tarjeta !== false && (
                          <span className="px-1.5 py-0.2 bg-white border border-blue-200 rounded text-blue-900">Tarjeta</span>
                        )}
                        {settings.acceptedPaymentMethods?.efectivo !== false && (
                          <span className="px-1.5 py-0.2 bg-white border border-blue-200 rounded text-blue-900">Efectivo</span>
                        )}
                      </div>
                      <div className="space-y-0.5 text-[10px]">
                        <p>
                          <strong className="text-zinc-700">Banco:</strong> <span className="font-semibold text-zinc-900">{settings.bankName || 'Bancolombia'}</span>
                          <span className="text-zinc-500 text-[9px] ml-1">({settings.bankAccountType || 'Cuenta de Ahorros'})</span>
                        </p>
                        <p className="font-mono text-zinc-950 font-bold text-[11px]">
                          <strong>No. Cuenta:</strong> {settings.bankAccountNumber || '458-921478-33'}
                        </p>
                        <p className="text-[9.5px] text-zinc-600">
                          <strong>Titular:</strong> {settings.bankAccountHolder || `${settings.name} (${settings.nitRfc})`}
                        </p>
                      </div>
                    </div>

                    {settings.bankPaymentNotes && (
                      <p className="text-[9px] text-blue-900 bg-white/70 p-1 rounded border border-blue-100 italic">
                        {settings.bankPaymentNotes}
                      </p>
                    )}
                    {settings.acceptedPaymentMethods?.tarjeta !== false && settings.cardPaymentNotes && (
                      <p className="text-[8.5px] text-zinc-700">
                        <CreditCard className="w-3 h-3 inline mr-1 text-blue-700" />
                        {settings.cardPaymentNotes}
                      </p>
                    )}
                  </div>

                  {/* Right Box: Economic Summary (Subtotal, Abono, Saldo Pendiente) */}
                  {totals && (
                    <div className="bg-zinc-50 border border-zinc-200 rounded p-2 text-[10px] space-y-1">
                      <div className="flex justify-between text-zinc-600">
                        <span>Subtotal Servicio:</span>
                        <span>{formatCurrency(totals.subtotal, currency)}</span>
                      </div>
                      {totals.discount > 0 && (
                        <div className="flex justify-between text-emerald-700">
                          <span>Descuento aplicado:</span>
                          <span>-{formatCurrency(totals.discount, currency)}</span>
                        </div>
                      )}
                      {totals.tax > 0 && (
                        <div className="flex justify-between text-zinc-600">
                          <span>Impuestos ({order.taxPercent}%):</span>
                          <span>{formatCurrency(totals.tax, currency)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-bold text-xs border-t border-zinc-200 pt-0.5 text-zinc-900">
                        <span>Costo Total:</span>
                        <span>{formatCurrency(totals.total, currency)}</span>
                      </div>
                      <div className="flex justify-between text-blue-800 font-medium">
                        <span>Abono Recibido:</span>
                        <span>{formatCurrency(order.depositPaid, currency)}</span>
                      </div>
                      <div className="flex justify-between font-black text-xs border-t border-zinc-900 pt-0.5 text-red-700">
                        <span>Saldo Pendiente por Pagar:</span>
                        <span>{formatCurrency(totals.balanceDue, currency)}</span>
                      </div>
                      {order.priceAdjustmentNote && (
                        <div className="text-[8.5px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-1 mt-1">
                          <strong>Nota de ajuste:</strong> {order.priceAdjustmentNote}
                        </div>
                      )}
                    </div>
                  )}

                </div>

                {/* Terms and conditions (Brief, concise 2-3 lines) */}
                <div className="text-[8.5px] text-zinc-600 bg-zinc-50 px-2 py-1.5 rounded border border-zinc-200 leading-snug">
                  <strong className="block text-zinc-800 text-[9px] font-bold uppercase tracking-wider mb-0.5">
                    Términos y Condiciones del Servicio:
                  </strong>
                  {type === 'remision_entrada' ? (
                    <div className="whitespace-pre-line">{settings.entryTerms}</div>
                  ) : (
                    <div className="whitespace-pre-line">{settings.deliveryTerms}</div>
                  )}
                </div>

                {/* Signatures Section (Clean, compact lines) */}
                <div className="grid grid-cols-2 gap-6 pt-2 border-t border-zinc-300 mt-2">
                  {/* Client Signature */}
                  <div className="flex flex-col items-center text-center">
                    <div className="h-10 w-full flex items-center justify-center border-b border-zinc-800 pb-0.5">
                      {type === 'remision_entrada' && order.signatureEntryUrl ? (
                        <img src={order.signatureEntryUrl} alt="Firma Cliente" className="max-h-9 max-w-full object-contain" />
                      ) : type === 'recibo_entrega' && order.signatureDeliveryUrl ? (
                        <img src={order.signatureDeliveryUrl} alt="Firma Recibido" className="max-h-9 max-w-full object-contain" />
                      ) : (
                        <div className="text-[9px] text-zinc-400 italic">Firma del Cliente</div>
                      )}
                    </div>
                    <span className="text-[10.5px] font-bold text-zinc-900 mt-0.5">{order.clientName}</span>
                    <span className="text-[8.5px] text-zinc-500">
                      {type === 'remision_entrada'
                        ? 'Acepto condiciones de ingreso y diagnóstico'
                        : 'Recibido a entera satisfacción (Conforme)'}
                    </span>
                    <span className="text-[8.5px] text-zinc-400 font-mono">{order.clientDocId ? `Doc: ${order.clientDocId}` : 'C.C. ___________________'}</span>
                  </div>

                  {/* Technician / Workshop Signature */}
                  <div className="flex flex-col items-center text-center">
                    <div className="h-10 w-full flex items-center justify-center border-b border-zinc-800 pb-0.5">
                      <div className="text-center">
                        <div className="text-[10px] font-serif italic text-blue-900 font-semibold">{settings.name}</div>
                        <div className="text-[8px] text-zinc-400 uppercase">Sello Técnico Autorizado</div>
                      </div>
                    </div>
                    <span className="text-[10.5px] font-bold text-zinc-900 mt-0.5">{order.technicianAssigned}</span>
                    <span className="text-[8.5px] text-zinc-500">Responsable de Laboratorio</span>
                    <span className="text-[8.5px] text-zinc-400 font-mono">Tel: {settings.phone}</span>
                  </div>
                </div>

              </div>
            ) : null}

            {/* Document Footer: 1 Discrete line */}
            <div className="mt-2.5 pt-1.5 border-t border-zinc-200 text-center text-[8.5px] text-zinc-500">
              {settings.name} • {settings.documentFooterNote || 'Conserve este comprobante para cualquier reclamación o retiro del equipo.'}
            </div>

          </div>
          )}
        </div>

      </div>
    </div>
  );
};
