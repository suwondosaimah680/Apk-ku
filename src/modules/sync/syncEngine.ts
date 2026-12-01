import type { SyncPacket, Transaction } from '../../types/pos';
import { getDB, getOrInitSettings } from '../../db/database';
import { generateId } from '../../utils/format';

export async function buildSyncPacket(sinceIso?: string): Promise<SyncPacket> {
  const db = await getDB();
  const settings = await getOrInitSettings();
  const allTx = await db.getAll('transactions');
  const allProducts = await db.getAll('products');
  const allCategories = await db.getAll('categories');
  const allMovements = await db.getAll('stockMovements');

  const filterSince = (iso: string) => (!sinceIso ? true : iso >= sinceIso);

  return {
    app: 'SIP_MART_POS_OFFLINE_SYNC',
    packetId: generateId('sync'),
    sourceDeviceId: settings.deviceId,
    createdAt: new Date().toISOString(),
    transactions: allTx.filter((t) => filterSince(t.createdAt)),
    products: allProducts.filter((p) => filterSince(p.updatedAt)),
    categories: allCategories,
    stockMovements: allMovements.filter((m) => filterSince(m.createdAt)),
  };
}

export interface MergeSyncResult {
  addedTransactions: number;
  skippedDuplicateTx: number;
  updatedProducts: number;
  addedMovements: number;
}

/**
 * Menggabungkan paket data dari perangkat lain (mis. via transfer file Wi-Fi lokal atau endpoint sinkronisasi)
 * dengan pencegahan nomor transaksi ganda (deduplikasi berdasarkan id dan txNumber).
 */
export async function mergeSyncPacket(raw: unknown): Promise<MergeSyncResult> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Paket sinkronisasi tidak valid.');
  }
  const packet = raw as Partial<SyncPacket>;
  if (packet.app !== 'SIP_MART_POS_OFFLINE_SYNC' || !Array.isArray(packet.transactions)) {
    throw new Error('Format paket sinkronisasi bukan format resmi SIP MART POS OFFLINE.');
  }

  const db = await getDB();
  const tx = db.transaction(
    ['transactions', 'products', 'categories', 'stockMovements'],
    'readwrite'
  );

  let addedTransactions = 0;
  let skippedDuplicateTx = 0;
  let updatedProducts = 0;
  let addedMovements = 0;

  try {
    const txStore = tx.objectStore('transactions');
    const txNumIdx = txStore.index('by-txNumber');
    const productStore = tx.objectStore('products');
    const catStore = tx.objectStore('categories');
    const moveStore = tx.objectStore('stockMovements');

    for (const cat of packet.categories || []) {
      const existing = await catStore.get(cat.id);
      if (!existing) {
        await catStore.put(cat);
      }
    }

    for (const prod of packet.products || []) {
      const existing = await productStore.get(prod.id);
      if (!existing || prod.updatedAt > existing.updatedAt) {
        await productStore.put(prod);
        updatedProducts++;
      }
    }

    for (const incomingTx of packet.transactions) {
      const byId = await txStore.get(incomingTx.id);
      const byNumberKey = await txNumIdx.getKey(incomingTx.txNumber);
      if (byId || byNumberKey) {
        skippedDuplicateTx++;
        continue;
      }
      const normalizedTx: Transaction = {
        ...incomingTx,
        syncStatus: 'synced',
      };
      await txStore.put(normalizedTx);
      addedTransactions++;
    }

    for (const mv of packet.stockMovements || []) {
      const existing = await moveStore.get(mv.id);
      if (!existing) {
        await moveStore.put(mv);
        addedMovements++;
      }
    }

    await tx.done;
    return {
      addedTransactions,
      skippedDuplicateTx,
      updatedProducts,
      addedMovements,
    };
  } catch (err) {
    try {
      tx.abort();
    } catch {
      // ignore
    }
    throw err;
  }
}
