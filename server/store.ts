import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type {
  RepairOrder,
  Quote,
  Invoice,
  WorkshopSettings,
  MerchandiseItem,
  POSSale,
  ServiceItem,
  StatusNotification,
  OrderStatus,
  WhatsAppDispatchLog,
  ClientProfile,
} from '../src/types/workshop.ts';
import {
  DEFAULT_SETTINGS,
  SEED_ORDERS,
  SEED_QUOTES,
  SEED_INVOICES,
  SEED_MERCHANDISE,
  SEED_POS_SALES,
  SEED_SERVICES,
} from '../src/utils/storage.ts';

export interface WorkshopDB {
  adminPasswordHash: string | null;
  settings: WorkshopSettings;
  clients: ClientProfile[];
  orders: RepairOrder[];
  quotes: Quote[];
  invoices: Invoice[];
  merchandise: MerchandiseItem[];
  posSales: POSSale[];
  services: ServiceItem[];
  notifications: StatusNotification[];
  whatsappMessages: WhatsAppDispatchLog[];
}

const DATA_DIR = process.env.TEKNOVANT_DATA_DIR
  ? path.resolve(process.env.TEKNOVANT_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'workshop-db.json');

const STATUS_NAMES: Record<OrderStatus, string> = {
  recibido: 'Recibido en Taller',
  diagnostico: 'En Diagnóstico',
  espera_repuesto: 'Espera de Repuestos',
  en_reparacion: 'En Reparación',
  control_calidad: 'Pruebas / QA',
  listo: 'Listo para Entrega',
  entregado: 'Entregado al Cliente',
  cancelado: 'Cancelado',
};

export function normalizePhone(phone: string | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/[^0-9]/g, '');
  // Match last 10 digits when country prefix differs (e.g. +57 315... vs 315...)
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function normalizeEmail(email: string | undefined): string {
  return (email || '').trim().toLowerCase();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function createInitialDB(): WorkshopDB {
  const db: WorkshopDB = {
    adminPasswordHash: null,
    settings: structuredClone(DEFAULT_SETTINGS),
    clients: [],
    orders: structuredClone(SEED_ORDERS),
    quotes: structuredClone(SEED_QUOTES),
    invoices: structuredClone(SEED_INVOICES),
    merchandise: structuredClone(SEED_MERCHANDISE),
    posSales: structuredClone(SEED_POS_SALES),
    services: structuredClone(SEED_SERVICES),
    notifications: [
      {
        id: 'notif-seed-1',
        orderId: 'ord-002',
        orderNumber: 'REC-2026-002',
        clientName: 'Carolina Gómez Herrera',
        clientPhone: '+57 320 654 9988',
        type: 'status_change',
        title: 'Equipo Listo para Entrega',
        message: 'Lenovo ThinkPad T14 Gen 2 superó las pruebas de estrés térmico y está listo para retiro.',
        status: 'listo',
        createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
        readByAdmin: false,
        readByClient: false,
      },
    ],
    whatsappMessages: [],
  };
  seedClientsFromRecords(db);
  return db;
}

let cachedDB: WorkshopDB | null = null;

export function loadDB(): WorkshopDB {
  if (cachedDB) return cachedDB;

  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      cachedDB = createInitialDB();
      saveDB(cachedDB);
      return cachedDB;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<WorkshopDB>;
    const seed = createInitialDB();
    const loadedClients = Array.isArray(parsed.clients) ? parsed.clients : [];
    cachedDB = {
      adminPasswordHash: parsed.adminPasswordHash ?? null,
      settings: {
        ...seed.settings,
        ...(parsed.settings || {}),
        acceptedPaymentMethods: {
          ...seed.settings.acceptedPaymentMethods!,
          ...(parsed.settings?.acceptedPaymentMethods || {}),
        },
      },
      clients: loadedClients,
      orders: Array.isArray(parsed.orders) ? parsed.orders : seed.orders,
      quotes: Array.isArray(parsed.quotes) ? parsed.quotes : seed.quotes,
      invoices: Array.isArray(parsed.invoices) ? parsed.invoices : seed.invoices,
      merchandise: Array.isArray(parsed.merchandise) ? parsed.merchandise : seed.merchandise,
      posSales: Array.isArray(parsed.posSales) ? parsed.posSales : seed.posSales,
      services: Array.isArray(parsed.services) ? parsed.services : seed.services,
      notifications: Array.isArray(parsed.notifications) ? parsed.notifications : seed.notifications,
      whatsappMessages: Array.isArray(parsed.whatsappMessages) ? parsed.whatsappMessages : [],
    };
    if (!Array.isArray(parsed.clients) || (loadedClients.length === 0 && cachedDB.orders.length > 0)) {
      seedClientsFromRecords(cachedDB);
      saveDB(cachedDB);
    }
    return cachedDB;
  } catch (err) {
    console.error('Failed to load workshop DB, falling back to seed:', err);
    cachedDB = createInitialDB();
    return cachedDB;
  }
}

export function saveDB(db: WorkshopDB): void {
  cachedDB = db;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist workshop DB:', err);
  }
}

export function computeOrderTotal(order: RepairOrder): number {
  const partsSubtotal = order.parts.reduce((acc, p) => acc + p.price * p.quantity, 0);
  const subtotal = partsSubtotal + (order.laborCost || 0);
  const taxable = Math.max(0, subtotal - (order.discount || 0));
  const tax = taxable * ((order.taxPercent || 0) / 100);
  return taxable + tax;
}

export function addNotification(
  db: WorkshopDB,
  input: Omit<StatusNotification, 'id' | 'createdAt' | 'readByAdmin' | 'readByClient'>
): StatusNotification {
  const notif: StatusNotification = {
    ...input,
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: new Date().toISOString(),
    readByAdmin: false,
    readByClient: false,
  };
  db.notifications = [notif, ...db.notifications].slice(0, 60);
  return notif;
}

export function getStatusDisplayLabel(status: OrderStatus): string {
  return STATUS_NAMES[status] || status;
}

export function isClientRecordMatch(
  recordPhone: string | undefined,
  recordEmail: string | undefined,
  clientPhone: string | undefined,
  clientEmail: string | undefined
): boolean {
  const targetPhone = normalizePhone(clientPhone);
  const targetEmail = normalizeEmail(clientEmail);
  const recPhone = normalizePhone(recordPhone);
  const recEmail = normalizeEmail(recordEmail);

  if (targetPhone && recPhone && targetPhone === recPhone) {
    return true;
  }
  if (targetEmail && recEmail && targetEmail === recEmail) {
    return true;
  }
  return false;
}

export function verifyClientAccess(
  db: WorkshopDB,
  contact: string,
  folio: string
): {
  matched: boolean;
  displayName: string;
  phone: string;
  email?: string;
} {
  const trimmedContact = contact.trim();
  const trimmedFolio = folio.trim().toLowerCase();
  if (!trimmedContact || !trimmedFolio) {
    return { matched: false, displayName: '', phone: '' };
  }

  const isEmail = trimmedContact.includes('@');
  const normEmail = isEmail ? normalizeEmail(trimmedContact) : '';
  const normPhone = !isEmail ? normalizePhone(trimmedContact) : '';

  const matchContact = (phone?: string, email?: string) => {
    if (isEmail && normEmail) {
      return normalizeEmail(email) === normEmail;
    }
    if (!isEmail && normPhone) {
      return normalizePhone(phone) === normPhone;
    }
    return false;
  };

  const matchedOrder = db.orders.find(
    (o) =>
      o.orderNumber.toLowerCase() === trimmedFolio &&
      matchContact(o.clientPhone, o.clientEmail)
  );
  if (matchedOrder) {
    return {
      matched: true,
      displayName: matchedOrder.clientName,
      phone: matchedOrder.clientPhone,
      email: matchedOrder.clientEmail,
    };
  }

  const matchedQuote = db.quotes.find(
    (q) =>
      q.quoteNumber.toLowerCase() === trimmedFolio &&
      matchContact(q.clientPhone, q.clientEmail)
  );
  if (matchedQuote) {
    return {
      matched: true,
      displayName: matchedQuote.clientName,
      phone: matchedQuote.clientPhone,
      email: matchedQuote.clientEmail,
    };
  }

  const matchedInvoice = db.invoices.find(
    (inv) =>
      inv.invoiceNumber.toLowerCase() === trimmedFolio &&
      matchContact(inv.clientPhone, inv.clientEmail)
  );
  if (matchedInvoice) {
    return {
      matched: true,
      displayName: matchedInvoice.clientName,
      phone: matchedInvoice.clientPhone,
      email: matchedInvoice.clientEmail,
    };
  }

  return { matched: false, displayName: '', phone: '' };
}

export function getClientScopedData(
  db: WorkshopDB,
  phone: string | undefined,
  email: string | undefined
) {
  const orders = db.orders.filter((o) =>
    isClientRecordMatch(o.clientPhone, o.clientEmail, phone, email)
  );
  const quotes = db.quotes.filter((q) =>
    isClientRecordMatch(q.clientPhone, q.clientEmail, phone, email)
  );
  const invoices = db.invoices.filter((inv) =>
    isClientRecordMatch(inv.clientPhone, inv.clientEmail, phone, email)
  );
  const notifications = db.notifications.filter((n) =>
    isClientRecordMatch(n.clientPhone, undefined, phone, email)
  );

  return {
    settings: {
      name: db.settings.name,
      slogan: db.settings.slogan,
      nitRfc: db.settings.nitRfc,
      phone: db.settings.phone,
      whatsapp: db.settings.whatsapp,
      email: db.settings.email,
      address: db.settings.address,
      city: db.settings.city,
      currency: db.settings.currency,
      logoUrl: db.settings.logoUrl,
      defaultWarrantyDays: db.settings.defaultWarrantyDays,
      taxRate: db.settings.taxRate,
      entryTerms: db.settings.entryTerms,
      deliveryTerms: db.settings.deliveryTerms,
      invoiceTerms: db.settings.invoiceTerms,
      ticketTerms: db.settings.ticketTerms,
      ticketFooterNote: db.settings.ticketFooterNote,
      theme: db.settings.theme,
      technicians: [],
      bankName: db.settings.bankName,
      bankAccountType: db.settings.bankAccountType,
      bankAccountNumber: db.settings.bankAccountNumber,
      bankAccountHolder: db.settings.bankAccountHolder,
      bankPaymentNotes: db.settings.bankPaymentNotes,
      cardPaymentNotes: db.settings.cardPaymentNotes,
      acceptedPaymentMethods: db.settings.acceptedPaymentMethods,
      documentFooterNote: db.settings.documentFooterNote,
      compactPrintMode: db.settings.compactPrintMode,
    } as WorkshopSettings,
    orders,
    quotes,
    invoices,
    notifications,
  };
}

export function resetServerDB(): WorkshopDB {
  const existing = loadDB();
  const fresh = createInitialDB();
  fresh.adminPasswordHash = existing.adminPasswordHash;
  saveDB(fresh);
  return fresh;
}

export function getWhatsAppMessageLogs(): WhatsAppDispatchLog[] {
  const db = loadDB();
  return db.whatsappMessages || [];
}

export function appendWhatsAppMessageLog(entry: WhatsAppDispatchLog): WhatsAppDispatchLog[] {
  const db = loadDB();
  const existing = Array.isArray(db.whatsappMessages) ? db.whatsappMessages : [];
  db.whatsappMessages = [entry, ...existing.filter((item) => item.id !== entry.id)].slice(0, 500);
  saveDB(db);
  return db.whatsappMessages;
}

export function updateWhatsAppMessageLogByExternalId(
  externalMessageId: string,
  patch: Partial<WhatsAppDispatchLog>
): boolean {
  const db = loadDB();
  const list = Array.isArray(db.whatsappMessages) ? db.whatsappMessages : [];
  const target = list.find((item) => item.externalMessageId === externalMessageId);
  if (!target) return false;
  Object.assign(target, patch);
  saveDB(db);
  return true;
}

export function deleteWhatsAppMessageLog(logId: string): WhatsAppDispatchLog[] {
  const db = loadDB();
  db.whatsappMessages = (db.whatsappMessages || []).filter((item) => item.id !== logId);
  saveDB(db);
  return db.whatsappMessages;
}

export function clearWhatsAppMessageLogs(): WhatsAppDispatchLog[] {
  const db = loadDB();
  db.whatsappMessages = [];
  saveDB(db);
  return db.whatsappMessages;
}

// -------------------------------------------------------------------
// CLIENT DIRECTORY UPSERT & BACKFILL HELPERS
// -------------------------------------------------------------------
function normalizeDocId(docId: string | undefined): string {
  return (docId || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function isGenericClientName(name: string | undefined): boolean {
  const clean = (name || '').trim().toLowerCase();
  return !clean || clean === 'cliente mostrador' || clean === 'mostrador' || clean === 'n/a' || clean === 'anonimo' || clean === 'anónimo';
}

export interface ClientUpsertInput {
  id?: string;
  name?: string;
  phone?: string;
  email?: string;
  docId?: string;
  address?: string;
  notes?: string;
  visitAt?: string;
}

export function upsertClientProfile(
  db: WorkshopDB,
  input: ClientUpsertInput
): ClientProfile | null {
  const rawName = (input.name || '').trim();
  const rawPhone = (input.phone || '').trim();
  const rawEmail = (input.email || '').trim();
  const rawDocId = (input.docId || '').trim();
  const rawAddress = (input.address || '').trim();
  const rawNotes = (input.notes || '').trim();

  if (isGenericClientName(rawName) && !rawPhone && !rawEmail) {
    return null;
  }
  if (!rawName && !rawPhone) {
    return null;
  }

  if (!Array.isArray(db.clients)) {
    db.clients = [];
  }

  const normPhone = normalizePhone(rawPhone);
  const normEmail = normalizeEmail(rawEmail);
  const normDoc = normalizeDocId(rawDocId);
  const normName = rawName.toLowerCase();

  let matchIndex = -1;
  if (input.id) {
    matchIndex = db.clients.findIndex((c) => c.id === input.id);
  }
  if (matchIndex === -1 && normPhone.length >= 6) {
    matchIndex = db.clients.findIndex((c) => normalizePhone(c.phone) === normPhone);
  }
  if (matchIndex === -1 && normEmail) {
    matchIndex = db.clients.findIndex((c) => normalizeEmail(c.email) === normEmail);
  }
  if (matchIndex === -1 && normDoc.length >= 4) {
    matchIndex = db.clients.findIndex((c) => normalizeDocId(c.docId) === normDoc);
  }
  if (matchIndex === -1 && normName && !isGenericClientName(rawName)) {
    matchIndex = db.clients.findIndex((c) => {
      if (c.name.trim().toLowerCase() !== normName) return false;
      const existingPhone = normalizePhone(c.phone);
      return !existingPhone || !normPhone || existingPhone === normPhone;
    });
  }

  const nowIso = new Date().toISOString();
  const visitIso = input.visitAt && !Number.isNaN(new Date(input.visitAt).getTime())
    ? new Date(input.visitAt).toISOString()
    : nowIso;

  if (matchIndex >= 0) {
    const existing = db.clients[matchIndex];
    const updated: ClientProfile = {
      ...existing,
      name: !isGenericClientName(rawName) ? rawName : existing.name,
      phone: rawPhone || existing.phone,
      email: rawEmail || existing.email,
      docId: rawDocId || existing.docId,
      address: rawAddress || existing.address,
      notes: rawNotes || existing.notes,
      updatedAt: nowIso,
      lastVisitAt:
        new Date(visitIso).getTime() > new Date(existing.lastVisitAt || 0).getTime()
          ? visitIso
          : existing.lastVisitAt || visitIso,
    };
    db.clients.splice(matchIndex, 1);
    db.clients.unshift(updated);
    return updated;
  }

  const created: ClientProfile = {
    id: input.id || `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: !isGenericClientName(rawName) ? rawName : rawPhone,
    phone: rawPhone,
    email: rawEmail || undefined,
    docId: rawDocId || undefined,
    address: rawAddress || undefined,
    notes: rawNotes || undefined,
    createdAt: visitIso,
    updatedAt: nowIso,
    lastVisitAt: visitIso,
  };
  db.clients.unshift(created);
  return created;
}

export function seedClientsFromRecords(db: WorkshopDB): void {
  if (!Array.isArray(db.clients)) {
    db.clients = [];
  }
  // Index oldest to newest so most recent clients bubble up naturally
  const orderedOrders = [...(db.orders || [])].reverse();
  for (const ord of orderedOrders) {
    upsertClientProfile(db, {
      name: ord.clientName,
      phone: ord.clientPhone,
      email: ord.clientEmail,
      docId: ord.clientDocId,
      address: ord.clientAddress,
      visitAt: ord.createdAt,
    });
  }
  const orderedQuotes = [...(db.quotes || [])].reverse();
  for (const q of orderedQuotes) {
    upsertClientProfile(db, {
      name: q.clientName,
      phone: q.clientPhone,
      email: q.clientEmail,
      visitAt: q.createdAt,
    });
  }
  const orderedInvoices = [...(db.invoices || [])].reverse();
  for (const inv of orderedInvoices) {
    upsertClientProfile(db, {
      name: inv.clientName,
      phone: inv.clientPhone,
      email: inv.clientEmail,
      docId: inv.clientDocId,
      address: inv.clientAddress,
      visitAt: inv.createdAt,
    });
  }
  const orderedSales = [...(db.posSales || [])].reverse();
  for (const sale of orderedSales) {
    upsertClientProfile(db, {
      name: sale.clientName,
      phone: sale.clientPhone,
      docId: sale.clientDocId,
      visitAt: sale.createdAt,
    });
  }
}
