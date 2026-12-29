/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback } from 'react';
import { Bell, X, Loader2, Cpu } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  SEED_SERVICES
} from './utils/storage';
import {
  AuthUser,
  RepairOrder,
  Quote,
  Invoice,
  WorkshopSettings,
  MerchandiseItem,
  POSSale,
  ServiceItem,
  StatusNotification,
  WhatsAppSessionState,
  WhatsAppDispatchLog,
  ClientProfile,
} from './types/workshop';
import {
  api,
  AuthStatusResponse,
  AdminBootstrapPayload,
  connectRealtimeWS,
  forceReconnectRealtimeWS,
  PartsSearchDraft,
} from './utils/api';
import { Navbar } from './components/Navbar';
import { Dashboard } from './components/Dashboard';
import { OrdersView } from './components/OrdersView';
import { OrderModal } from './components/OrderModal';
import { OrderDetailModal } from './components/OrderDetailModal';
import { QuotesView } from './components/QuotesView';
import { InvoicesView } from './components/InvoicesView';
import { InventoryView } from './components/InventoryView';
import { POSView } from './components/POSView';
import { ServicesView } from './components/ServicesView';
import { ClientTrackerView } from './components/ClientTrackerView';
import { SettingsView } from './components/SettingsView';
import { DocumentPrintModal, DocumentType } from './components/DocumentPrintModal';
import { TicketPrintModal } from './components/TicketPrintModal';
import { LoginView } from './components/LoginView';
import { WhatsAppSessionView, SendWhatsAppPayload } from './components/WhatsAppSessionView';
import { ClientsView } from './components/ClientsView';
import { PartsFinderView } from './components/PartsFinderView';
import type { AppliedAIQuotePayload } from './components/AIMarketQuotePanel';
import { buildInitialPngRemisionFields } from './components/EditablePngRemisionSheet';
import { buildInitialPngQuoteFields } from './components/EditablePngQuoteSheet';
import { generatePngRemisionPdf, generatePngQuotePdf } from './utils/pdfExport';
import {
  calculateOrderTotals,
  generateWhatsAppMessage,
  formatCurrency,
  STATUS_LABELS,
} from './utils/whatsapp';
import { QuickScanModal } from './components/QuickScanModal';
import { BarcodeLabelModal, BarcodeLabelItem } from './components/BarcodeLabelModal';
import {
  findMerchandiseByBarcode,
  findOrderByBarcode,
  getOrderEffectiveBarcode,
  playScanBeep,
  useBarcodeScanner,
} from './utils/barcodeScanner';

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  // Workshop / Admin & Shared State
  const [settings, setSettings] = useState<WorkshopSettings>(DEFAULT_SETTINGS);
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [orders, setOrders] = useState<RepairOrder[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [merchandise, setMerchandise] = useState<MerchandiseItem[]>([]);
  const [posSales, setPOSSales] = useState<POSSale[]>([]);
  const [services, setServices] = useState<ServiceItem[]>(SEED_SERVICES);
  const [notifications, setNotifications] = useState<StatusNotification[]>([]);
  const [liveToast, setLiveToast] = useState<StatusNotification | null>(null);
  const [whatsappSession, setWhatsappSession] = useState<WhatsAppSessionState>({
    status: 'disconnected',
    qrDataUrl: null,
    pairingCode: null,
    connectedPhone: null,
    connectedName: null,
    lastError: null,
    updatedAt: new Date().toISOString(),
  });
  const [whatsappLogs, setWhatsappLogs] = useState<WhatsAppDispatchLog[]>([]);

  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [quoteDraft, setQuoteDraft] = useState<AppliedAIQuotePayload | null>(null);
  const [partsSearchDraft, setPartsSearchDraft] = useState<PartsSearchDraft | null>(null);

  // Modals state
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [orderToEdit, setOrderToEdit] = useState<RepairOrder | null>(null);
  const [preselectedClientForOrder, setPreselectedClientForOrder] = useState<ClientProfile | null>(null);
  const [initialBarcodeForOrder, setInitialBarcodeForOrder] = useState<string | null>(null);
  const [selectedOrderForDetail, setSelectedOrderForDetail] = useState<RepairOrder | null>(null);
  const [selectedOrderInitialTab, setSelectedOrderInitialTab] = useState<'tracking' | 'financials' | 'delivery'>('tracking');

  // Handheld barcode scanner & label printing state
  const [showQuickScan, setShowQuickScan] = useState(false);
  const [quickScanCode, setQuickScanCode] = useState('');
  const [globalLabelItems, setGlobalLabelItems] = useState<BarcodeLabelItem[] | null>(null);
  const [pendingPOSScanProduct, setPendingPOSScanProduct] = useState<MerchandiseItem | null>(null);
  const [inventoryScanHandoff, setInventoryScanHandoff] = useState<{
    search?: string | null;
    create?: string | null;
  }>({});

  // Document printing modal (PDF)
  const [docModal, setDocModal] = useState<{
    isOpen: boolean;
    type: DocumentType;
    order?: RepairOrder;
    quote?: Quote;
    invoice?: Invoice;
  }>({
    isOpen: false,
    type: 'remision_entrada'
  });

  // Thermal ticket printing modal (58mm/80mm)
  const [ticketModal, setTicketModal] = useState<{
    isOpen: boolean;
    sale?: POSSale;
    order?: RepairOrder;
  }>({
    isOpen: false
  });

  const applyWhatsAppResponse = useCallback(
    (res?: { session?: WhatsAppSessionState; logs?: WhatsAppDispatchLog[] } | null) => {
      if (res?.session && typeof res.session.status === 'string') {
        setWhatsappSession(res.session);
      }
      if (Array.isArray(res?.logs)) {
        setWhatsappLogs(res.logs);
      }
    },
    []
  );

  const applyAdminBootstrap = useCallback((data: AdminBootstrapPayload) => {
    if (!data || typeof data !== 'object') return;
    if (data.settings && typeof data.settings === 'object') setSettings(data.settings);
    if (Array.isArray(data.clients)) setClients(data.clients);
    if (Array.isArray(data.orders)) setOrders(data.orders);
    if (Array.isArray(data.quotes)) setQuotes(data.quotes);
    if (Array.isArray(data.invoices)) setInvoices(data.invoices);
    if (Array.isArray(data.merchandise)) setMerchandise(data.merchandise);
    if (Array.isArray(data.posSales)) setPOSSales(data.posSales);
    if (Array.isArray(data.services)) setServices(data.services);
    if (Array.isArray(data.notifications)) setNotifications(data.notifications);
  }, []);

  // Load initial auth status & branding
  const fetchAuthStatus = useCallback(async () => {
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
      if (status?.branding) {
        setSettings(prev => ({
          ...prev,
          name: status.branding.name || prev.name,
          slogan: status.branding.slogan || prev.slogan,
          logoUrl: status.branding.logoUrl ?? prev.logoUrl,
          phone: status.branding.phone || prev.phone,
          whatsapp: status.branding.whatsapp || prev.whatsapp,
          city: status.branding.city || prev.city,
        }));
      }
    } catch {
      // Ignore transient auth check error; UI falls back gracefully
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAuthStatus();
  }, [fetchAuthStatus]);

  // Sync theme changes to document root
  useEffect(() => {
    document.documentElement.classList.remove(
      'theme-blue',
      'theme-dark_slate',
      'theme-emerald',
      'theme-amber',
      'theme-purple',
      'theme-cyber'
    );
    document.documentElement.classList.add(`theme-${settings.theme}`);
  }, [settings.theme]);

  // Load admin data after authentication
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    setDataLoading(true);

    const loadData = async () => {
      try {
        const [data, waStatus] = await Promise.all([
          api.getAdminBootstrap(),
          api.getWhatsAppStatus().catch(() => null),
        ]);
        if (active) {
          applyAdminBootstrap(data);
          applyWhatsAppResponse(waStatus);
        }
      } catch {
        // Ignore transient bootstrap error
      } finally {
        if (active) setDataLoading(false);
      }
    };

    loadData();
    return () => {
      active = false;
    };
  }, [currentUser, applyAdminBootstrap, applyWhatsAppResponse]);

  // Connect real-time WebSocket for status notifications & live state sync
  useEffect(() => {
    if (!currentUser) return;
    const disconnect = connectRealtimeWS((msg) => {
      if (msg.type === 'connected') {
        api.getWhatsAppStatus().then((wa) => {
          applyWhatsAppResponse(wa);
        }).catch(() => {});
      } else if (msg.type === 'notification' && msg.notification) {
        setNotifications(prev => [msg.notification!, ...prev.filter(n => n.id !== msg.notification!.id)].slice(0, 60));
        setLiveToast(msg.notification);
        setTimeout(() => {
          setLiveToast(curr => (curr?.id === msg.notification?.id ? null : curr));
        }, 6500);
      } else if (msg.type === 'admin:sync' && msg.data) {
        applyAdminBootstrap(msg.data as AdminBootstrapPayload);
      } else if (msg.type === 'whatsapp:status' && msg.whatsapp && typeof msg.whatsapp.status === 'string') {
        setWhatsappSession(msg.whatsapp);
        if (Array.isArray(msg.whatsappLogs)) {
          setWhatsappLogs(msg.whatsappLogs);
        }
      }
    });

    return disconnect;
  }, [currentUser, applyAdminBootstrap, applyWhatsAppResponse]);

  // Lightweight HTTP polling fallback so WhatsApp & panel never desync if WS flickers
  useEffect(() => {
    if (!currentUser) return;
    const currentWaStatus = whatsappSession?.status;
    const isActivePhase =
      currentTab === 'whatsapp' ||
      currentWaStatus === 'connecting' ||
      currentWaStatus === 'qr_ready' ||
      currentWaStatus === 'pairing_code_ready' ||
      currentWaStatus === 'error';
    const intervalMs = isActivePhase ? 4000 : 25000;

    const syncStatus = () => {
      api.getWhatsAppStatus().then((res) => {
        applyWhatsAppResponse(res);
      }).catch(() => {});
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncStatus();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    const timer = setInterval(syncStatus, intervalMs);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(timer);
    };
  }, [currentUser, currentTab, whatsappSession?.status, applyWhatsAppResponse]);

  // Global handheld USB/Bluetooth barcode scanner (when current view doesn't handle its own scan)
  const hasOverlayModal = Boolean(
    showOrderModal ||
      selectedOrderForDetail ||
      docModal.isOpen ||
      ticketModal.isOpen ||
      showQuickScan ||
      globalLabelItems
  );

  const isGlobalScanActive = Boolean(
    currentUser &&
      !hasOverlayModal &&
      currentTab !== 'pos' &&
      currentTab !== 'inventory' &&
      currentTab !== 'orders'
  );

  useBarcodeScanner({
    enabled: isGlobalScanActive,
    onScan: (code) => {
      const matchedOrder = findOrderByBarcode(orders, code);
      const matchedMerch = findMerchandiseByBarcode(merchandise, code);
      if (matchedOrder || matchedMerch) {
        playScanBeep('success');
      } else {
        playScanBeep('info');
      }
      setQuickScanCode(code);
      setShowQuickScan(true);
    },
  });

  const handleAuthenticated = async (user: AuthUser) => {
    setCurrentUser(user);
    setCurrentTab('dashboard');
    await fetchAuthStatus();
  };

  const handleLogout = async () => {
    await api.logout();
    setCurrentUser(null);
    setSelectedOrderForDetail(null);
    setLiveToast(null);
    await fetchAuthStatus();
  };

  // --- ADMIN CRUD HANDLERS ---

  const handleSaveClient = async (client: Partial<ClientProfile> & { name: string; phone: string }) => {
    const res = await api.saveClient(client);
    setClients(res.clients);
  };

  const handleDeleteClient = async (clientId: string) => {
    const res = await api.deleteClient(clientId);
    setClients(res.clients);
  };

  const handleSaveOrder = async (
    order: RepairOrder,
    shouldPrintOrOpts: boolean | { shouldPrint?: boolean; sendWhatsAppPdf?: boolean } = false
  ) => {
    const opts =
      typeof shouldPrintOrOpts === 'boolean'
        ? { shouldPrint: shouldPrintOrOpts, sendWhatsAppPdf: false }
        : shouldPrintOrOpts || {};

    const res = await api.saveOrder(order);
    setOrders(res.orders);
    if (Array.isArray(res.clients)) setClients(res.clients);
    setNotifications(res.notifications);
    setShowOrderModal(false);
    setOrderToEdit(null);
    setPreselectedClientForOrder(null);
    setInitialBarcodeForOrder(null);

    if (selectedOrderForDetail && selectedOrderForDetail.id === order.id) {
      setSelectedOrderForDetail(res.order);
    }

    if (opts.shouldPrint) {
      setDocModal({
        isOpen: true,
        type: 'remision_entrada',
        order: res.order
      });
    }

    if (opts.sendWhatsAppPdf && whatsappSession?.status === 'connected') {
      try {
        const totals = calculateOrderTotals(res.order);
        const fields = buildInitialPngRemisionFields(res.order, totals.total, totals.balanceDue);
        const pdf = await generatePngRemisionPdf(fields);
        URL.revokeObjectURL(pdf.blobUrl);
        await handleSendWhatsAppDirect({
          toPhone: res.order.clientPhone,
          clientName: res.order.clientName,
          message: generateWhatsAppMessage('remision_entrada', res.order, undefined, settings),
          category: 'seguimiento',
          referenceNumber: res.order.orderNumber,
          pdfBase64: pdf.base64,
          pdfFileName: pdf.filename,
        });
      } catch {
        // toast already displays WhatsApp dispatch error without discarding saved order
      }
    }
  };

  const handleUpdateOrder = async (updatedOrder: RepairOrder) => {
    const res = await api.updateOrder(updatedOrder);
    setOrders(res.orders);
    if (Array.isArray(res.clients)) setClients(res.clients);
    setInvoices(res.invoices);
    setNotifications(res.notifications);
    setSelectedOrderForDetail(res.order);
  };

  const handleDeleteOrder = async (orderId: string) => {
    const res = await api.deleteOrder(orderId);
    setOrders(res.orders);
    if (selectedOrderForDetail?.id === orderId) {
      setSelectedOrderForDetail(null);
    }
  };

  const handleSaveQuote = async (
    quote: Quote,
    opts?: { sendWhatsAppPdf?: boolean }
  ) => {
    const res = await api.saveQuote(quote);
    setQuotes(res.quotes);
    if (Array.isArray(res.clients)) setClients(res.clients);
    setNotifications(res.notifications);

    if (opts?.sendWhatsAppPdf && whatsappSession?.status === 'connected') {
      try {
        const quoteFields = buildInitialPngQuoteFields({ quote: res.quote, settings });
        const pdf = await generatePngQuotePdf(quoteFields);
        URL.revokeObjectURL(pdf.blobUrl);
        await handleSendWhatsAppDirect({
          toPhone: res.quote.clientPhone,
          clientName: res.quote.clientName,
          message: generateWhatsAppMessage('cotizacion', undefined, res.quote, settings),
          category: 'cotizacion',
          referenceNumber: res.quote.quoteNumber,
          pdfBase64: pdf.base64,
          pdfFileName: pdf.filename,
        });
      } catch {
        // toast already displays WhatsApp dispatch error without discarding saved quote
      }
    }
  };

  const handleDeleteQuote = async (quoteId: string) => {
    const res = await api.deleteQuote(quoteId);
    setQuotes(res.quotes);
  };

  const handleConvertQuoteToOrder = async (quote: Quote) => {
    const res = await api.convertQuoteToOrder(quote.id);
    setOrders(res.orders);
    setQuotes(res.quotes);
    setNotifications(res.notifications);
    setSelectedOrderForDetail(res.order);
  };

  const handleDeleteInvoice = async (invoiceId: string) => {
    const res = await api.deleteInvoice(invoiceId);
    setInvoices(res.invoices);
  };

  const handleSaveMerchandise = async (updatedItems: MerchandiseItem[]) => {
    const res = await api.saveMerchandise(updatedItems);
    setMerchandise(res.merchandise);
  };

  const handleSavePOSSales = async (updatedSales: POSSale[]) => {
    const res = await api.savePOSSales(updatedSales);
    setPOSSales(res.posSales);
    if (Array.isArray(res.clients)) setClients(res.clients);
  };

  const handleSaveService = async (service: ServiceItem) => {
    const res = await api.saveService(service);
    setServices(res.services);
  };

  const handleDeleteService = async (serviceId: string) => {
    const res = await api.deleteService(serviceId);
    setServices(res.services);
  };

  const handleSaveSettings = async (newSettings: WorkshopSettings) => {
    const res = await api.saveSettings(newSettings);
    setSettings(res.settings);
  };

  const handleImportBackup = async (parsed: unknown) => {
    const res = await api.importBackup(parsed);
    applyAdminBootstrap(res.data);
  };

  const handleResetBackup = async () => {
    const res = await api.resetBackup();
    applyAdminBootstrap(res.data);
  };

  const handleMarkAdminNotificationsRead = async () => {
    const res = await api.markAdminNotificationsRead();
    setNotifications(res.notifications);
  };

  // --- WHATSAPP SESSION & DIRECT DISPATCH ---
  const showQuickToast = (title: string, message: string) => {
    const toast: StatusNotification = {
      id: `toast-${Date.now()}`,
      orderNumber: 'WHATSAPP',
      clientName: 'WhatsApp Taller',
      clientPhone: '',
      type: 'status_change',
      title,
      message,
      createdAt: new Date().toISOString(),
      readByAdmin: true,
    };
    setLiveToast(toast);
    setTimeout(() => {
      setLiveToast((curr) => (curr?.id === toast.id ? null : curr));
    }, 5500);
  };

  const handleRefreshWhatsAppStatus = async () => {
    forceReconnectRealtimeWS();
    const res = await api.getWhatsAppStatus();
    applyWhatsAppResponse(res);
  };

  const handleConnectWhatsAppQR = async () => {
    const res = await api.connectWhatsAppQR();
    applyWhatsAppResponse(res);
  };

  const handleConnectWhatsAppPairing = async (phone: string) => {
    const res = await api.connectWhatsAppPairing(phone);
    applyWhatsAppResponse(res);
  };

  const handleLogoutWhatsApp = async () => {
    const res = await api.logoutWhatsApp();
    applyWhatsAppResponse(res);
  };

  const handleRepairWhatsAppSessions = async () => {
    forceReconnectRealtimeWS();
    const res = await api.repairWhatsAppSessions();
    applyWhatsAppResponse(res);
  };

  const handleRepairWhatsAppConnection = async (fullReset = false) => {
    forceReconnectRealtimeWS();
    const [res, bootstrap] = await Promise.all([
      api.repairWhatsAppConnection(fullReset),
      api.getAdminBootstrap().catch(() => null),
    ]);
    applyWhatsAppResponse(res);
    if (bootstrap) {
      applyAdminBootstrap(bootstrap);
    }
  };

  const handleDeleteWhatsAppHistoryItem = async (logId: string) => {
    const res = await api.deleteWhatsAppHistoryItem(logId);
    applyWhatsAppResponse(res);
  };

  const handleClearWhatsAppHistory = async () => {
    const res = await api.clearWhatsAppHistory();
    applyWhatsAppResponse(res);
  };

  const handleSendWhatsAppDirect = async (payload: SendWhatsAppPayload): Promise<WhatsAppDispatchLog> => {
    try {
      const res = await api.sendWhatsAppMessage(payload);
      setWhatsappLogs(res.logs);
      const isDelivered =
        res.log.deliveryStatus === 'delivered' || res.log.deliveryStatus === 'read';
      showQuickToast(
        `WhatsApp (${payload.referenceNumber || payload.category.toUpperCase()})`,
        isDelivered
          ? `Mensaje entregado (✓✓) a ${payload.clientName} (${res.log.toPhone}).`
          : `Aceptado por el servidor (✓) para ${payload.clientName} (${res.log.toPhone}). Revisa el historial para confirmar ✓✓.`
      );
      return res.log;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : 'Error enviando mensaje por WhatsApp.';
      showQuickToast('Error al Enviar WhatsApp', errMsg);
      throw err;
    }
  };

  const handleSendWhatsApp = async (payload: SendWhatsAppPayload): Promise<void> => {
    await handleSendWhatsAppDirect(payload);
  };

  // Auth loading splash
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#070b14] cyber-grid flex flex-col items-center justify-center text-cyan-300 gap-3 font-mono">
        <Cpu className="w-10 h-10 animate-pulse text-cyan-400" />
        <div className="flex items-center gap-2 text-xs">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>INICIALIZANDO TEKNOVANT OS...</span>
        </div>
      </div>
    );
  }

  // Unauthenticated -> Show Admin Login
  if (!currentUser && authStatus) {
    return (
      <LoginView
        authStatus={authStatus}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const lowStockCount = merchandise.filter(m => m.stock <= m.minStock).length;
  const isWhatsAppConnected = whatsappSession?.status === 'connected';

  return (
    <div className="min-h-screen flex flex-col bg-[#070b14] cyber-grid text-zinc-100 selection:bg-cyan-500 selection:text-black">

      {/* Top Navbar */}
      <Navbar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        settings={settings}
        onNewOrder={() => {
          setOrderToEdit(null);
          setPreselectedClientForOrder(null);
          setShowOrderModal(true);
        }}
        ordersCount={orders.filter(o => o.status !== 'entregado' && o.status !== 'cancelado').length}
        clientsCount={clients.length}
        lowStockCount={lowStockCount}
        notifications={notifications}
        onMarkNotificationsRead={handleMarkAdminNotificationsRead}
        user={currentUser}
        onLogout={handleLogout}
        whatsappConnected={isWhatsAppConnected}
        onOpenScanner={() => {
          setQuickScanCode('');
          setShowQuickScan(true);
        }}
      />

      {/* Real-time WebSocket Toast Banner */}
      {liveToast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#0b132b]/95 border border-cyan-400/60 rounded-2xl p-4 shadow-[0_0_30px_rgba(0,242,254,0.35)] backdrop-blur-xl animate-in slide-in-from-bottom-4 print:hidden">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-xl bg-cyan-950 border border-cyan-400/40 text-cyan-300 shrink-0">
                <Bell className="w-4 h-4 animate-bounce" />
              </div>
              <div>
                <div className="text-[10px] font-mono font-bold text-cyan-400 uppercase tracking-wider">
                  ACTUALIZACIÓN EN TIEMPO REAL
                </div>
                <div className="text-xs font-bold text-white mt-0.5">{liveToast.title}</div>
                <p className="text-[11px] text-zinc-300 mt-0.5 leading-snug">{liveToast.message}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLiveToast(null)}
              className="text-zinc-400 hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8">

        {dataLoading && (
          <div className="mb-4 px-4 py-2 rounded-xl bg-cyan-950/50 border border-cyan-500/30 text-cyan-300 text-xs font-mono flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Sincronizando datos del taller con el servidor...</span>
          </div>
        )}

        {/* Dashboard */}
        {currentTab === 'dashboard' && (
          <Dashboard
            orders={orders}
            quotes={quotes}
            settings={settings}
            merchandise={merchandise}
            sales={posSales}
            onNewOrder={() => {
              setOrderToEdit(null);
              setPreselectedClientForOrder(null);
              setShowOrderModal(true);
            }}
            onNewQuote={() => setCurrentTab('quotes')}
            onSelectOrder={(ord) => setSelectedOrderForDetail(ord)}
            onNavigateTab={setCurrentTab}
          />
        )}

        {/* Repair Orders & Entry Remissions */}
        {currentTab === 'orders' && (
          <OrdersView
            orders={orders}
            settings={settings}
            onSelectOrder={(ord, tab) => {
              setSelectedOrderInitialTab(tab || 'tracking');
              setSelectedOrderForDetail(ord);
            }}
            onNewOrder={(code) => {
              setOrderToEdit(null);
              setPreselectedClientForOrder(null);
              setInitialBarcodeForOrder(code || null);
              setShowOrderModal(true);
            }}
            onDeleteOrder={handleDeleteOrder}
            onPrintRemision={(ord) => {
              setDocModal({
                isOpen: true,
                type: 'remision_entrada',
                order: ord
              });
            }}
            onPrintRecibo={(ord) => {
              setDocModal({
                isOpen: true,
                type: 'recibo_entrega',
                order: ord
              });
            }}
            whatsappConnected={isWhatsAppConnected}
            onSendWhatsApp={handleSendWhatsApp}
            scannerEnabled={!hasOverlayModal}
          />
        )}

        {/* Saved Clients Directory */}
        {currentTab === 'clients' && (
          <ClientsView
            clients={clients}
            orders={orders}
            quotes={quotes}
            invoices={invoices}
            settings={settings}
            onSaveClient={handleSaveClient}
            onDeleteClient={handleDeleteClient}
            onNewOrderForClient={(client) => {
              setOrderToEdit(null);
              setPreselectedClientForOrder(client);
              setShowOrderModal(true);
            }}
            onSelectOrder={(ord) => setSelectedOrderForDetail(ord)}
            whatsappConnected={isWhatsAppConnected}
            onSendWhatsApp={handleSendWhatsApp}
          />
        )}

        {/* Field Services & Minisplit Quotes */}
        {currentTab === 'services' && (
          <ServicesView
            services={services}
            settings={settings}
            onSaveService={handleSaveService}
            onDeleteService={handleDeleteService}
            onCreateQuoteFromService={(payload) => {
              setQuoteDraft(payload);
              setCurrentTab('quotes');
            }}
          />
        )}

        {/* Merchandise & Inventory Management */}
        {currentTab === 'inventory' && (
          <InventoryView
            merchandise={merchandise}
            settings={settings}
            onSaveMerchandise={handleSaveMerchandise}
            onNavigateToPOS={() => setCurrentTab('pos')}
            initialBarcodeSearch={inventoryScanHandoff.search ?? null}
            initialCreateBarcode={inventoryScanHandoff.create ?? null}
            onClearInitialBarcode={() => setInventoryScanHandoff({})}
            scannerEnabled={!hasOverlayModal}
          />
        )}

        {/* Point of Sale (POS) & Thermal Ticket */}
        {currentTab === 'pos' && (
          <POSView
            merchandise={merchandise}
            sales={posSales}
            orders={orders}
            clients={clients}
            settings={settings}
            onSaveMerchandise={handleSaveMerchandise}
            onSaveSales={handleSavePOSSales}
            onPrintTicket={(sale) => {
              setTicketModal({
                isOpen: true,
                sale
              });
            }}
            pendingScanProduct={pendingPOSScanProduct}
            onClearPendingScanProduct={() => setPendingPOSScanProduct(null)}
            onOpenOrderFromScan={(ord, tab) => {
              setSelectedOrderInitialTab(tab || 'delivery');
              setSelectedOrderForDetail(ord);
            }}
            scannerEnabled={!hasOverlayModal}
          />
        )}

        {/* Quotes with Dual Claude + Gemini AI Market Pricing */}
        {currentTab === 'quotes' && (
          <QuotesView
            quotes={quotes}
            clients={clients}
            settings={settings}
            onSaveQuote={handleSaveQuote}
            onDeleteQuote={handleDeleteQuote}
            onConvertQuoteToOrder={handleConvertQuoteToOrder}
            onPrintQuote={(q) => {
              setDocModal({
                isOpen: true,
                type: 'cotizacion',
                quote: q
              });
            }}
            initialDraft={quoteDraft}
            onClearDraft={() => setQuoteDraft(null)}
            whatsappConnected={isWhatsAppConnected}
            onSendWhatsApp={handleSendWhatsApp}
          />
        )}

        {/* AI Online Parts Finder */}
        {currentTab === 'parts' && (
          <PartsFinderView
            orders={orders}
            settings={settings}
            onUpdateOrder={handleUpdateOrder}
            initialDraft={partsSearchDraft}
            onClearDraft={() => setPartsSearchDraft(null)}
          />
        )}

        {/* Invoices with List + Grouped by Client View */}
        {currentTab === 'invoices' && (
          <InvoicesView
            invoices={invoices}
            orders={orders}
            settings={settings}
            onPrintInvoice={(inv) => {
              setDocModal({
                isOpen: true,
                type: 'factura',
                invoice: inv
              });
            }}
            onDeleteInvoice={handleDeleteInvoice}
            whatsappConnected={isWhatsAppConnected}
            onSendWhatsApp={handleSendWhatsApp}
          />
        )}

        {/* WhatsApp Linked-Device Session & Direct Dispatch */}
        {currentTab === 'whatsapp' && (
          <WhatsAppSessionView
            session={whatsappSession}
            logs={whatsappLogs}
            settings={settings}
            quotes={quotes}
            invoices={invoices}
            orders={orders}
            onConnectQR={handleConnectWhatsAppQR}
            onConnectPairing={handleConnectWhatsAppPairing}
            onLogout={handleLogoutWhatsApp}
            onRepairSessions={handleRepairWhatsAppSessions}
            onRepairConnection={handleRepairWhatsAppConnection}
            onDeleteHistoryItem={handleDeleteWhatsAppHistoryItem}
            onClearHistory={handleClearWhatsAppHistory}
            onRefreshStatus={handleRefreshWhatsAppStatus}
            onSendDirect={handleSendWhatsAppDirect}
          />
        )}

        {/* Quick Client Order Lookup */}
        {currentTab === 'tracker' && (
          <ClientTrackerView
            orders={orders}
            settings={settings}
            onOpenRemision={(ord) => {
              setDocModal({
                isOpen: true,
                type: 'remision_entrada',
                order: ord,
              });
            }}
          />
        )}

        {/* Workshop Settings */}
        {currentTab === 'settings' && (
          <SettingsView
            settings={settings}
            onSaveSettings={handleSaveSettings}
            onImportBackup={handleImportBackup}
            onResetData={handleResetBackup}
          />
        )}
      </main>

      {/* New / Edit Order Modal */}
      {showOrderModal && (
        <OrderModal
          orderToEdit={orderToEdit}
          initialClient={preselectedClientForOrder}
          initialBarcode={initialBarcodeForOrder}
          clients={clients}
          orders={orders}
          settings={settings}
          whatsappConnected={isWhatsAppConnected}
          onSave={handleSaveOrder}
          onClose={() => {
            setShowOrderModal(false);
            setOrderToEdit(null);
            setPreselectedClientForOrder(null);
            setInitialBarcodeForOrder(null);
          }}
          existingCount={orders.length}
        />
      )}

      {/* Order Detail & Tracking Management Modal */}
      {selectedOrderForDetail && (
        <OrderDetailModal
          key={`${selectedOrderForDetail.id}-${selectedOrderInitialTab}`}
          order={selectedOrderForDetail}
          settings={settings}
          initialTab={selectedOrderInitialTab}
          onUpdateOrder={handleUpdateOrder}
          onDeleteOrder={handleDeleteOrder}
          onOpenDocument={(type, overrideOrder) => {
            setDocModal({
              isOpen: true,
              type,
              order: overrideOrder || selectedOrderForDetail
            });
          }}
          onEditOrder={(ord) => {
            setOrderToEdit(ord);
            setShowOrderModal(true);
          }}
          onClose={() => {
            setSelectedOrderForDetail(null);
            setSelectedOrderInitialTab('tracking');
          }}
          whatsappConnected={isWhatsAppConnected}
          onSendWhatsApp={handleSendWhatsApp}
          onSearchPartForOrder={(ord) => {
            setPartsSearchDraft({
              orderId: ord.id,
              device: `${ord.brand} ${ord.model}`.trim(),
              partQuery: ord.reportedFault || '',
            });
            setSelectedOrderForDetail(null);
            setSelectedOrderInitialTab('tracking');
            setCurrentTab('parts');
          }}
        />
      )}

      {/* PDF Document Print & Download Modal */}
      {docModal.isOpen && (
        <DocumentPrintModal
          type={docModal.type}
          order={docModal.order}
          orders={orders}
          quote={docModal.quote}
          invoice={docModal.invoice}
          settings={settings}
          onUpdateOrder={async (updated) => {
            await handleUpdateOrder(updated);
            setDocModal((prev) => ({ ...prev, order: updated }));
          }}
          onUpdateQuote={async (updatedQuote) => {
            await handleSaveQuote(updatedQuote);
            setDocModal((prev) => ({ ...prev, quote: updatedQuote }));
          }}
          whatsappConnected={isWhatsAppConnected}
          onSendWhatsApp={handleSendWhatsApp}
          onClose={() => setDocModal(prev => ({ ...prev, isOpen: false }))}
        />
      )}

      {/* Thermal POS Ticket Print Modal (58mm / 80mm roll) */}
      {ticketModal.isOpen && (
        <TicketPrintModal
          sale={ticketModal.sale}
          order={ticketModal.order}
          settings={settings}
          onClose={() => setTicketModal({ isOpen: false })}
        />
      )}

      {/* Global Handheld Barcode Quick Scan Modal */}
      {showQuickScan && (
        <QuickScanModal
          initialCode={quickScanCode}
          merchandise={merchandise}
          orders={orders}
          settings={settings}
          onClose={() => {
            setShowQuickScan(false);
            setQuickScanCode('');
          }}
          onOpenOrder={(ord, tab) => {
            setSelectedOrderInitialTab(tab || 'tracking');
            setSelectedOrderForDetail(ord);
          }}
          onCreateOrderWithBarcode={(code) => {
            setOrderToEdit(null);
            setPreselectedClientForOrder(null);
            setInitialBarcodeForOrder(code);
            setShowOrderModal(true);
          }}
          onOpenInventoryWithCode={(code, createNew) => {
            setInventoryScanHandoff(
              createNew ? { search: null, create: code } : { search: code, create: null }
            );
            setCurrentTab('inventory');
          }}
          onSendProductToPOS={(item) => {
            setPendingPOSScanProduct(item);
            setCurrentTab('pos');
          }}
          onPrintOrderLabel={(ord) => {
            setGlobalLabelItems([
              {
                code: getOrderEffectiveBarcode(ord),
                title: `${ord.brand} ${ord.model}`.trim(),
                subtitle: ord.clientName,
                badge: `FOLIO: ${ord.orderNumber}`,
                priceText: STATUS_LABELS[ord.status]?.label,
                footer: ord.serialOrImei ? `IMEI/SN: ${ord.serialOrImei}` : undefined,
              },
            ]);
          }}
          onPrintMerchLabel={(item) => {
            setGlobalLabelItems([
              {
                code: item.sku,
                title: item.name,
                subtitle: item.category,
                badge: `SKU: ${item.sku}`,
                priceText: formatCurrency(item.sellingPrice, settings.currency || '$'),
              },
            ]);
          }}
        />
      )}

      {/* Global Barcode Label Print Modal */}
      {globalLabelItems && (
        <BarcodeLabelModal
          items={globalLabelItems}
          settings={settings}
          onClose={() => setGlobalLabelItems(null)}
        />
      )}

    </div>
  );
}
