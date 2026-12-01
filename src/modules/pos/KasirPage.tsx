import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Contact,
  Layers,
  Minus,
  Percent,
  Plus,
  ShoppingBag,
  Tag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  CartItem,
  Category,
  Customer,
  Product,
  Shift,
  StoreSettings,
  Transaction,
  User,
} from '../../types/pos';
import { formatRupiah, generateId, playBeep } from '../../utils/format';
import {
  findProductAndUnitByBarcode,
  getProductUnitOptions,
  getTiersForUnit,
  resolveTieredPrice,
} from '../../utils/pricing';
import { completeSaleTransaction } from '../../db/transactions';
import { clearCartDraft, getCartDraft, getDB, saveCartDraft } from '../../db/database';
import { generateNextCustomerCode } from '../customers/PelangganPage';
import { ProductImage } from '../../components/ProductImage';
import { ConfirmModal } from '../../components/ConfirmModal';
import { CameraBarcodeScanner } from '../../components/CameraBarcodeScanner';
import { Button, EmptyState, Modal, SearchBar, StatusBadge } from '../../components/ui';
import { PaymentModal } from './PaymentModal';

interface KasirPageProps {
  products: Product[];
  categories: Category[];
  customers: Customer[];
  user: User;
  activeShift: Shift | null;
  settings: StoreSettings;
  onTransactionCompleted: (tx: Transaction) => Promise<void>;
  onCustomerCreated: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const KasirPage: React.FC<KasirPageProps> = ({
  products,
  categories,
  customers,
  user,
  activeShift,
  settings,
  onTransactionCompleted,
  onCustomerCreated,
  onNotify,
}) => {
  const canOverridePrice = user.role === 'admin' || !!user.permissions.canOverridePrice;

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const cartItemsRef = useRef<CartItem[]>([]);
  const [txDiscountType, setTxDiscountType] = useState<'amount' | 'percent'>('amount');
  const [txDiscountValue, setTxDiscountValue] = useState<number>(0);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [cartLoaded, setCartLoaded] = useState(false);

  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');
  const [quickCustAddress, setQuickCustAddress] = useState('');
  const [savingQuickCust, setSavingQuickCust] = useState(false);
  const [editingItemDiscount, setEditingItemDiscount] = useState<string | null>(null);
  const [editingItemPrice, setEditingItemPrice] = useState<string | null>(null);

  // Unit & Wholesale Picker Modal for multi-unit / tiered products
  const [unitPickerProduct, setUnitPickerProduct] = useState<Product | null>(null);
  const [pickerUnitId, setPickerUnitId] = useState<string>('base');
  const [pickerQty, setPickerQty] = useState<number>(1);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const commitCart = (next: CartItem[]) => {
    cartItemsRef.current = next;
    setCartItems(next);
  };

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive),
    [products]
  );

  const productMap = useMemo(
    () => new Map(activeProducts.map((p) => [p.id, p])),
    [activeProducts]
  );

  // Load persisted cart draft on mount (with backward-compatible defaults)
  useEffect(() => {
    getCartDraft()
      .then((draft) => {
        if (draft.customerId) {
          setSelectedCustomerId(draft.customerId);
        }
        if (draft.items && draft.items.length > 0) {
          const normalized: CartItem[] = draft.items.map((item) => ({
            ...item,
            unitId: item.unitId || 'base',
            baseUnit: item.baseUnit || item.unit || 'pcs',
            conversion: item.conversion || 1,
            baseQty: item.baseQty || item.qty * (item.conversion || 1),
            tierName: item.tierName || 'Harga Normal',
            manualPrice: item.manualPrice ?? null,
            manualTierName: item.manualTierName ?? null,
          }));
          commitCart(normalized);
          setTxDiscountType(draft.txDiscountType || 'amount');
          setTxDiscountValue(draft.txDiscountValue || 0);
        }
      })
      .finally(() => setCartLoaded(true));
  }, []);

  // Save cart draft whenever cart changes
  useEffect(() => {
    if (!cartLoaded) return;
    void saveCartDraft({
      items: cartItems,
      txDiscountType,
      txDiscountValue,
      customerId: selectedCustomerId,
    });
  }, [cartItems, txDiscountType, txDiscountValue, selectedCustomerId, cartLoaded]);

  // Sync maxStock, unit options, and tiered pricing when product database updates
  useEffect(() => {
    if (!cartLoaded || products.length === 0) return;
    const allMap = new Map(products.map((p) => [p.id, p]));
    setCartItems((prev) => {
      const next = prev
        .filter((item) => {
          const fresh = allMap.get(item.productId);
          return fresh ? fresh.isActive : true;
        })
        .map((item) => {
          const fresh = allMap.get(item.productId);
          if (!fresh) return item;
          const resolved = resolveTieredPrice({
            product: fresh,
            unitId: item.unitId || 'base',
            qty: item.qty,
            manualPrice: canOverridePrice ? item.manualPrice : null,
            manualTierName: canOverridePrice ? item.manualTierName : null,
          });
          return {
            ...item,
            name: fresh.name,
            baseUnit: fresh.unit,
            unitId: resolved.unitOption.unitId,
            unit: resolved.unitOption.name,
            conversion: resolved.unitOption.conversion,
            baseQty: resolved.baseQty,
            sellPrice: resolved.unitPrice,
            buyPrice: fresh.buyPrice,
            tierName: resolved.tierName,
            maxStock: fresh.stock,
            imageBlobId: fresh.imageBlobId,
          };
        });
      cartItemsRef.current = next;
      return next;
    });
  }, [products, cartLoaded, canOverridePrice]);

  const selectedCustomer = useMemo(
    () => (selectedCustomerId ? customers.find((c) => c.id === selectedCustomerId) || null : null),
    [customers, selectedCustomerId]
  );

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return customers
      .filter((c) => c.status === 'active')
      .filter((c) => {
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [customers, customerSearch]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q) ||
        (p.units || []).some((u) => u.barcode.toLowerCase().includes(q))
      );
    });
  }, [activeProducts, search, selectedCategory]);

  // Calculate total base units already in cart for a product (across different unit lines)
  const getUsedBaseQty = (
    items: CartItem[],
    productId: string,
    excludeKey?: string
  ): number => {
    return items
      .filter((i) => i.productId === productId && `${i.productId}::${i.unitId}` !== excludeKey)
      .reduce((sum, i) => sum + i.qty * (i.conversion || 1), 0);
  };

  const addProductToCart = (
    product: Product,
    preferredUnitId = 'base',
    qtyToAdd = 1
  ): boolean => {
    const addCount = Math.max(1, qtyToAdd);
    if (!product.isActive) {
      onNotify(`Produk "${product.name}" sedang dinonaktifkan.`, 'error');
      playBeep(false);
      return false;
    }
    if (product.stock <= 0) {
      onNotify(`Stok "${product.name}" habis (0 ${product.unit}).`, 'error');
      playBeep(false);
      return false;
    }

    const prev = cartItemsRef.current;
    const idx = prev.findIndex(
      (i) => i.productId === product.id && i.unitId === preferredUnitId
    );
    const lineKey = `${product.id}::${preferredUnitId}`;
    const usedOtherBase = getUsedBaseQty(prev, product.id, lineKey);

    if (idx >= 0) {
      const current = prev[idx];
      const nextQty = current.qty + addCount;
      const resolved = resolveTieredPrice({
        product,
        unitId: preferredUnitId,
        qty: nextQty,
        manualPrice: canOverridePrice ? current.manualPrice : null,
        manualTierName: canOverridePrice ? current.manualTierName : null,
      });

      if (usedOtherBase + resolved.baseQty > product.stock) {
        onNotify(
          `Stok "${product.name}" tidak cukup (tersedia: ${product.stock} ${product.unit}).`,
          'error'
        );
        playBeep(false);
        return false;
      }

      const next = [...prev];
      next[idx] = {
        ...current,
        qty: nextQty,
        conversion: resolved.unitOption.conversion,
        baseQty: resolved.baseQty,
        sellPrice: resolved.unitPrice,
        tierName: resolved.tierName,
        maxStock: product.stock,
      };
      commitCart(next);
      return true;
    }

    const resolved = resolveTieredPrice({
      product,
      unitId: preferredUnitId,
      qty: addCount,
    });

    if (usedOtherBase + resolved.baseQty > product.stock) {
      onNotify(
        `Stok "${product.name}" tidak cukup untuk ${addCount} ${resolved.unitOption.name} (butuh ${resolved.baseQty} ${product.unit}, tersisa ${Math.max(
          0,
          product.stock - usedOtherBase
        )} ${product.unit}).`,
        'error'
      );
      playBeep(false);
      return false;
    }

    commitCart([
      ...prev,
      {
        productId: product.id,
        barcode: resolved.unitOption.barcode || product.barcode,
        code: product.code,
        name: product.name,
        unitId: resolved.unitOption.unitId,
        unit: resolved.unitOption.name,
        baseUnit: product.unit,
        conversion: resolved.unitOption.conversion,
        baseQty: resolved.baseQty,
        sellPrice: resolved.unitPrice,
        buyPrice: product.buyPrice,
        qty: addCount,
        discountAmount: 0,
        tierName: resolved.tierName,
        manualPrice: null,
        manualTierName: null,
        maxStock: product.stock,
        imageBlobId: product.imageBlobId,
      },
    ]);
    return true;
  };

  const handleBarcodeLookup = (code: string) => {
    const match = findProductAndUnitByBarcode(activeProducts, code);
    if (match) {
      const added = addProductToCart(match.product, match.unitId, 1);
      if (added) {
        playBeep(true);
        const resolved = resolveTieredPrice({
          product: match.product,
          unitId: match.unitId,
          qty: 1,
        });
        onNotify(
          `${match.product.name} (${resolved.unitOption.name}) ditambahkan ke keranjang.`,
          'success'
        );
      }
      setSearch('');
    } else {
      playBeep(false);
      onNotify(`Barcode / kode "${code}" tidak ditemukan.`, 'error');
    }
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      e.preventDefault();
      const match = findProductAndUnitByBarcode(activeProducts, search.trim());
      if (match) {
        if (addProductToCart(match.product, match.unitId, 1)) {
          playBeep(true);
        }
        setSearch('');
      } else if (filteredProducts.length === 1) {
        if (addProductToCart(filteredProducts[0], 'base', 1)) {
          playBeep(true);
        }
        setSearch('');
      } else {
        playBeep(false);
        onNotify(`Produk dengan kode/barcode "${search.trim()}" tidak ditemukan.`, 'error');
      }
    }
  };

  const updateItemQty = (productId: string, unitId: string, newQty: number) => {
    const product = productMap.get(productId);
    const lineKey = `${productId}::${unitId}`;
    const prev = cartItemsRef.current;

    if (newQty <= 0) {
      commitCart(prev.filter((i) => !(i.productId === productId && i.unitId === unitId)));
      return;
    }

    const current = prev.find((i) => i.productId === productId && i.unitId === unitId);
    if (!current) return;
    const usedOtherBase = getUsedBaseQty(prev, productId, lineKey);
    const maxAvailableBase = product ? product.stock : current.maxStock;

    if (product) {
      const resolved = resolveTieredPrice({
        product,
        unitId,
        qty: newQty,
        manualPrice: canOverridePrice ? current.manualPrice : null,
        manualTierName: canOverridePrice ? current.manualTierName : null,
      });

      if (usedOtherBase + resolved.baseQty > maxAvailableBase) {
        onNotify(
          `Jumlah melebihi stok tersedia (${maxAvailableBase} ${product.unit}).`,
          'error'
        );
        return;
      }

      commitCart(
        prev.map((i) =>
          i.productId === productId && i.unitId === unitId
            ? {
                ...i,
                qty: newQty,
                baseQty: resolved.baseQty,
                sellPrice: resolved.unitPrice,
                tierName: resolved.tierName,
                maxStock: maxAvailableBase,
              }
            : i
        )
      );
      return;
    }

    const baseQty = newQty * current.conversion;
    if (usedOtherBase + baseQty > maxAvailableBase) {
      onNotify(`Jumlah melebihi stok tersedia.`, 'error');
      return;
    }
    commitCart(
      prev.map((i) =>
        i.productId === productId && i.unitId === unitId
          ? { ...i, qty: newQty, baseQty }
          : i
      )
    );
  };

  const changeItemUnit = (productId: string, oldUnitId: string, newUnitId: string) => {
    if (oldUnitId === newUnitId) return;
    const product = productMap.get(productId);
    if (!product) return;

    const prev = cartItemsRef.current;
    const current = prev.find((i) => i.productId === productId && i.unitId === oldUnitId);
    if (!current) return;

    const existingTarget = prev.find(
      (i) => i.productId === productId && i.unitId === newUnitId
    );
    const targetQty = existingTarget ? existingTarget.qty + current.qty : current.qty;

    const resolved = resolveTieredPrice({
      product,
      unitId: newUnitId,
      qty: targetQty,
    });

    const usedOtherBase = prev
      .filter(
        (i) =>
          i.productId === productId &&
          i.unitId !== oldUnitId &&
          i.unitId !== newUnitId
      )
      .reduce((s, i) => s + i.qty * i.conversion, 0);

    if (usedOtherBase + resolved.baseQty > product.stock) {
      onNotify(
        `Stok "${product.name}" tidak mencukupi untuk ${targetQty} ${resolved.unitOption.name} (${resolved.baseQty} ${product.unit}). Tersedia: ${product.stock} ${product.unit}.`,
        'error'
      );
      return;
    }

    const filtered = prev.filter(
      (i) => !(i.productId === productId && i.unitId === newUnitId)
    );

    commitCart(
      filtered.map((i) =>
        i.productId === productId && i.unitId === oldUnitId
          ? {
              ...i,
              unitId: resolved.unitOption.unitId,
              unit: resolved.unitOption.name,
              barcode: resolved.unitOption.barcode || product.barcode,
              conversion: resolved.unitOption.conversion,
              qty: targetQty,
              baseQty: resolved.baseQty,
              sellPrice: resolved.unitPrice,
              tierName: resolved.tierName,
              manualPrice: null,
              manualTierName: null,
              maxStock: product.stock,
            }
          : i
      )
    );
  };

  const applyManualPriceOverride = (
    productId: string,
    unitId: string,
    manualPrice: number | null,
    manualTierName: string | null
  ) => {
    if (!canOverridePrice) return;
    const product = productMap.get(productId);
    if (!product) return;

    const next = cartItemsRef.current.map((i) => {
      if (i.productId !== productId || i.unitId !== unitId) return i;
      const resolved = resolveTieredPrice({
        product,
        unitId,
        qty: i.qty,
        manualPrice,
        manualTierName,
      });
      return {
        ...i,
        manualPrice,
        manualTierName,
        sellPrice: resolved.unitPrice,
        tierName: resolved.tierName,
      };
    });
    commitCart(next);
  };

  const updateItemDiscount = (productId: string, unitId: string, discount: number) => {
    const next = cartItemsRef.current.map((i) => {
      if (i.productId !== productId || i.unitId !== unitId) return i;
      const maxDisc = i.sellPrice * i.qty;
      return { ...i, discountAmount: Math.max(0, Math.min(discount, maxDisc)) };
    });
    commitCart(next);
  };

  const openUnitPicker = (product: Product) => {
    setUnitPickerProduct(product);
    setPickerUnitId('base');
    setPickerQty(1);
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemCount = 0;
    for (const item of cartItems) {
      const lineGross = item.sellPrice * item.qty;
      const lineNet = Math.max(0, lineGross - (item.discountAmount || 0));
      subtotal += lineNet;
      itemCount += item.qty;
    }
    const rawTxDisc =
      txDiscountType === 'percent'
        ? Math.round((subtotal * Math.max(0, Math.min(100, txDiscountValue))) / 100)
        : Math.max(0, txDiscountValue);
    const txDiscountAmount = Math.min(rawTxDisc, subtotal);
    const afterDiscount = Math.max(0, subtotal - txDiscountAmount);
    const taxAmount = settings.taxEnabled
      ? Math.round((afterDiscount * Math.max(0, settings.taxRate)) / 100)
      : 0;
    const grandTotal = afterDiscount + taxAmount;

    return {
      subtotal,
      itemCount,
      txDiscountAmount,
      taxAmount,
      grandTotal,
    };
  }, [cartItems, txDiscountType, txDiscountValue, settings.taxEnabled, settings.taxRate]);

  const handleClearCart = async () => {
    commitCart([]);
    setTxDiscountValue(0);
    setSelectedCustomerId(null);
    await clearCartDraft();
    setClearConfirmOpen(false);
    setMobileCartOpen(false);
  };

  const handleQuickAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = quickCustName.trim();
    if (!cleanName) {
      onNotify('Nama pelanggan wajib diisi.', 'error');
      return;
    }
    setSavingQuickCust(true);
    try {
      const db = await getDB();
      const now = new Date().toISOString();
      const created: Customer = {
        id: generateId('cust'),
        code: generateNextCustomerCode(customers),
        name: cleanName,
        phone: quickCustPhone.trim(),
        address: quickCustAddress.trim(),
        status: 'active',
        notes: 'Ditambahkan dari Kasir',
        registeredAt: now,
        updatedAt: now,
      };
      await db.put('customers', created);
      await onCustomerCreated();
      setSelectedCustomerId(created.id);
      setQuickCustName('');
      setQuickCustPhone('');
      setQuickCustAddress('');
      setQuickAddOpen(false);
      setCustomerPickerOpen(false);
      onNotify(`Pelanggan "${created.name}" ditambahkan dan dipilih.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menambah pelanggan.', 'error');
    } finally {
      setSavingQuickCust(false);
    }
  };

  const handleCompletePayment = async (payment: {
    paymentMethod: string;
    paymentMethodLabel: string;
    amountPaid: number;
    transferRef: string;
    paymentStatus: 'received' | 'pending';
  }) => {
    const completedTx = await completeSaleTransaction({
      cartItems,
      txDiscountType,
      txDiscountValue,
      paymentMethod: payment.paymentMethod,
      paymentMethodLabel: payment.paymentMethodLabel,
      amountPaid: payment.amountPaid,
      transferRef: payment.transferRef,
      paymentStatus: payment.paymentStatus,
      customer: selectedCustomer
        ? {
            id: selectedCustomer.id,
            name: selectedCustomer.name,
            phone: selectedCustomer.phone,
          }
        : null,
      user,
      shiftId: activeShift?.id || null,
      settings,
    });

    commitCart([]);
    setTxDiscountValue(0);
    setSelectedCustomerId(null);
    setPaymentOpen(false);
    setMobileCartOpen(false);
    playBeep(true);
    await onTransactionCompleted(completedTx);
  };

  const pickerResolved = useMemo(() => {
    if (!unitPickerProduct) return null;
    return resolveTieredPrice({
      product: unitPickerProduct,
      unitId: pickerUnitId,
      qty: pickerQty,
    });
  }, [unitPickerProduct, pickerUnitId, pickerQty]);

  const renderCartContent = () => (
    <div className="flex flex-col h-full">
      {/* Cart Header */}
      <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-200 bg-white shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center">
            <ShoppingBag className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#14243A] leading-tight">
              Keranjang Belanja
            </h3>
            <p className="text-[11px] text-[#64748B] tabular-nums">
              {totals.itemCount} item ({cartItems.length} baris)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {cartItems.length > 0 && (
            <button
              type="button"
              onClick={() => setClearConfirmOpen(true)}
              className="min-h-[36px] px-2.5 py-1 rounded-xl text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626]/10 transition-colors cursor-pointer"
            >
              Kosongkan
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileCartOpen(false)}
            className="lg:hidden p-2 rounded-xl text-[#64748B] hover:bg-slate-100"
            aria-label="Tutup Keranjang"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Compact Customer Selector Strip */}
      <div className="px-4 py-2.5 bg-[#F5F7FB] border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Contact className="w-4 h-4 text-[#2563EB] shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#14243A] truncate">
              {selectedCustomer ? selectedCustomer.name : 'Pelanggan Umum'}
            </div>
            {selectedCustomer?.phone && (
              <div className="text-[10px] font-mono text-[#64748B] truncate">
                {selectedCustomer.code} · {selectedCustomer.phone}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setQuickAddOpen(false);
            setCustomerSearch('');
            setCustomerPickerOpen(true);
          }}
          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-[#2563EB] text-[11px] font-semibold text-[#2563EB] shrink-0 cursor-pointer transition-colors"
        >
          {selectedCustomer ? 'Ubah' : 'Pilih Pelanggan'}
        </button>
      </div>

      {/* Cart Items List */}
      <div className="flex-1 overflow-y-auto thin-scrollbar divide-y divide-slate-100 px-4">
        {cartItems.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            mascot="welcome"
            compact
            title="Keranjang masih kosong"
            description="Pilih produk di sebelah kiri atau scan barcode untuk menambahkan transaksi."
          />
        ) : (
          cartItems.map((item) => {
            const lineKey = `${item.productId}::${item.unitId}`;
            const product = productMap.get(item.productId);
            const unitOptions = product ? getProductUnitOptions(product) : [];
            const unitTiers = product ? getTiersForUnit(product, item.unitId) : [];

            const sortedTiers = [...unitTiers].sort((a, b) => a.minQty - b.minQty);
            const nextTier = sortedTiers.find((t) => t.minQty > item.qty);
            const isTierActive =
              item.tierName &&
              item.tierName !== 'Harga Normal' &&
              item.tierName !== `Harga ${item.unit}`;

            const lineGross = item.sellPrice * item.qty;
            const lineTotal = Math.max(0, lineGross - (item.discountAmount || 0));
            const totalProductBaseInCart = getUsedBaseQty(cartItems, item.productId);
            const lowWarning = totalProductBaseInCart >= item.maxStock;

            return (
              <div key={lineKey} className="py-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#14243A] leading-snug">
                      {item.name}
                    </div>
                    <div className="text-xs font-mono tabular-nums mt-0.5 text-[#64748B]">
                      <span className="font-semibold text-slate-800">
                        {formatRupiah(item.sellPrice)}
                      </span>{' '}
                      / {item.unit}
                      {isTierActive && (
                        <span className="ml-1.5 font-sans font-semibold text-[#16A34A]">
                          · {item.tierName}
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateItemQty(item.productId, item.unitId, 0)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-[#DC2626] hover:bg-[#DC2626]/10 shrink-0 transition-colors cursor-pointer"
                    aria-label={`Hapus ${item.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Multi-Satuan Segmented Buttons */}
                {unitOptions.length > 1 && (
                  <div className="space-y-1">
                    {unitOptions.length <= 4 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {unitOptions.map((opt) => {
                          const selected = item.unitId === opt.unitId;
                          return (
                            <button
                              key={opt.unitId}
                              type="button"
                              onClick={() =>
                                changeItemUnit(item.productId, item.unitId, opt.unitId)
                              }
                              className={`min-h-[30px] px-2.5 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                selected
                                  ? 'bg-[#2563EB] border-[#2563EB] text-white shadow-2xs'
                                  : 'bg-[#F5F7FB] border-slate-200 text-slate-700 hover:bg-slate-200/70'
                              }`}
                            >
                              {opt.name}
                              {opt.conversion > 1 ? ` (${opt.conversion})` : ''}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <select
                        value={item.unitId}
                        onChange={(e) =>
                          changeItemUnit(item.productId, item.unitId, e.target.value)
                        }
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-slate-800 focus:border-[#2563EB] focus:outline-none"
                      >
                        {unitOptions.map((opt) => (
                          <option key={opt.unitId} value={opt.unitId}>
                            {opt.name} ({opt.conversion} {item.baseUnit} · {formatRupiah(opt.sellPrice)})
                          </option>
                        ))}
                      </select>
                    )}

                    {item.conversion > 1 && (
                      <div className="text-[11px] text-[#64748B] tabular-nums">
                        1 {item.unit} = {item.conversion} {item.baseUnit} · Keluar stok:{' '}
                        <strong className="text-slate-800">
                          {item.baseQty} {item.baseUnit}
                        </strong>
                      </div>
                    )}
                  </div>
                )}

                {/* Harga Grosir / Bertingkat Info */}
                {nextTier && (
                  <div className="rounded-lg bg-[#2563EB]/8 border border-[#2563EB]/15 px-2.5 py-1.5 text-[11px] text-[#14243A] tabular-nums">
                    Harga grosir:{' '}
                    <strong className="font-mono text-[#2563EB]">
                      {formatRupiah(nextTier.price)}/{item.unit}
                    </strong>{' '}
                    mulai {nextTier.minQty} {item.unit}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  {/* Qty Stepper */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateItemQty(item.productId, item.unitId, item.qty - 1)
                      }
                      className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-[#F5F7FB] text-slate-800 cursor-pointer"
                      aria-label="Kurangi"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={item.qty}
                      onChange={(e) => {
                        const val = parseInt(e.target.value, 10);
                        if (!Number.isNaN(val)) {
                          updateItemQty(item.productId, item.unitId, val);
                        }
                      }}
                      className="w-12 h-9 text-center rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-bold font-mono tabular-nums text-[#14243A] focus:border-[#2563EB] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        updateItemQty(item.productId, item.unitId, item.qty + 1)
                      }
                      className="w-9 h-9 flex items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-[#F5F7FB] text-slate-800 cursor-pointer"
                      aria-label="Tambah"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Subtotal + item actions */}
                  <div className="text-right">
                    <div className="text-sm font-bold font-mono tabular-nums text-[#14243A]">
                      {formatRupiah(lineTotal)}
                    </div>
                    <div className="flex items-center justify-end gap-2 mt-0.5">
                      {canOverridePrice && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingItemPrice(editingItemPrice === lineKey ? null : lineKey)
                          }
                          className="text-[11px] font-semibold text-[#16A34A] hover:underline cursor-pointer"
                        >
                          {item.manualPrice !== null ? 'Harga Manual' : 'Ubah Harga'}
                        </button>
                      )}
                      {settings.allowItemDiscount && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingItemDiscount(
                              editingItemDiscount === lineKey ? null : lineKey
                            )
                          }
                          className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          {item.discountAmount > 0
                            ? `Diskon -${formatRupiah(item.discountAmount)}`
                            : '+ Diskon'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {lowWarning && (
                  <div className="text-[11px] font-medium text-amber-700">
                    Mencapai batas stok tersedia ({item.maxStock} {item.baseUnit})
                  </div>
                )}

                {/* Manual Price / Tier Picker (Authorized Cashiers & Admin Only) */}
                {editingItemPrice === lineKey && canOverridePrice && (
                  <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-2.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-slate-700">
                        Pilih Tingkat / Harga Manual
                      </span>
                      {item.manualPrice !== null && (
                        <button
                          type="button"
                          onClick={() =>
                            applyManualPriceOverride(item.productId, item.unitId, null, null)
                          }
                          className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                        >
                          Reset Otomatis
                        </button>
                      )}
                    </div>
                    {unitTiers.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {unitTiers.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() =>
                              applyManualPriceOverride(
                                item.productId,
                                item.unitId,
                                t.price,
                                `Manual: ${t.name}`
                              )
                            }
                            className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:border-[#2563EB] text-[11px] font-medium text-slate-800 cursor-pointer"
                          >
                            {t.name} ({formatRupiah(t.price)})
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[#64748B]">Nominal (Rp):</span>
                      <input
                        type="number"
                        min={0}
                        value={item.manualPrice ?? item.sellPrice}
                        onChange={(e) =>
                          applyManualPriceOverride(
                            item.productId,
                            item.unitId,
                            Math.max(0, Number(e.target.value) || 0),
                            'Harga Manual Kasir'
                          )
                        }
                        className="flex-1 h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs font-mono tabular-nums focus:border-[#2563EB] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {editingItemDiscount === lineKey && settings.allowItemDiscount && (
                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-xs text-[#64748B]">Diskon (Rp):</span>
                    <input
                      type="number"
                      min={0}
                      max={lineGross}
                      value={item.discountAmount || ''}
                      onChange={(e) =>
                        updateItemDiscount(
                          item.productId,
                          item.unitId,
                          Number(e.target.value) || 0
                        )
                      }
                      placeholder="0"
                      className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 bg-[#F5F7FB] focus:bg-white text-xs font-mono tabular-nums focus:border-[#2563EB] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Cart Footer & Payment Panel */}
      <div className="p-4 bg-[#F5F7FB] border-t border-slate-200 space-y-3 shrink-0">
        {settings.allowTxDiscount && cartItems.length > 0 && (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Tag className="w-3.5 h-3.5 text-[#64748B]" />
              <span>Diskon Nota</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  setTxDiscountType((t) => (t === 'amount' ? 'percent' : 'amount'))
                }
                className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                title="Ubah tipe diskon (Rp / %)"
              >
                {txDiscountType === 'percent' ? (
                  <>
                    <Percent className="w-3 h-3" />
                    <span>%</span>
                  </>
                ) : (
                  <span>Rp</span>
                )}
              </button>
              <input
                type="number"
                min={0}
                max={txDiscountType === 'percent' ? 100 : totals.subtotal}
                value={txDiscountValue || ''}
                onChange={(e) => setTxDiscountValue(Number(e.target.value) || 0)}
                placeholder="0"
                className="w-24 h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-right text-xs font-mono tabular-nums text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="space-y-1 text-xs text-[#64748B] tabular-nums">
          <div className="flex justify-between">
            <span>Subtotal</span>
            <span className="font-mono font-medium text-slate-900">
              {formatRupiah(totals.subtotal)}
            </span>
          </div>
          {totals.txDiscountAmount > 0 && (
            <div className="flex justify-between text-[#DC2626]">
              <span>Diskon Nota</span>
              <span className="font-mono">-{formatRupiah(totals.txDiscountAmount)}</span>
            </div>
          )}
          {settings.taxEnabled && (
            <div className="flex justify-between">
              <span>Pajak ({settings.taxRate}%)</span>
              <span className="font-mono">{formatRupiah(totals.taxAmount)}</span>
            </div>
          )}
          <div className="flex justify-between items-baseline pt-2 border-t border-slate-200">
            <span className="text-sm font-bold text-[#14243A]">Total Bayar</span>
            <span className="text-xl font-bold font-mono text-[#14243A]">
              {formatRupiah(totals.grandTotal)}
            </span>
          </div>
        </div>

        <Button
          variant="success"
          size="lg"
          fullWidth
          disabled={cartItems.length === 0}
          onClick={() => setPaymentOpen(true)}
        >
          Bayar Sekarang · {formatRupiah(totals.grandTotal)}
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col lg:flex-row gap-5 lg:h-[calc(100vh-7.5rem)]">
      {/* Left Product Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Search & Category Filter */}
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 sm:p-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)] space-y-3 mb-4 shrink-0">
          <div className="flex gap-2.5">
            <SearchBar
              inputRef={searchInputRef}
              value={search}
              onChange={setSearch}
              onKeyDown={handleSearchKeyDown}
              placeholder="Cari nama produk atau scan barcode produk/satuan..."
              className="flex-1"
            />
            <Button variant="primary" onClick={() => setScannerOpen(true)} title="Scan Barcode via Kamera">
              <Camera className="w-4 h-4" />
              <span className="hidden sm:inline">Scan Kamera</span>
            </Button>
          </div>

          {/* Category Filter Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 thin-scrollbar">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[#2563EB] text-white shadow-2xs'
                  : 'bg-[#F5F7FB] text-slate-700 hover:bg-slate-200/80'
              }`}
            >
              Semua ({activeProducts.length})
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-[#2563EB] text-white shadow-2xs'
                    : 'bg-[#F5F7FB] text-slate-700 hover:bg-slate-200/80'
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        <div className="flex-1 overflow-y-auto thin-scrollbar pb-28 lg:pb-2">
          {filteredProducts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl">
              <EmptyState
                icon={ShoppingBag}
                title={
                  activeProducts.length === 0
                    ? 'Belum ada produk aktif di toko'
                    : 'Produk tidak ditemukan'
                }
                description={
                  activeProducts.length === 0
                    ? 'Tambahkan produk melalui menu Produk terlebih dahulu untuk mulai berjualan.'
                    : 'Coba kata kunci pencarian atau pilih kategori lain.'
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {filteredProducts.map((product) => {
                const totalQtyInCart = cartItems
                  .filter((c) => c.productId === product.id)
                  .reduce((s, c) => s + c.qty, 0);
                const outOfStock = product.stock <= 0;
                const lowStock = product.stock > 0 && product.stock <= product.minStock;
                const extraUnitCount = product.units?.length || 0;
                const tierCount = product.priceTiers?.length || 0;
                const hasMultiOrTier = extraUnitCount > 0 || tierCount > 0;

                return (
                  <div
                    key={product.id}
                    className={`rounded-2xl border bg-white overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(20,36,58,0.04)] transition-all ${
                      outOfStock
                        ? 'border-[#DC2626]/30 opacity-65'
                        : totalQtyInCart > 0
                        ? 'border-[#2563EB] ring-1 ring-[#2563EB]'
                        : 'border-slate-200 hover:border-[#2563EB]/60'
                    }`}
                  >
                    {/* Consistent 4:3 Product Image */}
                    <button
                      type="button"
                      disabled={outOfStock}
                      onClick={() => addProductToCart(product, 'base', 1)}
                      className="relative aspect-[4/3] w-full bg-[#F5F7FB] overflow-hidden block text-left cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ProductImage
                        blobId={product.imageBlobId}
                        alt={product.name}
                        className="w-full h-full object-cover"
                      />
                      {tierCount > 0 && (
                        <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-[#16A34A] text-white text-[10px] font-bold shadow-xs">
                          Grosir
                        </span>
                      )}
                      {totalQtyInCart > 0 && (
                        <span className="absolute top-2 right-2 min-w-[26px] h-[26px] px-1.5 rounded-lg bg-[#2563EB] text-white text-xs font-bold font-mono flex items-center justify-center shadow">
                          {totalQtyInCart}
                        </span>
                      )}
                    </button>

                    <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
                      <button
                        type="button"
                        disabled={outOfStock}
                        onClick={() => addProductToCart(product, 'base', 1)}
                        className="text-left cursor-pointer disabled:cursor-not-allowed"
                      >
                        <div className="text-[11px] text-[#64748B] truncate">
                          {product.categoryName || 'Umum'}
                          {extraUnitCount > 0 ? ` · ${extraUnitCount + 1} satuan` : ''}
                        </div>
                        <div className="text-sm font-semibold text-[#14243A] line-clamp-2 mt-0.5 leading-snug">
                          {product.name}
                        </div>
                      </button>

                      <div className="space-y-2">
                        <div className="flex items-end justify-between gap-1">
                          <div>
                            <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-[#14243A]">
                              {formatRupiah(product.sellPrice)}
                            </div>
                            <div className="text-[10px] text-[#64748B]">per {product.unit}</div>
                          </div>
                          <span
                            className={`text-[11px] font-semibold font-mono tabular-nums ${
                              outOfStock
                                ? 'text-[#DC2626]'
                                : lowStock
                                ? 'text-amber-700'
                                : 'text-[#64748B]'
                            }`}
                          >
                            {outOfStock ? 'Habis' : `${product.stock} ${product.unit}`}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={outOfStock}
                            onClick={() => addProductToCart(product, 'base', 1)}
                            className="flex-1 min-h-[36px] px-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:cursor-not-allowed"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Tambah</span>
                          </button>

                          {hasMultiOrTier && !outOfStock && (
                            <button
                              type="button"
                              onClick={() => openUnitPicker(product)}
                              title="Pilih Satuan & Harga Grosir"
                              className="min-h-[36px] px-2.5 rounded-xl border border-slate-200 bg-[#F5F7FB] hover:bg-slate-200/70 text-[#14243A] text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
                            >
                              <Layers className="w-3.5 h-3.5 text-[#2563EB]" />
                              <span className="hidden sm:inline">Satuan</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* PC Dedicated Right Cart Pane */}
      <aside className="hidden lg:flex lg:w-[400px] xl:w-[430px] shrink-0 bg-white border border-slate-200 rounded-2xl overflow-hidden flex-col shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        {renderCartContent()}
      </aside>

      {/* Mobile Floating Cart Summary Trigger */}
      <div className="lg:hidden fixed bottom-16 left-0 right-0 z-30 px-3 pb-2 pointer-events-none">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="pointer-events-auto w-full min-h-[52px] rounded-2xl bg-[#14243A] hover:bg-[#0F1B2D] text-white px-4 py-3 shadow-lg flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#2563EB] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <span className="text-sm font-bold tabular-nums">
              Keranjang ({totals.itemCount} item)
            </span>
          </div>
          <span className="text-base font-bold font-mono tabular-nums text-emerald-400">
            {formatRupiah(totals.grandTotal)}
          </span>
        </button>
      </div>

      {/* Mobile Bottom Sheet Cart */}
      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-40 bg-[#14243A]/60 flex items-end"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileCartOpen(false);
          }}
        >
          <div className="w-full h-[85dvh] rounded-t-3xl bg-white overflow-hidden flex flex-col shadow-2xl animate-sheet-in">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto my-2 shrink-0" />
            {renderCartContent()}
          </div>
        </div>
      )}

      {/* Multi-Satuan & Harga Grosir Picker Modal */}
      <Modal
        open={!!unitPickerProduct}
        onClose={() => setUnitPickerProduct(null)}
        title={unitPickerProduct?.name || 'Pilih Satuan'}
        subtitle={
          unitPickerProduct
            ? `Stok tersedia: ${unitPickerProduct.stock} ${unitPickerProduct.unit}`
            : undefined
        }
        maxWidthClass="sm:max-w-md"
        footer={
          unitPickerProduct && pickerResolved ? (
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] text-[#64748B]">Subtotal Pilihan</div>
                <div className="text-base font-bold font-mono text-[#14243A] tabular-nums">
                  {formatRupiah(pickerResolved.unitPrice * pickerQty)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="secondary" onClick={() => setUnitPickerProduct(null)}>
                  Batal
                </Button>
                <Button
                  variant="primary"
                  onClick={() => {
                    if (addProductToCart(unitPickerProduct, pickerUnitId, pickerQty)) {
                      playBeep(true);
                      setUnitPickerProduct(null);
                    }
                  }}
                >
                  <Plus className="w-4 h-4" />
                  <span>Masuk Keranjang</span>
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {unitPickerProduct && pickerResolved && (
          <div className="p-5 space-y-4">
            {/* Unit Segmented Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Pilih Satuan Penjualan
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {getProductUnitOptions(unitPickerProduct).map((opt) => {
                  const selected = pickerUnitId === opt.unitId;
                  return (
                    <button
                      key={opt.unitId}
                      type="button"
                      onClick={() => setPickerUnitId(opt.unitId)}
                      className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-[#2563EB] bg-[#2563EB]/8 ring-1 ring-[#2563EB]'
                          : 'border-slate-200 bg-white hover:bg-[#F5F7FB]'
                      }`}
                    >
                      <div className="text-xs font-bold text-[#14243A]">{opt.name}</div>
                      <div className="text-xs font-mono font-semibold text-[#2563EB] mt-0.5 tabular-nums">
                        {formatRupiah(opt.sellPrice)}
                      </div>
                      {opt.conversion > 1 && (
                        <div className="text-[10px] text-[#64748B] mt-0.5">
                          1 = {opt.conversion} {unitPickerProduct.unit}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Qty Stepper */}
            <div className="flex items-center justify-between rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5">
              <div>
                <div className="text-xs font-semibold text-[#14243A]">
                  Jumlah ({pickerResolved.unitOption.name})
                </div>
                <div className="text-[11px] text-[#64748B] tabular-nums">
                  {pickerResolved.unitOption.conversion > 1
                    ? `Total isi: ${pickerResolved.baseQty} ${unitPickerProduct.unit}`
                    : `Harga berlaku: ${formatRupiah(pickerResolved.unitPrice)}/${pickerResolved.unitOption.name}`}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPickerQty((q) => Math.max(1, q - 1))}
                  className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  value={pickerQty}
                  onChange={(e) => setPickerQty(Math.max(1, Number(e.target.value) || 1))}
                  className="w-14 h-9 text-center rounded-xl border border-slate-200 bg-white text-sm font-bold font-mono tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setPickerQty((q) => q + 1)}
                  className="w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Active Tier & Tier Table */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700">Daftar Harga Bertingkat</span>
                <StatusBadge tone="info" label={pickerResolved.tierName} withIcon={false} />
              </div>

              {getTiersForUnit(unitPickerProduct, pickerUnitId).length === 0 ? (
                <p className="text-xs text-[#64748B]">
                  Tidak ada tingkat harga khusus untuk satuan ini.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden text-xs">
                  {getTiersForUnit(unitPickerProduct, pickerUnitId).map((t) => {
                    const matched = pickerQty >= t.minQty && (t.maxQty === null || pickerQty <= t.maxQty);
                    return (
                      <div
                        key={t.id}
                        className={`px-3 py-2 flex items-center justify-between ${
                          matched ? 'bg-[#16A34A]/8 font-semibold' : 'bg-white'
                        }`}
                      >
                        <span className="text-slate-800">
                          {t.name} ({t.minQty}
                          {t.maxQty ? `–${t.maxQty}` : '+'} {pickerResolved.unitOption.name})
                        </span>
                        <span className="font-mono font-bold text-[#14243A] tabular-nums">
                          {formatRupiah(t.price)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Camera Barcode Scanner Modal */}
      <Modal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Scan Barcode ke Keranjang"
        maxWidthClass="sm:max-w-lg"
      >
        <div className="p-5">
          <CameraBarcodeScanner
            active={scannerOpen}
            onDetected={(code) => {
              handleBarcodeLookup(code);
            }}
          />
        </div>
      </Modal>

      {/* Payment Modal */}
      <PaymentModal
        open={paymentOpen}
        grandTotal={totals.grandTotal}
        itemCount={totals.itemCount}
        settings={settings}
        onConfirm={handleCompletePayment}
        onClose={() => setPaymentOpen(false)}
      />

      {/* Customer Picker & Quick-Add Modal */}
      <Modal
        open={customerPickerOpen}
        onClose={() => setCustomerPickerOpen(false)}
        title={quickAddOpen ? 'Tambah Pelanggan Baru' : 'Pilih Pelanggan Transaksi'}
        subtitle={
          quickAddOpen
            ? 'Pelanggan langsung tersimpan ke database lokal & terpilih'
            : 'Cari pelanggan terdaftar atau gunakan Pelanggan Umum'
        }
        maxWidthClass="sm:max-w-md"
      >
        {quickAddOpen ? (
          <form onSubmit={handleQuickAddCustomer} className="p-5 space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Pelanggan <span className="text-[#DC2626]">*</span>
              </label>
              <input
                type="text"
                value={quickCustName}
                onChange={(e) => setQuickCustName(e.target.value)}
                placeholder="Contoh: Ibu Ani / Warung Berkah"
                required
                autoFocus
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor Telepon
              </label>
              <input
                type="tel"
                value={quickCustPhone}
                onChange={(e) => setQuickCustPhone(e.target.value)}
                placeholder="08xxxxxxxxxx"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
              <input
                type="text"
                value={quickCustAddress}
                onChange={(e) => setQuickCustAddress(e.target.value)}
                placeholder="Alamat singkat (opsional)"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div className="flex justify-between gap-2 pt-2 border-t border-slate-200">
              <Button variant="secondary" onClick={() => setQuickAddOpen(false)}>
                Kembali
              </Button>
              <Button type="submit" variant="primary" disabled={savingQuickCust}>
                {savingQuickCust ? 'Menyimpan...' : 'Simpan & Pilih'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <SearchBar
                value={customerSearch}
                onChange={setCustomerSearch}
                placeholder="Cari nama, telepon, atau ID pelanggan..."
                className="flex-1"
                autoFocus
              />
              <Button variant="primary" size="sm" onClick={() => setQuickAddOpen(true)}>
                <UserPlus className="w-4 h-4" />
                <span>Baru</span>
              </Button>
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedCustomerId(null);
                setCustomerPickerOpen(false);
              }}
              className={`w-full p-3 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                selectedCustomerId === null
                  ? 'border-[#2563EB] bg-[#2563EB]/8'
                  : 'border-slate-200 bg-[#F5F7FB] hover:bg-slate-100'
              }`}
            >
              <div>
                <div className="text-xs font-bold text-[#14243A]">Pelanggan Umum</div>
                <div className="text-[11px] text-[#64748B]">
                  Pembeli langsung tanpa pendaftaran data pelanggan
                </div>
              </div>
              {selectedCustomerId === null && <Check className="w-4 h-4 text-[#2563EB]" />}
            </button>

            <div className="max-h-64 overflow-y-auto thin-scrollbar divide-y divide-slate-100 rounded-xl border border-slate-200">
              {filteredCustomers.length === 0 ? (
                <div className="py-6 px-4 text-center text-xs text-[#64748B]">
                  {customers.length === 0
                    ? 'Belum ada pelanggan terdaftar. Klik tombol Baru untuk menambahkan.'
                    : 'Tidak ada pelanggan aktif sesuai pencarian.'}
                </div>
              ) : (
                filteredCustomers.map((c) => {
                  const chosen = selectedCustomerId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCustomerId(c.id);
                        setCustomerPickerOpen(false);
                      }}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        chosen ? 'bg-[#2563EB]/8' : 'bg-white hover:bg-[#F5F7FB]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#14243A] truncate">
                          {c.name}{' '}
                          <span className="font-mono font-normal text-[#64748B]">
                            ({c.code})
                          </span>
                        </div>
                        <div className="text-[11px] text-[#64748B] truncate">
                          {c.phone || 'Tanpa telepon'}
                          {c.address ? ` · ${c.address}` : ''}
                        </div>
                      </div>
                      {chosen && <Check className="w-4 h-4 text-[#2563EB] shrink-0" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Clear Cart */}
      <ConfirmModal
        open={clearConfirmOpen}
        title="Kosongkan Keranjang?"
        message="Semua barang yang ada di keranjang belanja saat ini akan dihapus."
        confirmLabel="Ya, Kosongkan"
        variant="danger"
        onConfirm={handleClearCart}
        onCancel={() => setClearConfirmOpen(false)}
      />
    </div>
  );
};
