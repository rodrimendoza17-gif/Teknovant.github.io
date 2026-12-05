import React, { useMemo, useState } from 'react';
import {
  Users,
  Search,
  Plus,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  Smartphone,
  Edit3,
  Trash2,
  X,
  Check,
  History,
  MessageSquare,
  PlusCircle,
  Loader2,
  UserPlus
} from 'lucide-react';
import {
  ClientProfile,
  RepairOrder,
  Quote,
  Invoice,
  WorkshopSettings
} from '../types/workshop';
import { calculateOrderTotals, formatCurrency, openWhatsApp, STATUS_LABELS } from '../utils/whatsapp';
import type { SendWhatsAppPayload } from './WhatsAppSessionView';

interface ClientsViewProps {
  clients: ClientProfile[];
  orders: RepairOrder[];
  quotes: Quote[];
  invoices: Invoice[];
  settings: WorkshopSettings;
  onSaveClient: (client: Partial<ClientProfile> & { name: string; phone: string }) => Promise<void>;
  onDeleteClient: (clientId: string) => Promise<void>;
  onNewOrderForClient: (client: ClientProfile) => void;
  onSelectOrder: (order: RepairOrder) => void;
  whatsappConnected?: boolean;
  onSendWhatsApp?: (payload: SendWhatsAppPayload) => Promise<void>;
}

function normalizePhoneMatch(phone?: string): string {
  const digits = (phone || '').replace(/[^0-9]/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

function belongsToClient(
  client: ClientProfile,
  recPhone?: string,
  recEmail?: string,
  recName?: string
): boolean {
  const cp = normalizePhoneMatch(client.phone);
  const rp = normalizePhoneMatch(recPhone);
  if (cp && rp && cp === rp) return true;

  const ce = (client.email || '').trim().toLowerCase();
  const re = (recEmail || '').trim().toLowerCase();
  if (ce && re && ce === re) return true;

  const cn = client.name.trim().toLowerCase();
  const rn = (recName || '').trim().toLowerCase();
  if (cn && rn && cn === rn && (!cp || !rp)) return true;

  return false;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  orders,
  quotes,
  invoices,
  settings,
  onSaveClient,
  onDeleteClient,
  onNewOrderForClient,
  onSelectOrder,
  whatsappConnected = false,
  onSendWhatsApp
}) => {
  const currency = settings.currency || '$';
  const [searchTerm, setSearchTerm] = useState('');
  const [editingClient, setEditingClient] = useState<Partial<ClientProfile> | null>(null);
  const [historyClient, setHistoryClient] = useState<ClientProfile | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [sendingClientId, setSendingClientId] = useState<string | null>(null);

  const clientStatsMap = useMemo(() => {
    const map = new Map<
      string,
      {
        orders: RepairOrder[];
        quotes: Quote[];
        invoices: Invoice[];
        totalSpent: number;
      }
    >();

    for (const c of clients) {
      const clientOrders = orders.filter((o) =>
        belongsToClient(c, o.clientPhone, o.clientEmail, o.clientName)
      );
      const clientQuotes = quotes.filter((q) =>
        belongsToClient(c, q.clientPhone, q.clientEmail, q.clientName)
      );
      const clientInvoices = invoices.filter((inv) =>
        belongsToClient(c, inv.clientPhone, inv.clientEmail, inv.clientName)
      );
      const totalSpent = clientOrders.reduce((acc, o) => {
        if (o.status === 'cancelado') return acc;
        return acc + calculateOrderTotals(o).total;
      }, 0);

      map.set(c.id, {
        orders: clientOrders,
        quotes: clientQuotes,
        invoices: clientInvoices,
        totalSpent
      });
    }

    return map;
  }, [clients, orders, quotes, invoices]);

  const filteredClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => {
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.docId || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.address || '').toLowerCase().includes(q)
      );
    });
  }, [clients, searchTerm]);

  const repeatClientsCount = useMemo(() => {
    let count = 0;
    for (const c of clients) {
      if ((clientStatsMap.get(c.id)?.orders.length || 0) >= 2) {
        count += 1;
      }
    }
    return count;
  }, [clients, clientStatsMap]);

  const activeClientsCount = useMemo(() => {
    let count = 0;
    for (const c of clients) {
      const hasActive = (clientStatsMap.get(c.id)?.orders || []).some(
        (o) => o.status !== 'entregado' && o.status !== 'cancelado'
      );
      if (hasActive) count += 1;
    }
    return count;
  }, [clients, clientStatsMap]);

  const openNewClientModal = () => {
    setFormError(null);
    setEditingClient({
      name: '',
      phone: '',
      docId: '',
      email: '',
      address: '',
      notes: ''
    });
  };

  const handleSubmitClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient) return;
    const cleanName = (editingClient.name || '').trim();
    const cleanPhone = (editingClient.phone || '').trim();
    if (!cleanName || !cleanPhone) {
      setFormError('El nombre completo y el teléfono son obligatorios.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      await onSaveClient({
        id: editingClient.id,
        name: cleanName,
        phone: cleanPhone,
        docId: editingClient.docId?.trim() || undefined,
        email: editingClient.email?.trim() || undefined,
        address: editingClient.address?.trim() || undefined,
        notes: editingClient.notes?.trim() || undefined
      });
      setEditingClient(null);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar el cliente.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickWhatsApp = async (client: ClientProfile) => {
    if (!client.phone) return;
    const msg = `Hola ${client.name}, te contactamos de ${settings.name} para dar seguimiento a tus servicios técnicos.`;
    if (whatsappConnected && onSendWhatsApp) {
      setSendingClientId(client.id);
      try {
        await onSendWhatsApp({
          toPhone: client.phone,
          clientName: client.name,
          message: msg,
          category: 'manual'
        });
      } catch {
        // toast handles error
      } finally {
        setSendingClientId(null);
      }
    } else {
      openWhatsApp(client.phone, msg);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & KPIs */}
      <div className="hud-panel p-5 rounded-3xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="p-3 rounded-2xl bg-gradient-to-br from-cyan-500/25 to-blue-600/25 border border-cyan-400/40 text-cyan-300 shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg sm:text-xl font-black text-white font-mono tracking-tight">
                Directorio de Clientes Guardados
              </h2>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/30">
                AUTO-CAPTURA
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              Cada cliente ingresado en remisiones, cotizaciones o ventas se guarda automáticamente para reutilizar sus datos cuando traiga otro equipo.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="px-3 py-2 rounded-xl bg-[#070b16] border border-cyan-500/20 text-center">
            <span className="block text-[10px] font-mono text-zinc-400">CLIENTES</span>
            <span className="text-sm font-mono font-black text-cyan-300">{clients.length}</span>
          </div>
          <div className="px-3 py-2 rounded-xl bg-[#070b16] border border-emerald-500/25 text-center">
            <span className="block text-[10px] font-mono text-zinc-400">RECURRENTES</span>
            <span className="text-sm font-mono font-black text-emerald-300">{repeatClientsCount}</span>
          </div>
          <div className="px-3 py-2 rounded-xl bg-[#070b16] border border-amber-500/25 text-center">
            <span className="block text-[10px] font-mono text-zinc-400">EN TALLER</span>
            <span className="text-sm font-mono font-black text-amber-300">{activeClientsCount}</span>
          </div>
          <button
            type="button"
            onClick={openNewClientModal}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white text-xs font-extrabold shadow-[0_0_15px_rgba(0,242,254,0.25)] transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Registrar Cliente</span>
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="hud-panel p-3.5 rounded-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-cyan-400 absolute left-3.5 top-3" />
          <input
            type="text"
            placeholder="Buscar cliente por nombre, teléfono/WhatsApp, DNI/NIT, correo o dirección..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-9 py-2.5 text-xs font-mono rounded-xl border border-cyan-500/20 bg-[#070b16] text-white outline-none focus:ring-2 focus:ring-cyan-400"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-3 top-2.5 text-zinc-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <span className="text-[11px] font-mono text-zinc-400 px-2 shrink-0">
          Mostrando {filteredClients.length} de {clients.length}
        </span>
      </div>

      {/* Clients Grid */}
      {filteredClients.length === 0 ? (
        <div className="hud-panel rounded-3xl p-10 text-center space-y-3">
          <Users className="w-10 h-10 text-zinc-600 mx-auto" />
          <h3 className="text-sm font-bold text-white">
            {clients.length === 0
              ? 'Aún no hay clientes guardados'
              : 'No se encontraron clientes con esa búsqueda'}
          </h3>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            {clients.length === 0
              ? 'Al crear una remisión, cotización o venta con cliente personalizado, sus datos quedarán guardados automáticamente aquí.'
              : 'Intenta buscar con otro nombre, últimos dígitos del teléfono o identificación.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredClients.map((client) => {
            const stats = clientStatsMap.get(client.id) || {
              orders: [],
              quotes: [],
              invoices: [],
              totalSpent: 0
            };
            const recentDevices = stats.orders.slice(0, 3);
            const isDeleting = confirmDeleteId === client.id;

            return (
              <div
                key={client.id}
                className="hud-panel rounded-2xl p-4 flex flex-col justify-between gap-3 border border-cyan-500/20 hover:border-cyan-400/50 transition"
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-bold text-white text-sm truncate">{client.name}</h3>
                        {stats.orders.length >= 2 && (
                          <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
                            FRECUENTE ({stats.orders.length})
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] font-mono text-zinc-500 mt-0.5">
                        Última visita:{' '}
                        {new Date(client.lastVisitAt || client.updatedAt).toLocaleDateString()}
                      </p>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setFormError(null);
                          setEditingClient({ ...client });
                        }}
                        className="p-1.5 rounded-lg bg-[#070b16] hover:bg-cyan-950 text-zinc-400 hover:text-cyan-300 border border-cyan-500/20 transition cursor-pointer"
                        title="Editar datos del cliente"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      {isDeleting ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteClient(client.id);
                              setConfirmDeleteId(null);
                            }}
                            className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                          >
                            Borrar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 py-1 rounded bg-zinc-800 text-zinc-300 text-[10px] cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(client.id)}
                          className="p-1.5 rounded-lg bg-[#070b16] hover:bg-rose-950/60 text-zinc-400 hover:text-rose-300 border border-cyan-500/20 transition cursor-pointer"
                          title="Eliminar cliente del directorio"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Contact Details */}
                  <div className="bg-[#070b16] rounded-xl p-3 border border-cyan-500/15 space-y-1.5 text-xs">
                    <div className="flex items-center gap-2 text-cyan-300 font-mono">
                      <Phone className="w-3.5 h-3.5 shrink-0 text-cyan-400" />
                      <span className="truncate">{client.phone || 'Sin teléfono'}</span>
                    </div>
                    {client.docId && (
                      <div className="flex items-center gap-2 text-zinc-300 font-mono">
                        <CreditCard className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                        <span className="truncate">{client.docId}</span>
                      </div>
                    )}
                    {client.email && (
                      <div className="flex items-center gap-2 text-zinc-300">
                        <Mail className="w-3.5 h-3.5 shrink-0 text-zinc-400" />
                        <span className="truncate">{client.email}</span>
                      </div>
                    )}
                    {client.address && (
                      <div className="flex items-center gap-2 text-zinc-400">
                        <MapPin className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
                        <span className="truncate">{client.address}</span>
                      </div>
                    )}
                    {client.notes && (
                      <p className="text-[11px] text-amber-300/90 italic pt-1 border-t border-cyan-500/10">
                        "{client.notes}"
                      </p>
                    )}
                  </div>

                  {/* Activity Summary & Recent Devices */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                      <span>
                        {stats.orders.length} {stats.orders.length === 1 ? 'equipo' : 'equipos'} ·{' '}
                        {stats.quotes.length} cot. · {stats.invoices.length} fac.
                      </span>
                      {stats.totalSpent > 0 && (
                        <span className="text-emerald-400 font-bold">
                          {formatCurrency(stats.totalSpent, currency)}
                        </span>
                      )}
                    </div>

                    {recentDevices.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {recentDevices.map((ord) => (
                          <button
                            key={ord.id}
                            type="button"
                            onClick={() => onSelectOrder(ord)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#0b142c] hover:bg-cyan-950/60 border border-cyan-500/20 text-[10px] text-zinc-300 transition cursor-pointer"
                            title={`Ver orden ${ord.orderNumber}`}
                          >
                            <Smartphone className="w-2.5 h-2.5 text-cyan-400" />
                            <span className="truncate max-w-[130px]">
                              {ord.brand} {ord.model}
                            </span>
                            <span className="text-cyan-400 font-mono">{ord.orderNumber}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Action Footer */}
                <div className="pt-2 border-t border-cyan-500/15 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNewOrderForClient(client)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-xs shadow transition cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Nuevo Equipo / Remisión</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setHistoryClient(client)}
                    className="px-2.5 py-2 rounded-xl bg-[#070b16] hover:bg-cyan-950/60 border border-cyan-500/25 text-zinc-300 hover:text-cyan-300 text-xs transition cursor-pointer"
                    title="Ver historial completo del cliente"
                  >
                    <History className="w-3.5 h-3.5" />
                  </button>

                  {client.phone && (
                    <button
                      type="button"
                      disabled={sendingClientId === client.id}
                      onClick={() => handleQuickWhatsApp(client)}
                      className="px-2.5 py-2 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/70 border border-emerald-500/30 text-emerald-300 text-xs transition cursor-pointer"
                      title="Enviar WhatsApp"
                    >
                      {sendingClientId === client.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageSquare className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Client Modal */}
      {editingClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="w-full max-w-lg bg-[#091024] border border-cyan-500/30 rounded-3xl shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#070b16] border-b border-cyan-500/20 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-cyan-500/20 text-cyan-300">
                  <UserPlus className="w-4 h-4" />
                </div>
                <h3 className="font-mono font-bold text-white text-sm">
                  {editingClient.id ? 'Editar Datos del Cliente' : 'Registrar Nuevo Cliente'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                className="text-zinc-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitClient} className="p-5 space-y-3.5 text-xs font-mono">
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-zinc-300 font-bold mb-1">
                    Nombre Completo <span className="text-cyan-400">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Laura Sofía Mendoza"
                    value={editingClient.name || ''}
                    onChange={(e) =>
                      setEditingClient({ ...editingClient, name: e.target.value })
                    }
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3 py-2 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 font-bold mb-1">
                    Teléfono / WhatsApp <span className="text-cyan-400">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="Ej: +52 55 1234 5678"
                    value={editingClient.phone || ''}
                    onChange={(e) =>
                      setEditingClient({ ...editingClient, phone: e.target.value })
                    }
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3 py-2 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1">Cédula / DNI / NIT / RFC</label>
                  <input
                    type="text"
                    placeholder="Identificación"
                    value={editingClient.docId || ''}
                    onChange={(e) =>
                      setEditingClient({ ...editingClient, docId: e.target.value })
                    }
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3 py-2 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div>
                  <label className="block text-zinc-300 mb-1">Correo Electrónico</label>
                  <input
                    type="email"
                    placeholder="cliente@ejemplo.com"
                    value={editingClient.email || ''}
                    onChange={(e) =>
                      setEditingClient({ ...editingClient, email: e.target.value })
                    }
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3 py-2 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-zinc-300 mb-1">Dirección / Ciudad</label>
                  <input
                    type="text"
                    placeholder="Dirección de entrega o domicilio"
                    value={editingClient.address || ''}
                    onChange={(e) =>
                      setEditingClient({ ...editingClient, address: e.target.value })
                    }
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] px-3 py-2 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-zinc-300 mb-1">Notas del Cliente (Opcional)</label>
                  <textarea
                    rows={2}
                    placeholder="Preferencias de contacto, facturación, etc."
                    value={editingClient.notes || ''}
                    onChange={(e) =>
                      setEditingClient({ ...editingClient, notes: e.target.value })
                    }
                    className="w-full rounded-xl border border-cyan-500/20 bg-[#070b16] p-2.5 text-white outline-none focus:ring-2 focus:ring-cyan-400"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-cyan-500/20">
                <button
                  type="button"
                  onClick={() => setEditingClient(null)}
                  className="px-4 py-2 rounded-xl text-zinc-400 hover:text-white"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold shadow cursor-pointer disabled:opacity-60"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                  <span>{saving ? 'Guardando...' : 'Guardar Cliente'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Client History Modal */}
      {historyClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
          <div className="w-full max-w-2xl bg-[#091024] border border-cyan-500/30 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 bg-[#070b16] border-b border-cyan-500/20 flex items-center justify-between">
              <div>
                <h3 className="font-mono font-bold text-white text-sm flex items-center gap-2">
                  <History className="w-4 h-4 text-cyan-400" />
                  Historial de {historyClient.name}
                </h3>
                <p className="text-[11px] text-zinc-400 font-mono">
                  {historyClient.phone} {historyClient.docId ? `• ${historyClient.docId}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryClient(null)}
                className="text-zinc-400 hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {(() => {
                const stats = clientStatsMap.get(historyClient.id);
                if (!stats || (stats.orders.length === 0 && stats.quotes.length === 0)) {
                  return (
                    <div className="text-center py-8 text-zinc-500">
                      Este cliente aún no tiene órdenes o cotizaciones registradas.
                    </div>
                  );
                }

                return (
                  <>
                    {stats.orders.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="font-mono font-bold text-cyan-300 uppercase text-[11px]">
                          Equipos Ingresados ({stats.orders.length})
                        </h4>
                        <div className="space-y-2">
                          {stats.orders.map((ord) => {
                            const totals = calculateOrderTotals(ord);
                            return (
                              <div
                                key={ord.id}
                                onClick={() => {
                                  setHistoryClient(null);
                                  onSelectOrder(ord);
                                }}
                                className="p-3 rounded-xl bg-[#070b16] border border-cyan-500/20 hover:border-cyan-400/50 flex items-center justify-between gap-3 cursor-pointer transition"
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-bold text-cyan-300">
                                      {ord.orderNumber}
                                    </span>
                                    <span className="font-bold text-white truncate">
                                      {ord.brand} {ord.model}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                    {ord.reportedFault}
                                  </p>
                                  <span className="text-[10px] font-mono text-zinc-500">
                                    Ingreso: {new Date(ord.createdAt).toLocaleDateString()} •{' '}
                                    {STATUS_LABELS[ord.status]?.label || ord.status}
                                  </span>
                                </div>
                                <div className="text-right shrink-0 font-mono">
                                  <div className="font-bold text-white">
                                    {formatCurrency(totals.total, currency)}
                                  </div>
                                  <div className="text-[10px] text-cyan-400">
                                    Anticipo: {formatCurrency(ord.depositPaid, currency)}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {stats.quotes.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="font-mono font-bold text-zinc-300 uppercase text-[11px]">
                          Cotizaciones ({stats.quotes.length})
                        </h4>
                        <div className="space-y-1.5">
                          {stats.quotes.map((q) => (
                            <div
                              key={q.id}
                              className="p-2.5 rounded-xl bg-[#070b16] border border-zinc-800 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <span className="font-mono font-bold text-zinc-200">
                                  {q.quoteNumber}
                                </span>{' '}
                                <span className="text-zinc-400">• {q.deviceDescription}</span>
                              </div>
                              <span className="font-mono font-bold text-cyan-300">
                                {formatCurrency(q.total, currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="px-5 py-3 bg-[#070b16] border-t border-cyan-500/20 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  const target = historyClient;
                  setHistoryClient(null);
                  onNewOrderForClient(target);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold text-xs cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Recibir Otro Equipo de {historyClient.name.split(' ')[0]}</span>
              </button>
              <button
                type="button"
                onClick={() => setHistoryClient(null)}
                className="px-4 py-2 rounded-xl text-zinc-400 hover:text-white text-xs"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
