import { jsPDF } from 'jspdf';
import type { EditablePngRemisionFields } from '../components/EditablePngRemisionSheet';
import { PNG_FORM_ASSET_URL, parseAmountInput } from '../components/EditablePngRemisionSheet';
import type { EditablePngPaymentNoteFields } from '../components/EditablePngPaymentNoteSheet';
import { PNG_PAYMENT_NOTE_ASSET_URL } from '../components/EditablePngPaymentNoteSheet';
import type { EditablePngQuoteFields } from '../components/EditablePngQuoteSheet';
import { PNG_QUOTE_ASSET_URL } from '../components/EditablePngQuoteSheet';
import type { RepairOrder, Quote, Invoice, WorkshopSettings } from '../types/workshop';
import { calculateOrderTotals, formatCurrency } from './whatsapp';

export interface GeneratedPdfResult {
  blob: Blob;
  blobUrl: string;
  base64: string;
  filename: string;
  previewImageUrl?: string;
}

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (src.startsWith('http://') || src.startsWith('https://')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = async () => {
      try {
        if (typeof img.decode === 'function') {
          await img.decode();
        }
      } catch {
        // decode optional
      }
      resolve(img);
    };
    img.onerror = () => reject(new Error(`No se pudo cargar la imagen: ${src}`));
    img.src = src;
  });
}

function drawFittedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  xPct: number,
  yPct: number,
  wPct: number,
  hPct: number,
  cqwPct: number,
  options: {
    canvasW: number;
    canvasH: number;
    align?: CanvasTextAlign;
    color?: string;
    bold?: boolean;
    mono?: boolean;
  }
) {
  const value = (text || '').trim();
  if (!value) return;

  const { canvasW, canvasH, align = 'left', color = '#090d16', bold = true, mono = false } = options;
  const x = (xPct / 100) * canvasW;
  const y = (yPct / 100) * canvasH;
  const w = (wPct / 100) * canvasW;
  const h = (hPct / 100) * canvasH;
  let fontSize = (cqwPct / 100) * canvasW;
  const minReadableSize = Math.max(15, canvasW * 0.0095);

  const family = mono
    ? 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
    : 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  ctx.save();
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = align;

  const padX = Math.max(4, canvasW * 0.003);
  const maxWidth = Math.max(12, w - padX * 2);

  ctx.font = `${bold ? '700' : '600'} ${fontSize}px ${family}`;
  while (fontSize > minReadableSize && ctx.measureText(value).width > maxWidth) {
    fontSize -= 0.75;
    ctx.font = `${bold ? '700' : '600'} ${fontSize}px ${family}`;
  }

  let finalValue = value;
  if (ctx.measureText(finalValue).width > maxWidth) {
    while (finalValue.length > 4 && ctx.measureText(`${finalValue}...`).width > maxWidth) {
      finalValue = finalValue.slice(0, -1);
    }
    finalValue = `${finalValue.trimEnd()}...`;
  }

  let drawX = x + padX;
  if (align === 'center') drawX = x + w / 2;
  if (align === 'right') drawX = x + w - padX;

  const drawY = y + h * 0.56;
  ctx.beginPath();
  ctx.rect(x, y - 4, w, h + 8);
  ctx.clip();
  ctx.fillText(finalValue, drawX, drawY);
  ctx.restore();
}

function drawWrappedTwoLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  xPct: number,
  yPct: number,
  wPct: number,
  hPct: number,
  cqwPct: number,
  canvasW: number,
  canvasH: number
) {
  const value = (text || '').trim();
  if (!value) return;

  const x = (xPct / 100) * canvasW;
  const y = (yPct / 100) * canvasH;
  const w = (wPct / 100) * canvasW;
  const h = (hPct / 100) * canvasH;
  const fontSize = (cqwPct / 100) * canvasW;
  const padX = Math.max(4, canvasW * 0.003);
  const maxWidth = Math.max(12, w - padX * 2);

  ctx.save();
  ctx.fillStyle = '#090d16';
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  const paragraphs = value.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  const line1 = lines[0] || '';
  let line2 = lines.slice(1).join(' ');
  if (line2) {
    while (line2.length > 4 && ctx.measureText(line2).width > maxWidth) {
      line2 = `${line2.slice(0, -4)}...`;
    }
  }

  ctx.beginPath();
  ctx.rect(x, y - 4, w, h + 10);
  ctx.clip();

  if (line1) {
    ctx.fillText(line1, x + padX, y + h * 0.28);
  }
  if (line2) {
    ctx.fillText(line2, x + padX, y + h * 0.78);
  }

  ctx.restore();
}

function drawWrappedRuledLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  xPct: number,
  firstLineBaselineYPct: number,
  lineStepPct: number,
  wPct: number,
  maxLines: number,
  cqwPct: number,
  canvasW: number,
  canvasH: number
) {
  const value = (text || '').trim();
  if (!value) return;

  const x = (xPct / 100) * canvasW;
  const w = (wPct / 100) * canvasW;
  const fontSize = (cqwPct / 100) * canvasW;
  const padX = Math.max(4, canvasW * 0.003);
  const maxWidth = Math.max(12, w - padX * 2);

  ctx.save();
  ctx.fillStyle = '#090d16';
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  const paragraphs = value.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  const visibleLines = lines.slice(0, maxLines);
  if (lines.length > maxLines && visibleLines.length > 0) {
    let last = visibleLines[maxLines - 1];
    while (last.length > 4 && ctx.measureText(`${last}...`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    visibleLines[maxLines - 1] = `${last.trimEnd()}...`;
  }

  for (let i = 0; i < visibleLines.length; i++) {
    const lineYPct = firstLineBaselineYPct + i * lineStepPct;
    const drawY = (lineYPct / 100) * canvasH - Math.max(3, canvasH * 0.0022);
    ctx.fillText(visibleLines[i], x + padX, drawY);
  }

  ctx.restore();
}

export async function renderPngRemisionComposite(
  fields: EditablePngRemisionFields
): Promise<{ previewPngUrl: string; pdfJpegUrl: string }> {
  const baseImg = await loadImage(PNG_FORM_ASSET_URL);

  // High-resolution 1680 x 2520 crisp canvas preserving exact 2:3 ratio
  const canvasW = 1680;
  const canvasH = 2520;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para generar la vista previa.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.drawImage(baseImg, 0, 0, canvasW, canvasH);

  // Folio & Fecha
  drawFittedText(ctx, fields.folio, 14.0, 20.95, 26.5, 1.75, 1.8, {
    canvasW,
    canvasH,
    color: '#172554',
    bold: true,
    mono: true,
  });
  drawFittedText(ctx, fields.day, 72.3, 20.95, 5.0, 1.75, 1.7, {
    canvasW,
    canvasH,
    align: 'center',
    mono: true,
  });
  drawFittedText(ctx, fields.month, 79.3, 20.95, 4.9, 1.75, 1.7, {
    canvasW,
    canvasH,
    align: 'center',
    mono: true,
  });
  drawFittedText(ctx, fields.year, 86.1, 20.95, 7.7, 1.75, 1.7, {
    canvasW,
    canvasH,
    align: 'center',
    mono: true,
  });

  // 1. Datos del Cliente
  drawFittedText(ctx, fields.clientName, 13.4, 27.2, 29.4, 1.78, 1.65, { canvasW, canvasH });
  drawFittedText(ctx, fields.clientPhone, 13.5, 29.7, 29.3, 1.78, 1.65, {
    canvasW,
    canvasH,
    mono: true,
  });
  drawFittedText(ctx, fields.clientExtra, 4.2, 32.85, 38.6, 1.78, 1.45, {
    canvasW,
    canvasH,
    bold: false,
  });

  // 2. Datos del Equipo
  drawFittedText(ctx, fields.deviceType, 61.2, 26.75, 34.4, 1.75, 1.6, { canvasW, canvasH });
  drawFittedText(ctx, fields.brand, 54.7, 28.75, 16.8, 1.75, 1.6, { canvasW, canvasH });
  drawFittedText(ctx, fields.model, 80.3, 28.75, 15.5, 1.75, 1.55, { canvasW, canvasH });
  drawFittedText(ctx, fields.serialOrImei, 66.8, 30.78, 28.8, 1.75, 1.5, {
    canvasW,
    canvasH,
    mono: true,
  });
  drawFittedText(ctx, fields.accessories, 67.4, 32.78, 28.2, 1.75, 1.45, {
    canvasW,
    canvasH,
    bold: false,
  });

  // 3. Condiciones y Falla
  drawWrappedTwoLines(ctx, fields.reportedFault, 4.2, 41.05, 46.5, 3.65, 1.5, canvasW, canvasH);
  drawFittedText(ctx, fields.physicalCondition, 4.2, 46.7, 46.5, 1.75, 1.5, {
    canvasW,
    canvasH,
    bold: false,
  });

  // 4. Servicio y Pagos
  drawFittedText(ctx, fields.requestedService, 71.7, 39.05, 22.8, 1.75, 1.5, {
    canvasW,
    canvasH,
  });
  drawFittedText(ctx, fields.estimatedCost, 74.4, 41.02, 14.9, 1.7, 1.65, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
  });
  drawFittedText(ctx, fields.depositPaid, 74.4, 42.98, 14.9, 1.7, 1.65, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
    color: '#1e3a8a',
  });
  drawFittedText(ctx, fields.balanceDue, 74.4, 44.95, 14.9, 1.7, 1.65, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
    color: '#b91c1c',
  });
  drawFittedText(ctx, fields.paymentMethod, 69.8, 46.9, 24.5, 1.75, 1.55, {
    canvasW,
    canvasH,
  });

  // 6. Firmas
  if (fields.clientSignatureUrl) {
    try {
      const sigImg = await loadImage(fields.clientSignatureUrl);
      const boxX = (5.5 / 100) * canvasW;
      const boxY = (86.1 / 100) * canvasH;
      const boxW = (28.8 / 100) * canvasW;
      const boxH = (3.0 / 100) * canvasH;
      const scale = Math.min(boxW / sigImg.width, boxH / sigImg.height);
      const drawW = sigImg.width * scale;
      const drawH = sigImg.height * scale;
      ctx.drawImage(
        sigImg,
        boxX + (boxW - drawW) / 2,
        boxY + (boxH - drawH) / 2,
        drawW,
        drawH
      );
    } catch {
      drawFittedText(ctx, fields.clientSignatureText, 5.5, 86.1, 28.8, 3.0, 1.55, {
        canvasW,
        canvasH,
        align: 'center',
      });
    }
  } else if (fields.clientSignatureText) {
    drawFittedText(ctx, fields.clientSignatureText, 5.5, 86.1, 28.8, 3.0, 1.55, {
      canvasW,
      canvasH,
      align: 'center',
    });
  }

  drawFittedText(ctx, fields.receivedBy, 41.4, 86.6, 28.0, 2.4, 1.65, {
    canvasW,
    canvasH,
    align: 'center',
    color: '#172554',
    bold: true,
  });

  return {
    previewPngUrl: canvas.toDataURL('image/png'),
    pdfJpegUrl: canvas.toDataURL('image/jpeg', 0.94),
  };
}

export async function renderPngPaymentNoteComposite(
  fields: EditablePngPaymentNoteFields
): Promise<{ previewPngUrl: string; pdfJpegUrl: string }> {
  const baseImg = await loadImage(PNG_PAYMENT_NOTE_ASSET_URL);

  // Exact 2x canvas over 848 x 1264 template
  const canvasW = 1696;
  const canvasH = 2528;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para generar la nota de pago.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.drawImage(baseImg, 0, 0, canvasW, canvasH);

  // Folio & Fecha
  drawFittedText(ctx, fields.folio, 14.0, 20.75, 26.6, 1.75, 1.7, {
    canvasW,
    canvasH,
    color: '#172554',
    bold: true,
    mono: true,
  });
  drawFittedText(ctx, fields.day, 70.2, 20.75, 6.8, 1.75, 1.65, {
    canvasW,
    canvasH,
    align: 'center',
    mono: true,
  });
  drawFittedText(ctx, fields.month, 79.3, 20.75, 4.9, 1.75, 1.65, {
    canvasW,
    canvasH,
    align: 'center',
    mono: true,
  });
  drawFittedText(ctx, fields.year, 86.2, 20.75, 8.5, 1.75, 1.65, {
    canvasW,
    canvasH,
    align: 'center',
    mono: true,
  });

  // 1. Datos del Cliente
  drawFittedText(ctx, fields.clientName, 13.4, 27.05, 29.4, 1.75, 1.6, { canvasW, canvasH });
  drawFittedText(ctx, fields.clientPhone, 13.4, 29.55, 29.4, 1.75, 1.6, {
    canvasW,
    canvasH,
    mono: true,
  });
  drawFittedText(ctx, fields.clientExtra, 4.1, 32.8, 38.7, 1.75, 1.45, {
    canvasW,
    canvasH,
    bold: false,
  });

  // 2. Datos del Equipo
  drawFittedText(ctx, fields.deviceType, 61.2, 26.6, 34.5, 1.75, 1.55, { canvasW, canvasH });
  drawFittedText(ctx, fields.brand, 54.8, 28.58, 16.5, 1.75, 1.55, { canvasW, canvasH });
  drawFittedText(ctx, fields.model, 80.0, 28.58, 15.7, 1.75, 1.5, { canvasW, canvasH });
  drawFittedText(ctx, fields.serialOrImei, 67.4, 30.65, 28.4, 1.75, 1.45, {
    canvasW,
    canvasH,
    mono: true,
  });
  drawFittedText(ctx, fields.technician, 66.0, 32.65, 29.8, 1.75, 1.45, {
    canvasW,
    canvasH,
  });

  // 3. Detalle de Reparación y Refacciones (ruled lines at 42.56, 44.18, 45.81...)
  drawWrappedRuledLines(
    ctx,
    fields.repairDetails,
    4.1,
    42.5,
    1.64,
    46.5,
    10,
    1.38,
    canvasW,
    canvasH
  );

  // 4. Desglose de Pago
  const remainingNum = parseAmountInput(fields.remainingBalance);
  drawFittedText(ctx, fields.totalCost, 74.5, 38.9, 14.5, 1.7, 1.6, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
  });
  drawFittedText(ctx, fields.previousDeposit, 74.5, 40.88, 14.5, 1.7, 1.6, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
    color: '#1e3a8a',
  });
  drawFittedText(ctx, fields.paymentMade, 74.5, 42.85, 14.5, 1.7, 1.6, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
    color: '#047857',
  });
  drawFittedText(ctx, fields.remainingBalance, 74.5, 44.82, 14.5, 1.7, 1.6, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
    color: remainingNum <= 0.01 ? '#047857' : '#b91c1c',
  });
  drawFittedText(ctx, fields.paymentMethod, 71.2, 46.85, 23.8, 1.75, 1.5, {
    canvasW,
    canvasH,
  });
  drawFittedText(ctx, fields.paymentStatus, 73.5, 48.85, 21.5, 1.75, 1.48, {
    canvasW,
    canvasH,
    color: remainingNum <= 0.01 ? '#047857' : '#b45309',
    bold: true,
  });

  // Draw crisp PAGADO stamp when fully settled
  if (remainingNum <= 0.01) {
    ctx.save();
    const sx = (74.5 / 100) * canvasW;
    const sy = (55.3 / 100) * canvasH;
    const sw = (26 / 100) * canvasW;
    const sh = (4.2 / 100) * canvasH;
    ctx.translate(sx, sy);
    ctx.rotate((-3 * Math.PI) / 180);
    ctx.fillStyle = 'rgba(236, 253, 245, 0.9)';
    ctx.strokeStyle = 'rgba(5, 150, 105, 0.85)';
    ctx.lineWidth = Math.max(3, canvasW * 0.0022);
    ctx.beginPath();
    ctx.roundRect(-sw / 2, -sh / 2, sw, sh, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#047857';
    ctx.font = `900 ${canvasW * 0.019}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAGADO ✓', 0, 1);
    ctx.restore();
  }

  // 6. Firmas
  if (fields.clientSignatureUrl) {
    try {
      const sigImg = await loadImage(fields.clientSignatureUrl);
      const boxX = (5.5 / 100) * canvasW;
      const boxY = (86.4 / 100) * canvasH;
      const boxW = (28.7 / 100) * canvasW;
      const boxH = (2.9 / 100) * canvasH;
      const scale = Math.min(boxW / sigImg.width, boxH / sigImg.height);
      const drawW = sigImg.width * scale;
      const drawH = sigImg.height * scale;
      ctx.drawImage(
        sigImg,
        boxX + (boxW - drawW) / 2,
        boxY + (boxH - drawH) / 2,
        drawW,
        drawH
      );
    } catch {
      drawFittedText(ctx, fields.clientSignatureText, 5.5, 86.4, 28.7, 2.9, 1.5, {
        canvasW,
        canvasH,
        align: 'center',
      });
    }
  } else if (fields.clientSignatureText) {
    drawFittedText(ctx, fields.clientSignatureText, 5.5, 86.4, 28.7, 2.9, 1.5, {
      canvasW,
      canvasH,
      align: 'center',
    });
  }

  drawFittedText(ctx, fields.deliveredBy, 41.4, 86.75, 30.5, 2.5, 1.6, {
    canvasW,
    canvasH,
    align: 'center',
    color: '#172554',
    bold: true,
  });

  return {
    previewPngUrl: canvas.toDataURL('image/png'),
    pdfJpegUrl: canvas.toDataURL('image/jpeg', 0.94),
  };
}

function pdfBlobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = typeof reader.result === 'string' ? reader.result : '';
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('No se pudo convertir el PDF a base64.'));
    reader.readAsDataURL(blob);
  });
}

async function buildSinglePageImagePdf(params: {
  previewPngUrl: string;
  pdfJpegUrl: string;
  aspectRatio: number;
  filename: string;
}): Promise<GeneratedPdfResult> {
  const { previewPngUrl, pdfJpegUrl, aspectRatio, filename } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth(); // 215.9
  const pageH = doc.internal.pageSize.getHeight(); // 279.4
  const marginY = 3;
  const imgH = pageH - marginY * 2; // 273.4mm
  const imgW = imgH * aspectRatio;
  const imgX = (pageW - imgW) / 2;

  doc.addImage(pdfJpegUrl, 'JPEG', imgX, marginY, imgW, imgH, undefined, 'MEDIUM');

  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  const base64 = await pdfBlobToBase64(blob);

  return {
    blob,
    blobUrl,
    base64,
    filename,
    previewImageUrl: previewPngUrl,
  };
}

export async function generatePngRemisionPdf(
  fields: EditablePngRemisionFields
): Promise<GeneratedPdfResult> {
  const { previewPngUrl, pdfJpegUrl } = await renderPngRemisionComposite(fields);
  const safeFolio = (fields.folio || 'TEKNOVANT').replace(/[^a-zA-Z0-9_-]/g, '_');
  return buildSinglePageImagePdf({
    previewPngUrl,
    pdfJpegUrl,
    aspectRatio: 1024 / 1536,
    filename: `Remision-${safeFolio}.pdf`,
  });
}

export async function renderPngQuoteComposite(
  fields: EditablePngQuoteFields
): Promise<{ previewPngUrl: string; pdfJpegUrl: string }> {
  const baseImg = await loadImage(PNG_QUOTE_ASSET_URL);

  // Exact 2x canvas over 848 x 1264 template
  const canvasW = 1696;
  const canvasH = 2528;
  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para generar la cotización.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.drawImage(baseImg, 0, 0, canvasW, canvasH);

  // Folio & Fecha
  drawFittedText(ctx, fields.folio, 17.8, 20.65, 22.8, 1.8, 1.68, {
    canvasW,
    canvasH,
    color: '#172554',
    bold: true,
    mono: true,
  });
  drawFittedText(ctx, fields.day, 70.6, 20.65, 7.4, 1.8, 1.65, {
    canvasW,
    canvasH,
    align: 'center',
    mono: true,
  });
  drawFittedText(ctx, fields.month, 79.1, 20.65, 5.9, 1.8, 1.65, {
    canvasW,
    canvasH,
    align: 'center',
    mono: true,
  });
  drawFittedText(ctx, fields.year, 86.0, 20.65, 8.4, 1.8, 1.65, {
    canvasW,
    canvasH,
    align: 'center',
    mono: true,
  });

  // 1. Datos del Cliente
  drawFittedText(ctx, fields.clientName, 12.6, 26.85, 30.2, 1.8, 1.58, { canvasW, canvasH });
  drawFittedText(ctx, fields.clientPhone, 12.9, 29.4, 29.9, 1.8, 1.58, {
    canvasW,
    canvasH,
    mono: true,
  });
  drawFittedText(ctx, fields.clientExtra, 4.5, 32.75, 38.3, 1.8, 1.42, {
    canvasW,
    canvasH,
    bold: false,
  });

  // 2. Equipo o Servicio a Cotizar
  drawFittedText(ctx, fields.deviceOrService, 64.5, 26.6, 30.8, 1.75, 1.48, { canvasW, canvasH });
  drawFittedText(ctx, fields.quoteType, 65.5, 28.6, 29.8, 1.75, 1.45, {
    canvasW,
    canvasH,
    color: '#1e3a8a',
    bold: true,
  });
  drawFittedText(ctx, fields.faultOrRequest, 63.3, 30.55, 32.0, 1.75, 1.42, {
    canvasW,
    canvasH,
    bold: false,
  });
  drawFittedText(ctx, fields.validUntil, 57.4, 32.55, 37.9, 1.75, 1.45, {
    canvasW,
    canvasH,
    mono: true,
  });

  // 3. Desglose de Conceptos y Refacciones (ruled lines at 42.56..58.94)
  drawWrappedRuledLines(
    ctx,
    fields.itemsBreakdown,
    4.6,
    42.5,
    1.64,
    44.6,
    11,
    1.36,
    canvasW,
    canvasH
  );

  // 4. Resumen Económico
  drawFittedText(ctx, fields.partsSubtotal, 77.5, 39.65, 12.2, 1.75, 1.58, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
  });
  drawFittedText(ctx, fields.laborCost, 77.5, 42.25, 12.2, 1.75, 1.58, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
    color: '#1e3a8a',
  });
  drawFittedText(ctx, fields.discount, 77.5, 44.8, 12.2, 1.75, 1.58, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
    color: '#047857',
  });
  drawFittedText(ctx, fields.totalCost, 77.5, 47.4, 12.2, 1.75, 1.65, {
    canvasW,
    canvasH,
    align: 'right',
    mono: true,
    bold: true,
    color: '#172554',
  });
  drawFittedText(ctx, fields.estimatedTime, 72.1, 49.7, 23.0, 1.75, 1.45, {
    canvasW,
    canvasH,
  });
  drawFittedText(ctx, fields.originOrWarranty, 72.1, 51.92, 23.0, 1.75, 1.42, {
    canvasW,
    canvasH,
    bold: false,
  });

  // 6. Aceptación y Firmas
  if (fields.clientSignatureUrl) {
    try {
      const sigImg = await loadImage(fields.clientSignatureUrl);
      const boxX = (5.9 / 100) * canvasW;
      const boxY = (86.8 / 100) * canvasH;
      const boxW = (28.0 / 100) * canvasW;
      const boxH = (2.6 / 100) * canvasH;
      const scale = Math.min(boxW / sigImg.width, boxH / sigImg.height);
      const drawW = sigImg.width * scale;
      const drawH = sigImg.height * scale;
      ctx.drawImage(
        sigImg,
        boxX + (boxW - drawW) / 2,
        boxY + (boxH - drawH) / 2,
        drawW,
        drawH
      );
    } catch {
      drawFittedText(ctx, fields.clientSignatureText, 5.9, 86.8, 28.0, 2.6, 1.48, {
        canvasW,
        canvasH,
        align: 'center',
      });
    }
  } else if (fields.clientSignatureText) {
    drawFittedText(ctx, fields.clientSignatureText, 5.9, 86.8, 28.0, 2.6, 1.48, {
      canvasW,
      canvasH,
      align: 'center',
    });
  }

  drawFittedText(ctx, fields.preparedBy, 42.0, 86.8, 27.0, 2.6, 1.58, {
    canvasW,
    canvasH,
    align: 'center',
    color: '#172554',
    bold: true,
  });

  return {
    previewPngUrl: canvas.toDataURL('image/png'),
    pdfJpegUrl: canvas.toDataURL('image/jpeg', 0.94),
  };
}

export async function generatePngPaymentNotePdf(
  fields: EditablePngPaymentNoteFields
): Promise<GeneratedPdfResult> {
  const { previewPngUrl, pdfJpegUrl } = await renderPngPaymentNoteComposite(fields);
  const safeFolio = (fields.folio || 'TEKNOVANT').replace(/[^a-zA-Z0-9_-]/g, '_');
  return buildSinglePageImagePdf({
    previewPngUrl,
    pdfJpegUrl,
    aspectRatio: 848 / 1264,
    filename: `NotaPago-${safeFolio}.pdf`,
  });
}

export async function generatePngQuotePdf(
  fields: EditablePngQuoteFields
): Promise<GeneratedPdfResult> {
  const { previewPngUrl, pdfJpegUrl } = await renderPngQuoteComposite(fields);
  const safeFolio = (fields.folio || 'TEKNOVANT').replace(/[^a-zA-Z0-9_-]/g, '_');
  return buildSinglePageImagePdf({
    previewPngUrl,
    pdfJpegUrl,
    aspectRatio: 848 / 1264,
    filename: `Cotizacion-${safeFolio}.pdf`,
  });
}

export async function generateStandardDocumentPdf(params: {
  type: 'remision_entrada' | 'recibo_entrega' | 'factura' | 'cotizacion';
  format: 'a4' | 'ticket';
  order?: RepairOrder;
  quote?: Quote;
  invoice?: Invoice;
  settings: WorkshopSettings;
}): Promise<GeneratedPdfResult> {
  const { type, format, order, quote, invoice, settings } = params;
  const currency = settings.currency || '$';

  const isTicket = format === 'ticket';
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: isTicket ? [80, 240] : 'letter',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = isTicket ? 5 : 14;
  const maxW = pageW - margin * 2;
  let y = isTicket ? 9 : 16;

  const ensureSpace = (neededMm: number) => {
    if (!isTicket && y + neededMm > pageH - 14) {
      doc.addPage();
      y = 16;
    }
  };

  const addLine = (
    text: string,
    opts?: { size?: number; bold?: boolean; color?: [number, number, number]; gap?: number }
  ) => {
    const cleanText = String(text || '').replace(/[•]/g, '-');
    const size = opts?.size ?? (isTicket ? 8.2 : 10);
    const lineHeightMm = size * 0.46;
    doc.setFont('helvetica', opts?.bold ? 'bold' : 'normal');
    const c = opts?.color ?? [24, 24, 27];
    doc.setTextColor(c[0], c[1], c[2]);
    const lines = doc.splitTextToSize(cleanText, maxW);
    ensureSpace(lines.length * lineHeightMm + (opts?.gap ?? 2.2));
    doc.text(lines, margin, y);
    y += lines.length * lineHeightMm + (opts?.gap ?? 2.2);
  };

  const addDivider = () => {
    ensureSpace(5);
    doc.setDrawColor(195, 205, 220);
    doc.line(margin, y, pageW - margin, y);
    y += 4.5;
  };

  if (!isTicket) {
    // Crisp dark navy header banner for A4/Letter quotes
    doc.setFillColor(11, 25, 62);
    doc.rect(0, 0, pageW, 24, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text((settings.name || 'TEKNOVANT').toUpperCase(), margin, 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(186, 230, 253);
    doc.text(
      `${settings.slogan || 'Servicio Técnico Especializado'}  |  Tel: ${settings.phone || ''}`,
      margin,
      17
    );
    y = 32;
  } else {
    addLine((settings.name || 'TEKNOVANT').toUpperCase(), {
      size: 11,
      bold: true,
      color: [15, 23, 42],
      gap: 1.5,
    });
    if (settings.slogan) addLine(settings.slogan, { size: 7.2, color: [82, 82, 91], gap: 1 });
    addLine(`${settings.nitRfc || ''} - Tel: ${settings.phone || ''}`, {
      size: 7.2,
      color: [82, 82, 91],
      gap: 1,
    });
    addLine(`${settings.address || ''} - ${settings.city || ''}`, {
      size: 7.2,
      color: [82, 82, 91],
      gap: 3,
    });
    addDivider();
  }

  let docNum = order?.orderNumber || 'DOC-000';
  let docLabel = 'DOCUMENTO DE TALLER';
  if (type === 'remision_entrada') docLabel = 'REMISION DE ENTRADA';
  if (type === 'recibo_entrega') docLabel = 'NOTA DE PAGO Y ENTREGA';
  if (type === 'cotizacion' && quote) {
    docLabel = 'COTIZACION TECNICA';
    docNum = quote.quoteNumber;
  }
  if (type === 'factura' && invoice) {
    docLabel = 'NOTA DE PAGO / FACTURA';
    docNum = invoice.invoiceNumber;
  }

  addLine(`${docLabel} - Folio: ${docNum}`, {
    size: isTicket ? 9 : 12.5,
    bold: true,
    color: [30, 58, 138],
    gap: 3,
  });

  if (type === 'cotizacion' && quote) {
    addLine(
      `Fecha: ${new Date(quote.createdAt).toLocaleDateString()} | Vigencia: ${new Date(quote.validUntil).toLocaleDateString()}`,
      { size: isTicket ? 7.5 : 9 }
    );
    addLine(`Cliente: ${quote.clientName} (${quote.clientPhone})`, { bold: true });
    addLine(`Equipo: ${quote.deviceDescription}`, { bold: true });
    if (quote.issueDescription) addLine(`Falla/Servicio: ${quote.issueDescription}`);
    addDivider();
    for (const item of quote.items) {
      addLine(
        `- ${item.quantity}x ${item.description} : ${formatCurrency(item.unitPrice * item.quantity, currency)}`
      );
    }
    if (quote.laborCost > 0) {
      addLine(`- 1x Mano de obra especializada : ${formatCurrency(quote.laborCost, currency)}`);
    }
    addDivider();
    if (quote.discount > 0) {
      addLine(`Descuento: -${formatCurrency(quote.discount, currency)}`);
    }
    addLine(`TOTAL COTIZADO: ${formatCurrency(quote.total, currency)}`, {
      size: isTicket ? 10 : 12,
      bold: true,
      color: [30, 58, 138],
    });
    if (quote.notes) addLine(`Nota: ${quote.notes}`, { size: isTicket ? 7.5 : 8.5, color: [82, 82, 91] });
  } else if (type === 'factura' && invoice) {
    addLine(
      `Fecha: ${new Date(invoice.createdAt).toLocaleDateString()} | Estado: ${invoice.paymentStatus.toUpperCase()}`,
      { size: isTicket ? 7.5 : 9 }
    );
    addLine(`Cliente: ${invoice.clientName} (${invoice.clientPhone})`, { bold: true });
    if (invoice.clientDocId) addLine(`Identificacion: ${invoice.clientDocId}`);
    addLine(`Metodo de pago: ${invoice.paymentMethod.toUpperCase()}`);
    addDivider();
    for (const item of invoice.items) {
      addLine(`- ${item.quantity}x ${item.description} : ${formatCurrency(item.total, currency)}`);
    }
    addDivider();
    addLine(`Subtotal: ${formatCurrency(invoice.subtotal, currency)}`);
    if (invoice.discount > 0) addLine(`Descuento: -${formatCurrency(invoice.discount, currency)}`);
    if (invoice.tax > 0) addLine(`Impuestos: ${formatCurrency(invoice.tax, currency)}`);
    addLine(`TOTAL PAGADO: ${formatCurrency(invoice.total, currency)}`, {
      size: isTicket ? 10 : 12,
      bold: true,
      color: [4, 120, 87],
    });
    if (invoice.warrantyText) addLine(invoice.warrantyText, { size: isTicket ? 7.5 : 8.5, color: [82, 82, 91] });
  } else if (order) {
    const totals = calculateOrderTotals(order);
    addLine(
      `Fecha: ${new Date(order.createdAt).toLocaleDateString()} | Tecnico: ${order.technicianAssigned}`,
      { size: isTicket ? 7.5 : 8.5 }
    );
    addLine(`Cliente: ${order.clientName} - Tel: ${order.clientPhone}`, { bold: true });
    if (order.clientDocId) addLine(`ID: ${order.clientDocId}`);
    addLine(`Equipo: ${order.deviceType.toUpperCase()} ${order.brand} ${order.model}`, { bold: true });
    if (order.serialOrImei) addLine(`Serial / IMEI: ${order.serialOrImei}`);
    addLine(`Accesorios: ${order.accessories?.length ? order.accessories.join(', ') : 'Ninguno'}`);
    addLine(`Falla Reportada: ${order.reportedFault}`);
    if (order.technicalDiagnostic) addLine(`Diagnostico / Servicio: ${order.technicalDiagnostic}`);
    if (order.physicalCondition) addLine(`Estado Fisico: ${order.physicalCondition}`);
    addDivider();
    for (const p of order.parts || []) {
      addLine(`- ${p.quantity}x ${p.name} : ${formatCurrency(p.price * p.quantity, currency)}`);
    }
    if (order.laborCost > 0) {
      addLine(`- 1x Mano de obra tecnica : ${formatCurrency(order.laborCost, currency)}`);
    }
    addDivider();
    addLine(`Costo Total: ${formatCurrency(totals.total, currency)}`, { bold: true });
    addLine(`Anticipo Recibido: ${formatCurrency(order.depositPaid, currency)}`, {
      bold: true,
      color: [30, 58, 138],
    });
    addLine(
      type === 'recibo_entrega' && order.status === 'entregado'
        ? `Saldo Restante: $0.00 (LIQUIDADO)`
        : `Saldo Pendiente: ${formatCurrency(totals.balanceDue, currency)}`,
      {
        size: isTicket ? 9.5 : 11,
        bold: true,
        color: type === 'recibo_entrega' && order.status === 'entregado' ? [4, 120, 87] : [185, 28, 28],
      }
    );
    addLine(`Garantia: ${order.warrantyDays} dias`, { size: isTicket ? 7.5 : 8.5 });
    const terms = type === 'remision_entrada' ? settings.entryTerms : settings.deliveryTerms;
    if (terms) {
      addDivider();
      addLine('Terminos y Condiciones:', { size: isTicket ? 7.5 : 8.5, bold: true });
      addLine(terms, { size: isTicket ? 7 : 7.8, color: [82, 82, 91] });
    }
  }

  const safeDocNum = docNum.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${docLabel.split(' ')[0]}-${safeDocNum}.pdf`;
  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  const base64 = await pdfBlobToBase64(blob);

  return { blob, blobUrl, base64, filename };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function readPdfFileAsAttachment(
  file: File
): Promise<{ base64: string; fileName: string; sizeBytes: number }> {
  const isPdfType =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!isPdfType) {
    throw new Error('Selecciona únicamente un archivo en formato PDF (.pdf).');
  }
  if (file.size <= 0) {
    throw new Error('El archivo PDF seleccionado está vacío.');
  }
  if (file.size > 4 * 1024 * 1024) {
    throw new Error('El PDF supera el límite de 4 MB para envío directo.');
  }

  const base64 = await pdfBlobToBase64(file);
  const safeName = file.name.trim() || 'Documento.pdf';
  return {
    base64,
    fileName: safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`,
    sizeBytes: file.size,
  };
}

export async function printCompositeImageCleanly(
  imageDataUrl: string,
  title: string
): Promise<boolean> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.opacity = '0';
    iframe.style.border = '0';
    iframe.style.pointerEvents = 'none';

    const cleanup = () => {
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1500);
    };

    const safeTitle = title.replace(/[<>&"']/g, '');
    const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <style>
      @page { size: letter portrait; margin: 4mm; }
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        background: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
      }
      img {
        display: block;
        max-width: 100%;
        max-height: 270mm;
        width: auto;
        height: 100%;
        object-fit: contain;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    </style>
  </head>
  <body>
    <img id="sheet" src="${imageDataUrl}" alt="${safeTitle}" />
  </body>
</html>`;

    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      cleanup();
      resolve(false);
      return;
    }

    doc.open();
    doc.write(html);
    doc.close();

    const imgEl = doc.getElementById('sheet') as HTMLImageElement | null;
    const runPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        cleanup();
        resolve(true);
      } catch {
        cleanup();
        resolve(false);
      }
    };

    if (imgEl && !imgEl.complete) {
      imgEl.onload = () => setTimeout(runPrint, 80);
      imgEl.onerror = () => {
        cleanup();
        resolve(false);
      };
    } else {
      setTimeout(runPrint, 120);
    }
  });
}
