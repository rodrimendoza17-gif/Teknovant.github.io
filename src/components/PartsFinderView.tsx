import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  PackageSearch,
  Sparkles,
  Loader2,
  Truck,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  Zap,
  Clock,
  DollarSign,
  Plus,
  CheckCircle2,
  MapPin,
  Store,
  History,
  Trash2,
  Wrench,
  Smartphone,
  BatteryCharging,
  Cable,
  Cpu,
  Camera,
  Laptop,
  Layers,
  Copy,
  Check
} from 'lucide-react';
import { RepairOrder, WorkshopSettings, PartItem } from '../types/workshop';
import {
  api,
  AIProviderId,
  AIProvidersStatus,
  PartsSearchAnalysis,
  PartsSearchDraft,
  PartSupplierOption
} from '../utils/api';
import { formatCurrency, STATUS_LABELS } from '../utils/whatsapp';

interface PartsFinderViewProps {
  orders: RepairOrder[];
  settings: WorkshopSettings;
  onUpdateOrder: (updatedOrder: RepairOrder) => Promise<void> | void;
  initialDraft?: PartsSearchDraft | null;
  onClearDraft?: () => void;
}

interface SavedPartsSearch {
  id: string;
  createdAt: string;
  device: string;
  partType: string;
  partQuery: string;
  region: string;
  analysis: PartsSearchAnalysis;
  sources: { title: string; url: string; isDirectProduct?: boolean }[];
  providerUsed?: AIProviderId;
}

const PARTS_HISTORY_KEY = 'teknovant_ai_parts_finder_v1';

const PART_TYPE_OPTIONS = [
  { id: 'pantalla', label: 'Pantalla / Display', icon: Smartphone },
  { id: 'bateria', label: 'Batería', icon: BatteryCharging },
  { id: 'flex_carga', label: 'Flex / Centro Carga', icon: Cable },
  { id: 'tapa_carcasa', label: 'Tapa / Carcasa', icon: Layers },
  { id: 'camara_bocina', label: 'Cámara / Bocina', icon: Camera },
  { id: 'placa_ic', label: 'Placa / IC / Puerto', icon: Cpu },
  { id: 'laptop_consola', label: 'Teclado / Ventilador', icon: Laptop },
  { id: 'otro', label: 'Otra Refacción', icon: Wrench },
];

const QUICK_PRESETS = [
  {
    label: 'Pantalla iPhone 13 Pro Max',
    device: 'iPhone 13 Pro Max',
    partType: 'pantalla',
    partQuery: 'Display OLED completo 120Hz con reprogramación True Tone',
  },
  {
    label: 'Batería Samsung A54 5G',
    device: 'Samsung Galaxy A54 5G (SM-A546)',
    partType: 'bateria',
    partQuery: 'Batería interna EB-BA546ABY 5000mAh original o OEM',
  },
  {
    label: 'Flex Carga Moto G54 / G84',
    device: 'Motorola Moto G54 5G',
    partType: 'flex_carga',
    partQuery: 'Tablilla sub-placa flex centro de carga Tipo C con micrófono',
  },
  {
    label: 'Puerto HDMI PS5',
    device: 'PlayStation 5 (PS5)',
    partType: 'placa_ic',
    partQuery: 'Conector puerto HDMI original pines reforzados para placa PS5',
  },
];

const PROVIDER_LABELS: Record<AIProviderId, string> = {
  gemini: 'Gemini + Búsqueda Web',
  claude: 'Claude (Anthropic)',
  openai: 'OpenAI GPT',
  groq: 'Groq',
  openrouter: 'OpenRouter',
  deepseek: 'DeepSeek',
  custom: 'IA Local / Custom',
};

function inferPartTypeFromFault(fault: string): string {
  const lower = fault.toLowerCase();
  if (/pantalla|display|touch|vidrio|cristal|oled|lcd|rot[oa]|imagen|mancha/.test(lower)) return 'pantalla';
  if (/bater[ií]a|pila|inflad|descarga|no retiene/.test(lower)) return 'bateria';
  if (/carga|puerto|pin|centro|flex|usb|tipo c|no carga/.test(lower)) return 'flex_carga';
  if (/tapa|carcasa|marco|chasis|bisel/.test(lower)) return 'tapa_carcasa';
  if (/c[aá]mara|bocina|altavoz|auricular|micr[oó]fono|audio/.test(lower)) return 'camara_bocina';
  if (/hdmi|ic|corto|mojado|placa|reballing|pmic|tristar/.test(lower)) return 'placa_ic';
  if (/ventilador|cooler|teclado|bisagra|pasta|laptop/.test(lower)) return 'laptop_consola';
  return 'pantalla';
}

function isSafeHttpUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const PartsFinderView: React.FC<PartsFinderViewProps> = ({
  orders,
  settings,
  onUpdateOrder,
  initialDraft,
  onClearDraft,
}) => {
  const currency = settings.currency || '$';
  const defaultRegion = settings.city ? `${settings.city}` : 'México / Latinoamérica';

  const activeOrders = useMemo(
    () =>
      orders.filter((o) => o.status !== 'cancelado' && o.status !== 'entregado'),
    [orders]
  );

  const [selectedOrderId, setSelectedOrderId] = useState<string>('');
  const [device, setDevice] = useState('');
  const [partType, setPartType] = useState('pantalla');
  const [partQuery, setPartQuery] = useState('');
  const [qualityPreference, setQualityPreference] = useState('Cualquiera (priorizar rapidez y buena calidad)');
  const [urgency, setUrgency] = useState<'urgente' | 'normal' | 'economica'>('urgente');
  const [region, setRegion] = useState(defaultRegion);
  const [selectedProvider, setSelectedProvider] = useState<'auto' | AIProviderId>('auto');
  const [providersStatus, setProvidersStatus] = useState<AIProvidersStatus | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<PartsSearchAnalysis | null>(null);
  const [sources, setSources] = useState<{ title: string; url: string; isDirectProduct?: boolean }[]>([]);
  const [providerUsed, setProviderUsed] = useState<AIProviderId | null>(null);
  const [sortMode, setSortMode] = useState<'rapidez' | 'costo' | 'balance'>('rapidez');

  const [history, setHistory] = useState<SavedPartsSearch[]>(() => {
    try {
      const raw = localStorage.getItem(PARTS_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item): item is SavedPartsSearch =>
              Boolean(item) &&
              typeof item === 'object' &&
              Boolean(item.analysis) &&
              typeof item.analysis === 'object'
          );
        }
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [addedToOrderMsg, setAddedToOrderMsg] = useState<string | null>(null);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    api.getAIProviders().then(setProvidersStatus).catch(() => {});
    return () => {
      searchAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!loading) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [loading]);

  useEffect(() => {
    if (!initialDraft) return;
    if (initialDraft.orderId) setSelectedOrderId(initialDraft.orderId);
    if (initialDraft.device) setDevice(initialDraft.device);
    if (initialDraft.partType) setPartType(initialDraft.partType);
    if (initialDraft.partQuery) setPartQuery(initialDraft.partQuery);
    onClearDraft?.();
  }, [initialDraft, onClearDraft]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) || null,
    [orders, selectedOrderId]
  );

  const handleSelectOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    setAddedToOrderMsg(null);
    const found = orders.find((o) => o.id === orderId);
    if (!found) return;
    const dev = `${found.brand} ${found.model}`.trim();
    setDevice(dev);
    const inferred = inferPartTypeFromFault(found.reportedFault || '');
    setPartType(inferred);
    setPartQuery(found.reportedFault || '');
  };

  const persistHistory = (entry: SavedPartsSearch) => {
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, 10);
      try {
        localStorage.setItem(PARTS_HISTORY_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };

  const handleCancelSearch = () => {
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    setLoading(false);
    setError('Búsqueda cancelada por el usuario.');
  };

  const handleSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!device.trim() && !partQuery.trim()) {
      setError('Escribe el modelo del equipo o la refacción que necesitas buscar.');
      return;
    }

    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;

    setLoading(true);
    setError(null);
    setAddedToOrderMsg(null);

    try {
      const res = await api.searchOnlineParts(
        {
          device: device.trim(),
          partType: PART_TYPE_OPTIONS.find((p) => p.id === partType)?.label || partType,
          partQuery: partQuery.trim(),
          qualityPreference,
          urgency,
          region: region.trim() || 'México / Latinoamérica',
          city: settings.city || '',
          currency: settings.currency || 'MXN ($)',
          workshopName: settings.name || 'Teknovant Labs',
          provider: selectedProvider,
        },
        controller.signal
      );

      if (controller.signal.aborted) return;

      if (!res?.partsAnalysis || typeof res.partsAnalysis !== 'object') {
        throw new Error('La IA no devolvió una estructura válida de refacciones. Intenta de nuevo.');
      }

      setAnalysis(res.partsAnalysis);
      setSources(Array.isArray(res.sources) ? res.sources : []);
      setProviderUsed(res.providerUsed || null);

      persistHistory({
        id: `ps_${Date.now()}`,
        createdAt: res.generatedAt || new Date().toISOString(),
        device: device.trim(),
        partType,
        partQuery: partQuery.trim(),
        region: region.trim(),
        analysis: res.partsAnalysis,
        sources: Array.isArray(res.sources) ? res.sources : [],
        providerUsed: res.providerUsed,
      });
    } catch (err: unknown) {
      if (
        (typeof err === 'object' && err !== null && 'name' in err && (err as { name?: string }).name === 'AbortError')
      ) {
        return;
      }
      setError(err instanceof Error ? err.message : 'No se pudo completar la búsqueda de refacciones.');
    } finally {
      if (searchAbortRef.current === controller) {
        searchAbortRef.current = null;
        setLoading(false);
      }
    }
  };

  const sortedSuppliers = useMemo(() => {
    const list = Array.isArray(analysis?.suppliers)
      ? analysis.suppliers.filter((s): s is PartSupplierOption => Boolean(s) && typeof s === 'object')
      : [];
    const speedWeight = (s: PartSupplierOption) => {
      if (typeof s.deliveryDaysMax === 'number' && s.deliveryDaysMax > 0) return s.deliveryDaysMax;
      if (s.speedTier === 'mismo_dia') return 0.5;
      if (s.speedTier === 'express_24_48h') return 2;
      if (s.speedTier === 'rapido_3_5d') return 5;
      return 14;
    };

    if (sortMode === 'rapidez') {
      list.sort((a, b) => speedWeight(a) - speedWeight(b) || (a.totalCost || 0) - (b.totalCost || 0));
    } else if (sortMode === 'costo') {
      list.sort((a, b) => (a.totalCost || 0) - (b.totalCost || 0) || speedWeight(a) - speedWeight(b));
    } else {
      list.sort((a, b) => {
        const scoreA = speedWeight(a) * 180 + (a.totalCost || 0);
        const scoreB = speedWeight(b) * 180 + (b.totalCost || 0);
        return scoreA - scoreB;
      });
    }
    return list;
  }, [analysis, sortMode]);

  const handleAddSupplierToOrder = async (supplier: PartSupplierOption) => {
    if (!selectedOrder) return;
    const cost = Math.max(0, Math.round(Number(supplier.totalCost) || Number(supplier.partCost) || 0));
    const suggestedClientPrice = cost > 0 ? Math.round((cost * 1.35) / 10) * 10 : 0;

    const newPart: PartItem = {
      id: `part_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${supplier.listingTitle || analysis?.partTitle || 'Refacción'} (${supplier.storeName})`,
      cost,
      price: suggestedClientPrice,
      quantity: 1,
    };

    const updatedOrder: RepairOrder = {
      ...selectedOrder,
      parts: [...selectedOrder.parts, newPart],
    };

    await onUpdateOrder(updatedOrder);
    setAddedToOrderMsg(
      `Refacción agregada a la orden ${selectedOrder.orderNumber}: costo interno ${formatCurrency(cost, currency)}, precio sugerido cliente ${formatCurrency(suggestedClientPrice, currency)} (editable en la orden).`
    );
  };

  const handleCopySupplierSummary = async (supplier: PartSupplierOption, idx: number) => {
    const lines = [
      `Refacción: ${supplier.listingTitle || analysis?.partTitle || device}`,
      `Proveedor: ${supplier.storeName} (${supplier.qualityGrade || 'Estándar'})`,
      `Costo estimado: ${formatCurrency(supplier.totalCost || supplier.partCost, currency)} (Pieza ${formatCurrency(supplier.partCost, currency)} + Envío ${formatCurrency(supplier.shippingCost, currency)})`,
      `Llegada estimada: ${supplier.deliveryTimeLabel}`,
      supplier.compatibilityNote ? `Compatibilidad: ${supplier.compatibilityNote}` : '',
      isSafeHttpUrl(supplier.searchUrl) ? `Enlace: ${supplier.searchUrl}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(lines);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 2000);
    } catch {
      // ignore clipboard denial
    }
  };

  const renderCompatBadge = (status?: string) => {
    if (status === 'compatible') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">
          <ShieldCheck className="w-3 h-3" />
          Compatible
        </span>
      );
    }
    if (status === 'riesgo') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-950/80 text-rose-300 border border-rose-500/40">
          <AlertTriangle className="w-3 h-3" />
          Riesgo / Revisar
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-950/80 text-amber-300 border border-amber-500/40">
        <AlertTriangle className="w-3 h-3" />
        Verificar versión
      </span>
    );
  };

  const renderSpeedBadge = (tier?: string, label?: string) => {
    if (tier === 'mismo_dia') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/50">
          <Zap className="w-3 h-3" />
          {label || 'Mismo día'}
        </span>
      );
    }
    if (tier === 'express_24_48h') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/50">
          <Truck className="w-3 h-3" />
          {label || '24 - 48 hrs'}
        </span>
      );
    }
    if (tier === 'rapido_3_5d') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-400/40">
          <Clock className="w-3 h-3" />
          {label || '3 - 5 días'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-zinc-800 text-zinc-300 border border-zinc-600">
        <Clock className="w-3 h-3" />
        {label || 'Importación'}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#091229] via-[#0b1635] to-[#071022] border border-cyan-500/30 rounded-3xl p-5 sm:p-6 shadow-[0_0_35px_rgba(0,242,254,0.08)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-3 rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-[0_0_20px_rgba(0,242,254,0.35)] shrink-0">
              <PackageSearch className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight flex items-center gap-2">
                <span>Buscador de Refacciones IA</span>
                <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
                  WEB + COMPATIBILIDAD
                </span>
              </h1>
              <p className="text-xs sm:text-sm text-zinc-300 mt-1 max-w-3xl">
                Encuentra en línea dónde comprar pantallas, baterías, flex o circuitos para los equipos que entran al taller:
                compara costo total, tiempo de llegada más rápido y compatibilidad exacta por submodelo.
              </p>
            </div>
          </div>

          {providersStatus && providersStatus.availableProviders.length > 1 && (
            <div className="shrink-0">
              <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">Motor de Búsqueda IA</label>
              <select
                value={selectedProvider}
                onChange={(e) => setSelectedProvider(e.target.value as 'auto' | AIProviderId)}
                className="text-xs rounded-xl bg-[#070d1d] border border-cyan-500/30 text-cyan-200 px-3 py-2 outline-none font-mono"
              >
                <option value="auto">Automático (Mejor disponible)</option>
                {providersStatus.availableProviders.map((prov) => (
                  <option key={prov} value={prov}>
                    {PROVIDER_LABELS[prov] || prov}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Form Column */}
        <div className="xl:col-span-5 space-y-5">
          <form
            onSubmit={handleSearch}
            className="bg-[#080f22] border border-cyan-500/25 rounded-3xl p-5 space-y-4 shadow-xl"
          >
            {/* Link Workshop Order */}
            <div className="bg-[#0b1530] border border-cyan-500/25 rounded-2xl p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5" />
                  Cargar Equipo desde el Taller (Opcional)
                </label>
                {selectedOrder && (
                  <button
                    type="button"
                    onClick={() => setSelectedOrderId('')}
                    className="text-[11px] text-zinc-400 hover:text-white underline cursor-pointer"
                  >
                    Desvincular
                  </button>
                )}
              </div>
              <select
                value={selectedOrderId}
                onChange={(e) => handleSelectOrder(e.target.value)}
                className="w-full text-xs rounded-xl bg-[#060b18] border border-cyan-500/30 text-white px-3 py-2.5 outline-none font-mono"
              >
                <option value="">-- Búsqueda manual o selecciona una orden activa --</option>
                {(activeOrders.length > 0 ? activeOrders : orders).map((ord) => (
                  <option key={ord.id} value={ord.id}>
                    {ord.orderNumber} • {ord.brand} {ord.model} ({STATUS_LABELS[ord.status]?.label || ord.status}) — {ord.clientName}
                  </option>
                ))}
              </select>
              {selectedOrder && (
                <p className="text-[11px] text-cyan-200/90 leading-snug">
                  Falla reportada: <span className="text-white font-semibold">{selectedOrder.reportedFault}</span>. Podrás agregar cualquier refacción encontrada directamente a esta orden.
                </p>
              )}
            </div>

            {/* Part Type Selector */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-zinc-200 uppercase tracking-wider">
                Tipo de Refacción
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-2 gap-1.5">
                {PART_TYPE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = partType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setPartType(opt.id)}
                      className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border transition text-left cursor-pointer ${
                        active
                          ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400 shadow-[0_0_12px_rgba(0,242,254,0.2)]'
                          : 'bg-[#060b18] text-zinc-400 hover:text-white border-cyan-500/15 hover:border-cyan-500/35'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-cyan-300' : 'text-zinc-500'}`} />
                      <span className="truncate">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Device & Specific Part Inputs */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Marca y Modelo del Equipo *
                </label>
                <input
                  type="text"
                  value={device}
                  onChange={(e) => setDevice(e.target.value)}
                  placeholder="Ej: Samsung A54 5G SM-A546E, iPhone 14 Pro, Moto G84, PS5 Slim"
                  className="w-full text-xs sm:text-sm rounded-xl bg-[#060b18] border border-cyan-500/30 px-3.5 py-2.5 text-white placeholder:text-zinc-500 focus:border-cyan-400 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1">
                  Detalle, Falla o Código de Pieza (Opcional)
                </label>
                <input
                  type="text"
                  value={partQuery}
                  onChange={(e) => setPartQuery(e.target.value)}
                  placeholder="Ej: con marco original, código EB-BA546ABY, versión 5G, centro de carga"
                  className="w-full text-xs sm:text-sm rounded-xl bg-[#060b18] border border-cyan-500/30 px-3.5 py-2.5 text-white placeholder:text-zinc-500 focus:border-cyan-400 outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Calidad Preferida
                  </label>
                  <select
                    value={qualityPreference}
                    onChange={(e) => setQualityPreference(e.target.value)}
                    className="w-full text-xs rounded-xl bg-[#060b18] border border-cyan-500/30 px-3 py-2.5 text-white outline-none"
                  >
                    <option value="Cualquiera (priorizar rapidez y buena calidad)">Cualquiera (mejor balance)</option>
                    <option value="Original / Service Pack / OEM">Original / Service Pack</option>
                    <option value="OLED / AMOLED Calidad Alta">OLED / AMOLED</option>
                    <option value="Incell / Genérica económica">Incell / Económica</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Prioridad de Entrega
                  </label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as 'urgente' | 'normal' | 'economica')}
                    className="w-full text-xs rounded-xl bg-[#060b18] border border-cyan-500/30 px-3 py-2.5 text-white outline-none"
                  >
                    <option value="urgente">Lo más rápido posible (Express / Full)</option>
                    <option value="normal">Balance rapidez y costo</option>
                    <option value="economica">Menor precio aunque tarde más</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-cyan-400" />
                  Ciudad / Región de Envío
                </label>
                <input
                  type="text"
                  value={region}
                  onChange={(e) => setRegion(e.target.value)}
                  placeholder="Ej: Monterrey, Nuevo León, México"
                  className="w-full text-xs rounded-xl bg-[#060b18] border border-cyan-500/30 px-3.5 py-2.5 text-white placeholder:text-zinc-500 outline-none"
                />
              </div>
            </div>

            {/* Quick Presets */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-mono text-zinc-400">Ejemplos rápidos:</span>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setSelectedOrderId('');
                      setDevice(preset.device);
                      setPartType(preset.partType);
                      setPartQuery(preset.partQuery);
                    }}
                    className="text-[11px] px-2.5 py-1 rounded-lg bg-[#0b1530] hover:bg-[#13234c] text-cyan-300 border border-cyan-500/20 transition cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 disabled:opacity-60 text-white font-black text-sm shadow-[0_0_24px_rgba(0,242,254,0.3)] flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Buscando... ({elapsedSec}s)</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Buscar Refacción en Línea con IA</span>
                  </>
                )}
              </button>

              {loading && (
                <button
                  type="button"
                  onClick={handleCancelSearch}
                  className="py-3 px-3.5 rounded-xl bg-rose-950/80 hover:bg-rose-900 text-rose-200 border border-rose-500/40 text-xs font-bold transition cursor-pointer shrink-0"
                >
                  Cancelar
                </button>
              )}
            </div>
          </form>

          {/* Search History */}
          {history.length > 0 && (
            <div className="bg-[#080f22] border border-cyan-500/20 rounded-3xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-cyan-400" />
                  Búsquedas Recientes
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setHistory([]);
                    try {
                      localStorage.removeItem(PARTS_HISTORY_KEY);
                    } catch {
                      // ignore
                    }
                  }}
                  className="text-[11px] text-zinc-400 hover:text-rose-400 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Limpiar
                </button>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {history.map((item) => {
                  if (!item || typeof item !== 'object') return null;
                  const itemTitle = item.analysis?.partTitle || item.device || item.partQuery || 'Refacción buscada';
                  const itemSupplier = item.analysis?.fastestRecommendation?.supplierName || 'Ver opciones';
                  return (
                    <button
                      key={item.id || `${itemTitle}_${item.createdAt}`}
                      type="button"
                      onClick={() => {
                        if (!item.analysis || typeof item.analysis !== 'object') return;
                        setDevice(item.device || '');
                        setPartType(item.partType || 'pantalla');
                        setPartQuery(item.partQuery || '');
                        setAnalysis(item.analysis);
                        setSources(Array.isArray(item.sources) ? item.sources : []);
                        setProviderUsed(item.providerUsed || null);
                        setError(null);
                      }}
                      className="w-full text-left p-2.5 rounded-xl bg-[#0b1530]/70 hover:bg-[#101f45] border border-cyan-500/15 transition cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">
                          {itemTitle}
                        </span>
                        <span className="text-[10px] font-mono text-cyan-400 shrink-0">
                          {item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ''}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                        {item.device || item.partQuery} • {itemSupplier}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Results Column */}
        <div className="xl:col-span-7 space-y-5">
          {!analysis && !loading && (
            <div className="bg-[#080f22] border border-cyan-500/20 rounded-3xl p-8 sm:p-10 text-center space-y-4">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/10 border border-cyan-400/30 flex items-center justify-center text-cyan-300">
                <PackageSearch className="w-7 h-7" />
              </div>
              <h2 className="text-lg font-bold text-white">
                Listo para rastrear refacciones en línea
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 max-w-lg mx-auto leading-relaxed">
                Selecciona una orden del taller o escribe el modelo y la pieza que buscas. La IA comparará tiendas reales,
                costo con envío, qué opción llega más rápido y qué variantes o conectores debes revisar para asegurar compatibilidad.
              </p>
            </div>
          )}

          {loading && (
            <div className="bg-[#080f22] border border-cyan-500/30 rounded-3xl p-10 text-center space-y-4">
              <Loader2 className="w-10 h-10 text-cyan-400 animate-spin mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">
                  Consultando precios, tiempos de entrega y compatibilidad en línea... ({elapsedSec}s)
                </p>
                <p className="text-xs text-zinc-400">
                  Evaluando opciones con envío Full/Express, distribuidores especializados y submodelos de {device || partQuery}.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelSearch}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900 text-rose-200 border border-rose-500/40 text-xs font-bold transition cursor-pointer"
              >
                Cancelar búsqueda
              </button>
            </div>
          )}

          {analysis && !loading && (
            <div className="space-y-5">
              {addedToOrderMsg && (
                <div className="p-3.5 rounded-2xl bg-emerald-950/70 border border-emerald-500/50 text-xs text-emerald-200 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{addedToOrderMsg}</span>
                </div>
              )}

              {/* Header Overview */}
              <div className="bg-[#080f22] border border-cyan-500/25 rounded-3xl p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-black text-white">
                      {analysis?.partTitle || device || partQuery || 'Resultado de Refacción'}
                    </h2>
                    {analysis.deviceNormalized && (
                      <p className="text-xs text-cyan-300 font-mono mt-0.5">{analysis.deviceNormalized}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400">
                    {analysis.searchGrounded ? (
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-bold">
                        Web en Vivo Verificada
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-950/70 border border-amber-500/40 text-amber-300 font-bold">
                        Referencia Estimada
                      </span>
                    )}
                    {analysis.regionUsed && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#0b1530] border border-cyan-500/20 text-zinc-300">
                        {analysis.regionUsed}
                      </span>
                    )}
                    {providerUsed && (
                      <span className="px-2.5 py-1 rounded-lg bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 uppercase">
                        {providerUsed}
                      </span>
                    )}
                  </div>
                </div>
                {analysis.marketOverview && (
                  <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">{analysis.marketOverview}</p>
                )}
              </div>

              {/* Fastest Delivery Hero Recommendation */}
              {analysis.fastestRecommendation && (
                <div className="bg-gradient-to-br from-emerald-950/70 via-[#092028] to-[#081529] border border-emerald-400/50 rounded-3xl p-5 shadow-[0_0_30px_rgba(16,185,129,0.12)] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300">
                        <Zap className="w-4 h-4" />
                      </div>
                      <div>
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-300">
                          Sugerencia Para Que Llegue Más Rápido
                        </span>
                        <h3 className="text-base font-black text-white">
                          {analysis.fastestRecommendation.supplierName}
                        </h3>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="block text-[10px] font-mono text-emerald-300 uppercase">Costo Total Est.</span>
                      <span className="text-lg font-black font-mono text-white">
                        {formatCurrency(analysis.fastestRecommendation.estimatedTotalCost || 0, currency)}
                      </span>
                    </div>
                  </div>

                  {analysis.fastestRecommendation.listingTitle && (
                    <p className="text-xs font-semibold text-emerald-100 bg-black/25 border border-emerald-500/25 rounded-xl px-3 py-2">
                      Qué pedir: {analysis.fastestRecommendation.listingTitle}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-500/20 text-emerald-200 border border-emerald-400/40 font-bold">
                      <Truck className="w-3.5 h-3.5" />
                      Llegada real: {analysis.fastestRecommendation.deliveryEstimate}
                    </span>
                  </div>

                  {analysis.fastestRecommendation.reason && (
                    <p className="text-xs text-zinc-200 leading-relaxed">{analysis.fastestRecommendation.reason}</p>
                  )}
                  {analysis.fastestRecommendation.actionTip && (
                    <p className="text-xs text-cyan-200 bg-cyan-950/40 border border-cyan-500/25 rounded-xl px-3 py-2">
                      <strong>Tip rápido de taller:</strong> {analysis.fastestRecommendation.actionTip}
                    </p>
                  )}
                </div>
              )}

              {/* Compatibility Summary */}
              {analysis.compatibilitySummary && (
                <div className="bg-[#080f22] border border-cyan-500/25 rounded-3xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <ShieldCheck className="w-4 h-4 text-cyan-400" />
                      Verificación de Compatibilidad con el Equipo
                    </h3>
                    {renderCompatBadge(analysis.compatibilitySummary.status)}
                  </div>

                  {analysis.compatibilitySummary.confidenceLabel && (
                    <p className="text-xs font-semibold text-cyan-200">
                      {analysis.compatibilitySummary.confidenceLabel}
                    </p>
                  )}

                  {Array.isArray(analysis.compatibilitySummary.subModelsToCheck) &&
                    analysis.compatibilitySummary.subModelsToCheck.length > 0 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-mono uppercase text-zinc-400">
                          Submodelos / Versiones a confirmar antes de pedir:
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {analysis.compatibilitySummary.subModelsToCheck.map((sub, i) => (
                            <span
                              key={i}
                              className="text-xs px-2.5 py-1 rounded-lg bg-[#0d1733] border border-cyan-500/25 text-zinc-200 font-mono"
                            >
                              {sub}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                  {Array.isArray(analysis.compatibilitySummary.technicalNotes) &&
                    analysis.compatibilitySummary.technicalNotes.length > 0 && (
                      <ul className="space-y-1 text-xs text-zinc-300 list-disc list-inside">
                        {analysis.compatibilitySummary.technicalNotes.map((note, i) => (
                          <li key={i}>{note}</li>
                        ))}
                      </ul>
                    )}
                </div>
              )}

              {/* Supplier Options Comparison */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <Store className="w-4 h-4 text-cyan-400" />
                    Opciones en Línea ({sortedSuppliers.length})
                  </h3>

                  <div className="flex items-center gap-1 bg-[#080f22] p-1 rounded-xl border border-cyan-500/25">
                    {[
                      { id: 'rapidez', label: 'Más Rápido' },
                      { id: 'costo', label: 'Menor Costo' },
                      { id: 'balance', label: 'Mejor Balance' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setSortMode(opt.id as 'rapidez' | 'costo' | 'balance')}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          sortMode === opt.id
                            ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/40'
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  {sortedSuppliers.map((sup, idx) => {
                    const safeUrl = isSafeHttpUrl(sup.searchUrl);
                    return (
                      <div
                        key={`${sup.storeName}_${idx}`}
                        className="bg-[#080f22] border border-cyan-500/25 hover:border-cyan-400/50 rounded-2xl p-4 space-y-3 transition"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-black text-white">{sup.storeName}</span>
                              {sup.storeType && (
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#0d1733] text-zinc-300 border border-cyan-500/20">
                                  {sup.storeType}
                                </span>
                              )}
                              {sup.qualityGrade && (
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-950/70 text-indigo-200 border border-indigo-400/30">
                                  {sup.qualityGrade}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-semibold text-cyan-200">{sup.listingTitle}</p>
                          </div>

                          <div className="sm:text-right shrink-0">
                            <div className="text-base font-black font-mono text-white flex items-center sm:justify-end gap-1">
                              <DollarSign className="w-4 h-4 text-emerald-400" />
                              <span>{formatCurrency(sup.totalCost || sup.partCost || 0, currency)}</span>
                            </div>
                            <p className="text-[10px] font-mono text-zinc-400">
                              Pieza {formatCurrency(sup.partCost || 0, currency)} + Envío{' '}
                              {sup.shippingCost > 0 ? formatCurrency(sup.shippingCost, currency) : 'Gratis / Incluido'}
                            </p>
                            <p className={`text-[10px] font-mono mt-0.5 ${sup.priceVerified ? 'text-emerald-300' : 'text-amber-300'}`}>
                              {sup.priceVerified ? 'Precio observado en web' : 'Costo aproximado'}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {renderSpeedBadge(sup.speedTier, sup.deliveryTimeLabel)}
                          {renderCompatBadge(sup.compatibilityStatus)}
                          {sup.isExactProductUrl && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-cyan-950/80 text-cyan-200 border border-cyan-400/40">
                              <ExternalLink className="w-3 h-3" />
                              Link directo al artículo
                            </span>
                          )}
                        </div>

                        {sup.compatibilityNote && (
                          <p className="text-xs text-zinc-300 leading-relaxed">{sup.compatibilityNote}</p>
                        )}

                        {Array.isArray(sup.highlights) && sup.highlights.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {sup.highlights.map((hl, i) => (
                              <span
                                key={i}
                                className="text-[10px] px-2 py-0.5 rounded bg-black/30 border border-white/10 text-zinc-300"
                              >
                                • {hl}
                              </span>
                            ))}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-cyan-500/15">
                          <div className="flex flex-wrap items-center gap-2">
                            {safeUrl && (
                              <a
                                href={sup.searchUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                                  sup.isExactProductUrl
                                    ? 'bg-cyan-600 hover:bg-cyan-500 text-white border border-cyan-400/50'
                                    : 'bg-[#0d1733] hover:bg-[#152550] text-cyan-300 border border-cyan-500/30'
                                }`}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                <span>
                                  {sup.isExactProductUrl
                                    ? `Abrir artículo exacto (${sup.storeName})`
                                    : `Buscar modelo en ${sup.storeName}`}
                                </span>
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => handleCopySupplierSummary(sup, idx)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-700 text-xs font-semibold transition cursor-pointer"
                            >
                              {copiedIdx === idx ? (
                                <>
                                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  <span className="text-emerald-300">Copiado</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3.5 h-3.5" />
                                  <span>Copiar datos</span>
                                </>
                              )}
                            </button>
                          </div>

                          {selectedOrder && (
                            <button
                              type="button"
                              onClick={() => handleAddSupplierToOrder(sup)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Agregar a Orden {selectedOrder.orderNumber}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Local Physical Alternative & Warnings */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {analysis.localAlternativesTip && (
                  <div className="bg-[#080f22] border border-cyan-500/20 rounded-2xl p-4 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      Opción Física Para Hoy Mismo
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed">{analysis.localAlternativesTip}</p>
                  </div>
                )}

                {Array.isArray(analysis.buyingWarnings) && analysis.buyingWarnings.length > 0 && (
                  <div className="bg-amber-950/25 border border-amber-500/35 rounded-2xl p-4 space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Antes de Comprar
                    </h4>
                    <ul className="space-y-1 text-xs text-amber-100/90 list-disc list-inside">
                      {analysis.buyingWarnings.map((w, i) => (
                        <li key={i}>{w}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Grounded Web Sources */}
              {sources.length > 0 && (
                <div className="bg-[#080f22] border border-cyan-500/20 rounded-2xl p-4 space-y-2">
                  <h4 className="text-[11px] font-mono font-bold uppercase tracking-wider text-zinc-400">
                    Publicaciones y Fuentes Web Encontradas
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {sources
                      .filter((s) => s && typeof s === 'object' && isSafeHttpUrl(s.url))
                      .map((src, i) => (
                        <a
                          key={i}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition max-w-xs truncate ${
                            src.isDirectProduct
                              ? 'bg-emerald-950/60 hover:bg-emerald-900/70 border-emerald-500/40 text-emerald-200 font-semibold'
                              : 'bg-[#0b1530] hover:bg-[#13224a] border-cyan-500/20 text-cyan-300'
                          }`}
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{src.title || src.url}</span>
                        </a>
                      ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
