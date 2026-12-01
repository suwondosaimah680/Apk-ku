import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Wallet } from 'lucide-react';
import type { Expense, Shift, StoreSettings, User } from '../../types/pos';
import { formatDate, formatRupiah, generateId, getLocalDateKey } from '../../utils/format';
import { getDB } from '../../db/database';
import { ConfirmModal } from '../../components/ConfirmModal';
import { Button, EmptyState, Modal, Pagination, StatusBadge } from '../../components/ui';

interface PengeluaranPageProps {
  expenses: Expense[];
  activeShift: Shift | null;
  user: User;
  settings: StoreSettings;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const EXPENSE_CATEGORIES = [
  'Biaya Listrik & Air',
  'Biaya Transportasi',
  'Biaya Operasional',
  'Pembelian Perlengkapan',
  'Gaji / Konsumsi',
  'Pengeluaran Lainnya',
];

const PAGE_SIZE = 15;

export const PengeluaranPage: React.FC<PengeluaranPageProps> = ({
  expenses,
  activeShift,
  user,
  settings,
  onRefresh,
  onNotify,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Expense | null>(null);
  const [page, setPage] = useState(1);

  const [date, setDate] = useState(getLocalDateKey());
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [deductFromDrawer, setDeductFromDrawer] = useState(false);

  const sorted = useMemo(
    () => [...expenses].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [expenses]
  );

  const paginated = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return sorted.slice(start, start + PAGE_SIZE);
  }, [sorted, page]);

  const totalMonth = useMemo(() => {
    const ym = getLocalDateKey().slice(0, 7);
    return expenses
      .filter((e) => e.date.startsWith(ym))
      .reduce((s, e) => s + e.amount, 0);
  }, [expenses]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const numAmount = Number(amount) || 0;
    if (numAmount <= 0 || !description.trim()) {
      onNotify('Keterangan dan nominal pengeluaran wajib diisi.', 'error');
      return;
    }

    const db = await getDB();
    const exp: Expense = {
      id: generateId('exp'),
      date,
      category,
      description: description.trim(),
      amount: numAmount,
      userId: user.id,
      userName: user.fullName,
      shiftId: deductFromDrawer && activeShift ? activeShift.id : null,
      createdAt: new Date().toISOString(),
    };
    await db.put('expenses', exp);

    if (deductFromDrawer && activeShift) {
      const cashWithdrawals = [
        ...activeShift.cashWithdrawals,
        {
          id: generateId('drw'),
          createdAt: new Date().toISOString(),
          amount: numAmount,
          reason: `Pengeluaran (${category}): ${description.trim()}`,
          userName: user.fullName,
        },
      ];
      const sumAdd = activeShift.cashAdditions.reduce((s, a) => s + a.amount, 0);
      const sumWith = cashWithdrawals.reduce((s, w) => s + w.amount, 0);
      await db.put('shifts', {
        ...activeShift,
        cashWithdrawals,
        expectedCash: activeShift.openingCash + activeShift.cashSalesTotal + sumAdd - sumWith,
      });
    }

    setModalOpen(false);
    setDescription('');
    setAmount('');
    await onRefresh();
    onNotify('Pengeluaran toko berhasil dicatat.');
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const db = await getDB();
    await db.delete('expenses', deleteTarget.id);
    setDeleteTarget(null);
    await onRefresh();
    onNotify('Catatan pengeluaran dihapus.');
  };

  const openCreateModal = () => {
    setDate(getLocalDateKey());
    setCategory(EXPENSE_CATEGORIES[0]);
    setDescription('');
    setAmount('');
    setDeductFromDrawer(false);
    setModalOpen(true);
  };

  const inputClass =
    'w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none transition-colors';

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div>
          <h2 className="text-lg font-bold text-[#14243A]">Pengeluaran Operasional Toko</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Total bulan ini:{' '}
            <strong className="font-mono text-[#DC2626] tabular-nums">{formatRupiah(totalMonth)}</strong> · Otomatis dihitung pada laba bersih laporan
          </p>
        </div>
        <Button variant="primary" size="md" onClick={openCreateModal}>
          <Plus className="w-4 h-4" />
          <span>Catat Pengeluaran</span>
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        {sorted.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="Belum ada pengeluaran tercatat"
            description="Catat biaya operasional toko seperti listrik, plastik, atau transportasi di sini."
            action={
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                <Plus className="w-4 h-4" />
                <span>Catat Pengeluaran Pertama</span>
              </Button>
            }
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                    <th className="py-3 px-4">Tanggal</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4">Keterangan</th>
                    <th className="py-3 px-4">Pengguna</th>
                    <th className="py-3 px-4 text-right">Nominal</th>
                    {user.role === 'admin' && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {paginated.map((ex) => (
                    <tr key={ex.id} className="hover:bg-[#F5F7FB]/60 transition-colors">
                      <td className="py-3 px-4 text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                        {formatDate(ex.date, settings.dateFormat)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge tone="neutral" label={ex.category} withIcon={false} />
                      </td>
                      <td className="py-3 px-4 text-sm font-medium text-slate-900">
                        {ex.description}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B]">{ex.userName}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#DC2626] tabular-nums">
                        {formatRupiah(ex.amount)}
                      </td>
                      {user.role === 'admin' && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(ex)}
                            className="p-2 rounded-xl text-[#64748B] hover:text-[#DC2626] hover:bg-[#DC2626]/10 transition-colors"
                            aria-label="Hapus pengeluaran"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalItems={sorted.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Catat Pengeluaran Toko"
        maxWidthClass="sm:max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" form="expense-form" variant="primary">
              Simpan Pengeluaran
            </Button>
          </div>
        }
      >
        <form id="expense-form" onSubmit={handleSave} className="p-5 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={inputClass}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Keterangan *</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Contoh: Token listrik bulan ini / bensin kurir"
              className={inputClass}
              required
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nominal (Rp) *
            </label>
            <input
              type="number"
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-base font-bold font-mono text-[#14243A] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
              required
            />
          </div>

          {activeShift && (
            <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={deductFromDrawer}
                onChange={(e) => setDeductFromDrawer(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
              />
              <span>Ambil dana dari laci kasir shift aktif ({activeShift.cashierName})</span>
            </label>
          )}
        </form>
      </Modal>

      <ConfirmModal
        open={!!deleteTarget}
        title="Hapus Catatan Pengeluaran?"
        message={`Hapus catatan pengeluaran "${deleteTarget?.description}" senilai ${formatRupiah(
          deleteTarget?.amount || 0
        )}?`}
        confirmLabel="Ya, Hapus"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
