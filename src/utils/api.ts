import type {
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
} from '../types/workshop';

// Keep auth token strictly in JS memory (never localStorage or sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs, signal: externalSignal, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});
  if (!headers.has('Content-Type') && fetchOptions.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  let timeoutController: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;

  if (timeoutMs && timeoutMs > 0) {
    timeoutController = new AbortController();
    if (externalSignal) {
      if (externalSignal.aborted) {
        timeoutController.abort();
      } else {
        externalSignal.addEventListener('abort', () => timeoutController?.abort(), { once: true });
      }
    }
    timer = setTimeout(() => {
      timedOut = true;
      timeoutController?.abort();
    }, timeoutMs);
  }

  try {
    const response = await fetch(path, {
      ...fetchOptions,
      headers,
      signal: timeoutController ? timeoutController.signal : externalSignal,
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `Error del servidor (${response.status})`);
    }
    const contentType = response.headers.get('content-type') || '';
    if (response.status !== 204 && !contentType.includes('application/json')) {
      throw new Error('Respuesta inesperada del servidor (se esperaba JSON).');
    }
    const data = await response.json().catch(() => {
      throw new Error('Respuesta JSON inválida del servidor.');
    });
    return data as T;
  } catch (err: unknown) {
    if (timedOut) {
      throw new Error('La consulta tardó demasiado tiempo en responder. Intenta de nuevo.');
    }
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export interface AuthStatusResponse {
  adminConfigured: boolean;
  requiresFirstTimeSetup: boolean;
  branding: {
    name: string;
    slogan: string;
    logoUrl: string;
    phone: string;
    whatsapp: string;
    city: string;
  };
}

export interface AdminBootstrapPayload {
  settings: WorkshopSettings;
  clients?: ClientProfile[];
  orders: RepairOrder[];
  quotes: Quote[];
  invoices: Invoice[];
  merchandise: MerchandiseItem[];
  posSales: POSSale[];
  services: ServiceItem[];
  notifications: StatusNotification[];
}

export type AIProviderId =
  | 'gemini'
  | 'claude'
  | 'openai'
  | 'groq'
  | 'openrouter'
  | 'deepseek'
  | 'custom';

export interface AIProvidersStatus {
  gemini: boolean;
  claude: boolean;
  openai: boolean;
  groq: boolean;
  openrouter: boolean;
  deepseek: boolean;
  custom: boolean;
  availableProviders: AIProviderId[];
  defaultProvider: AIProviderId | 'none';
}

export interface PartsSearchRequest {
  device: string;
  partType?: string;
  partQuery?: string;
  qualityPreference?: string;
  urgency?: 'urgente' | 'normal' | 'economica';
  region?: string;
  city?: string;
  currency?: string;
  workshopName?: string;
  provider?: 'auto' | AIProviderId;
}

export interface PartSupplierOption {
  storeName: string;
  storeType?: string;
  listingTitle: string;
  qualityGrade?: string;
  partCost: number;
  shippingCost: number;
  totalCost: number;
  deliveryDaysMin?: number;
  deliveryDaysMax?: number;
  deliveryTimeLabel: string;
  speedTier?: 'mismo_dia' | 'express_24_48h' | 'rapido_3_5d' | 'importacion';
  compatibilityStatus?: 'compatible' | 'verificar_version' | 'riesgo';
  compatibilityNote?: string;
  searchUrl?: string;
  isExactProductUrl?: boolean;
  priceVerified?: boolean;
  highlights?: string[];
}

export interface PartsSearchAnalysis {
  partTitle: string;
  deviceNormalized?: string;
  regionUsed?: string;
  currencyLabel?: string;
  marketOverview?: string;
  searchGrounded?: boolean;
  fastestRecommendation?: {
    supplierName: string;
    listingTitle?: string;
    deliveryEstimate: string;
    estimatedTotalCost: number;
    reason?: string;
    actionTip?: string;
  };
  compatibilitySummary?: {
    status: 'compatible' | 'verificar_version' | 'riesgo';
    confidenceLabel?: string;
    subModelsToCheck?: string[];
    technicalNotes?: string[];
  };
  suppliers: PartSupplierOption[];
  localAlternativesTip?: string;
  buyingWarnings?: string[];
}

export interface PartsSearchResponse {
  partsAnalysis: PartsSearchAnalysis;
  sources?: { title: string; url: string; isDirectProduct?: boolean }[];
  searchGrounded?: boolean;
  providerUsed?: AIProviderId;
  modelUsed?: string;
  generatedAt?: string;
}

export interface PartsSearchDraft {
  orderId?: string;
  device?: string;
  partType?: string;
  partQuery?: string;
}

export const api = {
  // Auth
  getAuthStatus: () => apiRequest<AuthStatusResponse>('/api/auth/status'),

  setupAdmin: async (password: string) => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/admin/setup', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setAuthToken(res.token);
    return res.user;
  },

  loginAdmin: async (password: string) => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/api/auth/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
    setAuthToken(res.token);
    return res.user;
  },

  logout: async () => {
    try {
      if (inMemoryToken) {
        await apiRequest<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
      }
    } finally {
      setAuthToken(null);
    }
  },

  // Admin Data
  getAdminBootstrap: () => apiRequest<AdminBootstrapPayload>('/api/admin/bootstrap'),

  getClients: () => apiRequest<{ clients: ClientProfile[] }>('/api/clients'),

  saveClient: (client: Partial<ClientProfile> & { name: string; phone: string }) =>
    apiRequest<{ client: ClientProfile; clients: ClientProfile[] }>('/api/clients', {
      method: 'POST',
      body: JSON.stringify(client),
    }),

  deleteClient: (clientId: string) =>
    apiRequest<{ ok: boolean; clients: ClientProfile[] }>(`/api/clients/${encodeURIComponent(clientId)}`, {
      method: 'DELETE',
    }),

  saveOrder: (order: RepairOrder) =>
    apiRequest<{
      order: RepairOrder;
      orders: RepairOrder[];
      clients?: ClientProfile[];
      notifications: StatusNotification[];
    }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify(order),
    }),

  updateOrder: (order: RepairOrder) =>
    apiRequest<{
      order: RepairOrder;
      orders: RepairOrder[];
      clients?: ClientProfile[];
      invoices: Invoice[];
      notifications: StatusNotification[];
    }>(`/api/orders/${encodeURIComponent(order.id)}`, {
      method: 'PUT',
      body: JSON.stringify(order),
    }),

  deleteOrder: (orderId: string) =>
    apiRequest<{ ok: boolean; orders: RepairOrder[] }>(`/api/orders/${encodeURIComponent(orderId)}`, {
      method: 'DELETE',
    }),

  saveQuote: (quote: Quote) =>
    apiRequest<{
      quote: Quote;
      quotes: Quote[];
      clients?: ClientProfile[];
      notifications: StatusNotification[];
    }>('/api/quotes', {
      method: 'POST',
      body: JSON.stringify(quote),
    }),

  deleteQuote: (quoteId: string) =>
    apiRequest<{ ok: boolean; quotes: Quote[] }>(`/api/quotes/${encodeURIComponent(quoteId)}`, {
      method: 'DELETE',
    }),

  convertQuoteToOrder: (quoteId: string) =>
    apiRequest<{
      order: RepairOrder;
      orders: RepairOrder[];
      quotes: Quote[];
      notifications: StatusNotification[];
    }>(`/api/quotes/${encodeURIComponent(quoteId)}/convert`, {
      method: 'POST',
    }),

  saveInvoice: (invoice: Invoice) =>
    apiRequest<{ invoice: Invoice; invoices: Invoice[]; clients?: ClientProfile[] }>('/api/invoices', {
      method: 'POST',
      body: JSON.stringify(invoice),
    }),

  deleteInvoice: (invoiceId: string) =>
    apiRequest<{ ok: boolean; invoices: Invoice[] }>(`/api/invoices/${encodeURIComponent(invoiceId)}`, {
      method: 'DELETE',
    }),

  saveMerchandise: (items: MerchandiseItem[]) =>
    apiRequest<{ merchandise: MerchandiseItem[] }>('/api/merchandise', {
      method: 'PUT',
      body: JSON.stringify({ items }),
    }),

  savePOSSales: (sales: POSSale[]) =>
    apiRequest<{ posSales: POSSale[]; clients?: ClientProfile[] }>('/api/pos/sales', {
      method: 'PUT',
      body: JSON.stringify({ sales }),
    }),

  saveService: (service: ServiceItem) =>
    apiRequest<{ service: ServiceItem; services: ServiceItem[] }>('/api/services', {
      method: 'POST',
      body: JSON.stringify(service),
    }),

  deleteService: (serviceId: string) =>
    apiRequest<{ ok: boolean; services: ServiceItem[] }>(`/api/services/${encodeURIComponent(serviceId)}`, {
      method: 'DELETE',
    }),

  saveSettings: (settings: WorkshopSettings) =>
    apiRequest<{ settings: WorkshopSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),

  markAdminNotificationsRead: () =>
    apiRequest<{ notifications: StatusNotification[] }>('/api/notifications/read', {
      method: 'POST',
    }),

  importBackup: (parsedData: unknown) =>
    apiRequest<{ ok: boolean; data: AdminBootstrapPayload }>('/api/backup/import', {
      method: 'POST',
      body: JSON.stringify(parsedData),
    }),

  resetBackup: () =>
    apiRequest<{ ok: boolean; data: AdminBootstrapPayload }>('/api/backup/reset', {
      method: 'POST',
    }),

  // AI Market Quote (Universal Multi-Provider)
  getAIProviders: () => apiRequest<AIProvidersStatus>('/api/ai/providers'),

  requestMarketQuote: (payload: {
    query: string;
    category?: string;
    device?: string;
    region?: string;
    currency?: string;
    knownPartCost?: number | null;
    workshopName?: string;
    provider?: 'auto' | AIProviderId;
  }) =>
    apiRequest<{
      quoteAnalysis: unknown;
      sources?: { title: string; url: string }[];
      providerUsed?: AIProviderId;
      modelUsed?: string;
      generatedAt?: string;
    }>('/api/ai/market-quote', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 45_000,
    }),

  searchOnlineParts: (payload: PartsSearchRequest, signal?: AbortSignal) =>
    apiRequest<PartsSearchResponse>('/api/ai/parts-search', {
      method: 'POST',
      body: JSON.stringify(payload),
      timeoutMs: 45_000,
      signal,
    }),

  // WhatsApp Linked-Device Session & Direct Messaging (Admin Only)
  getWhatsAppStatus: () =>
    apiRequest<{ session: WhatsAppSessionState; logs: WhatsAppDispatchLog[] }>('/api/whatsapp/status'),

  connectWhatsAppQR: () =>
    apiRequest<{ session: WhatsAppSessionState; logs: WhatsAppDispatchLog[] }>('/api/whatsapp/connect/qr', {
      method: 'POST',
    }),

  connectWhatsAppPairing: (phone: string) =>
    apiRequest<{ session: WhatsAppSessionState; logs: WhatsAppDispatchLog[] }>('/api/whatsapp/connect/pairing', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),

  logoutWhatsApp: () =>
    apiRequest<{ session: WhatsAppSessionState; logs: WhatsAppDispatchLog[] }>('/api/whatsapp/logout', {
      method: 'POST',
    }),

  repairWhatsAppSessions: () =>
    apiRequest<{ session: WhatsAppSessionState; logs: WhatsAppDispatchLog[] }>('/api/whatsapp/repair-sessions', {
      method: 'POST',
    }),

  repairWhatsAppConnection: (fullReset = false) =>
    apiRequest<{ session: WhatsAppSessionState; logs: WhatsAppDispatchLog[] }>('/api/whatsapp/repair-connection', {
      method: 'POST',
      body: JSON.stringify({ fullReset }),
    }),

  deleteWhatsAppHistoryItem: (logId: string) =>
    apiRequest<{ session: WhatsAppSessionState; logs: WhatsAppDispatchLog[] }>(
      `/api/whatsapp/history/${encodeURIComponent(logId)}`,
      { method: 'DELETE' }
    ),

  clearWhatsAppHistory: () =>
    apiRequest<{ session: WhatsAppSessionState; logs: WhatsAppDispatchLog[] }>('/api/whatsapp/history', {
      method: 'DELETE',
    }),

  sendWhatsAppMessage: (payload: {
    toPhone: string;
    clientName: string;
    message: string;
    category: 'cotizacion' | 'factura' | 'seguimiento' | 'manual';
    referenceNumber?: string;
    pdfBase64?: string;
    pdfFileName?: string;
  }) =>
    apiRequest<{ ok: boolean; log: WhatsAppDispatchLog; logs: WhatsAppDispatchLog[] }>('/api/whatsapp/send', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

export interface WSMessage {
  type: 'connected' | 'pong' | 'notification' | 'admin:sync' | 'whatsapp:status';
  notification?: StatusNotification;
  data?: AdminBootstrapPayload;
  whatsapp?: WhatsAppSessionState;
  whatsappLogs?: WhatsAppDispatchLog[];
}

let activeReconnectTrigger: (() => void) | null = null;

export function forceReconnectRealtimeWS(): void {
  activeReconnectTrigger?.();
}

export function connectRealtimeWS(
  onMessage: (msg: WSMessage) => void
): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  let lastActivityAt = Date.now();

  const clearTimers = () => {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
  };

  const connect = () => {
    if (closed || !inMemoryToken) return;
    clearTimers();
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      try {
        ws.close();
      } catch {
        // ignore close errors
      }
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(inMemoryToken)}`;
    const currentWs = new WebSocket(url);
    ws = currentWs;
    lastActivityAt = Date.now();

    currentWs.onopen = () => {
      if (closed || ws !== currentWs) return;
      lastActivityAt = Date.now();
      heartbeatTimer = setInterval(() => {
        if (closed || ws !== currentWs) return;
        // Chrome throttles background-tab setInterval timers up to ~60s; allow 120s before declaring stale
        if (Date.now() - lastActivityAt > 120_000) {
          try {
            currentWs.close();
          } catch {
            // trigger onclose reconnect
          }
          return;
        }
        if (currentWs.readyState === WebSocket.OPEN) {
          try {
            currentWs.send(JSON.stringify({ type: 'ping' }));
          } catch {
            try {
              currentWs.close();
            } catch {
              // ignore
            }
          }
        }
      }, 25_000);
    };

    currentWs.onmessage = (event) => {
      lastActivityAt = Date.now();
      try {
        const parsed = JSON.parse(event.data) as WSMessage;
        if (parsed.type === 'pong') return;
        onMessage(parsed);
      } catch {
        // ignore malformed WS frames
      }
    };

    currentWs.onerror = () => {
      if (currentWs.readyState === WebSocket.OPEN || currentWs.readyState === WebSocket.CONNECTING) {
        try {
          currentWs.close();
        } catch {
          // ignore
        }
      }
    };

    currentWs.onclose = () => {
      if (ws === currentWs) {
        clearTimers();
        if (!closed && inMemoryToken) {
          retryTimer = setTimeout(connect, 2500);
        }
      }
    };
  };

  const handleOnline = () => {
    if (!closed && inMemoryToken) {
      connect();
    }
  };

  const handleVisibility = () => {
    if (document.visibilityState !== 'visible' || closed || !inMemoryToken) return;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connect();
      return;
    }
    try {
      ws.send(JSON.stringify({ type: 'ping' }));
    } catch {
      connect();
    }
  };

  activeReconnectTrigger = () => {
    if (!closed && inMemoryToken) {
      connect();
    }
  };

  window.addEventListener('online', handleOnline);
  document.addEventListener('visibilitychange', handleVisibility);
  connect();

  return () => {
    closed = true;
    activeReconnectTrigger = null;
    window.removeEventListener('online', handleOnline);
    document.removeEventListener('visibilitychange', handleVisibility);
    clearTimers();
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close();
    }
  };
}
