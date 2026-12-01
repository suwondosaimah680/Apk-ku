import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  BackupPayload,
  CartDraft,
  Category,
  Customer,
  Expense,
  MediaBlobRecord,
  Product,
  Purchase,
  SerializedMedia,
  Shift,
  StockMovement,
  StoreSettings,
  Supplier,
  Transaction,
  User,
} from '../types/pos';
import { generateId } from '../utils/format';

export const DB_NAME = 'sip_mart_pos_offline_db';
export const DB_VERSION = 2;

export interface SipMartDBSchema extends DBSchema {
  products: {
    key: string;
    value: Product;
    indexes: {
      'by-barcode': string;
      'by-code': string;
      'by-category': string;
    };
  };
  categories: {
    key: string;
    value: Category;
  };
  mediaBlobs: {
    key: string;
    value: MediaBlobRecord;
  };
  transactions: {
    key: string;
    value: Transaction;
    indexes: {
      'by-txNumber': string;
      'by-createdAt': string;
    };
  };
  stockMovements: {
    key: string;
    value: StockMovement;
    indexes: {
      'by-productId': string;
      'by-createdAt': string;
    };
  };
  suppliers: {
    key: string;
    value: Supplier;
  };
  purchases: {
    key: string;
    value: Purchase;
    indexes: {
      'by-createdAt': string;
    };
  };
  shifts: {
    key: string;
    value: Shift;
    indexes: {
      'by-status': string;
    };
  };
  expenses: {
    key: string;
    value: Expense;
    indexes: {
      'by-date': string;
    };
  };
  users: {
    key: string;
    value: User;
    indexes: {
      'by-username': string;
    };
  };
  settings: {
    key: string;
    value: StoreSettings;
  };
  cartDraft: {
    key: string;
    value: CartDraft;
  };
  customers: {
    key: string;
    value: Customer;
    indexes: {
      'by-code': string;
      'by-phone': string;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<SipMartDBSchema>> | null = null;

export function getDB(): Promise<IDBPDatabase<SipMartDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<SipMartDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('products')) {
          const store = db.createObjectStore('products', { keyPath: 'id' });
          store.createIndex('by-barcode', 'barcode', { unique: false });
          store.createIndex('by-code', 'code', { unique: false });
          store.createIndex('by-category', 'categoryId', { unique: false });
        }
        if (!db.objectStoreNames.contains('categories')) {
          db.createObjectStore('categories', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('mediaBlobs')) {
          db.createObjectStore('mediaBlobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('transactions')) {
          const store = db.createObjectStore('transactions', { keyPath: 'id' });
          store.createIndex('by-txNumber', 'txNumber', { unique: true });
          store.createIndex('by-createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('stockMovements')) {
          const store = db.createObjectStore('stockMovements', { keyPath: 'id' });
          store.createIndex('by-productId', 'productId', { unique: false });
          store.createIndex('by-createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('suppliers')) {
          db.createObjectStore('suppliers', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('purchases')) {
          const store = db.createObjectStore('purchases', { keyPath: 'id' });
          store.createIndex('by-createdAt', 'createdAt', { unique: false });
        }
        if (!db.objectStoreNames.contains('shifts')) {
          const store = db.createObjectStore('shifts', { keyPath: 'id' });
          store.createIndex('by-status', 'status', { unique: false });
        }
        if (!db.objectStoreNames.contains('expenses')) {
          const store = db.createObjectStore('expenses', { keyPath: 'id' });
          store.createIndex('by-date', 'date', { unique: false });
        }
        if (!db.objectStoreNames.contains('users')) {
          const store = db.createObjectStore('users', { keyPath: 'id' });
          store.createIndex('by-username', 'username', { unique: true });
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('cartDraft')) {
          db.createObjectStore('cartDraft', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('customers')) {
          const store = db.createObjectStore('customers', { keyPath: 'id' });
          store.createIndex('by-code', 'code', { unique: false });
          store.createIndex('by-phone', 'phone', { unique: false });
        }
      },
    });
  }
  return dbPromise;
}

export function createDefaultSettings(): StoreSettings {
  return {
    id: 'store_settings',
    storeName: 'SIP MART',
    storeAddress: '',
    storePhone: '',
    logoBlobId: null,
    txNumberPrefix: 'TRX',
    dateFormat: 'dd/MM/yyyy',
    receiptSize: '80mm',
    receiptFooter: 'Terima kasih telah berbelanja di toko kami!',
    taxEnabled: false,
    taxRate: 11,
    allowItemDiscount: true,
    allowTxDiscount: true,
    defaultMinStock: 5,
    autoPrintReceipt: false,
    customPaymentMethods: ['QRIS Manual', 'Kartu Debit/Kredit'],
    deviceId: `DEV-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    compactMode: false,
    printerType: 'ble_escpos',
    thermalPaperWidth: '58mm',
    printerCopies: 1,
    printerPrintLogo: true,
    printerAutoCut: true,
    savedPrinterId: null,
    savedPrinterName: null,
    savedPrinterAddress: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function getOrInitSettings(): Promise<StoreSettings> {
  const db = await getDB();
  const existing = await db.get('settings', 'store_settings');
  const defaults = createDefaultSettings();
  if (existing) return { ...defaults, ...existing };
  await db.put('settings', defaults);
  return defaults;
}

export async function saveSettings(settings: StoreSettings): Promise<StoreSettings> {
  const db = await getDB();
  const updated: StoreSettings = {
    ...settings,
    id: 'store_settings',
    updatedAt: new Date().toISOString(),
  };
  await db.put('settings', updated);
  return updated;
}

export async function saveMediaBlob(blob: Blob, existingId?: string | null): Promise<string> {
  const db = await getDB();
  const id = existingId || generateId('media');
  await db.put('mediaBlobs', {
    id,
    blob,
    mimeType: blob.type || 'image/png',
    updatedAt: new Date().toISOString(),
  });
  return id;
}

export async function getMediaBlob(id: string): Promise<MediaBlobRecord | undefined> {
  const db = await getDB();
  return db.get('mediaBlobs', id);
}

export async function deleteMediaBlob(id: string): Promise<void> {
  const db = await getDB();
  await db.delete('mediaBlobs', id);
}

export async function getCartDraft(): Promise<CartDraft> {
  const db = await getDB();
  const draft = await db.get('cartDraft', 'active_cart');
  if (draft) return draft;
  return {
    id: 'active_cart',
    items: [],
    txDiscountType: 'amount',
    txDiscountValue: 0,
    customerId: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function saveCartDraft(draft: Omit<CartDraft, 'id' | 'updatedAt'>): Promise<void> {
  const db = await getDB();
  await db.put('cartDraft', {
    id: 'active_cart',
    items: draft.items,
    txDiscountType: draft.txDiscountType,
    txDiscountValue: draft.txDiscountValue,
    customerId: draft.customerId ?? null,
    updatedAt: new Date().toISOString(),
  });
}

export async function clearCartDraft(): Promise<void> {
  const db = await getDB();
  await db.put('cartDraft', {
    id: 'active_cart',
    items: [],
    txDiscountType: 'amount',
    txDiscountValue: 0,
    customerId: null,
    updatedAt: new Date().toISOString(),
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('Gagal membaca blob media'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackMime = 'image/png'): Blob {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Format data gambar backup tidak valid.');
  }
  const mime = match[1] || fallbackMime;
  const binStr = atob(match[2]);
  const len = binStr.length;
  const arr = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    arr[i] = binStr.charCodeAt(i);
  }
  return new Blob([arr], { type: mime });
}

export async function createBackupPayload(
  scope: BackupPayload['scope']
): Promise<BackupPayload> {
  const db = await getDB();
  const settings = await getOrInitSettings();

  const payload: BackupPayload = {
    app: 'SIP_MART_POS_OFFLINE',
    schemaVersion: DB_VERSION,
    exportedAt: new Date().toISOString(),
    scope,
    deviceId: settings.deviceId,
    data: {},
  };

  if (scope === 'all' || scope === 'products') {
    payload.data.products = await db.getAll('products');
    payload.data.categories = await db.getAll('categories');
    const blobs = await db.getAll('mediaBlobs');
    const serialized: SerializedMedia[] = [];
    for (const item of blobs) {
      serialized.push({
        id: item.id,
        mimeType: item.mimeType,
        dataUrl: await blobToDataUrl(item.blob),
        updatedAt: item.updatedAt,
      });
    }
    payload.data.media = serialized;
  }

  if (scope === 'all' || scope === 'transactions') {
    payload.data.transactions = await db.getAll('transactions');
  }

  if (scope === 'all' || scope === 'stock') {
    payload.data.stockMovements = await db.getAll('stockMovements');
  }

  if (scope === 'all' || scope === 'suppliers') {
    payload.data.suppliers = await db.getAll('suppliers');
    payload.data.purchases = await db.getAll('purchases');
  }

  if (scope === 'all' || scope === 'settings') {
    payload.data.settings = settings;
  }

  if (scope === 'all') {
    payload.data.shifts = await db.getAll('shifts');
    payload.data.expenses = await db.getAll('expenses');
    payload.data.users = await db.getAll('users');
    payload.data.customers = await db.getAll('customers');
  }

  return payload;
}

export function validateBackupPayload(raw: unknown): BackupPayload {
  if (!raw || typeof raw !== 'object') {
    throw new Error('File backup tidak valid atau bukan format JSON object.');
  }
  const obj = raw as Partial<BackupPayload>;
  if (obj.app !== 'SIP_MART_POS_OFFLINE') {
    throw new Error('File ini bukan file backup resmi SIP MART POS OFFLINE.');
  }
  if (!obj.data || typeof obj.data !== 'object') {
    throw new Error('Struktur data di dalam file backup kosong atau rusak.');
  }
  return obj as BackupPayload;
}

export async function restoreBackupPayload(payload: BackupPayload): Promise<void> {
  const db = await getDB();
  const { data, scope } = payload;

  const storesToClear: Array<
    | 'products'
    | 'categories'
    | 'mediaBlobs'
    | 'transactions'
    | 'stockMovements'
    | 'suppliers'
    | 'purchases'
    | 'shifts'
    | 'expenses'
    | 'users'
    | 'settings'
    | 'customers'
  > = [];

  if (scope === 'all' || scope === 'products') {
    storesToClear.push('products', 'categories', 'mediaBlobs');
  }
  if (scope === 'all' || scope === 'transactions') {
    storesToClear.push('transactions');
  }
  if (scope === 'all' || scope === 'stock') {
    storesToClear.push('stockMovements');
  }
  if (scope === 'all' || scope === 'suppliers') {
    storesToClear.push('suppliers', 'purchases');
  }
  if (scope === 'all' || scope === 'settings') {
    storesToClear.push('settings');
  }
  if (scope === 'all') {
    storesToClear.push('shifts', 'expenses', 'users', 'customers');
  }

  const uniqueStores = Array.from(new Set(storesToClear));
  if (uniqueStores.length === 0) {
    throw new Error('Tidak ada data yang dipilih untuk dipulihkan.');
  }

  // Convert media before opening IndexedDB transaction (since async FileReader/Blob ops shouldn't stall IDB tx)
  const decodedBlobs: MediaBlobRecord[] = [];
  if (data.media && Array.isArray(data.media)) {
    for (const m of data.media) {
      if (m && m.id && m.dataUrl) {
        decodedBlobs.push({
          id: m.id,
          blob: dataUrlToBlob(m.dataUrl, m.mimeType),
          mimeType: m.mimeType || 'image/png',
          updatedAt: m.updatedAt || new Date().toISOString(),
        });
      }
    }
  }

  const tx = db.transaction(uniqueStores, 'readwrite');

  try {
    for (const storeName of uniqueStores) {
      await tx.objectStore(storeName).clear();
    }

    if (data.categories) {
      for (const c of data.categories) await tx.objectStore('categories').put(c);
    }
    if (data.products) {
      for (const p of data.products) await tx.objectStore('products').put(p);
    }
    for (const b of decodedBlobs) {
      await tx.objectStore('mediaBlobs').put(b);
    }
    if (data.transactions) {
      for (const t of data.transactions) await tx.objectStore('transactions').put(t);
    }
    if (data.stockMovements) {
      for (const sm of data.stockMovements) await tx.objectStore('stockMovements').put(sm);
    }
    if (data.suppliers) {
      for (const sup of data.suppliers) await tx.objectStore('suppliers').put(sup);
    }
    if (data.purchases) {
      for (const pur of data.purchases) await tx.objectStore('purchases').put(pur);
    }
    if (data.shifts) {
      for (const sh of data.shifts) await tx.objectStore('shifts').put(sh);
    }
    if (data.expenses) {
      for (const ex of data.expenses) await tx.objectStore('expenses').put(ex);
    }
    if (data.users) {
      for (const u of data.users) await tx.objectStore('users').put(u);
    }
    if (data.customers) {
      for (const cust of data.customers) await tx.objectStore('customers').put(cust);
    }
    if (data.settings) {
      await tx.objectStore('settings').put({ ...data.settings, id: 'store_settings' });
    }

    await tx.done;
  } catch (err) {
    try {
      tx.abort();
    } catch {
      // ignore if already aborted
    }
    throw err;
  }
}
