import type {
  CartItem,
  PaymentMethod,
  Product,
  Purchase,
  PurchaseItem,
  StockMovement,
  StockMovementType,
  StoreSettings,
  Transaction,
  TransactionItem,
  User,
} from '../types/pos';
import { generateId, generateTxNumber } from '../utils/format';
import { resolveTieredPrice } from '../utils/pricing';
import { getDB } from './database';

export interface CompleteSaleInput {
  cartItems: CartItem[];
  txDiscountType: 'amount' | 'percent';
  txDiscountValue: number;
  paymentMethod: PaymentMethod;
  paymentMethodLabel: string;
  amountPaid: number;
  transferRef: string;
  paymentStatus: 'received' | 'pending';
  customer?: { id: string; name: string; phone?: string } | null;
  user: User;
  shiftId: string | null;
  settings: StoreSettings;
}

export async function completeSaleTransaction(input: CompleteSaleInput): Promise<Transaction> {
  const {
    cartItems,
    txDiscountType,
    txDiscountValue,
    paymentMethod,
    paymentMethodLabel,
    amountPaid,
    transferRef,
    paymentStatus,
    customer,
    user,
    shiftId,
    settings,
  } = input;

  if (!cartItems.length) {
    throw new Error('Keranjang belanja masih kosong.');
  }

  const canOverridePrice = user.role === 'admin' || !!user.permissions.canOverridePrice;

  const db = await getDB();
  const tx = db.transaction(
    ['products', 'transactions', 'stockMovements', 'shifts', 'cartDraft'],
    'readwrite'
  );

  try {
    const productStore = tx.objectStore('products');
    const txStore = tx.objectStore('transactions');
    const stockStore = tx.objectStore('stockMovements');
    const shiftStore = tx.objectStore('shifts');
    const cartStore = tx.objectStore('cartDraft');

    const now = new Date().toISOString();
    const txId = generateId('trx');

    // Generate guaranteed unique txNumber
    let txNumber = generateTxNumber(settings.txNumberPrefix, settings.deviceId);
    const txNumIdx = txStore.index('by-txNumber');
    let existingNum = await txNumIdx.getKey(txNumber);
    let retries = 0;
    while (existingNum && retries < 5) {
      txNumber = generateTxNumber(settings.txNumberPrefix, settings.deviceId);
      existingNum = await txNumIdx.getKey(txNumber);
      retries++;
    }
    if (existingNum) {
      throw new Error('Gagal membuat nomor transaksi unik. Silakan coba lagi.');
    }

    const txItems: TransactionItem[] = [];
    let subtotal = 0;
    let itemDiscountTotal = 0;
    let itemCount = 0;
    let totalCost = 0;

    // Cache products in case cart contains multiple units of the same product (e.g. 2 dus + 3 pcs)
    const productCache = new Map<string, Product>();

    for (const item of cartItems) {
      if (item.qty <= 0 || !Number.isFinite(item.qty)) {
        throw new Error(`Jumlah untuk ${item.name} tidak valid.`);
      }

      let product = productCache.get(item.productId);
      if (!product) {
        product = await productStore.get(item.productId);
        if (!product) {
          throw new Error(`Produk "${item.name}" tidak ditemukan di database.`);
        }
        productCache.set(product.id, { ...product });
      }

      if (!product.isActive) {
        throw new Error(`Produk "${product.name}" sedang dinonaktifkan.`);
      }

      const resolved = resolveTieredPrice({
        product,
        unitId: item.unitId || 'base',
        qty: item.qty,
        manualPrice: canOverridePrice ? item.manualPrice : null,
        manualTierName: canOverridePrice ? item.manualTierName : null,
      });

      const conversion = resolved.unitOption.conversion;
      if (conversion <= 0) {
        throw new Error(`Konversi satuan "${resolved.unitOption.name}" tidak valid.`);
      }

      const baseQty = item.qty * conversion;
      if (product.stock < baseQty) {
        throw new Error(
          `Stok "${product.name}" tidak mencukupi (tersedia: ${product.stock} ${product.unit}, dibutuhkan: ${baseQty} ${product.unit}).`
        );
      }

      const unitPrice = resolved.unitPrice;
      if (unitPrice < 0) {
        throw new Error(`Harga jual "${product.name}" tidak boleh negatif.`);
      }

      const lineGross = unitPrice * item.qty;
      const safeItemDiscount = Math.max(0, Math.min(item.discountAmount || 0, lineGross));
      const lineSubtotal = lineGross - safeItemDiscount;
      const buyPriceSnapshot = product.buyPrice; // Per satuan dasar
      const lineCost = buyPriceSnapshot * baseQty;
      const lineProfit = lineSubtotal - lineCost;

      txItems.push({
        productId: product.id,
        barcode: resolved.unitOption.barcode || product.barcode,
        code: product.code,
        name: product.name,
        unitId: resolved.unitOption.unitId,
        unit: resolved.unitOption.name,
        baseUnit: product.unit,
        conversion,
        baseQty,
        tierName: resolved.tierName,
        qty: item.qty,
        buyPriceSnapshot,
        sellPrice: unitPrice,
        discountAmount: safeItemDiscount,
        subtotal: lineSubtotal,
        profit: lineProfit,
      });

      subtotal += lineSubtotal;
      itemDiscountTotal += safeItemDiscount;
      itemCount += item.qty;
      totalCost += lineCost;

      const stockBefore = product.stock;
      const stockAfter = stockBefore - baseQty;
      product.stock = stockAfter;
      product.updatedAt = now;
      await productStore.put({ ...product });

      const unitNote =
        conversion > 1
          ? ` (${item.qty} ${resolved.unitOption.name} × ${conversion} = ${baseQty} ${product.unit})`
          : ` (${baseQty} ${product.unit})`;

      const movement: StockMovement = {
        id: generateId('stk'),
        createdAt: now,
        productId: product.id,
        productName: product.name,
        type: 'sale',
        qtyChange: -baseQty,
        stockBefore,
        stockAfter,
        reason: `Penjualan ${txNumber}${unitNote}`,
        referenceId: txId,
        userId: user.id,
        userName: user.fullName,
      };
      await stockStore.put(movement);
    }

    const rawTxDiscount =
      txDiscountType === 'percent'
        ? Math.round((subtotal * Math.max(0, Math.min(100, txDiscountValue))) / 100)
        : Math.max(0, txDiscountValue);
    const txDiscountAmount = Math.min(rawTxDiscount, subtotal);
    const afterDiscount = Math.max(0, subtotal - txDiscountAmount);
    const taxAmount = settings.taxEnabled
      ? Math.round((afterDiscount * Math.max(0, settings.taxRate)) / 100)
      : 0;
    const grandTotal = afterDiscount + taxAmount;

    if (paymentMethod === 'cash') {
      if (!Number.isFinite(amountPaid) || amountPaid < grandTotal) {
        throw new Error(
          `Pembayaran tunai kurang dari total belanja (Total: Rp ${grandTotal.toLocaleString('id-ID')}).`
        );
      }
    }

    const effectivePaid = paymentMethod === 'cash' ? amountPaid : grandTotal;
    const changeAmount = paymentMethod === 'cash' ? Math.max(0, effectivePaid - grandTotal) : 0;
    const grossProfit = afterDiscount - totalCost;

    const newTransaction: Transaction = {
      id: txId,
      txNumber,
      createdAt: now,
      cashierId: user.id,
      cashierName: user.fullName,
      shiftId,
      customerId: customer?.id || null,
      customerName: customer?.name || 'Pelanggan Umum',
      customerPhone: customer?.phone || '',
      items: txItems,
      itemCount,
      subtotal,
      itemDiscountTotal,
      txDiscountType,
      txDiscountValue,
      txDiscountAmount,
      taxEnabled: settings.taxEnabled,
      taxRate: settings.taxRate,
      taxAmount,
      total: grandTotal,
      totalCost,
      grossProfit,
      paymentMethod,
      paymentMethodLabel,
      amountPaid: effectivePaid,
      changeAmount,
      transferRef: transferRef.trim(),
      paymentStatus,
      status: 'completed',
      cancelledAt: null,
      cancelledBy: null,
      cancelReason: null,
      deviceId: settings.deviceId,
      syncStatus: 'local',
    };

    await txStore.put(newTransaction);

    if (shiftId) {
      const shift = await shiftStore.get(shiftId);
      if (shift && shift.status === 'open') {
        const cashSalesTotal =
          paymentMethod === 'cash' ? shift.cashSalesTotal + grandTotal : shift.cashSalesTotal;
        const nonCashSalesTotal =
          paymentMethod !== 'cash'
            ? shift.nonCashSalesTotal + grandTotal
            : shift.nonCashSalesTotal;
        const additions = shift.cashAdditions.reduce((s, a) => s + a.amount, 0);
        const withdrawals = shift.cashWithdrawals.reduce((s, w) => s + w.amount, 0);
        await shiftStore.put({
          ...shift,
          cashSalesTotal,
          nonCashSalesTotal,
          expectedCash: shift.openingCash + cashSalesTotal + additions - withdrawals,
        });
      }
    }

    await cartStore.put({
      id: 'active_cart',
      items: [],
      txDiscountType: 'amount',
      txDiscountValue: 0,
      customerId: null,
      updatedAt: now,
    });

    await tx.done;
    return newTransaction;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // ignore
    }
    throw error;
  }
}

export async function voidSaleTransaction(
  txId: string,
  adminUser: User,
  reason: string
): Promise<Transaction> {
  if (adminUser.role !== 'admin' && !adminUser.permissions.canVoidTransaction) {
    throw new Error('Hanya Admin atau pengguna berizin yang dapat membatalkan transaksi.');
  }
  if (!reason.trim()) {
    throw new Error('Alasan pembatalan wajib diisi.');
  }

  const db = await getDB();
  const tx = db.transaction(['transactions', 'products', 'stockMovements', 'shifts'], 'readwrite');

  try {
    const txStore = tx.objectStore('transactions');
    const productStore = tx.objectStore('products');
    const stockStore = tx.objectStore('stockMovements');
    const shiftStore = tx.objectStore('shifts');

    const record = await txStore.get(txId);
    if (!record) {
      throw new Error('Transaksi tidak ditemukan.');
    }
    if (record.status === 'cancelled') {
      throw new Error('Transaksi ini sudah dibatalkan sebelumnya.');
    }

    const now = new Date().toISOString();
    const productCache = new Map<string, Product>();

    for (const item of record.items) {
      let product = productCache.get(item.productId);
      if (!product) {
        const fetched = await productStore.get(item.productId);
        if (fetched) {
          product = { ...fetched };
          productCache.set(product.id, product);
        }
      }
      if (product) {
        const restoreBaseQty = item.baseQty ?? item.qty * (item.conversion ?? 1);
        const stockBefore = product.stock;
        const stockAfter = stockBefore + restoreBaseQty;
        product.stock = stockAfter;
        product.updatedAt = now;
        await productStore.put({ ...product });

        await stockStore.put({
          id: generateId('stk'),
          createdAt: now,
          productId: product.id,
          productName: product.name,
          type: 'sale_cancel',
          qtyChange: restoreBaseQty,
          stockBefore,
          stockAfter,
          reason: `Pembatalan ${record.txNumber} (+${restoreBaseQty} ${product.unit}): ${reason.trim()}`,
          referenceId: record.id,
          userId: adminUser.id,
          userName: adminUser.fullName,
        });
      }
    }

    const updatedTx: Transaction = {
      ...record,
      status: 'cancelled',
      cancelledAt: now,
      cancelledBy: adminUser.fullName,
      cancelReason: reason.trim(),
    };
    await txStore.put(updatedTx);

    if (record.shiftId) {
      const shift = await shiftStore.get(record.shiftId);
      if (shift && shift.status === 'open') {
        const cashSalesTotal =
          record.paymentMethod === 'cash'
            ? Math.max(0, shift.cashSalesTotal - record.total)
            : shift.cashSalesTotal;
        const nonCashSalesTotal =
          record.paymentMethod !== 'cash'
            ? Math.max(0, shift.nonCashSalesTotal - record.total)
            : shift.nonCashSalesTotal;
        const additions = shift.cashAdditions.reduce((s, a) => s + a.amount, 0);
        const withdrawals = shift.cashWithdrawals.reduce((s, w) => s + w.amount, 0);
        await shiftStore.put({
          ...shift,
          cashSalesTotal,
          nonCashSalesTotal,
          expectedCash: shift.openingCash + cashSalesTotal + additions - withdrawals,
        });
      }
    }

    await tx.done;
    return updatedTx;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // ignore
    }
    throw error;
  }
}

export async function adjustStockAtomic(params: {
  productId: string;
  type: StockMovementType;
  qtyInput: number;
  reason: string;
  user: User;
}): Promise<Product> {
  const { productId, type, qtyInput, reason, user } = params;
  if (!reason.trim()) {
    throw new Error('Alasan perubahan stok wajib diisi.');
  }

  const db = await getDB();
  const tx = db.transaction(['products', 'stockMovements'], 'readwrite');

  try {
    const productStore = tx.objectStore('products');
    const stockStore = tx.objectStore('stockMovements');

    const product = await productStore.get(productId);
    if (!product) {
      throw new Error('Produk tidak ditemukan.');
    }

    const stockBefore = product.stock;
    let stockAfter = stockBefore;
    let qtyChange = 0;

    if (type === 'in' || type === 'initial') {
      if (qtyInput <= 0) throw new Error('Jumlah stok masuk harus lebih dari 0.');
      qtyChange = qtyInput;
      stockAfter = stockBefore + qtyInput;
    } else if (type === 'out') {
      if (qtyInput <= 0) throw new Error('Jumlah stok keluar harus lebih dari 0.');
      if (stockBefore < qtyInput) {
        throw new Error(`Stok tidak cukup untuk dikeluarkan (stok saat ini: ${stockBefore}).`);
      }
      qtyChange = -qtyInput;
      stockAfter = stockBefore - qtyInput;
    } else if (type === 'adjustment') {
      if (qtyInput < 0) throw new Error('Stok hasil penyesuaian tidak boleh negatif.');
      stockAfter = qtyInput;
      qtyChange = stockAfter - stockBefore;
      if (qtyChange === 0) {
        throw new Error('Stok baru sama dengan stok saat ini.');
      }
    }

    const now = new Date().toISOString();
    const updatedProduct: Product = {
      ...product,
      stock: stockAfter,
      updatedAt: now,
    };

    await productStore.put(updatedProduct);
    await stockStore.put({
      id: generateId('stk'),
      createdAt: now,
      productId: product.id,
      productName: product.name,
      type,
      qtyChange,
      stockBefore,
      stockAfter,
      reason: reason.trim(),
      referenceId: null,
      userId: user.id,
      userName: user.fullName,
    });

    await tx.done;
    return updatedProduct;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // ignore
    }
    throw error;
  }
}

export async function saveProductAtomic(params: {
  productData: Omit<Product, 'createdAt' | 'updatedAt'>;
  isNew: boolean;
  user: User;
  updateStockReason?: string;
}): Promise<Product> {
  const { productData, isNew, user, updateStockReason } = params;
  const db = await getDB();
  const tx = db.transaction(['products', 'stockMovements'], 'readwrite');

  try {
    const productStore = tx.objectStore('products');
    const stockStore = tx.objectStore('stockMovements');
    const now = new Date().toISOString();

    if (isNew) {
      const created: Product = {
        ...productData,
        createdAt: now,
        updatedAt: now,
      };
      await productStore.put(created);
      if (created.stock > 0) {
        await stockStore.put({
          id: generateId('stk'),
          createdAt: now,
          productId: created.id,
          productName: created.name,
          type: 'initial',
          qtyChange: created.stock,
          stockBefore: 0,
          stockAfter: created.stock,
          reason: `Stok awal produk baru (${created.stock} ${created.unit})`,
          referenceId: null,
          userId: user.id,
          userName: user.fullName,
        });
      }
      await tx.done;
      return created;
    } else {
      const existing = await productStore.get(productData.id);
      if (!existing) {
        throw new Error('Produk yang akan diedit tidak ditemukan.');
      }
      const updated: Product = {
        ...productData,
        createdAt: existing.createdAt,
        updatedAt: now,
      };
      await productStore.put(updated);

      if (existing.stock !== updated.stock) {
        const diff = updated.stock - existing.stock;
        await stockStore.put({
          id: generateId('stk'),
          createdAt: now,
          productId: updated.id,
          productName: updated.name,
          type: 'adjustment',
          qtyChange: diff,
          stockBefore: existing.stock,
          stockAfter: updated.stock,
          reason: updateStockReason?.trim() || 'Penyesuaian stok saat edit produk',
          referenceId: null,
          userId: user.id,
          userName: user.fullName,
        });
      }

      await tx.done;
      return updated;
    }
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // ignore
    }
    throw error;
  }
}

export async function createPurchaseTransaction(params: {
  invoiceNumber: string;
  purchaseDate: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItem[];
  paymentStatus: 'paid' | 'unpaid' | 'partial';
  paidAmount: number;
  notes: string;
  updateBuyPrice: boolean;
  user: User;
}): Promise<Purchase> {
  const {
    invoiceNumber,
    purchaseDate,
    supplierId,
    supplierName,
    items,
    paymentStatus,
    paidAmount,
    notes,
    updateBuyPrice,
    user,
  } = params;

  if (!items.length) {
    throw new Error('Daftar barang pembelian belum diisi.');
  }
  if (!invoiceNumber.trim()) {
    throw new Error('Nomor faktur pembelian wajib diisi.');
  }

  const db = await getDB();
  const tx = db.transaction(['purchases', 'products', 'stockMovements'], 'readwrite');

  try {
    const purchaseStore = tx.objectStore('purchases');
    const productStore = tx.objectStore('products');
    const stockStore = tx.objectStore('stockMovements');

    const now = new Date().toISOString();
    const purchaseId = generateId('pur');
    let totalAmount = 0;
    const productCache = new Map<string, Product>();

    const normalizedItems: PurchaseItem[] = [];

    for (const item of items) {
      if (item.qty <= 0) {
        throw new Error(`Jumlah pembelian untuk ${item.productName} harus lebih dari 0.`);
      }
      const conversion = item.conversion ?? 1;
      if (conversion <= 0) {
        throw new Error(`Konversi satuan untuk ${item.productName} harus lebih dari 0.`);
      }

      let product = productCache.get(item.productId);
      if (!product) {
        const fetched = await productStore.get(item.productId);
        if (!fetched) {
          throw new Error(`Produk ${item.productName} tidak ditemukan.`);
        }
        product = { ...fetched };
        productCache.set(product.id, product);
      }

      const baseQty = item.qty * conversion;
      const stockBefore = product.stock;
      const stockAfter = stockBefore + baseQty;

      product.stock = stockAfter;
      if (updateBuyPrice) {
        product.buyPrice = Math.max(0, Math.round(item.buyPrice / conversion));
      }
      product.updatedAt = now;
      await productStore.put({ ...product });

      const unitNote =
        conversion > 1
          ? ` (+${item.qty} ${item.unit} × ${conversion} = +${baseQty} ${product.unit})`
          : ` (+${baseQty} ${product.unit})`;

      await stockStore.put({
        id: generateId('stk'),
        createdAt: now,
        productId: product.id,
        productName: product.name,
        type: 'purchase',
        qtyChange: baseQty,
        stockBefore,
        stockAfter,
        reason: `Pembelian faktur ${invoiceNumber.trim()} (${supplierName})${unitNote}`,
        referenceId: purchaseId,
        userId: user.id,
        userName: user.fullName,
      });

      normalizedItems.push({
        ...item,
        baseUnit: product.unit,
        conversion,
        baseQty,
      });
      totalAmount += item.subtotal;
    }

    const purchase: Purchase = {
      id: purchaseId,
      invoiceNumber: invoiceNumber.trim(),
      purchaseDate,
      supplierId,
      supplierName,
      items: normalizedItems,
      totalAmount,
      paymentStatus,
      paidAmount: paymentStatus === 'paid' ? totalAmount : paidAmount,
      notes: notes.trim(),
      status: 'completed',
      cancelledAt: null,
      cancelReason: null,
      userId: user.id,
      userName: user.fullName,
      createdAt: now,
    };

    await purchaseStore.put(purchase);
    await tx.done;
    return purchase;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // ignore
    }
    throw error;
  }
}

export async function cancelPurchaseTransaction(
  purchaseId: string,
  user: User,
  reason: string
): Promise<Purchase> {
  if (!reason.trim()) {
    throw new Error('Alasan pembatalan pembelian wajib diisi.');
  }

  const db = await getDB();
  const tx = db.transaction(['purchases', 'products', 'stockMovements'], 'readwrite');

  try {
    const purchaseStore = tx.objectStore('purchases');
    const productStore = tx.objectStore('products');
    const stockStore = tx.objectStore('stockMovements');

    const purchase = await purchaseStore.get(purchaseId);
    if (!purchase) throw new Error('Data pembelian tidak ditemukan.');
    if (purchase.status === 'cancelled') throw new Error('Pembelian sudah dibatalkan.');

    const now = new Date().toISOString();
    const productCache = new Map<string, Product>();

    for (const item of purchase.items) {
      let product = productCache.get(item.productId);
      if (!product) {
        const fetched = await productStore.get(item.productId);
        if (fetched) {
          product = { ...fetched };
          productCache.set(product.id, product);
        }
      }
      if (product) {
        const deductBaseQty = item.baseQty ?? item.qty * (item.conversion ?? 1);
        const stockBefore = product.stock;
        const stockAfter = Math.max(0, stockBefore - deductBaseQty);
        product.stock = stockAfter;
        product.updatedAt = now;
        await productStore.put({ ...product });

        await stockStore.put({
          id: generateId('stk'),
          createdAt: now,
          productId: product.id,
          productName: product.name,
          type: 'purchase_cancel',
          qtyChange: stockAfter - stockBefore,
          stockBefore,
          stockAfter,
          reason: `Pembatalan pembelian ${purchase.invoiceNumber} (-${deductBaseQty} ${product.unit}): ${reason.trim()}`,
          referenceId: purchase.id,
          userId: user.id,
          userName: user.fullName,
        });
      }
    }

    const updated: Purchase = {
      ...purchase,
      status: 'cancelled',
      cancelledAt: now,
      cancelReason: reason.trim(),
    };
    await purchaseStore.put(updated);
    await tx.done;
    return updated;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // ignore
    }
    throw error;
  }
}
