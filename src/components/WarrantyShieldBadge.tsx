import React, { useId } from 'react';

export interface WarrantyDisplayInfo {
  days: number;
  typeLabel: string;
  ribbonText: string;
  remisionHeading: string;
  remisionBody: string;
  paymentHeading: string;
  paymentBody: string;
  accentTone: 'incell' | 'oled' | 'custom' | 'none';
}

export function inferDefaultWarrantyTypeLabel(days: number): string {
  if (days <= 0) return 'Sin garantía';
  if (days === 15) return 'Incell - Económico';
  if (days === 30) return 'OLED - Original';
  return 'Acordada en taller';
}

export function resolveWarrantyDisplay(
  warrantyDays?: number | null,
  warrantyTypeLabel?: string
): WarrantyDisplayInfo {
  const days = Math.max(0, Math.round(Number(warrantyDays) || 0));
  const rawLabel = (warrantyTypeLabel || '').trim();
  const typeLabel = rawLabel || inferDefaultWarrantyTypeLabel(days);
  const lower = typeLabel.toLowerCase();

  let accentTone: WarrantyDisplayInfo['accentTone'] = 'custom';
  if (days === 0) {
    accentTone = 'none';
  } else if (lower.includes('incell') || lower.includes('econ')) {
    accentTone = 'incell';
  } else if (lower.includes('oled') || lower.includes('orig')) {
    accentTone = 'oled';
  }

  let ribbonText = 'ACORDADA';
  if (days === 0) {
    ribbonText = 'SIN GARANTÍA';
  } else if (accentTone === 'incell') {
    ribbonText = 'INCELL · ECON.';
  } else if (accentTone === 'oled') {
    ribbonText = 'OLED · ORIG.';
  } else if (rawLabel && rawLabel.toLowerCase() !== 'acordada en taller') {
    ribbonText = rawLabel.toUpperCase().slice(0, 15);
  }

  const tierText =
    days > 0 && typeLabel && typeLabel.toLowerCase() !== 'acordada en taller'
      ? ` (${typeLabel})`
      : '';

  if (days === 0) {
    return {
      days: 0,
      typeLabel,
      ribbonText,
      remisionHeading: 'GARANTÍA ACORDADA: SIN GARANTÍA (0 DÍAS)',
      remisionBody:
        'Por acuerdo previo con el cliente (daño por humedad, golpe severo o revisión especial), este servicio no incluye cobertura de garantía posterior.',
      paymentHeading: 'GARANTÍA ACORDADA: SIN GARANTÍA (0 DÍAS)',
      paymentBody:
        'Servicio entregado sin garantía por condición previa del equipo o acuerdo expreso con el cliente. Este comprobante acredita la entrega conforme.',
      accentTone,
    };
  }

  return {
    days,
    typeLabel,
    ribbonText,
    remisionHeading: `GARANTÍA ACORDADA: ${days} DÍAS${tierText.toUpperCase()}`,
    remisionBody: `TEKNOVANT otorga ${days} días naturales de garantía${tierText}, contados desde la entrega. Cubre únicamente la falla o refacción intervenida; no aplica por golpes, humedad, mal uso o manipulación ajena.`,
    paymentHeading: `GARANTÍA ACORDADA DE SERVICIO: ${days} DÍAS${tierText.toUpperCase()}`,
    paymentBody: `TEKNOVANT otorga ${days} días naturales de garantía${tierText}, contados a partir de esta entrega. Cubre únicamente la reparación realizada; no aplica por humedad, golpes o mal uso.`,
    accentTone,
  };
}

interface WarrantyShieldBadgeProps {
  warrantyDays: number;
  warrantyTypeLabel?: string;
  className?: string;
}

/**
 * High-contrast illustrated warranty seal/shield drawing with a large bold day count
 * so the customer immediately understands the agreed warranty at a glance.
 */
export const WarrantyShieldBadge: React.FC<WarrantyShieldBadgeProps> = ({
  warrantyDays,
  warrantyTypeLabel,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const info = resolveWarrantyDisplay(warrantyDays, warrantyTypeLabel);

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

  const numberStr = String(info.days);
  const numberFontSize = numberStr.length >= 3 ? 31 : 38;

  return (
    <svg
      viewBox="0 0 144 104"
      className={`w-full h-full select-none pointer-events-none ${className}`}
      role="img"
      aria-label={`Garantía acordada: ${info.days} días`}
    >
      <defs>
        <linearGradient id={`rim-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.rimTop} />
          <stop offset="50%" stopColor={palette.rimMid} />
          <stop offset="100%" stopColor={palette.rimBot} />
        </linearGradient>
        <linearGradient id={`body-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.bodyTop} />
          <stop offset="100%" stopColor={palette.bodyBot} />
        </linearGradient>
        <linearGradient id={`gloss-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.32" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0.06" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Soft drop shadow */}
      <path
        d="M72 6 L118 16 L118 48 C118 73 95 90 72 99 C49 90 26 73 26 48 L26 16 Z"
        fill="#020617"
        fillOpacity="0.22"
        transform="translate(1.5, 2.5)"
      />

      {/* Metallic Shield Outer Rim */}
      <path
        d="M72 5 L118 15 L118 47 C118 72 95 89 72 98 C49 89 26 72 26 47 L26 15 Z"
        fill={`url(#rim-${uid})`}
        stroke="#0f172a"
        strokeOpacity="0.35"
        strokeWidth="1.2"
      />

      {/* Shield Core Body */}
      <path
        d="M72 9.5 L113.5 18.5 L113.5 46.5 C113.5 69 92.5 84.5 72 93 C51.5 84.5 30.5 69 30.5 46.5 L30.5 18.5 Z"
        fill={`url(#body-${uid})`}
        stroke={palette.innerStroke}
        strokeWidth="1.4"
      />

      {/* Top Glass Gloss Highlight */}
      <path
        d="M72 10.5 L112 19 L112 36 C95 31 54 36 32 45 L32 19 Z"
        fill={`url(#gloss-${uid})`}
      />

      {/* Side decorative laurel ticks */}
      <g stroke={palette.innerStroke} strokeOpacity="0.55" strokeWidth="1.6" strokeLinecap="round">
        <path d="M18 38 C14 45 14 55 19 63" fill="none" />
        <path d="M126 38 C130 45 130 55 125 63" fill="none" />
        <circle cx="15.5" cy="50" r="1.8" fill={palette.innerStroke} stroke="none" />
        <circle cx="128.5" cy="50" r="1.8" fill={palette.innerStroke} stroke="none" />
      </g>

      {/* Top Header: GARANTÍA */}
      <text
        x="72"
        y="25.5"
        textAnchor="middle"
        fill={palette.headerColor}
        fontSize="8.8"
        fontWeight="900"
        letterSpacing="1.1"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        GARANTÍA
      </text>

      {/* Giant Number */}
      <text
        x="72"
        y="56"
        textAnchor="middle"
        fill="#020617"
        fillOpacity="0.45"
        fontSize={numberFontSize}
        fontWeight="900"
        fontFamily="system-ui, -apple-system, sans-serif"
        transform="translate(0, 1.5)"
      >
        {numberStr}
      </text>
      <text
        x="72"
        y="56"
        textAnchor="middle"
        fill={palette.numberColor}
        fontSize={numberFontSize}
        fontWeight="900"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        {numberStr}
      </text>

      {/* DÍAS Sublabel */}
      <text
        x="72"
        y="68.5"
        textAnchor="middle"
        fill={palette.daysColor}
        fontSize="9.2"
        fontWeight="900"
        letterSpacing="1.5"
        fontFamily="system-ui, -apple-system, sans-serif"
      >
        {info.days === 1 ? 'DÍA' : 'DÍAS'}
      </text>

      {/* Bottom Ribbon Banner */}
      <g>
        <path
          d="M17 75 L127 75 L122 83.5 L127 92 L17 92 L22 83.5 Z"
          fill={palette.ribbonFill}
          stroke={palette.ribbonStroke}
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
        <text
          x="72"
          y="86.5"
          textAnchor="middle"
          fill={palette.ribbonText}
          fontSize="8.6"
          fontWeight="900"
          letterSpacing="0.7"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          {info.ribbonText}
        </text>
      </g>
    </svg>
  );
};
