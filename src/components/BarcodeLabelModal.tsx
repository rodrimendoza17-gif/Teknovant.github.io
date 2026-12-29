import React, { useEffect, useMemo, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import { X, Printer, Download, Plus, Minus, Barcode as BarcodeIcon, Copy, Check } from 'lucide-react';
import type { WorkshopSettings } from '../types/workshop';
import { normalizeBarcode } from '../utils/barcodeScanner';

export interface BarcodeLabelItem {
  code: string;
  title: string;
  subtitle?: string;
  badge?: string;
  priceText?: string;
  footer?: string;
  copies?: number;
}

interface BarcodeSvgProps {
  value: string;
  height?: number;
  width?: number;
  fontSize?: number;
  displayValue?: boolean;
  className?: string;
  id?: string;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({
  value,
  height = 42,
  width = 1.6,
  fontSize = 11,
  displayValue = true,
  className = '',
  id,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const safeValue = useMemo(() => {
    const cleaned = normalizeBarcode(value);
    // Keep ASCII printable characters compatible with CODE128
    const ascii = cleaned.replace(/[^\x20-\x7E]/g, '');
    return ascii || '000000';
  }, [value]);

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    try {
      JsBarcode(el, safeValue, {
        format: 'CODE128',
        lineColor: '#000000',
        background: '#ffffff',
        width,
        height,
        displayValue,
        fontSize,
        font: 'monospace',
        fontOptions: 'bold',
        textMargin: 2,
        margin: 6,
        valid: () => true,
      });
    } catch {
      // ignore invalid barcode render
    }
  }, [safeValue, height, width, fontSize, displayValue]);

  return (
    <svg
      ref={svgRef}
      id={id}
      className={className}
      aria-label={`Código de barras ${safeValue}`}
    />
  );
};

interface BarcodeLabelModalProps {
  items: BarcodeLabelItem[];
  settings: WorkshopSettings;
  onClose: () => void;
  heading?: string;
}

type LabelFormat = '50x30' | '40x25' | 'thermal80' | 'sheet';

export const BarcodeLabelModal: React.FC<BarcodeLabelModalProps> = ({
  items,
  settings,
  onClose,
  heading = 'Imprimir Etiquetas de Código de Barras',
}) => {
  const [format, setFormat] = useState<LabelFormat>(items.length > 1 ? 'sheet' : '50x30');
  const [globalCopies, setGlobalCopies] = useState<number>(1);
  const [includeShopName, setIncludeShopName] = useState<boolean>(true);
  const [includePrice, setIncludePrice] = useState<boolean>(true);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const singleSvgContainerRef = useRef<HTMLDivElement | null>(null);

  const expandedLabels = useMemo(() => {
    const list: BarcodeLabelItem[] = [];
    for (const item of items) {
      const count = items.length === 1 ? Math.max(1, globalCopies) : Math.max(1, item.copies || 1);
      for (let i = 0; i < count; i += 1) {
        list.push(item);
      }
    }
    return list;
  }, [items, globalCopies]);

  const handlePrint = () => {
    window.print();
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadPng = () => {
    const firstItem = items[0];
    if (!firstItem) return;
    const svgEl = singleSvgContainerRef.current?.querySelector('svg');
    if (!svgEl) return;

    const svgData = new XMLSerializer().serializeToString(svgEl);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const pad = 24;
      const headerHeight = 46;
      const footerHeight = includePrice && firstItem.priceText ? 34 : 18;
      canvas.width = Math.max(420, img.width * 2 + pad * 2);
      canvas.height = headerHeight + img.height * 2 + footerHeight + pad;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        return;
      }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';
      let cursorY = 22;
      if (includeShopName) {
        ctx.font = 'bold 13px sans-serif';
        ctx.fillText((settings.name || 'TEKNOVANT LABS').toUpperCase(), canvas.width / 2, cursorY);
        cursorY += 20;
      }
      ctx.font = 'bold 16px sans-serif';
      const title = firstItem.title.slice(0, 42);
      ctx.fillText(title, canvas.width / 2, cursorY);

      const drawW = img.width * 2;
      const drawH = img.height * 2;
      ctx.drawImage(img, (canvas.width - drawW) / 2, headerHeight + 6, drawW, drawH);

      if (includePrice && firstItem.priceText) {
        ctx.font = 'bold 20px monospace';
        ctx.fillText(firstItem.priceText, canvas.width / 2, headerHeight + drawH + 28);
      } else if (firstItem.subtitle) {
        ctx.font = '13px monospace';
        ctx.fillText(firstItem.subtitle.slice(0, 44), canvas.width / 2, headerHeight + drawH + 22);
      }

      const link = document.createElement('a');
      link.download = `etiqueta-${normalizeBarcode(firstItem.code).replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;
      link.href = canvas.toDataURL('image/png');
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const cardSizeClass =
    format === '40x25'
      ? 'w-[180px] p-2'
      : format === 'thermal80'
      ? 'w-[280px] p-3 mx-auto'
      : format === 'sheet'
      ? 'w-full p-2.5'
      : 'w-[220px] p-2.5';

  const barcodeHeight = format === '40x25' ? 32 : format === 'thermal80' ? 54 : 40;
  const barcodeWidth = format === '40x25' ? 1.35 : format === 'thermal80' ? 1.9 : 1.55;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-[#090e1d] border border-cyan-500/35 rounded-3xl shadow-[0_0_50px_rgba(0,242,254,0.2)] flex flex-col max-h-[94vh] my-auto overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-cyan-500/20 bg-[#070b16] print:hidden">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-cyan-950 border border-cyan-500/40 text-cyan-300">
              <BarcodeIcon className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">{heading}</h3>
              <p className="text-[11px] text-zinc-400">
                Formato estándar CODE128 compatible con cualquier escáner de mano USB o Bluetooth
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls */}
        <div className="px-5 py-3.5 bg-[#0b132b]/80 border-b border-cyan-500/15 space-y-3 print:hidden text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-zinc-400 mr-1 font-semibold">Tamaño:</span>
              {[
                { id: '50x30', label: '50×30mm' },
                { id: '40x25', label: '40×25mm' },
                { id: 'thermal80', label: 'Térmica 80mm' },
                { id: 'sheet', label: 'Hoja Adhesiva' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setFormat(opt.id as LabelFormat)}
                  className={`px-2.5 py-1.5 rounded-lg font-bold transition cursor-pointer border ${
                    format === opt.id
                      ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400'
                      : 'bg-[#070b14] text-zinc-400 border-zinc-700 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {items.length === 1 && (
              <div className="flex items-center gap-2 bg-[#070b14] px-2.5 py-1 rounded-xl border border-cyan-500/25">
                <span className="text-zinc-400">Copias:</span>
                <button
                  type="button"
                  onClick={() => setGlobalCopies((c) => Math.max(1, c - 1))}
                  className="p-1 text-zinc-300 hover:text-white cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono font-bold text-white min-w-6 text-center">
                  {globalCopies}
                </span>
                <button
                  type="button"
                  onClick={() => setGlobalCopies((c) => Math.min(40, c + 1))}
                  className="p-1 text-zinc-300 hover:text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeShopName}
                  onChange={(e) => setIncludeShopName(e.target.checked)}
                  className="accent-cyan-500"
                />
                <span>Nombre del taller</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includePrice}
                  onChange={(e) => setIncludePrice(e.target.checked)}
                  className="accent-cyan-500"
                />
                <span>Mostrar precio / folio</span>
              </label>
            </div>

            {items.length === 1 && (
              <button
                type="button"
                onClick={() => handleCopyCode(items[0].code)}
                className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 cursor-pointer"
              >
                {copiedCode === items[0].code ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-300">Código copiado</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span className="font-mono">{items[0].code}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {/* Printable Preview Area */}
        <div className="p-5 overflow-y-auto flex-1 bg-zinc-200">
          <div
            id="printable-barcode-labels"
            className={
              format === 'sheet'
                ? 'grid grid-cols-2 sm:grid-cols-3 gap-2.5'
                : format === 'thermal80'
                ? 'flex flex-col items-center gap-3'
                : 'flex flex-wrap justify-center gap-3'
            }
          >
            {expandedLabels.map((label, idx) => (
              <div
                key={`${label.code}-${idx}`}
                ref={idx === 0 ? singleSvgContainerRef : undefined}
                className={`barcode-label-card bg-white text-black rounded-lg border border-dashed border-zinc-400 flex flex-col items-center text-center shadow-sm ${cardSizeClass}`}
              >
                {includeShopName && (
                  <div className="text-[9px] font-black uppercase tracking-wider text-zinc-700 leading-tight truncate max-w-full">
                    {settings.name || 'TEKNOVANT LABS'}
                  </div>
                )}
                <div className="text-[11px] font-extrabold text-black leading-tight line-clamp-2 mt-0.5 max-w-full">
                  {label.title}
                </div>
                {label.subtitle && (
                  <div className="text-[9px] text-zinc-700 leading-tight truncate max-w-full">
                    {label.subtitle}
                  </div>
                )}
                <div className="my-1 flex justify-center w-full overflow-hidden">
                  <BarcodeSvg
                    value={label.code}
                    height={barcodeHeight}
                    width={barcodeWidth}
                    fontSize={format === '40x25' ? 9 : 11}
                    className="max-w-full h-auto"
                  />
                </div>
                {includePrice && label.priceText && (
                  <div className="text-xs font-mono font-black text-black leading-none mt-0.5">
                    {label.priceText}
                  </div>
                )}
                {label.badge && (
                  <div className="text-[8px] font-mono font-bold uppercase text-zinc-700 mt-0.5">
                    {label.badge}
                  </div>
                )}
                {label.footer && (
                  <div className="text-[8px] text-zinc-600 leading-tight truncate max-w-full mt-0.5">
                    {label.footer}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-t border-cyan-500/20 bg-[#070b16] print:hidden">
          <span className="text-[11px] text-zinc-400 font-mono">
            {expandedLabels.length} etiqueta(s) lista(s) para imprimir
          </span>

          <div className="flex items-center gap-2">
            {items.length === 1 && (
              <button
                type="button"
                onClick={handleDownloadPng}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0b142c] hover:bg-[#12224d] text-cyan-300 border border-cyan-500/35 text-xs font-bold transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Guardar PNG</span>
              </button>
            )}
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-extrabold shadow-[0_0_20px_rgba(0,242,254,0.3)] transition cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Imprimir Etiqueta(s)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
