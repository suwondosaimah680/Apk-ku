import React, { useMemo, useState } from 'react';
import { Clock, Lock, MinusCircle, PlusCircle, Unlock } from 'lucide-react';
import type { CashDrawerEntry, Shift, StoreSettings, User } from '../../types/pos';
import { formatDateTime, formatRupiah, generateId } from '../../utils/format';
import { getDB } from '../../db/database';
import { Button, EmptyState, Modal, Pagination, StatusBadge } from '../../components/ui';

interface ShiftPageProps {
  shifts: Shift[];
  activeShift: Shift | null;
  user: User;
  settings: StoreSettings;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const PAGE_SIZE = 15;

export const ShiftPage: React.FC<ShiftPageProps> = ({
  shifts,
  activeShift,
  user,
  settings,
  onRefresh,
  onNotify,
}) => {
  const [openingCash, setOpeningCash] = useState('0');
  const [drawerAmount, setDrawerAmount] = useState('');
  const [drawerReason, setDrawerReason] = useState('');
  const [drawerType, setDrawerType] = useState<'add' | 'withdraw' | null>(null);

  const [closingOpen, setClosingOpen] = useState(false);
  const [actualCash, setActualCash] = useState('');
  const [closeNotes, setCloseNotes] = useState('');
  const [page, setPage] = useState(1);

  const closedShifts = useMemo(
    () =>
      shifts
        .filter((s) => s.status === 'closed')
        .sort((a, b) => (b.closedAt || '').localeCompare(a.closedAt || '')),
    [shifts]
  );

  const paginatedShifts = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return closedShifts.slice(start, start + PAGE_SIZE);
  }, [closedShifts, page]);

  const activeSummary = useMemo(() => {
    if (!activeShift) return null;
    const additions = activeShift.cashAdditions.reduce((s, a) => s + a.amount, 0);
    const withdrawals = activeShift.cashWithdrawals.reduce((s, w) => s + w.amount, 0);
    const expectedCash =
      activeShift.openingCash + activeShift.cashSalesTotal + additions - withdrawals;
    return { additions, withdrawals, expectedCash };
  }, [activeShift]);

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (activeShift) {
      onNotify('Masih ada shift yang sedang dibuka. Tutup shift aktif terlebih dahulu.', 'error');
      return;
    }
    const modalAwal = Math.max(0, Number(openingCash) || 0);
    const db = await getDB();
    const shift: Shift = {
      id: generateId('shf'),
      cashierId: user.id,
      cashierName: user.fullName,
      openedAt: new Date().toISOString(),
      closedAt: null,
      status: 'open',
      openingCash: modalAwal,
      cashSalesTotal: 0,
      nonCashSalesTotal: 0,
      cashAdditions: [],
      cashWithdrawals: [],
      expectedCash: modalAwal,
      actualCash: null,
      discrepancy: null,
      notes: '',
    };
    await db.put('shifts', shift);
    await onRefresh();
    onNotify('Shift kasir berhasil dibuka.');
  };

  const handleSaveDrawerEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift || !drawerType) return;
    const amount = Number(drawerAmount) || 0;
    if (amount <= 0) {
      onNotify('Nominal harus lebih dari 0.', 'error');
      return;
    }
    if (!drawerReason.trim()) {
      onNotify('Keterangan wajib diisi.', 'error');
      return;
    }

    const entry: CashDrawerEntry = {
      id: generateId('drw'),
      createdAt: new Date().toISOString(),
      amount,
      reason: drawerReason.trim(),
      userName: user.fullName,
    };

    const cashAdditions =
      drawerType === 'add' ? [...activeShift.cashAdditions, entry] : activeShift.cashAdditions;
    const cashWithdrawals =
      drawerType === 'withdraw'
        ? [...activeShift.cashWithdrawals, entry]
        : activeShift.cashWithdrawals;

    const sumAdd = cashAdditions.reduce((s, a) => s + a.amount, 0);
    const sumWith = cashWithdrawals.reduce((s, w) => s + w.amount, 0);
    const expectedCash = activeShift.openingCash + activeShift.cashSalesTotal + sumAdd - sumWith;

    const db = await getDB();
    await db.put('shifts', {
      ...activeShift,
      cashAdditions,
      cashWithdrawals,
      expectedCash,
    });
    setDrawerType(null);
    setDrawerAmount('');
    setDrawerReason('');
    await onRefresh();
    onNotify(
      drawerType === 'add'
        ? 'Penambahan uang laci berhasil dicatat.'
        : 'Pengeluaran kas laci berhasil dicatat.'
    );
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShift || !activeSummary) return;
    const actual = Math.max(0, Number(actualCash) || 0);
    const discrepancy = actual - activeSummary.expectedCash;

    const db = await getDB();
    await db.put('shifts', {
      ...activeShift,
      status: 'closed',
      closedAt: new Date().toISOString(),
      expectedCash: activeSummary.expectedCash,
      actualCash: actual,
      discrepancy,
      notes: closeNotes.trim(),
    });
    setClosingOpen(false);
    setActualCash('');
    setCloseNotes('');
    await onRefresh();
    onNotify('Shift kasir berhasil ditutup dan laporan kas tersimpan.');
  };

  const inputClass =
    'w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none transition-colors';

  return (
    <div className="space-y-5">
      {/* Active or Open Shift Card */}
      {!activeShift ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 max-w-lg shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">
              <Unlock className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#14243A]">Buka Shift Kasir</h2>
              <p className="text-xs text-[#64748B]">Siapkan modal awal laci kasir</p>
            </div>
          </div>
          <p className="text-xs text-[#64748B] mb-4 leading-relaxed">
            Catat modal awal di laci kasir sebelum memulai transaksi. Pembayaran transfer atau non-tunai dicatat terpisah agar uang laci tetap akurat.
          </p>

          <form onSubmit={handleOpenShift} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Kasir Bertugas
              </label>
              <input
                type="text"
                value={user.fullName}
                disabled
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] text-sm font-medium text-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Modal Awal Uang Tunai di Laci (Rp)
              </label>
              <input
                type="number"
                min={0}
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-base font-bold font-mono text-[#14243A] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                required
              />
            </div>
            <Button type="submit" variant="primary" size="lg" fullWidth>
              Mulai &amp; Buka Shift Sekarang
            </Button>
          </form>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-lg font-bold text-[#14243A]">
                  Shift Aktif · {activeShift.cashierName}
                </h2>
                <StatusBadge tone="success" label="Sedang Berjalan" />
              </div>
              <p className="text-xs text-[#64748B] mt-1 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Dibuka pada {formatDateTime(activeShift.openedAt, settings.dateFormat)}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => setDrawerType('add')}>
                <PlusCircle className="w-4 h-4 text-[#16A34A]" />
                <span>Tambah Uang Laci</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setDrawerType('withdraw')}>
                <MinusCircle className="w-4 h-4 text-[#DC2626]" />
                <span>Pengeluaran Kas</span>
              </Button>
              <Button
                variant="navy"
                size="sm"
                onClick={() => {
                  setActualCash(String(activeSummary?.expectedCash || 0));
                  setClosingOpen(true);
                }}
              >
                <Lock className="w-4 h-4" />
                <span>Tutup Shift</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5">
              <div className="text-xs text-[#64748B]">Modal Awal</div>
              <div className="text-base font-bold text-[#14243A] mt-1 tabular-nums">
                {formatRupiah(activeShift.openingCash)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5">
              <div className="text-xs text-[#64748B]">Penjualan Tunai</div>
              <div className="text-base font-bold text-[#16A34A] mt-1 tabular-nums">
                +{formatRupiah(activeShift.cashSalesTotal)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5">
              <div className="text-xs text-[#64748B]">Penambahan / Keluar</div>
              <div className="text-xs font-mono mt-1.5 tabular-nums space-x-1">
                <span className="text-[#16A34A] font-semibold">
                  +{formatRupiah(activeSummary?.additions || 0)}
                </span>
                <span className="text-slate-400">/</span>
                <span className="text-[#DC2626] font-semibold">
                  -{formatRupiah(activeSummary?.withdrawals || 0)}
                </span>
              </div>
            </div>
            <div className="rounded-xl bg-[#2563EB]/8 border border-[#2563EB]/25 p-3.5">
              <div className="text-xs text-[#2563EB] font-semibold">Uang Seharusnya (Laci)</div>
              <div className="text-base font-bold text-[#14243A] mt-1 tabular-nums">
                {formatRupiah(activeSummary?.expectedCash || 0)}
              </div>
            </div>
            <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5">
              <div className="text-xs text-[#64748B]">Non-Tunai (Terpisah)</div>
              <div className="text-base font-bold text-slate-700 mt-1 tabular-nums">
                {formatRupiah(activeShift.nonCashSalesTotal)}
              </div>
            </div>
          </div>

          {drawerType && (
            <form
              onSubmit={handleSaveDrawerEntry}
              className="rounded-2xl border border-slate-200 bg-[#F5F7FB] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {drawerType === 'add' ? 'Nominal Tambahan (Rp)' : 'Nominal Pengeluaran (Rp)'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={drawerAmount}
                  onChange={(e) => setDrawerAmount(e.target.value)}
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm font-mono focus:border-[#2563EB] focus:outline-none"
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Keterangan *
                </label>
                <input
                  type="text"
                  value={drawerReason}
                  onChange={(e) => setDrawerReason(e.target.value)}
                  placeholder="Contoh: Uang kembalian receh / beli plastik"
                  className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-white text-sm focus:border-[#2563EB] focus:outline-none"
                  required
                />
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" size="md" onClick={() => setDrawerType(null)}>
                  Batal
                </Button>
                <Button type="submit" variant="primary" size="md" className="flex-1">
                  Simpan
                </Button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Closed Shifts History */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#14243A]">Riwayat Laporan Shift Kasir</h3>
          <span className="text-xs text-[#64748B] tabular-nums">{closedShifts.length} riwayat</span>
        </div>
        {closedShifts.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="Belum ada riwayat shift"
            description="Laporan shift akan tercatat di sini setiap kali kasir menutup shift."
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F5F7FB] font-semibold text-[#64748B]">
                    <th className="py-3 px-4">Kasir &amp; Waktu</th>
                    <th className="py-3 px-4 text-right">Modal Awal</th>
                    <th className="py-3 px-4 text-right">Tunai</th>
                    <th className="py-3 px-4 text-right">Non-Tunai</th>
                    <th className="py-3 px-4 text-right">Seharusnya</th>
                    <th className="py-3 px-4 text-right">Aktual</th>
                    <th className="py-3 px-4 text-right">Selisih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginatedShifts.map((s) => {
                    const diff = s.discrepancy || 0;
                    return (
                      <tr key={s.id} className="hover:bg-[#F5F7FB]/60 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{s.cashierName}</div>
                          <div className="text-[#64748B] mt-0.5 tabular-nums">
                            {formatDateTime(s.openedAt, settings.dateFormat)} –{' '}
                            {s.closedAt ? formatDateTime(s.closedAt, settings.dateFormat) : '-'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {formatRupiah(s.openingCash)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#16A34A] font-semibold tabular-nums">
                          {formatRupiah(s.cashSalesTotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#64748B] tabular-nums">
                          {formatRupiah(s.nonCashSalesTotal)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatRupiah(s.expectedCash)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900 tabular-nums">
                          {formatRupiah(s.actualCash || 0)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <StatusBadge
                            tone={diff === 0 ? 'success' : diff < 0 ? 'danger' : 'info'}
                            label={diff === 0 ? 'Pas (Rp 0)' : formatRupiah(diff)}
                            withIcon={false}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalItems={closedShifts.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      {/* Close Shift Modal */}
      {activeShift && activeSummary && (
        <Modal
          open={closingOpen}
          onClose={() => setClosingOpen(false)}
          title="Tutup Shift & Hitung Uang Laci"
          subtitle={`Kasir: ${activeShift.cashierName}`}
          maxWidthClass="sm:max-w-md"
          headerDark
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setClosingOpen(false)}>
                Batal
              </Button>
              <Button type="submit" form="close-shift-form" variant="navy">
                Simpan &amp; Tutup Shift
              </Button>
            </div>
          }
        >
          <form id="close-shift-form" onSubmit={handleCloseShift} className="p-5 space-y-4">
            <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5 text-xs space-y-1.5 tabular-nums">
              <div className="flex justify-between text-[#64748B]">
                <span>Modal Awal</span>
                <span className="font-mono text-slate-900">{formatRupiah(activeShift.openingCash)}</span>
              </div>
              <div className="flex justify-between text-[#64748B]">
                <span>Penjualan Tunai</span>
                <span className="font-mono text-[#16A34A] font-semibold">
                  +{formatRupiah(activeShift.cashSalesTotal)}
                </span>
              </div>
              <div className="flex justify-between text-[#64748B]">
                <span>Penambahan Uang Laci</span>
                <span className="font-mono text-slate-900">+{formatRupiah(activeSummary.additions)}</span>
              </div>
              <div className="flex justify-between text-[#64748B]">
                <span>Pengeluaran Kas Laci</span>
                <span className="font-mono text-[#DC2626] font-semibold">
                  -{formatRupiah(activeSummary.withdrawals)}
                </span>
              </div>
              <div className="flex justify-between font-bold text-sm pt-2 border-t border-slate-200 text-[#14243A]">
                <span>Uang Tunai Seharusnya</span>
                <span className="font-mono">{formatRupiah(activeSummary.expectedCash)}</span>
              </div>
              <div className="flex justify-between text-[#64748B] pt-1">
                <span>Penjualan Non-Tunai (Terpisah)</span>
                <span className="font-mono">{formatRupiah(activeShift.nonCashSalesTotal)}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Uang Tunai Aktual di Laci (Rp) *
              </label>
              <input
                type="number"
                min={0}
                value={actualCash}
                onChange={(e) => setActualCash(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-base font-bold font-mono text-[#14243A] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                required
                autoFocus
              />
              {actualCash !== '' && (
                <div className="mt-1.5 text-xs font-mono font-semibold">
                  Selisih:{' '}
                  <span
                    className={
                      (Number(actualCash) || 0) - activeSummary.expectedCash === 0
                        ? 'text-[#16A34A]'
                        : 'text-[#DC2626]'
                    }
                  >
                    {formatRupiah((Number(actualCash) || 0) - activeSummary.expectedCash)}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Catatan Penutupan (Opsional)
              </label>
              <input
                type="text"
                value={closeNotes}
                onChange={(e) => setCloseNotes(e.target.value)}
                placeholder="Catatan serah terima shift"
                className={inputClass}
              />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};
