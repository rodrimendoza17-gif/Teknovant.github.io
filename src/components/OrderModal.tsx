import React, { useState, useMemo, useRef } from 'react';
import {
  X,
  Smartphone,
  User,
  Wrench,
  DollarSign,
  PenTool,
  Calendar,
  AlertCircle,
  Plus,
  Trash2,
  CheckCircle,
  Printer,
  Shield,
  Key,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Cpu,
  Search,
  Users,
  History,
  RotateCcw,
  Barcode,
  Zap
} from 'lucide-react';
import { RepairOrder, DeviceType, Priority, WorkshopSettings, ClientProfile } from '../types/workshop';
import { SignaturePad } from './SignaturePad';
import { formatCurrency } from '../utils/whatsapp';
import { BarcodeSvg } from './BarcodeLabelModal';
import { generateBarcodeCode, normalizeBarcode, playScanBeep } from '../utils/barcodeScanner';

interface OrderModalProps {
  orderToEdit?: RepairOrder | null;
  initialClient?: ClientProfile | null;
  initialBarcode?: string | null;
  clients?: ClientProfile[];
  orders?: RepairOrder[];
  settings: WorkshopSettings;
  whatsappConnected?: boolean;
  onSave: (
    order: RepairOrder,
    shouldPrintOrOpts?: boolean | { shouldPrint?: boolean; sendWhatsAppPdf?: boolean }
  ) => void;
  onClose: () => void;
  existingCount: number;
}

const COMMON_ACCESSORIES = [
  'Cargador Original',
  'Cable USB-C / Lightning',
  'Funda / Case',
  'Chip SIM',
  'Memoria MicroSD',
  'Maletín / Bolso',
  'Control / Mando',
  'Cable de Poder'
];

const POPULAR_BRANDS = [
  'Apple', 'Samsung', 'Xiaomi', 'Motorola', 'Lenovo', 'HP', 'Dell', 'Asus', 'Sony PlayStation', 'Nintendo'
];

export const OrderModal: React.FC<OrderModalProps> = ({
  orderToEdit,
  initialClient,
  initialBarcode,
  clients = [],
  orders = [],
  settings,
  whatsappConnected = false,
  onSave,
  onClose,
  existingCount
}) => {
  const isEditing = !!orderToEdit;
  const currency = settings.currency || '$';
  const [sendWhatsAppPdfOnSave, setSendWhatsAppPdfOnSave] = useState<boolean>(
    !isEditing && whatsappConnected
  );
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const previewOrderNumber =
    orderToEdit?.orderNumber || `REC-${new Date().getFullYear()}-${String(existingCount + 1).padStart(3, '0')}`;

  // Wizard tab step state: 1 (Cliente), 2 (Equipo), 3 (Diagnostico), 4 (Costos & Firma)
  const [activeStep, setActiveStep] = useState<number>(1);

  // Registered client reuse state
  const [selectedClient, setSelectedClient] = useState<ClientProfile | null>(
    !isEditing && initialClient ? initialClient : null
  );
  const [clientSearch, setClientSearch] = useState('');

  // Form states
  const [clientName, setClientName] = useState(
    orderToEdit?.clientName || initialClient?.name || ''
  );
  const [clientPhone, setClientPhone] = useState(
    orderToEdit?.clientPhone || initialClient?.phone || ''
  );
  const [clientEmail, setClientEmail] = useState(
    orderToEdit?.clientEmail || initialClient?.email || ''
  );
  const [clientDocId, setClientDocId] = useState(
    orderToEdit?.clientDocId || initialClient?.docId || ''
  );
  const [clientAddress, setClientAddress] = useState(
    orderToEdit?.clientAddress || initialClient?.address || ''
  );

  const [deviceType, setDeviceType] = useState<DeviceType>(orderToEdit?.deviceType || 'celular');
  const [brand, setBrand] = useState(orderToEdit?.brand || '');
  const [model, setModel] = useState(orderToEdit?.model || '');
  const [serialOrImei, setSerialOrImei] = useState(orderToEdit?.serialOrImei || '');
  const [barcode, setBarcode] = useState(orderToEdit?.barcode || initialBarcode || '');
  const [color, setColor] = useState(orderToEdit?.color || '');
  const [passcode, setPasscode] = useState(orderToEdit?.passcode || '');
  const [accessories, setAccessories] = useState<string[]>(orderToEdit?.accessories || []);
  const [newAccessory, setNewAccessory] = useState('');
  const [physicalCondition, setPhysicalCondition] = useState(orderToEdit?.physicalCondition || '');
  const [reportedFault, setReportedFault] = useState(orderToEdit?.reportedFault || '');
  const [technicalDiagnostic, setTechnicalDiagnostic] = useState(orderToEdit?.technicalDiagnostic || '');

  const [priority, setPriority] = useState<Priority>(orderToEdit?.priority || 'normal');
  const [technicianAssigned, setTechnicianAssigned] = useState(
    orderToEdit?.technicianAssigned || settings.technicians[0] || 'Ingeniero de Laboratorio'
  );
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState(
    orderToEdit?.estimatedDeliveryDate
      ? orderToEdit.estimatedDeliveryDate.substring(0, 10)
      : new Date(Date.now() + 2 * 86400 * 1000).toISOString().substring(0, 10)
  );

  const [laborCost, setLaborCost] = useState<number>(orderToEdit?.laborCost || 35);
  const [depositPaid, setDepositPaid] = useState<number>(orderToEdit?.depositPaid || 0);
  const [paymentMethod, setPaymentMethod] = useState<NonNullable<RepairOrder['paymentMethod']>>(
    orderToEdit?.paymentMethod || 'efectivo'
  );
  const [discount, setDiscount] = useState<number>(orderToEdit?.discount || 0);
  const [warrantyDays, setWarrantyDays] = useState<number>(orderToEdit?.warrantyDays || settings.defaultWarrantyDays || 90);

  const [signatureEntryUrl, setSignatureEntryUrl] = useState<string | undefined>(orderToEdit?.signatureEntryUrl);
  const [showSignaturePad, setShowSignaturePad] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const normalizePhoneDigits = (p?: string) => {
    const d = (p || '').replace(/[^0-9]/g, '');
    return d.length > 10 ? d.slice(-10) : d;
  };

  const countClientOrders = (c: ClientProfile) => {
    const cDigits = normalizePhoneDigits(c.phone);
    return orders.filter((o) => {
      const oDigits = normalizePhoneDigits(o.clientPhone);
      if (cDigits && oDigits && cDigits === oDigits) return true;
      return o.clientName.trim().toLowerCase() === c.name.trim().toLowerCase();
    }).length;
  };

  const handleSelectSavedClient = (c: ClientProfile) => {
    setSelectedClient(c);
    setClientName(c.name || '');
    setClientPhone(c.phone || '');
    setClientEmail(c.email || '');
    setClientDocId(c.docId || '');
    setClientAddress(c.address || '');
    setClientSearch('');
  };

  const handleClearSelectedClient = () => {
    setSelectedClient(null);
    setClientName('');
    setClientPhone('');
    setClientEmail('');
    setClientDocId('');
    setClientAddress('');
  };

  const searchFilteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients.slice(0, 6);
    const qDigits = q.replace(/[^0-9]/g, '');
    return clients
      .filter((c) => {
        const matchText =
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          (c.docId || '').toLowerCase().includes(q) ||
          (c.email || '').toLowerCase().includes(q);
        const matchDigits = qDigits.length >= 3 && c.phone.replace(/[^0-9]/g, '').includes(qDigits);
        return matchText || matchDigits;
      })
      .slice(0, 8);
  }, [clients, clientSearch]);

  const inlineSuggestedClients = useMemo(() => {
    if (isEditing || selectedClient) return [];
    const nameQ = clientName.trim().toLowerCase();
    const phoneDigits = clientPhone.replace(/[^0-9]/g, '');
    if (nameQ.length < 3 && phoneDigits.length < 4) return [];

    return clients
      .filter((c) => {
        const matchName = nameQ.length >= 3 && c.name.toLowerCase().includes(nameQ);
        const matchPhone =
          phoneDigits.length >= 4 && c.phone.replace(/[^0-9]/g, '').includes(phoneDigits);
        return matchName || matchPhone;
      })
      .slice(0, 4);
  }, [isEditing, selectedClient, clientName, clientPhone, clients]);

  const selectedClientPastDevices = useMemo(() => {
    const refPhone = normalizePhoneDigits(selectedClient?.phone || clientPhone);
    const refName = (selectedClient?.name || clientName).trim().toLowerCase();
    if (!refPhone && !refName) return [];

    const seen = new Set<string>();
    const devices: RepairOrder[] = [];
    for (const o of orders) {
      const oDigits = normalizePhoneDigits(o.clientPhone);
      const matches =
        (refPhone && oDigits && refPhone === oDigits) ||
        (refName && o.clientName.trim().toLowerCase() === refName);
      if (!matches) continue;
      const key = `${o.deviceType}|${o.brand}|${o.model}|${o.serialOrImei}`.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        devices.push(o);
      }
    }
    return devices.slice(0, 4);
  }, [selectedClient, clientPhone, clientName, orders]);

  const toggleAccessory = (acc: string) => {
    if (accessories.includes(acc)) {
      setAccessories(accessories.filter(a => a !== acc));
    } else {
      setAccessories([...accessories, acc]);
    }
  };

  const handleAddCustomAccessory = (e: React.FormEvent) => {
    e.preventDefault();
    if (newAccessory.trim() && !accessories.includes(newAccessory.trim())) {
      setAccessories([...accessories, newAccessory.trim()]);
      setNewAccessory('');
    }
  };

  const handleSubmit = (e: React.FormEvent, shouldPrint: boolean = false) => {
    e.preventDefault();
    if (!clientName.trim() || !clientPhone.trim() || !brand.trim() || !model.trim() || !reportedFault.trim()) {
      setFormError('Por favor completa los campos obligatorios: Nombre de Cliente, Teléfono, Marca, Modelo y Falla reportada.');
      return;
    }
    setFormError(null);

    const orderNumber = orderToEdit?.orderNumber || `REC-${new Date().getFullYear()}-${String(existingCount + 1).padStart(3, '0')}`;

    const orderData: RepairOrder = {
      id: orderToEdit?.id || `ord-${Date.now()}`,
      orderNumber,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim(),
      clientEmail: clientEmail.trim() || undefined,
      clientDocId: clientDocId.trim() || undefined,
      clientAddress: clientAddress.trim() || undefined,
      deviceType,
      brand: brand.trim(),
      model: model.trim(),
      serialOrImei: serialOrImei.trim(),
      barcode: normalizeBarcode(barcode) || orderNumber,
      color: color.trim() || undefined,
      passcode: passcode.trim() || undefined,
      accessories,
      physicalCondition: physicalCondition.trim(),
      reportedFault: reportedFault.trim(),
      technicalDiagnostic: technicalDiagnostic.trim() || undefined,
      status: orderToEdit?.status || 'recibido',
      priority,
      technicianAssigned,
      createdAt: orderToEdit?.createdAt || new Date().toISOString(),
      estimatedDeliveryDate: estimatedDeliveryDate ? new Date(estimatedDeliveryDate).toISOString() : undefined,
      deliveredAt: orderToEdit?.deliveredAt,
      signatureEntryUrl,
      signatureDeliveryUrl: orderToEdit?.signatureDeliveryUrl,
      parts: orderToEdit?.parts || [],
      laborCost: Number(laborCost) || 0,
      discount: Number(discount) || 0,
      taxPercent: orderToEdit?.taxPercent || settings.taxRate || 0,
      depositPaid: Number(depositPaid) || 0,
      initialQuotedTotal:
        orderToEdit?.initialQuotedTotal ??
        Math.max(
          0,
          (orderToEdit?.parts || []).reduce((s, p) => s + p.price * p.quantity, 0) +
            (Number(laborCost) || 0) -
            (Number(discount) || 0)
        ),
      paymentMethod,
      warrantyDays: Number(warrantyDays) || 90,
      trackingNotes: orderToEdit?.trackingNotes || [
        {
          id: `tn-${Date.now()}`,
          timestamp: new Date().toISOString(),
          author: technicianAssigned,
          incidentType: 'ninguno',
          title: 'Recepción en Laboratorio Teknovant',
          note: `Equipo ingresado para diagnóstico técnico: ${reportedFault.trim()}. Abono recibido: ${formatCurrency(Number(depositPaid) || 0, currency)}.`,
          isCustomerVisible: true
        }
      ],
      quoteId: orderToEdit?.quoteId,
      invoiceNumber: orderToEdit?.invoiceNumber
    };

    onSave(orderData, {
      shouldPrint,
      sendWhatsAppPdf: whatsappConnected && sendWhatsAppPdfOnSave,
    });
  };

  const steps = [
    { num: 1, label: 'Cliente', icon: User },
    { num: 2, label: 'Dispositivo & IMEI', icon: Smartphone },
    { num: 3, label: 'Falla & Diagnóstico', icon: Wrench },
    { num: 4, label: 'Firma & Costos', icon: DollarSign },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-[#091024] border border-cyan-500/30 rounded-3xl shadow-[0_0_50px_rgba(0,0,0,0.8)] flex flex-col max-h-[94vh] my-auto">
        
        {/* Futuristic Modal Header */}
        <div className="flex items-center justify-between border-b border-cyan-500/20 px-6 py-4 bg-[#070b16] rounded-t-3xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-cyan-500 to-blue-600 text-white rounded-xl shadow-[0_0_15px_rgba(0,242,254,0.3)]">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-bold tracking-widest text-cyan-400 uppercase bg-cyan-950 px-2 py-0.5 rounded border border-cyan-500/30">
                  REMISIÓN DE ENTRADA
                </span>
                <span className="text-zinc-500 text-xs font-mono">• TEKNOVANT LABS</span>
              </div>
              <h2 className="font-mono font-bold text-white text-base sm:text-lg">
                {isEditing ? `Editar Orden: ${orderToEdit.orderNumber}` : 'Registrar Nuevo Equipo en Laboratorio'}
              </h2>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-white rounded-xl hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Step Indicator Progress Bar */}
        <div className="grid grid-cols-4 border-b border-cyan-500/20 bg-[#060a14] px-4 py-2 font-mono text-xs">
          {steps.map((s) => {
            const Icon = s.icon;
            const isCurrent = activeStep === s.num;
            const isCompleted = activeStep > s.num;

            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setActiveStep(s.num)}
                className={`py-2 px-1 flex items-center justify-center gap-2 rounded-xl transition ${
                  isCurrent
                    ? 'bg-gradient-to-r from-cyan-500/20 to-blue-500/20 text-cyan-300 font-bold border border-cyan-500/40 shadow-[0_0_10px_rgba(0,242,254,0.2)]'
                    : isCompleted
                    ? 'text-emerald-400'
                    : 'text-zinc-500 hover:text-zinc-300'
                }`}
              >
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                  isCurrent ? 'bg-cyan-400 text-black' : isCompleted ? 'bg-emerald-500 text-black' : 'bg-zinc-800 text-zinc-400'
                }`}>
                  {isCompleted ? '✓' : s.num}
                </span>
                <span className="hidden sm:inline">{s.label}</span>
              </button>
            );
          })}
        </div>

        {/* Form Body */}
        <form onSubmit={(e) => handleSubmit(e, false)} className="p-6 overflow-y-auto space-y-5 text-xs font-mono">
          
          {/* STEP 1: INFORMACIÓN DEL CLIENTE */}
          {activeStep === 1 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-cyan-400 font-bold tracking-wider">
                  <User className="w-4 h-4" />
                  <span>PASO 1: DATOS DE CONTACTO DEL CLIENTE</span>
                </div>
                {!isEditing && (
                  <span className="text-[10px] text-emerald-300 bg-emerald-950/60 border border-emerald-500/30 px-2.5 py-0.5 rounded-full">
                    Los datos se guardan automáticamente para futuras visitas
                  </span>
                )}
              </div>

              {/* Saved Client Selector / Quick Reuse */}
              {!isEditing && clients.length > 0 && (
                <div className="rounded-2xl border border-cyan-500/25 bg-[#070b16] p-3.5 space-y-2.5">
                  {selectedClient ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 shrink-0">
                          <CheckCircle className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-xs font-bold text-white flex items-center gap-2 flex-wrap">
                            <span>Cliente Frecuente Cargado: {selectedClient.name}</span>
                            <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                              {countClientOrders(selectedClient)} orden(es) previa(s)
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400">
                            Sus datos se capturaron automáticamente. Presiona &quot;Siguiente&quot; para ingresar el nuevo equipo.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleClearSelectedClient}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#0b142c] hover:bg-zinc-800 border border-cyan-500/25 text-zinc-300 text-[11px] shrink-0 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Cambiar / Nuevo Cliente</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-cyan-300 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5" />
                          ¿Ya nos visitó antes? Selecciona un cliente guardado ({clients.length}):
                        </span>
                      </div>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-cyan-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          placeholder="Buscar cliente por nombre, teléfono, DNI/NIT o correo..."
                          value={clientSearch}
                          onChange={(e) => setClientSearch(e.target.value)}
                          className="w-full pl-9 pr-8 py-2 rounded-xl border border-cyan-500/20 bg-[#091024] text-white text-xs outline-none focus:ring-1 focus:ring-cyan-400"
                        />
                        {clientSearch && (
                          <button
                            type="button"
                            onClick={() => setClientSearch('')}
                            className="absolute right-2.5 top-2 text-zinc-400 hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {searchFilteredClients.length === 0 ? (
                          <span className="text-[11px] text-zinc-500 italic">
                            Sin coincidencias — llena los campos abajo y este cliente quedará guardado automáticamente.
                          </span>
                        ) : (
                          searchFilteredClients.map((c) => {
                            const prevCount = countClientOrders(c);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => handleSelectSavedClient(c)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#0b142c] hover:bg-cyan-950/80 border border-cyan-500/25 hover:border-cyan-400/60 text-left transition cursor-pointer"
                              >
                                <span className="font-bold text-white text-[11px]">{c.name}</span>
                                <span className="text-cyan-300 text-[10px]">• {c.phone}</span>
                                {prevCount > 0 && (
                                  <span className="text-[9px] px-1.5 py-0.2 rounded bg-cyan-500/20 text-cyan-200">
                                    {prevCount} eq.
                                  </span>
                                )}
                              </button>
                            );
                          })
                        )}
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* Inline live match suggestions while typing */}
              {inlineSuggestedClients.length > 0 && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/35 p-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-emerald-300 font-bold">
                    Coincidencia en clientes guardados (clic para autocompletar):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {inlineSuggestedClients.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectSavedClient(c)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600/30 hover:bg-emerald-500/40 border border-emerald-400/50 text-white text-[11px] font-bold cursor-pointer"
                      >
                        ✓ {c.name} ({c.phone})
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-zinc-300 mb-1 font-bold">
                    Nombre Completo del Cliente: <span className="text-cyan-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Laura Sofía Mendoza"
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 font-bold">
                    Teléfono / WhatsApp (Avisos): <span className="text-cyan-400">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="Ej: +57 312 456 7890"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-cyan-400 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1">
                    Cédula / DNI / NIT:
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: CC 1020304050"
                    value={clientDocId}
                    onChange={(e) => setClientDocId(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1">
                    Correo Electrónico (Opcional):
                  </label>
                  <input
                    type="email"
                    placeholder="cliente@ejemplo.com"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-zinc-300 mb-1">
                    Dirección de Entrega o Ciudad:
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: Cra 15 # 85-30 Oficina 402"
                    value={clientAddress}
                    onChange={(e) => setClientAddress(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: DISPOSITIVO, HARDWARE & IMEI */}
          {activeStep === 2 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-cyan-400 font-bold tracking-wider">
                <Smartphone className="w-4 h-4" />
                <span>PASO 2: ESPECIFICACIONES DE HARDWARE & SEGURIDAD</span>
              </div>

              {!isEditing && selectedClientPastDevices.length > 0 && (
                <div className="p-3 rounded-xl bg-[#070b16] border border-cyan-500/20 space-y-1.5">
                  <div className="text-[11px] text-cyan-300 font-bold flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5" />
                    Equipos anteriores de {clientName} (opcional: clic para reutilizar, o captura un equipo nuevo abajo):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedClientPastDevices.map((prevOrd) => (
                      <button
                        key={prevOrd.id}
                        type="button"
                        onClick={() => {
                          setDeviceType(prevOrd.deviceType);
                          setBrand(prevOrd.brand);
                          setModel(prevOrd.model);
                          setSerialOrImei(prevOrd.serialOrImei || '');
                          setColor(prevOrd.color || '');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#0b142c] hover:bg-cyan-950 text-zinc-200 border border-cyan-500/25 text-[11px] cursor-pointer"
                      >
                        {prevOrd.brand} {prevOrd.model}
                        {prevOrd.serialOrImei ? ` • ${prevOrd.serialOrImei}` : ''}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick Brand Pills */}
              <div>
                <label className="block text-zinc-400 mb-1 text-[11px]">Sugerencias de Marcas Frecuentes:</label>
                <div className="flex flex-wrap gap-1.5">
                  {POPULAR_BRANDS.map(b => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBrand(b)}
                      className="px-2.5 py-1 rounded-lg bg-[#070b16] hover:bg-cyan-950 text-zinc-300 hover:text-cyan-300 border border-cyan-500/20 transition text-[11px]"
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-zinc-300 mb-1 font-bold">Tipo de Dispositivo:</label>
                  <select
                    value={deviceType}
                    onChange={(e) => setDeviceType(e.target.value as DeviceType)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3 py-2.5 text-white outline-none"
                  >
                    <option value="celular">📱 Celular / Smartphone</option>
                    <option value="laptop">💻 Laptop / Portátil</option>
                    <option value="computador">🖥️ PC de Escritorio / Torre</option>
                    <option value="tablet">📟 Tablet / iPad</option>
                    <option value="consola">🎮 Consola de Videojuegos</option>
                    <option value="smartwatch">⌚ Smartwatch</option>
                    <option value="audio_tv">🔊 Audio / TV / Monitor</option>
                    <option value="otro">🔌 Otro Dispositivo</option>
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 font-bold">
                    Marca: <span className="text-cyan-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Apple, Samsung, Lenovo..."
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 font-bold">
                    Modelo Exacto: <span className="text-cyan-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: iPhone 14 Pro Max 256GB"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 flex items-center gap-1.5">
                    <Barcode className="w-3.5 h-3.5 text-cyan-400" />
                    Serial / IMEI (escaneable):
                  </label>
                  <input
                    type="text"
                    data-no-global-scan="true"
                    placeholder="Escanea caja o ej: 356789123456789"
                    value={serialOrImei}
                    onChange={(e) => setSerialOrImei(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        playScanBeep('success');
                      }
                    }}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-white outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1">Color del Equipo:</label>
                  <input
                    type="text"
                    placeholder="Ej: Gris Titanio / Space Gray"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 flex items-center gap-1.5">
                    <Key className="w-3.5 h-3.5 text-amber-400" />
                    PIN / Clave o Patrón:
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: 2580 o L invertida"
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3.5 py-2.5 text-amber-300 outline-none font-mono"
                  />
                </div>
              </div>

              {/* Equipment Barcode / Sticker Assignment */}
              <div className="p-3.5 rounded-2xl bg-[#070b16] border border-cyan-500/25 flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex-1 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-zinc-200 font-bold flex items-center gap-1.5">
                      <Barcode className="w-4 h-4 text-cyan-400" />
                      <span>Código de Barras / Etiqueta de Entrada</span>
                    </label>
                    <div className="flex items-center gap-2 text-[10px]">
                      <button
                        type="button"
                        onClick={() => barcodeInputRef.current?.focus()}
                        className="text-emerald-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Barcode className="w-3 h-3" /> Escanear
                      </button>
                      <button
                        type="button"
                        onClick={() => setBarcode(generateBarcodeCode('EQ'))}
                        className="text-cyan-400 hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Zap className="w-3 h-3" /> Generar
                      </button>
                    </div>
                  </div>
                  <input
                    ref={barcodeInputRef}
                    type="text"
                    data-no-global-scan="true"
                    placeholder={`Por defecto usará el folio: ${previewOrderNumber}`}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        playScanBeep('success');
                      }
                    }}
                    className="w-full rounded-xl border border-cyan-500/35 bg-[#091024] px-3.5 py-2 text-cyan-300 placeholder-zinc-500 outline-none focus:ring-2 focus:ring-cyan-400 font-mono"
                  />
                  <p className="text-[10px] text-zinc-400">
                    Escanea una etiqueta adhesiva existente o deja el folio automático para imprimir su código al recibir el equipo y escanearlo en la salida.
                  </p>
                </div>
                <div className="bg-white rounded-xl p-2 shrink-0 flex items-center justify-center self-start sm:self-center">
                  <BarcodeSvg
                    value={normalizeBarcode(barcode) || previewOrderNumber}
                    height={36}
                    width={1.35}
                    fontSize={10}
                  />
                </div>
              </div>

              {/* Physical Condition */}
              <div>
                <label className="block text-zinc-300 mb-1">
                  Estado Físico / Estético al Ingresar:
                </label>
                <textarea
                  rows={2}
                  placeholder="Ej: Bisel con golpe en esquina superior, pantalla estrellada pero táctil responde, sin tornillos inferiores..."
                  value={physicalCondition}
                  onChange={(e) => setPhysicalCondition(e.target.value)}
                  className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] p-3 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                />
              </div>
            </div>
          )}

          {/* STEP 3: FALLA, DIAGNÓSTICO & ACCESORIOS */}
          {activeStep === 3 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-cyan-400 font-bold tracking-wider">
                <Wrench className="w-4 h-4" />
                <span>PASO 3: FALLA REPORTADA & ASIGNACIÓN TÉCNICA</span>
              </div>

              <div>
                <label className="block text-zinc-300 mb-1 font-bold">
                  Falla o Problema Reportado por el Cliente: <span className="text-cyan-400">*</span>
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="Ej: Se apagó tras caer en líquido. No reacciona a la carga y calienta cerca del procesador."
                  value={reportedFault}
                  onChange={(e) => setReportedFault(e.target.value)}
                  className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] p-3 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                />
              </div>

              <div>
                <label className="block text-zinc-300 mb-1">
                  Diagnóstico Preliminar de Laboratorio (Opcional):
                </label>
                <textarea
                  rows={2}
                  placeholder="Ej: Posible cortocircuito en línea VDD_MAIN. Requiere inspección térmica y baño de ultrasonido."
                  value={technicalDiagnostic}
                  onChange={(e) => setTechnicalDiagnostic(e.target.value)}
                  className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] p-3 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                />
              </div>

              {/* Accesorios Checklist */}
              <div>
                <label className="block text-zinc-300 mb-1.5 font-bold">
                  Accesorios que Entrega el Cliente:
                </label>
                <div className="flex flex-wrap gap-2">
                  {COMMON_ACCESSORIES.map((acc) => {
                    const isSelected = accessories.includes(acc);
                    return (
                      <button
                        key={acc}
                        type="button"
                        onClick={() => toggleAccessory(acc)}
                        className={`text-xs px-3 py-1.5 rounded-xl border transition ${
                          isSelected
                            ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-cyan-400 shadow-[0_0_10px_rgba(0,242,254,0.3)] font-bold'
                            : 'bg-[#070b16] text-zinc-400 border-cyan-500/20 hover:border-cyan-500/40'
                        }`}
                      >
                        {isSelected ? '✓ ' : '+ '} {acc}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 mt-2 max-w-sm">
                  <input
                    type="text"
                    placeholder="Otro accesorio..."
                    value={newAccessory}
                    onChange={(e) => setNewAccessory(e.target.value)}
                    className="text-xs rounded-xl border border-cyan-500/20 bg-[#070b16] px-3 py-1.5 text-white outline-none flex-1"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomAccessory}
                    className="px-3 py-1.5 bg-[#0b142c] text-cyan-300 border border-cyan-500/30 rounded-xl font-bold"
                  >
                    + Agregar
                  </button>
                </div>
              </div>

              {/* Assignee & Priority */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-zinc-300 mb-1 font-bold">Prioridad:</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as Priority)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3 py-2 text-white outline-none"
                  >
                    <option value="normal">Normal</option>
                    <option value="alta">Alta</option>
                    <option value="urgente">🔥 Urgente / Prioridad Máxima</option>
                  </select>
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1 font-bold">Ingeniero Asignado:</label>
                  <select
                    value={technicianAssigned}
                    onChange={(e) => setTechnicianAssigned(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3 py-2 text-white outline-none"
                  >
                    {settings.technicians.map((t, idx) => (
                      <option key={idx} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: COSTOS & FIRMA DIGITAL */}
          {activeStep === 4 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-cyan-400 font-bold tracking-wider">
                <DollarSign className="w-4 h-4" />
                <span>PASO 4: LIQUIDACIÓN PRELIMINAR & FIRMA DIGITAL</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-[#070b16] p-4 rounded-2xl border border-cyan-500/20">
                <div>
                  <label className="block text-zinc-400 mb-1">Costo / Mano de Obra ({currency}):</label>
                  <input
                    type="number"
                    min="0"
                    value={laborCost}
                    onChange={(e) => setLaborCost(Number(e.target.value))}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#091024] px-3 py-2 text-white outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block text-zinc-400 mb-1">Anticipo / Abono Inicial ({currency}):</label>
                  <input
                    type="number"
                    min="0"
                    value={depositPaid}
                    onChange={(e) => setDepositPaid(Number(e.target.value))}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#091024] px-3 py-2 text-cyan-400 outline-none font-bold"
                  />
                </div>

                <div>
                  <label className="block text-zinc-400 mb-1">Método de Pago Anticipo:</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as NonNullable<RepairOrder['paymentMethod']>)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#091024] px-3 py-2 text-white outline-none"
                  >
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                    <option value="deposito">Depósito</option>
                    <option value="tarjeta">Tarjeta</option>
                    <option value="nequi_daviplata">Billetera Digital</option>
                    <option value="otro">Otro</option>
                  </select>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-1 mb-1">
                    <label className="text-zinc-400">Garantía Acordada (Días):</label>
                    <div className="flex flex-wrap items-center gap-1">
                      {[
                        { days: 0, text: '0d Sin' },
                        { days: 15, text: '15d Incell' },
                        { days: 30, text: '30d OLED' },
                        { days: 60, text: '60d' },
                        { days: 90, text: '90d' },
                      ].map((preset) => (
                        <button
                          key={preset.days}
                          type="button"
                          onClick={() => setWarrantyDays(preset.days)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold border transition cursor-pointer ${
                            warrantyDays === preset.days
                              ? preset.days === 0
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                                : preset.days === 30
                                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                                : 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {preset.text}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="number"
                    min="0"
                    value={warrantyDays}
                    onChange={(e) => setWarrantyDays(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#091024] px-3 py-2 text-white outline-none"
                  />
                </div>

                <div>
                  <label className="block text-zinc-400 mb-1">Fecha Entrega Estimada:</label>
                  <input
                    type="date"
                    value={estimatedDeliveryDate}
                    onChange={(e) => setEstimatedDeliveryDate(e.target.value)}
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#091024] px-3 py-2 text-white outline-none"
                  />
                </div>

                <div className="flex flex-col justify-end">
                  <div className="rounded-xl border border-cyan-500/25 bg-[#091024] px-3 py-2">
                    <span className="block text-[10px] text-zinc-400">Saldo Pendiente Estimado:</span>
                    <span className="text-sm font-mono font-extrabold text-amber-300">
                      {formatCurrency(
                        Math.max(
                          0,
                          (orderToEdit?.parts || []).reduce((s, p) => s + p.price * p.quantity, 0) +
                            (Number(laborCost) || 0) -
                            (Number(discount) || 0) -
                            (Number(depositPaid) || 0)
                        ),
                        currency
                      )}
                    </span>
                  </div>
                </div>
              </div>

              {/* Digital Signature Pad */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-zinc-200 flex items-center gap-1.5">
                    <PenTool className="w-3.5 h-3.5 text-cyan-400" />
                    Firma del Cliente al Ingresar (Aceptación de condiciones):
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSignaturePad(!showSignaturePad)}
                    className="text-cyan-400 underline"
                  >
                    {showSignaturePad ? 'Ocultar canvas' : 'Abrir recuadro de firma'}
                  </button>
                </div>

                {showSignaturePad && (
                  <div className="bg-white rounded-2xl p-2 border border-cyan-500/40">
                    <SignaturePad
                      title="Firma del cliente con dedo o lápiz"
                      initialSignature={signatureEntryUrl}
                      onSave={(url) => setSignatureEntryUrl(url)}
                      height={140}
                    />
                  </div>
                )}

                {signatureEntryUrl && !showSignaturePad && (
                  <div className="p-3 bg-emerald-950/40 border border-emerald-500/40 rounded-xl flex items-center justify-between text-emerald-300">
                    <span>✓ Firma digital capturada con éxito</span>
                    <button type="button" onClick={() => setShowSignaturePad(true)} className="underline text-xs">
                      Modificar firma
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Stepper Footer Navigation */}
          <div className="space-y-3 pt-4 border-t border-cyan-500/20">
            <label
              className={`flex items-center gap-2 text-xs px-3 py-2 rounded-xl border ${
                whatsappConnected
                  ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200 cursor-pointer'
                  : 'bg-[#070b16] border-zinc-800 text-zinc-400 cursor-not-allowed'
              }`}
            >
              <input
                type="checkbox"
                checked={whatsappConnected && sendWhatsAppPdfOnSave}
                disabled={!whatsappConnected}
                onChange={(e) => setSendWhatsAppPdfOnSave(e.target.checked)}
                className="rounded accent-emerald-500"
              />
              <span>
                {whatsappConnected
                  ? 'Al guardar, enviar automáticamente el Formato Oficial PNG convertido a PDF por WhatsApp al cliente'
                  : 'Vincula tu WhatsApp para enviar automáticamente la Remisión Oficial PNG en PDF al recibir el equipo'}
              </span>
            </label>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {activeStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setActiveStep(activeStep - 1)}
                    className="px-4 py-2.5 rounded-xl bg-[#070b16] hover:bg-[#0c1630] text-zinc-300 border border-cyan-500/20 font-bold flex items-center gap-1.5"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Anterior
                  </button>
                )}

                {activeStep < 4 && (
                  <button
                    type="button"
                    onClick={() => setActiveStep(activeStep + 1)}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold flex items-center gap-1.5 shadow-[0_0_15px_rgba(0,242,254,0.3)]"
                  >
                    Siguiente
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="flex flex-col items-end gap-2 w-full sm:w-auto">
                {formError && (
                  <div className="text-[11px] text-rose-300 bg-rose-950/70 border border-rose-500/40 px-3 py-1.5 rounded-lg">
                    {formError}
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2.5 text-zinc-400 hover:text-white"
                  >
                    Cancelar
                  </button>

                  <button
                    type="button"
                    onClick={(e) => handleSubmit(e, true)}
                    className="px-4 py-2.5 bg-[#0b142c] hover:bg-[#12224d] text-cyan-300 border border-cyan-500/30 rounded-xl font-bold flex items-center gap-1.5"
                  >
                    <Printer className="w-4 h-4" />
                    Guardar e Imprimir
                  </button>

                  <button
                    type="submit"
                    className="px-6 py-2.5 bg-gradient-to-r from-cyan-400 via-blue-500 to-indigo-600 hover:from-cyan-300 hover:to-indigo-500 text-white font-extrabold rounded-xl shadow-[0_0_20px_rgba(0,242,254,0.4)] border border-cyan-300/40"
                  >
                    {isEditing ? 'Actualizar Orden' : 'Emitir Remisión'}
                  </button>
                </div>
              </div>
            </div>
          </div>

        </form>

      </div>
    </div>
  );
};
