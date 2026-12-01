import React, { useEffect, useMemo, useState } from 'react';
import { Ban, Download, Eye, History, Printer } from 'lucide-react';
import type { StoreSettings, Transaction, User } from '../../types/pos';
import { formatDateTime, formatRupiah, getLocalDateKey } from '../../utils/format';
import { voidSaleTransaction } from '../../db/transactions';
import { exportRowsToCSV, exportRowsToExcel } from '../../utils/spreadsheet';
import { ConfirmModal } from '../../components/ConfirmModal';
import {
  Button,
  EmptyState,
  Modal,
  Pagination,
  SearchBar,
  StatusBadge,
} from '../../components/ui';

interface RiwayatPageProps {
  transactions: Transaction[];
  users: User[];
  currentUser: User;
  settings: StoreSettings;
  onRefresh: () => Promise<void>;
  onViewReceipt: (tx: Transaction) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const PAGE_SIZE = 15;

export const RiwayatPage: React.FC<RiwayatPageProps> = ({
  transactions,
  users,
  currentUser,
  settings,
  onRefresh,
  onViewReceipt,
  onNotify,
}) => {
  const canVoid = currentUser.role === 'admin' || currentUser.permissions.canVoidTransaction;

  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [cashierFilter, setCashierFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [voidTarget, setVoidTarget] = useState<Transaction | null>(null);

  useEffect(() => {
    setPage(1);
  }, [search, dateFrom, dateTo, cashierFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...transactions]
      .filter((t) => {
        if (cashierFilter !== 'all' && t.cashierId !== cashierFilter) return false;
        const dKey = getLocalDateKey(new Date(t.createdAt));
        if (dateFrom && dKey < dateFrom) return false;
        if (dateTo && dKey > dateTo) return false;
        if (!q) return true;
        return (
          t.txNumber.toLowerCase().includes(q) ||
          t.cashierName.toLowerCase().includes(q) ||
          (t.customerName || '').toLowerCase().includes(q) ||
          t.items.some((i) => i.name.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [transactions, search, dateFrom, dateTo, cashierFilter]);

  const paginated = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const handleVoidConfirm = async (reason?: string) => {
    if (!voidTarget || !reason) return;
    await voidSaleTransaction(voidTarget.id, currentUser, reason);
    setVoidTarget(null);
    setDetailTx(null);
    await onRefresh();
    onNotify('Transaksi berhasil dibatalkan dan stok barang telah dikembalikan.');
  };

  const buildExportRows = () =>
    filtered.map((t) => ({
      NoTransaksi: t.txNumber,
      Waktu: formatDateTime(t.createdAt, settings.dateFormat),
      Kasir: t.cashierName,
      Pelanggan: t.customerName || 'Pelanggan Umum',
      JumlahBarang: t.itemCount,
      RincianItem: t.items
        .map((it) => {
          const conv = it.conversion ?? 1;
          const bQty = it.baseQty ?? it.qty * conv;
          const bUnit = it.baseUnit || it.unit;
          return conv > 1
            ? `${it.name} (${it.qty} ${it.unit} = ${bQty} ${bUnit} · ${it.tierName || 'Normal'})`
            : `${it.name} (${it.qty} ${it.unit} · ${it.tierName || 'Normal'})`;
        })
        .join('; '),
      Subtotal: t.subtotal,
      Diskon: t.itemDiscountTotal + t.txDiscountAmount,
      Pajak: t.taxAmount,
      Total: t.total,
      Metode: t.paymentMethodLabel,
      Status: t.status === 'cancelled' ? 'Dibatalkan' : 'Selesai',
      AlasanBatal: t.cancelReason || '',
    }));

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#14243A]">Riwayat Transaksi Penjualan</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {filtered.length} transaksi ditampilkan · Transaksi yang dibatalkan tetap tercatat untuk audit
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                filtered.length
                  ? exportRowsToCSV(buildExportRows(), 'riwayat_transaksi_sipmart.csv')
                  : onNotify('Tidak ada transaksi untuk diexport.', 'error')
              }
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                filtered.length
                  ? exportRowsToExcel(buildExportRows(), 'Transaksi', 'riwayat_transaksi_sipmart.xlsx')
                  : onNotify('Tidak ada transaksi untuk diexport.', 'error')
              }
            >
              <Download className="w-4 h-4" />
              <span>Export Excel</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Cari no. struk / produk..."
          />
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
            title="Dari Tanggal"
          />
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
            title="Sampai Tanggal"
          />
          <select
            value={cashierFilter}
            onChange={(e) => setCashierFilter(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">Semua Kasir</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.fullName}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        {filtered.length === 0 ? (
          <EmptyState
            icon={History}
            title="Belum ada transaksi sesuai filter"
            description="Coba ubah rentang tanggal atau kata kunci pencarian untuk melihat transaksi lainnya."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                    <th className="py-3 px-4">No. Transaksi</th>
                    <th className="py-3 px-4">Tanggal &amp; Waktu</th>
                    <th className="py-3 px-4">Kasir</th>
                    <th className="py-3 px-4">Pelanggan</th>
                    <th className="py-3 px-4 text-right">Barang</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4">Metode</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((tx) => (
                    <tr key={tx.id} className="hover:bg-[#F5F7FB]/80 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#2563EB]">
                        {tx.txNumber}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                        {formatDateTime(tx.createdAt, settings.dateFormat)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-800">{tx.cashierName}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {tx.customerName || 'Pelanggan Umum'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {tx.itemCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#14243A] tabular-nums">
                        {formatRupiah(tx.total)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{tx.paymentMethodLabel}</td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          tone={tx.status === 'cancelled' ? 'danger' : 'success'}
                          label={tx.status === 'cancelled' ? 'Dibatalkan' : 'Selesai'}
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setDetailTx(tx)}
                            className="p-2 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#2563EB]/10 cursor-pointer"
                            title="Lihat Detail"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onViewReceipt(tx)}
                            className="p-2 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#2563EB]/10 cursor-pointer"
                            title="Cetak Ulang Struk"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {canVoid && tx.status === 'completed' && (
                            <button
                              type="button"
                              onClick={() => setVoidTarget(tx)}
                              className="p-2 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                              title="Batalkan Transaksi"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalItems={filtered.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Transaction Detail Modal */}
      <Modal
        open={!!detailTx}
        onClose={() => setDetailTx(null)}
        title={detailTx?.txNumber || 'Detail Transaksi'}
        subtitle={
          detailTx
            ? `${formatDateTime(detailTx.createdAt, settings.dateFormat)} · Kasir: ${
                detailTx.cashierName
              } · Pelanggan: ${detailTx.customerName || 'Pelanggan Umum'}`
            : undefined
        }
        maxWidthClass="sm:max-w-lg"
        footer={
          detailTx ? (
            <div className="flex items-center justify-between gap-2">
              {canVoid && detailTx.status === 'completed' ? (
                <Button variant="danger" size="sm" onClick={() => setVoidTarget(detailTx)}>
                  Batalkan Transaksi
                </Button>
              ) : (
                <div />
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  const tx = detailTx;
                  setDetailTx(null);
                  onViewReceipt(tx);
                }}
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Ulang Struk</span>
              </Button>
            </div>
          ) : undefined
        }
      >
        {detailTx && (
          <div className="p-5 space-y-4">
            {detailTx.status === 'cancelled' && (
              <div className="rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/20 p-3.5 text-xs text-[#DC2626] space-y-1">
                <div className="font-bold">TRANSAKSI DIBATALKAN</div>
                <div>Oleh: {detailTx.cancelledBy}</div>
                <div>Alasan: {detailTx.cancelReason}</div>
              </div>
            )}

            <div className="border border-slate-200 rounded-xl overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F5F7FB] border-b border-slate-200 text-[#64748B]">
                  <tr>
                    <th className="py-2.5 px-3">Produk</th>
                    <th className="py-2.5 px-3 text-right">Qty &amp; Satuan</th>
                    <th className="py-2.5 px-3 text-right">Harga &amp; Tingkat</th>
                    <th className="py-2.5 px-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailTx.items.map((it, idx) => {
                    const conv = it.conversion ?? 1;
                    const bQty = it.baseQty ?? it.qty * conv;
                    const bUnit = it.baseUnit || it.unit;
                    return (
                      <tr key={idx}>
                        <td className="py-2.5 px-3 font-medium text-[#14243A]">{it.name}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div>
                            {it.qty} {it.unit}
                          </div>
                          {conv > 1 && (
                            <div className="text-[11px] text-[#64748B]">
                              = {bQty} {bUnit}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          <div>{formatRupiah(it.sellPrice)}</div>
                          {it.tierName && (
                            <div className="text-[11px] text-[#16A34A] font-sans">
                              {it.tierName}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums">
                          {formatRupiah(it.subtotal)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="space-y-1.5 text-xs text-[#64748B] tabular-nums">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-mono text-slate-900">{formatRupiah(detailTx.subtotal)}</span>
              </div>
              {detailTx.txDiscountAmount > 0 && (
                <div className="flex justify-between text-[#DC2626]">
                  <span>Diskon Transaksi</span>
                  <span className="font-mono">-{formatRupiah(detailTx.txDiscountAmount)}</span>
                </div>
              )}
              {detailTx.taxEnabled && detailTx.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span>Pajak ({detailTx.taxRate}%)</span>
                  <span className="font-mono">{formatRupiah(detailTx.taxAmount)}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-[#14243A] pt-2 border-t border-slate-200">
                <span>Total</span>
                <span className="font-mono">{formatRupiah(detailTx.total)}</span>
              </div>
              <div className="flex justify-between pt-1">
                <span>Pembayaran ({detailTx.paymentMethodLabel})</span>
                <span className="font-mono text-slate-900">
                  {formatRupiah(detailTx.amountPaid)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Kembalian</span>
                <span className="font-mono text-[#16A34A]">
                  {formatRupiah(detailTx.changeAmount)}
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={!!voidTarget}
        title="Batalkan Transaksi Penjualan?"
        message={`Transaksi ${voidTarget?.txNumber} senilai ${formatRupiah(
          voidTarget?.total || 0
        )} akan dibatalkan. Data transaksi tetap disimpan sebagai arsip pembatalan dan stok barang dikembalikan otomatis.`}
        confirmLabel="Ya, Batalkan Transaksi"
        variant="danger"
        requireReason={true}
        reasonPlaceholder="Alasan pembatalan (mis. salah input / retur pelanggan)"
        onConfirm={handleVoidConfirm}
        onCancel={() => setVoidTarget(null)}
      />
    </div>
  );
};
