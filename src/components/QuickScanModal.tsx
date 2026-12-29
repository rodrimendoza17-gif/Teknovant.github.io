import React, { useEffect, useRef, useState } from 'react';
import {
  Barcode,
  X,
  ShoppingBag,
  Package,
  Smartphone,
  Plus,
  Printer,
  Volume2,
  VolumeX,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  LogOut,
} from 'lucide-react';
import type { MerchandiseItem, RepairOrder, WorkshopSettings } from '../types/workshop';
import {
  findMerchandiseByBarcode,
  findOrderByBarcode,
  getOrderEffectiveBarcode,
  getScannerSoundEnabled,
  normalizeBarcode,
  playScanBeep,
  setScannerSoundEnabled,
} from '../utils/barcodeScanner';
import { formatCurrency, STATUS_LABELS } from '../utils/whatsapp';
import { BarcodeSvg } from './BarcodeLabelModal';

interface QuickScanModalProps {
  initialCode?: string;
  merchandise: MerchandiseItem[];
  orders: RepairOrder[];
  settings: WorkshopSettings;
  onClose: () => void;
  onOpenOrder: (order: RepairOrder, initialTab?: 'tracking' | 'financials' | 'delivery') => void;
  onCreateOrderWithBarcode: (code: string) => void;
  onOpenInventoryWithCode: (code: string, createNew?: boolean) => void;
  onSendProductToPOS: (item: MerchandiseItem) => void;
  onPrintOrderLabel: (order: RepairOrder) => void;
  onPrintMerchLabel: (item: MerchandiseItem) => void;
}

export const QuickScanModal: React.FC<QuickScanModalProps> = ({
  initialCode = '',
  merchandise,
  orders,
  settings,
  onClose,
  onOpenOrder,
  onCreateOrderWithBarcode,
  onOpenInventoryWithCode,
  onSendProductToPOS,
  onPrintOrderLabel,
  onPrintMerchLabel,
}) => {
  const [inputCode, setInputCode] = useState(initialCode);
  const [activeCode, setActiveCode] = useState(initialCode);
  const [soundEnabled, setSoundEnabled] = useState(() => getScannerSoundEnabled());
  const inputRef = useRef<HTMLInputElement | null>(null);
  const currency = settings.currency || '$';

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => {
    if (initialCode) {
      setInputCode(initialCode);
      setActiveCode(initialCode);
    }
  }, [initialCode]);

  const cleanActive = normalizeBarcode(activeCode);
  const matchedOrder = cleanActive ? findOrderByBarcode(orders, cleanActive) : undefined;
  const matchedMerch = cleanActive ? findMerchandiseByBarcode(merchandise, cleanActive) : undefined;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeBarcode(inputCode);
    if (!cleaned) return;
    setActiveCode(cleaned);
    const o = findOrderByBarcode(orders, cleaned);
    const m = findMerchandiseByBarcode(merchandise, cleaned);
    if (o || m) {
      playScanBeep('success');
    } else {
      playScanBeep('error');
    }
  };

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setScannerSoundEnabled(next);
    if (next) playScanBeep('info');
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-xl bg-[#090e1d] border border-cyan-500/40 rounded-3xl shadow-[0_0_50px_rgba(0,242,254,0.22)] overflow-hidden my-auto">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-cyan-500/20 bg-[#070b16]">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-[0_0_15px_rgba(0,242,254,0.3)]">
              <Barcode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-white">
                Escáner Rápido de Códigos de Barras
              </h3>
              <p className="text-[11px] text-zinc-400">
                Conecta tu lector de mano USB/Bluetooth y escanea mercancía o equipos
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleSound}
              className={`p-2 rounded-xl border transition cursor-pointer ${
                soundEnabled
                  ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-500'
              }`}
              title={soundEnabled ? 'Silenciar sonido de escaneo' : 'Activar sonido de escaneo'}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-zinc-400 hover:text-white rounded-xl hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <form onSubmit={handleSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Barcode className="w-4 h-4 text-cyan-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={inputCode}
                onChange={(e) => setInputCode(e.target.value)}
                placeholder="Escanea ahora o escribe código / SKU / folio / IMEI..."
                className="w-full bg-[#070b14] border border-cyan-500/45 rounded-xl pl-10 pr-4 py-3 text-xs sm:text-sm font-mono text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-cyan-400"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs whitespace-nowrap transition cursor-pointer"
            >
              Buscar
            </button>
          </form>

          {!cleanActive && (
            <div className="p-6 rounded-2xl bg-[#070b14] border border-dashed border-cyan-500/25 text-center space-y-2">
              <Barcode className="w-10 h-10 text-cyan-400/70 mx-auto" />
              <p className="text-xs font-bold text-zinc-200">
                Listo para recibir lectura del escáner de mano
              </p>
              <p className="text-[11px] text-zinc-400 max-w-sm mx-auto">
                También puedes escanear directamente en cualquier pantalla del taller sin abrir esta ventana. Funciona con lectores USB o Bluetooth configurados con sufijo Enter.
              </p>
            </div>
          )}

          {cleanActive && matchedOrder && (
            <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/40 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-emerald-300 text-[11px] font-bold uppercase">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Equipo / Orden Encontrada</span>
                  </div>
                  <h4 className="text-base font-black text-white mt-1">
                    {matchedOrder.orderNumber} — {matchedOrder.brand} {matchedOrder.model}
                  </h4>
                  <p className="text-xs text-zinc-300">
                    Cliente: <strong>{matchedOrder.clientName}</strong> • {matchedOrder.clientPhone}
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Estado: <strong className="text-cyan-300">{STATUS_LABELS[matchedOrder.status]?.label}</strong>
                    {matchedOrder.serialOrImei ? ` • IMEI/Serial: ${matchedOrder.serialOrImei}` : ''}
                  </p>
                </div>
                <div className="bg-white rounded-lg p-1 shrink-0 hidden sm:block">
                  <BarcodeSvg value={getOrderEffectiveBarcode(matchedOrder)} height={28} width={1.2} fontSize={9} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOrder(matchedOrder, 'tracking');
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 text-xs font-bold transition cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Ver Orden</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenOrder(matchedOrder, 'delivery');
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Dar Salida / Entregar</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPrintOrderLabel(matchedOrder)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#0b142c] hover:bg-[#12224d] text-zinc-200 border border-cyan-500/30 text-xs font-bold transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Etiqueta</span>
                </button>
              </div>
            </div>
          )}

          {cleanActive && matchedMerch && (
            <div className="p-4 rounded-2xl bg-cyan-950/30 border border-cyan-500/45 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-cyan-300 text-[11px] font-bold uppercase">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Mercancía Encontrada</span>
                  </div>
                  <h4 className="text-base font-black text-white mt-1">{matchedMerch.name}</h4>
                  <p className="text-xs font-mono text-cyan-300">
                    Código/SKU: {matchedMerch.sku}
                  </p>
                  <p className="text-xs text-zinc-300 mt-1">
                    Precio: <strong className="text-emerald-300">{formatCurrency(matchedMerch.sellingPrice, currency)}</strong> •{' '}
                    Stock: <strong className={matchedMerch.stock <= 0 ? 'text-rose-400' : 'text-white'}>{matchedMerch.stock} disp.</strong>
                  </p>
                </div>
                <div className="bg-white rounded-lg p-1 shrink-0 hidden sm:block">
                  <BarcodeSvg value={matchedMerch.sku} height={28} width={1.2} fontSize={9} />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={matchedMerch.stock <= 0}
                  onClick={() => {
                    onClose();
                    onSendProductToPOS(matchedMerch);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Cobrar en POS</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenInventoryWithCode(matchedMerch.sku, false);
                  }}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 text-xs font-bold transition cursor-pointer"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>Ver en Mercancía</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPrintMerchLabel(matchedMerch)}
                  className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-[#0b142c] hover:bg-[#12224d] text-zinc-200 border border-cyan-500/30 text-xs font-bold transition cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Etiqueta</span>
                </button>
              </div>
            </div>
          )}

          {cleanActive && !matchedOrder && !matchedMerch && (
            <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/40 space-y-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-bold text-amber-200">
                    Código no registrado aún: <span className="font-mono text-white">{cleanActive}</span>
                  </h4>
                  <p className="text-xs text-zinc-300 mt-0.5">
                    ¿Qué deseas registrar con este código de barras?
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenInventoryWithCode(cleanActive, true);
                  }}
                  className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 text-xs font-bold transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Alta de Mercancía</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onCreateOrderWithBarcode(cleanActive);
                  }}
                  className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Entrada de Equipo</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
