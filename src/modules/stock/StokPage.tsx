import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownCircle, ArrowUpCircle, Boxes, SlidersHorizontal } from 'lucide-react';
import type { Product, StockMovement, StockMovementType, StoreSettings, User } from '../../types/pos';
import { formatDateTime } from '../../utils/format';
import { adjustStockAtomic } from '../../db/transactions';
import {
  Button,
  EmptyState,
  Modal,
  Pagination,
  SearchBar,
  StatusBadge,
} from '../../components/ui';

interface StokPageProps {
  products: Product[];
  movements: StockMovement[];
  user: User;
  settings: StoreSettings;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const PAGE_SIZE = 15;

const MOVEMENT_LABEL: Record<StockMovementType, string> = {
  initial: 'Stok Awal',
  in: 'Stok Masuk',
  out: 'Stok Keluar',
  sale: 'Penjualan Kasir',
  sale_cancel: 'Batal Transaksi',
  purchase: 'Pembelian Supplier',
  purchase_cancel: 'Batal Pembelian',
  adjustment: 'Penyesuaian / Opname',
};

export const StokPage: React.FC<StokPageProps> = ({
  products,
  movements,
  user,
  settings,
  onRefresh,
  onNotify,
}) => {
  const canManage = user.role === 'admin' || user.permissions.canManageStock;
  const [tab, setTab] = useState<'ringkasan' | 'riwayat'>('ringkasan');
  const [filterMode, setFilterMode] = useState<'all' | 'low' | 'empty'>('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Modal adjustment
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [adjType, setAdjType] = useState<StockMovementType>('in');
  const [qtyInput, setQtyInput] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [tab, filterMode, search]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products
      .filter((p) => {
        if (filterMode === 'empty' && p.stock > 0) return false;
        if (filterMode === 'low' && (p.stock <= 0 || p.stock > p.minStock)) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.barcode.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.stock - b.stock);
  }, [products, filterMode, search]);

  const sortedMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...movements]
      .filter((m) =>
        q
          ? m.productName.toLowerCase().includes(q) ||
            m.reason.toLowerCase().includes(q) ||
            m.userName.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [movements, search]);

  const paginatedProducts = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, page]);

  const paginatedMovements = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return sortedMovements.slice(start, start + PAGE_SIZE);
  }, [sortedMovements, page]);

  const openAdjust = (p: Product, type: StockMovementType) => {
    setSelectedProduct(p);
    setAdjType(type);
    setQtyInput(type === 'adjustment' ? String(p.stock) : '');
    setReason('');
  };

  const handleSaveAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProduct || !canManage) return;
    setSubmitting(true);
    try {
      await adjustStockAtomic({
        productId: selectedProduct.id,
        type: adjType,
        qtyInput: Number(qtyInput) || 0,
        reason,
        user,
      });
      await onRefresh();
      setSelectedProduct(null);
      onNotify('Perubahan stok berhasil disimpan dan dicatat ke riwayat.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengubah stok.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#14243A]">Manajemen Stok &amp; Riwayat</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Setiap perubahan stok dicatat otomatis dengan pengguna dan alasan perubahan
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F5F7FB] border border-slate-200 rounded-xl self-start">
            <button
              type="button"
              onClick={() => setTab('ringkasan')}
              className={`min-h-[36px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'ringkasan'
                  ? 'bg-[#2563EB] text-white shadow-2xs'
                  : 'text-[#64748B] hover:text-slate-900'
              }`}
            >
              Stok Produk
            </button>
            <button
              type="button"
              onClick={() => setTab('riwayat')}
              className={`min-h-[36px] px-4 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                tab === 'riwayat'
                  ? 'bg-[#2563EB] text-white shadow-2xs'
                  : 'text-[#64748B] hover:text-slate-900'
              }`}
            >
              Riwayat Stok ({movements.length})
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder={
              tab === 'ringkasan'
                ? 'Cari nama produk atau barcode...'
                : 'Cari produk, alasan, atau pengguna...'
            }
            className="flex-1"
          />

          {tab === 'ringkasan' && (
            <div className="flex items-center gap-1.5">
              {[
                { id: 'all', label: 'Semua' },
                { id: 'low', label: 'Menipis' },
                { id: 'empty', label: 'Habis' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterMode(f.id as typeof filterMode)}
                  className={`min-h-[42px] px-3.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    filterMode === f.id
                      ? 'border-[#2563EB] bg-[#2563EB] text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-[#F5F7FB]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {tab === 'ringkasan' ? (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
          {filteredProducts.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="Tidak ada produk sesuai filter"
              description="Coba ubah kata kunci pencarian atau filter kondisi stok."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                      <th className="py-3 px-4">Produk</th>
                      <th className="py-3 px-4 text-right">Stok Saat Ini</th>
                      <th className="py-3 px-4 text-right">Stok Min</th>
                      <th className="py-3 px-4">Status</th>
                      {canManage && <th className="py-3 px-4 text-right">Sesuaikan Stok</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {paginatedProducts.map((p) => (
                      <tr key={p.id} className="hover:bg-[#F5F7FB]/80 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#14243A]">{p.name}</div>
                          <div className="text-xs text-[#64748B] font-mono">
                            {p.barcode || p.code}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[#14243A] tabular-nums">
                          {p.stock} {p.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-[#64748B] tabular-nums">
                          {p.minStock} {p.unit}
                        </td>
                        <td className="py-3 px-4">
                          {p.stock <= 0 ? (
                            <StatusBadge tone="danger" label="Stok Habis" />
                          ) : p.stock <= p.minStock ? (
                            <StatusBadge tone="warning" label="Stok Menipis" />
                          ) : (
                            <StatusBadge tone="success" label="Aman" />
                          )}
                        </td>
                        {canManage && (
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openAdjust(p, 'in')}
                                className="min-h-[34px] px-2.5 rounded-xl bg-[#16A34A]/10 hover:bg-[#16A34A]/20 text-[#15803D] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <ArrowDownCircle className="w-3.5 h-3.5" />
                                <span>Masuk</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openAdjust(p, 'out')}
                                className="min-h-[34px] px-2.5 rounded-xl bg-[#DC2626]/10 hover:bg-[#DC2626]/20 text-[#DC2626] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <ArrowUpCircle className="w-3.5 h-3.5" />
                                <span>Keluar</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openAdjust(p, 'adjustment')}
                                className="min-h-[34px] px-2.5 rounded-xl bg-[#F5F7FB] hover:bg-slate-200/70 border border-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" />
                                <span>Opname</span>
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={page}
                totalItems={filteredProducts.length}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
          {sortedMovements.length === 0 ? (
            <EmptyState
              icon={Boxes}
              title="Belum ada catatan perubahan stok"
              description="Riwayat stok masuk, keluar, penjualan, dan stok opname akan tercatat di sini."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                      <th className="py-3 px-4">Tanggal &amp; Waktu</th>
                      <th className="py-3 px-4">Produk</th>
                      <th className="py-3 px-4">Jenis</th>
                      <th className="py-3 px-4 text-right">Perubahan</th>
                      <th className="py-3 px-4 text-right">Sebelum → Sesudah</th>
                      <th className="py-3 px-4">Alasan</th>
                      <th className="py-3 px-4">Pengguna</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {paginatedMovements.map((m) => (
                      <tr key={m.id} className="hover:bg-[#F5F7FB]/80 transition-colors">
                        <td className="py-3 px-4 text-[#64748B] font-mono tabular-nums whitespace-nowrap">
                          {formatDateTime(m.createdAt, settings.dateFormat)}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#14243A]">{m.productName}</td>
                        <td className="py-3 px-4 text-slate-700">{MOVEMENT_LABEL[m.type]}</td>
                        <td
                          className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                            m.qtyChange >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
                          }`}
                        >
                          {m.qtyChange >= 0 ? `+${m.qtyChange}` : m.qtyChange}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#64748B] tabular-nums">
                          {m.stockBefore} → <strong className="text-[#14243A]">{m.stockAfter}</strong>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{m.reason}</td>
                        <td className="py-3 px-4 text-[#64748B]">{m.userName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={page}
                totalItems={sortedMovements.length}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </>
          )}
        </div>
      )}

      {/* Adjustment Modal */}
      <Modal
        open={!!selectedProduct}
        onClose={() => setSelectedProduct(null)}
        title={
          adjType === 'in'
            ? 'Catat Stok Masuk'
            : adjType === 'out'
            ? 'Catat Stok Keluar'
            : 'Penyesuaian / Stok Opname'
        }
        subtitle={
          selectedProduct
            ? `${selectedProduct.name} (Stok saat ini: ${selectedProduct.stock} ${selectedProduct.unit})`
            : undefined
        }
        maxWidthClass="sm:max-w-md"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <Button variant="secondary" onClick={() => setSelectedProduct(null)}>
              Batal
            </Button>
            <Button type="submit" form="stock-adjust-form" variant="primary" disabled={submitting}>
              {submitting ? 'Menyimpan...' : 'Simpan Perubahan'}
            </Button>
          </div>
        }
      >
        {selectedProduct && (
          <form id="stock-adjust-form" onSubmit={handleSaveAdjust} className="p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {adjType === 'adjustment'
                  ? `Stok Akhir Seharusnya (${selectedProduct.unit})`
                  : `Jumlah (${selectedProduct.unit})`}
              </label>
              <input
                type="number"
                min={adjType === 'adjustment' ? 0 : 1}
                value={qtyInput}
                onChange={(e) => setQtyInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-base font-bold font-mono text-[#14243A] focus:border-[#2563EB] focus:outline-none"
                required
                autoFocus
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Alasan Perubahan (Wajib) *
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Contoh: Barang rusak, stok opname bulanan, tambahan stok"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                required
              />
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
