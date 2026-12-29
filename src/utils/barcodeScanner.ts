import { useEffect, useRef } from 'react';
import type { MerchandiseItem, RepairOrder } from '../types/workshop';

const SOUND_PREF_KEY = 'teknovant_scanner_sound';

export function getScannerSoundEnabled(): boolean {
  try {
    const val = localStorage.getItem(SOUND_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

export function setScannerSoundEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(SOUND_PREF_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage quota errors
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (typeof window === 'undefined') return null;
    const AudioCtor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtor();
    }
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function playScanBeep(kind: 'success' | 'error' | 'info' = 'success'): void {
  if (!getScannerSoundEnabled()) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (kind === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046.5, now);
      osc.frequency.setValueAtTime(1318.5, now + 0.055);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.15);
    } else if (kind === 'error') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.setValueAtTime(185, now + 0.1);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.25);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(784, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.13);
    }
  } catch {
    // ignore audio playback errors
  }
}

export function normalizeBarcode(raw: string): string {
  return String(raw || '')
    .replace(/[\r\n\t\x00-\x1F\x7F]+/g, '')
    .trim();
}

export function generateBarcodeCode(prefix = 'TK'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'TK';
  const ts = Date.now().toString().slice(-4);
  const rand = Math.floor(100 + Math.random() * 900);
  return `${cleanPrefix}-${ts}${rand}`;
}

export function getOrderEffectiveBarcode(order: RepairOrder): string {
  return normalizeBarcode(order.barcode || '') || normalizeBarcode(order.orderNumber || '');
}

export function findMerchandiseByBarcode(
  merchandise: MerchandiseItem[],
  rawCode: string
): MerchandiseItem | undefined {
  const code = normalizeBarcode(rawCode).toLowerCase();
  if (!code) return undefined;
  return merchandise.find((item) => normalizeBarcode(item.sku).toLowerCase() === code);
}

export function findOrderByBarcode(
  orders: RepairOrder[],
  rawCode: string
): RepairOrder | undefined {
  const code = normalizeBarcode(rawCode).toLowerCase();
  if (!code) return undefined;
  return (
    orders.find((o) => o.barcode && normalizeBarcode(o.barcode).toLowerCase() === code) ||
    orders.find((o) => normalizeBarcode(o.orderNumber).toLowerCase() === code) ||
    orders.find((o) => o.serialOrImei && normalizeBarcode(o.serialOrImei).toLowerCase() === code)
  );
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}

export interface UseBarcodeScannerOptions {
  enabled?: boolean;
  onScan: (code: string) => void;
  minLength?: number;
  maxInterKeyMs?: number;
  /** When true, also detects fast scanner bursts inside inputs unless marked data-no-global-scan="true" */
  allowInInputs?: boolean;
}

/**
 * Detects USB / Bluetooth HID handheld barcode scanner bursts (fast sequential keystrokes
 * terminated by Enter or Tab) without interfering with regular human keyboard typing.
 */
export function useBarcodeScanner({
  enabled = true,
  onScan,
  minLength = 3,
  maxInterKeyMs = 65,
  allowInInputs = false,
}: UseBarcodeScannerOptions): void {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;

    let buffer = '';
    let lastKeyTime = 0;
    let firstKeyTime = 0;
    let resetTimer: ReturnType<typeof setTimeout> | null = null;

    const resetBuffer = () => {
      buffer = '';
      lastKeyTime = 0;
      firstKeyTime = 0;
      if (resetTimer) {
        clearTimeout(resetTimer);
        resetTimer = null;
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) {
        resetBuffer();
        return;
      }

      const target = event.target;
      if (isEditableElement(target)) {
        if (!allowInInputs) {
          resetBuffer();
          return;
        }
        if (target instanceof HTMLElement && target.dataset.noGlobalScan === 'true') {
          resetBuffer();
          return;
        }
      }

      const now = Date.now();
      const gap = lastKeyTime > 0 ? now - lastKeyTime : 0;

      if (event.key === 'Enter' || event.key === 'Tab') {
        const cleaned = normalizeBarcode(buffer);
        const totalDuration = now - firstKeyTime;
        const avgPerChar = cleaned.length > 1 ? totalDuration / cleaned.length : 0;
        const looksLikeScanner =
          cleaned.length >= minLength &&
          (gap <= maxInterKeyMs * 2 || avgPerChar <= maxInterKeyMs);

        resetBuffer();

        if (looksLikeScanner) {
          event.preventDefault();
          event.stopPropagation();
          onScanRef.current(cleaned);
        }
        return;
      }

      if (event.key.length === 1) {
        if (lastKeyTime > 0 && gap > maxInterKeyMs) {
          // Too slow for a scanner burst; restart buffer with this char
          buffer = event.key;
          firstKeyTime = now;
        } else {
          if (!buffer) firstKeyTime = now;
          buffer += event.key;
        }
        lastKeyTime = now;

        if (resetTimer) clearTimeout(resetTimer);
        resetTimer = setTimeout(resetBuffer, maxInterKeyMs * 4);
      } else if (event.key === 'Shift' || event.key === 'CapsLock') {
        // Modifiers emitted between uppercase scanner chars; keep buffer alive
        return;
      } else {
        resetBuffer();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      resetBuffer();
    };
  }, [enabled, minLength, maxInterKeyMs, allowInInputs]);
}
