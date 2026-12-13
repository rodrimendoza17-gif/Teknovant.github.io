import { jsPDF } from 'jspdf';
import type { EditablePngRemisionFields } from '../components/EditablePngRemisionSheet';
import { PNG_FORM_ASSET_URL, parseAmountInput } from '../components/EditablePngRemisionSheet';
import type { EditablePngPaymentNoteFields } from '../components/EditablePngPaymentNoteSheet';
import { PNG_PAYMENT_NOTE_ASSET_URL } from '../components/EditablePngPaymentNoteSheet';
import type { EditablePngQuoteFields } from '../components/EditablePngQuoteSheet';
import { PNG_QUOTE_ASSET_URL } from '../components/EditablePngQuoteSheet';
import type { RepairOrder, Quote, Invoice, WorkshopSettings } from '../types/workshop';
import { calculateOrderTotals, formatCurrency } from './whatsapp';
import {
  inferDefaultWarrantyTypeLabel,
  resolveWarrantyDisplay,
} from '../components/WarrantyShieldBadge';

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

function drawWarrantyClauseBox(
  ctx: CanvasRenderingContext2D,
  heading: string,
  body: string,
  xPct: number,
  yPct: number,
  wPct: number,
  hPct: number,
  headingCqw: number,
  bodyCqw: number,
  canvasW: number,
  canvasH: number
) {
  const x = (xPct / 100) * canvasW;
  const y = (yPct / 100) * canvasH;
  const w = (wPct / 100) * canvasW;
  const h = (hPct / 100) * canvasH;

  const headingFontPx = (headingCqw / 100) * canvasW;
  const bodyFontPx = (bodyCqw / 100) * canvasW;
  const maxWidth = Math.max(20, w - canvasW * 0.008);
  const family = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Fit heading cleanly on single line
  let hFont = headingFontPx;
  ctx.font = `800 ${hFont}px ${family}`;
  while (hFont > canvasW * 0.0095 && ctx.measureText(heading).width > maxWidth) {
    hFont -= 0.6;
    ctx.font = `800 ${hFont}px ${family}`;
  }

  // Word-wrap body text
  ctx.font = `600 ${bodyFontPx}px ${family}`;
  const words = body.split(/\s+/).filter(Boolean);
  const bodyLines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) bodyLines.push(current);
      current = word;
    }
  }
  if (current) bodyLines.push(current);

  const visibleBodyLines = bodyLines.slice(0, 3);
  const bodyLineStep = bodyFontPx * 1.24;
  const totalBlockH = hFont * 1.2 + visibleBodyLines.length * bodyLineStep;
  let cursorY = y + Math.max(hFont * 0.85, (h - totalBlockH) / 2 + hFont * 0.82);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#172554';
  ctx.font = `800 ${hFont}px ${family}`;
  ctx.fillText(heading, x, cursorY);

  cursorY += bodyLineStep * 1.02;
  ctx.fillStyle = '#0f172a';
  ctx.font = `600 ${bodyFontPx}px ${family}`;
  for (const line of visibleBodyLines) {
    ctx.fillText(line, x, cursorY);
    cursorY += bodyLineStep;
  }

  ctx.restore();
}

function drawWarrantyShieldBadgeCanvas(
  ctx: CanvasRenderingContext2D,
  warrantyDays: number,
  warrantyTypeLabel: string | undefined,
  xPct: number,
  yPct: number,
  wPct: number,
  hPct: number,
  canvasW: number,
  canvasH: number
) {
  const info = resolveWarrantyDisplay(warrantyDays, warrantyTypeLabel);
  const boxX = (xPct / 100) * canvasW;
  const boxY = (yPct / 100) * canvasH;
  const boxW = (wPct / 100) * canvasW;
  const boxH = (hPct / 100) * canvasH;

  // Match SVG viewBox="0 0 144 104" aspect ratio cleanly inside box
  const scale = Math.min(boxW / 144, boxH / 104);
  const offsetX = boxX + (boxW - 144 * scale) / 2;
  const offsetY = boxY + (boxH - 104 * scale) / 2;

  const palette =
    info.accentTone === 'none'
      ? {
          rimTop: '#e2e8f0',
          rimMid: '#94a3b8',
          rimBot: '#475569',
          bodyTop: '#334155',
          bodyBot: '#0f172a',
          innerStroke: '#f59e0b',
          headerColor: '#fcd34d',
          numberColor: '#ffffff',
          daysColor: '#fed7aa',
          ribbonFill: '#b45309',
          ribbonStroke: '#fde68a',
          ribbonText: '#ffffff',
        }
      : info.accentTone === 'oled'
      ? {
          rimTop: '#ecfeff',
          rimMid: '#34d399',
          rimBot: '#047857',
          bodyTop: '#065f46',
          bodyBot: '#091a3a',
          innerStroke: '#6ee7b7',
          headerColor: '#a7f3d0',
          numberColor: '#ffffff',
          daysColor: '#6ee7b7',
          ribbonFill: '#047857',
          ribbonStroke: '#a7f3d0',
          ribbonText: '#ffffff',
        }
      : info.accentTone === 'incell'
      ? {
          rimTop: '#e0f2fe',
          rimMid: '#38bdf8',
          rimBot: '#1d4ed8',
          bodyTop: '#0369a1',
          bodyBot: '#0f172a',
          innerStroke: '#7dd3fc',
          headerColor: '#bae6fd',
          numberColor: '#ffffff',
          daysColor: '#7dd3fc',
          ribbonFill: '#1d4ed8',
          ribbonStroke: '#bae6fd',
          ribbonText: '#ffffff',
        }
      : {
          rimTop: '#fef3c7',
          rimMid: '#60a5fa',
          rimBot: '#1e3a8a',
          bodyTop: '#1e40af',
          bodyBot: '#091229',
          innerStroke: '#fbbf24',
          headerColor: '#fde68a',
          numberColor: '#ffffff',
          daysColor: '#93c5fd',
          ribbonFill: '#1e3a8a',
          ribbonStroke: '#fbbf24',
          ribbonText: '#fef3c7',
        };

  const traceShieldPath = (topY: number, rightX: number, midY: number, botY: number, leftX: number, rimTopY: number) => {
    ctx.beginPath();
    ctx.moveTo(72, topY);
    ctx.lineTo(rightX, rimTopY);
    ctx.lineTo(rightX, midY);
    ctx.bezierCurveTo(rightX, midY + 25, 95, botY - 8, 72, botY);
    ctx.bezierCurveTo(49, botY - 8, leftX, midY + 25, leftX, midY);
    ctx.lineTo(leftX, rimTopY);
    ctx.closePath();
  };

  ctx.save();
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  // Drop shadow
  ctx.save();
  ctx.translate(1.5, 2.5);
  traceShieldPath(6, 118, 48, 99, 26, 16);
  ctx.fillStyle = 'rgba(2, 6, 23, 0.22)';
  ctx.fill();
  ctx.restore();

  // Metallic Outer Rim
  traceShieldPath(5, 118, 47, 98, 26, 15);
  const rimGrad = ctx.createLinearGradient(0, 5, 0, 98);
  rimGrad.addColorStop(0, palette.rimTop);
  rimGrad.addColorStop(0.5, palette.rimMid);
  rimGrad.addColorStop(1, palette.rimBot);
  ctx.fillStyle = rimGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Inner Shield Body
  ctx.beginPath();
  ctx.moveTo(72, 9.5);
  ctx.lineTo(113.5, 18.5);
  ctx.lineTo(113.5, 46.5);
  ctx.bezierCurveTo(113.5, 69, 92.5, 84.5, 72, 93);
  ctx.bezierCurveTo(51.5, 84.5, 30.5, 69, 30.5, 46.5);
  ctx.lineTo(30.5, 18.5);
  ctx.closePath();
  const bodyGrad = ctx.createLinearGradient(0, 9.5, 0, 93);
  bodyGrad.addColorStop(0, palette.bodyTop);
  bodyGrad.addColorStop(1, palette.bodyBot);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = palette.innerStroke;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Top Gloss Highlight
  ctx.beginPath();
  ctx.moveTo(72, 10.5);
  ctx.lineTo(112, 19);
  ctx.lineTo(112, 36);
  ctx.bezierCurveTo(95, 31, 54, 36, 32, 45);
  ctx.lineTo(32, 19);
  ctx.closePath();
  const glossGrad = ctx.createLinearGradient(32, 10.5, 112, 45);
  glossGrad.addColorStop(0, 'rgba(255, 255, 255, 0.30)');
  glossGrad.addColorStop(0.6, 'rgba(255, 255, 255, 0.05)');
  glossGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glossGrad;
  ctx.fill();

  // Side decorative laurel accents
  ctx.strokeStyle = palette.innerStroke;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(18, 38);
  ctx.bezierCurveTo(14, 45, 14, 55, 19, 63);
  ctx.moveTo(126, 38);
  ctx.bezierCurveTo(130, 45, 130, 55, 125, 63);
  ctx.stroke();
  ctx.fillStyle = palette.innerStroke;
  ctx.beginPath();
  ctx.arc(15.5, 50, 1.8, 0, Math.PI * 2);
  ctx.arc(128.5, 50, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  const fontFam = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Header: GARANTÍA
  ctx.fillStyle = palette.headerColor;
  ctx.font = `900 8.6px ${fontFam}`;
  ctx.fillText('GARANTÍA', 72, 25.5);

  // Giant Number
  const numStr = String(info.days);
  const numPx = numStr.length >= 3 ? 31 : 38;
  ctx.font = `900 ${numPx}px ${fontFam}`;
  ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
  ctx.fillText(numStr, 72, 57.5);
  ctx.fillStyle = palette.numberColor;
  ctx.fillText(numStr, 72, 56);

  // DÍAS label
  ctx.fillStyle = palette.daysColor;
  ctx.font = `900 9.0px ${fontFam}`;
  ctx.fillText(info.days === 1 ? 'DÍA' : 'DÍAS', 72, 68.5);

  // Bottom Ribbon Banner
  ctx.beginPath();
  ctx.moveTo(17, 75);
  ctx.lineTo(127, 75);
  ctx.lineTo(122, 83.5);
  ctx.lineTo(127, 92);
  ctx.lineTo(17, 92);
  ctx.lineTo(22, 83.5);
  ctx.closePath();
  ctx.fillStyle = palette.ribbonFill;
  ctx.fill();
  ctx.strokeStyle = palette.ribbonStroke;
  ctx.lineWidth = 1.25;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.fillStyle = palette.ribbonText;
  ctx.font = `900 8.2px ${fontFam}`;
  ctx.fillText(info.ribbonText, 72, 86.5);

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

  // 5. Cláusula #4: Garantía Acordada + Dibujo de Escudo Grande
  const remWarrantyInfo = resolveWarrantyDisplay(fields.warrantyDays, fields.warrantyTypeLabel);
  drawWarrantyClauseBox(
    ctx,
    remWarrantyInfo.remisionHeading,
    remWarrantyInfo.remisionBody,
    8.3,
    64.45,
    72.5,
    5.9,
    1.3,
    1.11,
    canvasW,
    canvasH
  );
  drawWarrantyShieldBadgeCanvas(
    ctx,
    fields.warrantyDays,
    fields.warrantyTypeLabel,
    82.2,
    63.95,
    14.2,
    6.8,
    canvasW,
    canvasH
  );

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

  // 5. Cláusula #2: Garantía Acordada + Dibujo de Escudo Grande
  const noteWarrantyInfo = resolveWarrantyDisplay(fields.warrantyDays, fields.warrantyTypeLabel);
  drawWarrantyClauseBox(
    ctx,
    noteWarrantyInfo.paymentHeading,
    noteWarrantyInfo.paymentBody,
    8.2,
    71.15,
    71.8,
    6.7,
    1.28,
    1.13,
    canvasW,
    canvasH
  );
  drawWarrantyShieldBadgeCanvas(
    ctx,
    fields.warrantyDays,
    fields.warrantyTypeLabel,
    81.2,
    70.85,
    15.6,
    7.05,
    canvasW,
    canvasH
  );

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
    const wDays =
      order.warrantyDays !== undefined && order.warrantyDays !== null
        ? Math.max(0, Math.round(Number(order.warrantyDays) || 0))
        : 30;
    const wTier = inferDefaultWarrantyTypeLabel(wDays);
    addLine(
      wDays === 0
        ? 'Garantia acordada: Sin garantia (0 dias)'
        : `Garantia acordada: ${wDays} dias (${wTier})`,
      { size: isTicket ? 7.5 : 8.5, bold: true }
    );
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
