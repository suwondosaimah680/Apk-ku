import React, { useMemo, useState } from 'react';
import { Ban, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import type {
  Product,
  Purchase,
  PurchaseItem,
  StoreSettings,
  Supplier,
  User,
} from '../../types/pos';
import { formatDate, formatRupiah, getLocalDateKey } from '../../utils/format';
import { getProductUnitOptions, resolveUnitOption } from '../../utils/pricing';
import { cancelPurchaseTransaction, createPurchaseTransaction } from '../../db/transactions';
import { ConfirmModal } from '../../components/ConfirmModal';
import {
  Button,
  EmptyState,
  Modal,
  Pagination,
  StatusBadge,
} from '../../components/ui';

interface PembelianPageProps {
  purchases: Purchase[];
  suppliers: Supplier[];
  products: Product[];
  user: User;
  settings: StoreSettings;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const PAGE_SIZE = 15;

export const PembelianPage: React.FC<PembelianPageProps> = ({
  purchases,
  suppliers,
  products,
  user,
  settings,
  onRefresh,
  onNotify,
}) => {
  const canManage = user.role === 'admin' || user.permissions.canManageStock;
  const [modalOpen, setModalOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Purchase | null>(null);
  const [page, setPage] = useState(1);

  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getLocalDateKey());
  const [supplierId, setSupplierId] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<'paid' | 'unpaid' | 'partial'>('paid');
  const [paidAmount, setPaidAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [updateBuyPrice, setUpdateBuyPrice] = useState(true);
  const [items, setItems] = useState<PurchaseItem[]>([]);

  // Item adder state
  const [selectedProdId, setSelectedProdId] = useState('');
  const [selectedUnitId, setSelectedUnitId] = useState('base');
  const [itemQty, setItemQty] = useState('1');
  const [itemBuyPrice, setItemBuyPrice] = useState('0');
  const [saving, setSaving] = useState(false);

  const sortedPurchases = useMemo(
    () => [...purchases].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [purchases]
  );

  const paginatedPurchases = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return sortedPurchases.slice(start, start + PAGE_SIZE);
  }, [sortedPurchases, page]);

  const totalPurchase = useMemo(
    () => items.reduce((s, i) => s + i.subtotal, 0),
    [items]
  );

  const selectedProduct = useMemo(
    () => products.find((x) => x.id === selectedProdId) || null,
    [products, selectedProdId]
  );

  const selectedProductUnits = useMemo(
    () => (selectedProduct ? getProductUnitOptions(selectedProduct) : []),
    [selectedProduct]
  );

  const activeUnitOption = useMemo(
    () => (selectedProduct ? resolveUnitOption(selectedProduct, selectedUnitId) : null),
    [selectedProduct, selectedUnitId]
  );

  const openModal = () => {
    setInvoiceNumber(`INV-${Date.now().toString().slice(-6)}`);
    setPurchaseDate(getLocalDateKey());
    setSupplierId(suppliers[0]?.id || '');
    setPaymentStatus('paid');
    setPaidAmount('0');
    setNotes('');
    setUpdateBuyPrice(true);
    setItems([]);
    const firstProd = products[0];
    setSelectedProdId(firstProd?.id || '');
    setSelectedUnitId('base');
    setItemQty('1');
    setItemBuyPrice(firstProd ? String(firstProd.buyPrice) : '0');
    setModalOpen(true);
  };

  const handleSelectProduct = (prodId: string) => {
    setSelectedProdId(prodId);
    setSelectedUnitId('base');
    const p = products.find((x) => x.id === prodId);
    if (p) setItemBuyPrice(String(p.buyPrice));
  };

  const handleSelectUnit = (unitId: string) => {
    setSelectedUnitId(unitId);
    if (selectedProduct) {
      const opt = resolveUnitOption(selectedProduct, unitId);
      setItemBuyPrice(String(Math.round(selectedProduct.buyPrice * opt.conversion)));
    }
  };

  const handleAddItem = () => {
    if (!selectedProduct) return;
    const opt = resolveUnitOption(selectedProduct, selectedUnitId);
    if (opt.conversion <= 0) {
      onNotify('Konversi satuan harus lebih besar dari 0.', 'error');
      return;
    }
    const qty = Math.max(1, Number(itemQty) || 1);
    const buyPrice = Math.max(0, Number(itemBuyPrice) || 0);
    const conversion = opt.conversion;
    const baseQty = qty * conversion;

    setItems((prev) => {
      const existing = prev.find(
        (i) => i.productId === selectedProduct.id && (i.unitId || 'base') === opt.unitId
      );
      if (existing) {
        const nextQty = existing.qty + qty;
        return prev.map((i) =>
          i.productId === selectedProduct.id && (i.unitId || 'base') === opt.unitId
            ? {
                ...i,
                qty: nextQty,
                baseQty: nextQty * conversion,
                buyPrice,
                subtotal: nextQty * buyPrice,
              }
            : i
        );
      }
      return [
        ...prev,
        {
          productId: selectedProduct.id,
          productName: selectedProduct.name,
          barcode: opt.barcode || selectedProduct.barcode || selectedProduct.code,
          unitId: opt.unitId,
          unit: opt.name,
          baseUnit: selectedProduct.unit,
          conversion,
          baseQty,
          qty,
          buyPrice,
          subtotal: qty * buyPrice,
        },
      ];
    });
  };

  const handleSavePurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const sup = suppliers.find((s) => s.id === supplierId);
    setSaving(true);
    try {
      await createPurchaseTransaction({
        invoiceNumber,
        purchaseDate,
        supplierId: sup?.id || '',
        supplierName: sup?.name || 'Supplier Umum',
        items,
        paymentStatus,
        paidAmount: paymentStatus === 'paid' ? totalPurchase : Number(paidAmount) || 0,
        notes,
        updateBuyPrice,
        user,
      });
      await onRefresh();
      setModalOpen(false);
      onNotify('Pembelian berhasil disimpan dan stok dasar otomatis bertambah sesuai konversi.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pembelian.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelPurchase = async (reason?: string) => {
    if (!cancelTarget || !reason) return;
    await cancelPurchaseTransaction(cancelTarget.id, user, reason);
    setCancelTarget(null);
    await onRefresh();
    onNotify('Pembelian dibatalkan dan stok produk dikoreksi.');
  };

  const previewQty = Math.max(1, Number(itemQty) || 1);
  const previewBuyPrice = Math.max(0, Number(itemBuyPrice) || 0);
  const previewBaseQty = activeUnitOption ? previewQty * activeUnitOption.conversion : previewQty;
  const previewBaseUnitCost =
    activeUnitOption && activeUnitOption.conversion > 0
      ? Math.round(previewBuyPrice / activeUnitOption.conversion)
      : previewBuyPrice;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#14243A]">Pembelian Barang dari Supplier</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Dukung pembelian multi-satuan (pcs, dus, karton) · Stok otomatis bertambah dalam satuan dasar
          </p>
        </div>
        {canManage && (
          <Button variant="primary" onClick={openModal}>
            <Plus className="w-4 h-4" />
            <span>Catat Pembelian Baru</span>
          </Button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        {sortedPurchases.length === 0 ? (
          <EmptyState
            icon={ShoppingBag}
            title="Belum ada riwayat pembelian"
            description="Catat faktur pembelian dari supplier untuk menambah stok barang otomatis."
            action={
              canManage ? (
                <Button variant="primary" size="sm" onClick={openModal}>
                  <Plus className="w-4 h-4" />
                  <span>Catat Pembelian</span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                    <th className="py-3 px-4">No. Faktur</th>
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Supplier</th>
                    <th className="py-3 px-4">Item &amp; Konversi</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Pembayaran</th>
                    <th className="py-3 px-4">Status</th>
                    {canManage && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginatedPurchases.map((pur) => {
                    const totalBaseUnits = pur.items.reduce(
                      (s, i) => s + (i.baseQty ?? i.qty * (i.conversion ?? 1)),
                      0
                    );
                    return (
                      <tr key={pur.id} className="hover:bg-[#F5F7FB]/80 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#2563EB]">
                          {pur.invoiceNumber}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                          {formatDate(pur.purchaseDate, settings.dateFormat)}
                        </td>
                        <td className="py-3 px-4 font-medium text-[#14243A]">{pur.supplierName}</td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div className="font-medium text-slate-800">
                            {pur.items.length} baris · {totalBaseUnits} satuan dasar
                          </div>
                          <div className="text-[11px] text-[#64748B] truncate max-w-[260px]">
                            {pur.items
                              .map((i) =>
                                (i.conversion ?? 1) > 1
                                  ? `${i.productName} (${i.qty} ${i.unit} = ${i.baseQty ?? i.qty * (i.conversion ?? 1)} ${i.baseUnit || ''})`
                                  : `${i.productName} (${i.qty} ${i.unit})`
                              )
                              .join(', ')}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[#14243A] tabular-nums">
                          {formatRupiah(pur.totalAmount)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700">
                          {pur.paymentStatus === 'paid'
                            ? 'Lunas'
                            : pur.paymentStatus === 'partial'
                            ? `Sebagian (${formatRupiah(pur.paidAmount)})`
                            : 'Belum Lunas'}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge
                            tone={pur.status === 'cancelled' ? 'danger' : 'success'}
                            label={pur.status === 'cancelled' ? 'Dibatalkan' : 'Selesai'}
                          />
                        </td>
                        {canManage && (
                          <td className="py-3 px-4 text-right">
                            {pur.status === 'completed' && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(pur)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>Batalkan</span>
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalItems={sortedPurchases.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Create Purchase Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Catat Transaksi Pembelian"
        maxWidthClass="sm:max-w-2xl"
        footer={
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] text-[#64748B]">Total Pembelian</div>
              <div className="text-lg font-bold font-mono text-[#14243A] tabular-nums">
                {formatRupiah(totalPurchase)}
              </div>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setModalOpen(false)}>
                Batal
              </Button>
              <Button
                type="submit"
                form="purchase-form"
                variant="success"
                disabled={saving || items.length === 0}
              >
                {saving ? 'Menyimpan...' : 'Simpan & Tambah Stok'}
              </Button>
            </div>
          </div>
        }
      >
        <form id="purchase-form" onSubmit={handleSavePurchase} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor Faktur *
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono focus:border-[#2563EB] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Pembelian
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Supplier</label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
              >
                <option value="">Supplier Umum</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Add Product Row */}
          <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-[#14243A]">Tambah Barang ke Faktur</div>
            {products.length === 0 ? (
              <p className="text-xs text-[#DC2626]">
                Belum ada produk terdaftar. Tambahkan produk di menu Produk terlebih dahulu.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <select
                    value={selectedProdId}
                    onChange={(e) => handleSelectProduct(e.target.value)}
                    className="sm:col-span-4 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} (Stok: {p.stock} {p.unit})
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedUnitId}
                    onChange={(e) => handleSelectUnit(e.target.value)}
                    className="sm:col-span-2 min-h-[40px] px-2.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-[#2563EB]"
                    title="Satuan Pembelian"
                  >
                    {selectedProductUnits.map((u) => (
                      <option key={u.unitId} value={u.unitId}>
                        {u.name} {u.conversion > 1 ? `(${u.conversion})` : ''}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    value={itemQty}
                    onChange={(e) => setItemQty(e.target.value)}
                    placeholder="Qty"
                    className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                  />
                  <input
                    type="number"
                    min={0}
                    value={itemBuyPrice}
                    onChange={(e) => setItemBuyPrice(e.target.value)}
                    placeholder="Harga Beli / Satuan"
                    className="sm:col-span-2 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs font-mono"
                  />
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={handleAddItem}
                    className="sm:col-span-2"
                  >
                    + Tambah
                  </Button>
                </div>
                {selectedProduct && activeUnitOption && (
                  <div className="text-[11px] text-[#64748B] flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span>
                      Konversi:{' '}
                      <span className="font-semibold text-[#14243A]">
                        1 {activeUnitOption.name} = {activeUnitOption.conversion}{' '}
                        {selectedProduct.unit}
                      </span>{' '}
                      · Tambah stok:{' '}
                      <span className="font-mono font-bold text-[#16A34A]">
                        +{previewBaseQty} {selectedProduct.unit}
                      </span>
                    </span>
                    <span className="font-mono text-slate-700">
                      Modal/{selectedProduct.unit}: {formatRupiah(previewBaseUnitCost)}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Added Items Table */}
          {items.length > 0 && (
            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F7FB] border-b border-slate-200 text-[#64748B]">
                  <tr>
                    <th className="py-2.5 px-3">Produk</th>
                    <th className="py-2.5 px-3 text-right">Qty &amp; Konversi</th>
                    <th className="py-2.5 px-3 text-right">Harga / Satuan</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                    <th className="py-2.5 px-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((it) => {
                    const conv = it.conversion ?? 1;
                    const baseQty = it.baseQty ?? it.qty * conv;
                    return (
                      <tr key={`${it.productId}_${it.unitId || it.unit}`}>
                        <td className="py-2 px-3 font-medium text-[#14243A]">{it.productName}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          <div className="font-semibold text-[#14243A]">
                            {it.qty} {it.unit}
                          </div>
                          {conv > 1 && (
                            <div className="text-[11px] text-[#16A34A]">
                              +{baseQty} {it.baseUnit}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">
                          {formatRupiah(it.buyPrice)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold tabular-nums">
                          {formatRupiah(it.subtotal)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setItems((prev) =>
                                prev.filter(
                                  (x) =>
                                    !(
                                      x.productId === it.productId &&
                                      (x.unitId || x.unit) === (it.unitId || it.unit)
                                    )
                                )
                              )
                            }
                            className="p-1 text-[#DC2626] hover:bg-[#DC2626]/10 rounded cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Status Pembayaran
              </label>
              <select
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as typeof paymentStatus)}
                className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
              >
                <option value="paid">Lunas</option>
                <option value="partial">Dibayar Sebagian</option>
                <option value="unpaid">Hutang / Belum Lunas</option>
              </select>
            </div>
            {paymentStatus === 'partial' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nominal Sudah Dibayar (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={updateBuyPrice}
              onChange={(e) => setUpdateBuyPrice(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
            />
            <span>
              Perbarui harga beli satuan dasar produk sesuai faktur (dikonversi otomatis)
            </span>
          </label>
        </form>
      </Modal>

      <ConfirmModal
        open={!!cancelTarget}
        title="Batalkan Pembelian?"
        message={`Pembelian faktur ${cancelTarget?.invoiceNumber} akan ditandai dibatalkan dan stok barang akan dikurangi kembali.`}
        confirmLabel="Ya, Batalkan Pembelian"
        variant="danger"
        requireReason={true}
        reasonPlaceholder="Contoh: Salah input faktur / barang diretur"
        onConfirm={handleCancelPurchase}
        onCancel={() => setCancelTarget(null)}
      />
    </div>
  );
};
