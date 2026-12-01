import React, { useEffect, useMemo, useState } from 'react';
import {
  Contact,
  Download,
  Edit3,
  Eye,
  MapPin,
  Phone,
  Plus,
  Printer,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { Customer, StoreSettings, Transaction } from '../../types/pos';
import { getDB } from '../../db/database';
import { formatDateTime, formatRupiah, generateId } from '../../utils/format';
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

interface PelangganPageProps {
  customers: Customer[];
  transactions: Transaction[];
  settings: StoreSettings;
  onRefresh: () => Promise<void>;
  onViewReceipt: (tx: Transaction) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const PAGE_SIZE = 15;

export function generateNextCustomerCode(existing: Customer[]): string {
  let maxNum = 0;
  for (const c of existing) {
    const m = c.code.match(/^PLG-(\d+)$/i);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PLG-${String(maxNum + 1).padStart(4, '0')}`;
}

export const PelangganPage: React.FC<PelangganPageProps> = ({
  customers,
  transactions,
  settings,
  onRefresh,
  onViewReceipt,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [detailCustomer, setDetailCustomer] = useState<Customer | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Customer | null>(null);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  // Real purchase statistics derived exclusively from IndexedDB transactions
  const customerStatsMap = useMemo(() => {
    const map = new Map<string, { txCount: number; totalSpent: number; txList: Transaction[] }>();
    for (const t of transactions) {
      if (!t.customerId) continue;
      const cur = map.get(t.customerId) || { txCount: 0, totalSpent: 0, txList: [] };
      cur.txList.push(t);
      if (t.status === 'completed') {
        cur.txCount += 1;
        cur.totalSpent += t.total;
      }
      map.set(t.customerId, cur);
    }
    for (const entry of map.values()) {
      entry.txList.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    return map;
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...customers]
      .filter((c) => {
        if (statusFilter !== 'all' && c.status !== statusFilter) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(q) ||
          c.code.toLowerCase().includes(q) ||
          c.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'id'));
  }, [customers, search, statusFilter]);

  const paginated = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const summary = useMemo(() => {
    const activeCount = customers.filter((c) => c.status === 'active').length;
    let linkedSpent = 0;
    let linkedTxCount = 0;
    for (const c of customers) {
      const st = customerStatsMap.get(c.id);
      if (st) {
        linkedSpent += st.totalSpent;
        linkedTxCount += st.txCount;
      }
    }
    return {
      total: customers.length,
      activeCount,
      linkedTxCount,
      linkedSpent,
    };
  }, [customers, customerStatsMap]);

  const openAdd = () => {
    setEditing(null);
    setCode(generateNextCustomerCode(customers));
    setName('');
    setPhone('');
    setAddress('');
    setStatus('active');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setCode(c.code);
    setName(c.name);
    setPhone(c.phone);
    setAddress(c.address);
    setStatus(c.status);
    setNotes(c.notes);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      onNotify('Nama pelanggan wajib diisi.', 'error');
      return;
    }

    setSaving(true);
    try {
      const db = await getDB();
      const now = new Date().toISOString();
      const cleanCode = code.trim() || generateNextCustomerCode(customers);

      const record: Customer = {
        id: editing?.id || generateId('cust'),
        code: cleanCode,
        name: cleanName,
        phone: phone.trim(),
        address: address.trim(),
        status,
        notes: notes.trim(),
        registeredAt: editing?.registeredAt || now,
        updatedAt: now,
      };

      await db.put('customers', record);
      setFormOpen(false);
      await onRefresh();
      onNotify(
        editing
          ? `Data pelanggan "${cleanName}" diperbarui.`
          : `Pelanggan "${cleanName}" berhasil ditambahkan.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan data pelanggan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const db = await getDB();
    await db.delete('customers', deleteTarget.id);
    if (detailCustomer?.id === deleteTarget.id) setDetailCustomer(null);
    setDeleteTarget(null);
    await onRefresh();
    onNotify(`Pelanggan "${deleteTarget.name}" dihapus dari daftar.`);
  };

  const buildExportRows = () =>
    filtered.map((c) => {
      const st = customerStatsMap.get(c.id);
      return {
        IDPelanggan: c.code,
        NamaPelanggan: c.name,
        NomorTelepon: c.phone || '-',
        Alamat: c.address || '-',
        TanggalDaftar: formatDateTime(c.registeredAt, settings.dateFormat),
        TotalTransaksi: st?.txCount || 0,
        TotalBelanja: st?.totalSpent || 0,
        Status: c.status === 'active' ? 'Aktif' : 'Nonaktif',
        Catatan: c.notes || '',
      };
    });

  const detailStats = detailCustomer ? customerStatsMap.get(detailCustomer.id) : undefined;

  return (
    <div className="space-y-5">
      {/* Header & Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#14243A]">Daftar Pelanggan</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Kelola data pelanggan terdaftar dan pantau riwayat belanja aktual dari database lokal
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                filtered.length
                  ? exportRowsToCSV(buildExportRows(), 'data_pelanggan_sipmart.csv')
                  : onNotify('Belum ada data pelanggan untuk diexport.', 'error')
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
                  ? exportRowsToExcel(
                      buildExportRows(),
                      'Pelanggan',
                      'data_pelanggan_sipmart.xlsx'
                    )
                  : onNotify('Belum ada data pelanggan untuk diexport.', 'error')
              }
            >
              <Download className="w-4 h-4" />
              <span>Export Excel</span>
            </Button>
            <Button variant="primary" size="sm" onClick={openAdd}>
              <Plus className="w-4 h-4" />
              <span>Tambah Pelanggan</span>
            </Button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3">
            <div className="text-[11px] font-medium text-[#64748B]">Total Pelanggan</div>
            <div className="text-lg font-bold font-mono text-[#14243A] mt-0.5 tabular-nums">
              {summary.total}
            </div>
          </div>
          <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3">
            <div className="text-[11px] font-medium text-[#64748B]">Pelanggan Aktif</div>
            <div className="text-lg font-bold font-mono text-[#16A34A] mt-0.5 tabular-nums">
              {summary.activeCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3">
            <div className="text-[11px] font-medium text-[#64748B]">Transaksi Pelanggan</div>
            <div className="text-lg font-bold font-mono text-[#14243A] mt-0.5 tabular-nums">
              {summary.linkedTxCount}
            </div>
          </div>
          <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3">
            <div className="text-[11px] font-medium text-[#64748B]">Akumulasi Belanja</div>
            <div className="text-lg font-bold font-mono text-[#2563EB] mt-0.5 tabular-nums truncate">
              {formatRupiah(summary.linkedSpent)}
            </div>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Cari ID pelanggan, nama, nomor telepon, atau alamat..."
            className="flex-1"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-800 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">Semua Status</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
          </select>
        </div>
      </div>

      {/* Customer Table */}
      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        {filtered.length === 0 ? (
          <EmptyState
            icon={Contact}
            mascot="welcome"
            title={customers.length === 0 ? 'Belum ada pelanggan terdaftar' : 'Pelanggan tidak ditemukan'}
            description={
              customers.length === 0
                ? 'Tambahkan pelanggan tetap toko Anda agar riwayat pembelian dan total belanjanya tercatat rapi.'
                : 'Coba ubah kata kunci nama atau nomor telepon yang dicari.'
            }
            action={
              customers.length === 0 ? (
                <Button variant="primary" onClick={openAdd}>
                  <Plus className="w-4 h-4" />
                  <span>Tambah Pelanggan Pertama</span>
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
                    <th className="py-3 px-4">ID Pelanggan</th>
                    <th className="py-3 px-4">Nama &amp; Alamat</th>
                    <th className="py-3 px-4">No. Telepon</th>
                    <th className="py-3 px-4">Tgl Daftar</th>
                    <th className="py-3 px-4 text-right">Transaksi</th>
                    <th className="py-3 px-4 text-right">Total Belanja</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((c) => {
                    const st = customerStatsMap.get(c.id);
                    return (
                      <tr key={c.id} className="hover:bg-[#F5F7FB]/80 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs font-bold text-[#2563EB] whitespace-nowrap">
                          {c.code}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#14243A]">{c.name}</div>
                          {c.address && (
                            <div className="text-xs text-[#64748B] truncate max-w-[240px]">
                              {c.address}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                          {c.phone || '-'}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                          {formatDateTime(c.registeredAt, settings.dateFormat)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#14243A] tabular-nums">
                          {st?.txCount || 0}x
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-[#14243A] tabular-nums whitespace-nowrap">
                          {formatRupiah(st?.totalSpent || 0)}
                        </td>
                        <td className="py-3 px-4">
                          <StatusBadge
                            tone={c.status === 'active' ? 'success' : 'neutral'}
                            label={c.status === 'active' ? 'Aktif' : 'Nonaktif'}
                          />
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDetailCustomer(c)}
                              className="p-2 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#2563EB]/10 cursor-pointer"
                              title="Lihat Detail & Riwayat Belanja"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(c)}
                              className="p-2 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#2563EB]/10 cursor-pointer"
                              title="Edit Pelanggan"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(c)}
                              className="p-2 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                              title="Hapus Pelanggan"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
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

      {/* Add / Edit Customer Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Pelanggan' : 'Tambah Pelanggan Baru'}
        subtitle="Data pelanggan disimpan secara lokal di perangkat"
        maxWidthClass="sm:max-w-lg"
      >
        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                ID Pelanggan
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
                className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono focus:border-[#2563EB] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Status Pelanggan
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setStatus('active')}
                  className={`h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    status === 'active'
                      ? 'border-[#16A34A] bg-[#16A34A]/10 text-[#15803D]'
                      : 'border-slate-200 bg-white text-[#64748B]'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Aktif</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStatus('inactive')}
                  className={`h-10 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
                    status === 'inactive'
                      ? 'border-slate-400 bg-slate-100 text-slate-800'
                      : 'border-slate-200 bg-white text-[#64748B]'
                  }`}
                >
                  <UserX className="w-3.5 h-3.5" />
                  <span>Nonaktif</span>
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nama Pelanggan <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Ibu Siti / Toko Maju"
              required
              autoFocus
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Nomor Telepon / WhatsApp
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="08xxxxxxxxxx"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Alamat
            </label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Alamat lengkap pelanggan (opsional)"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Catatan
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contoh: Pelanggan grosir warung RT 03"
              className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Menyimpan...' : editing ? 'Simpan Perubahan' : 'Simpan Pelanggan'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Customer Detail & Real Purchase History Modal */}
      <Modal
        open={!!detailCustomer}
        onClose={() => setDetailCustomer(null)}
        title={detailCustomer?.name || 'Detail Pelanggan'}
        subtitle={detailCustomer ? `ID: ${detailCustomer.code}` : undefined}
        maxWidthClass="sm:max-w-2xl"
        footer={
          detailCustomer ? (
            <div className="flex items-center justify-between gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  const target = detailCustomer;
                  setDetailCustomer(null);
                  openEdit(target);
                }}
              >
                <Edit3 className="w-4 h-4" />
                <span>Edit Pelanggan</span>
              </Button>
              <Button variant="primary" size="sm" onClick={() => setDetailCustomer(null)}>
                Tutup
              </Button>
            </div>
          ) : undefined
        }
      >
        {detailCustomer && (
          <div className="p-5 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[#64748B]">Status</span>
                  <StatusBadge
                    tone={detailCustomer.status === 'active' ? 'success' : 'neutral'}
                    label={detailCustomer.status === 'active' ? 'Aktif' : 'Nonaktif'}
                  />
                </div>
                <div className="flex items-center gap-2 text-slate-700 pt-1">
                  <Phone className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
                  <span className="font-mono">{detailCustomer.phone || 'Belum diisi'}</span>
                </div>
                <div className="flex items-start gap-2 text-slate-700">
                  <MapPin className="w-3.5 h-3.5 text-[#64748B] shrink-0 mt-0.5" />
                  <span>{detailCustomer.address || 'Alamat belum diisi'}</span>
                </div>
                <div className="text-[11px] text-[#64748B] pt-1">
                  Terdaftar: {formatDateTime(detailCustomer.registeredAt, settings.dateFormat)}
                </div>
                {detailCustomer.notes && (
                  <div className="text-[11px] text-slate-700 pt-1 border-t border-slate-200">
                    Catatan: {detailCustomer.notes}
                  </div>
                )}
              </div>

              <div className="rounded-xl bg-[#14243A] text-white p-4 flex flex-col justify-between">
                <div>
                  <div className="text-[11px] text-slate-300">Total Belanja Selesai</div>
                  <div className="text-2xl font-bold font-mono tabular-nums mt-1">
                    {formatRupiah(detailStats?.totalSpent || 0)}
                  </div>
                </div>
                <div className="pt-3 border-t border-white/15 flex items-center justify-between text-xs">
                  <span className="text-slate-300">Jumlah Transaksi Sukses</span>
                  <span className="font-mono font-bold text-white tabular-nums">
                    {detailStats?.txCount || 0} transaksi
                  </span>
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-[#14243A] mb-2.5">
                Riwayat Pembelian Pelanggan ({detailStats?.txList.length || 0})
              </h4>

              {!detailStats || detailStats.txList.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-[#F5F7FB]">
                  <EmptyState
                    icon={Contact}
                    compact
                    mascot="welcome"
                    title="Belum ada riwayat pembelian"
                    description="Transaksi yang memilih pelanggan ini di Kasir akan otomatis tercatat di sini."
                  />
                </div>
              ) : (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F5F7FB] border-b border-slate-200 text-[#64748B]">
                      <tr>
                        <th className="py-2.5 px-3">No. Struk</th>
                        <th className="py-2.5 px-3">Waktu</th>
                        <th className="py-2.5 px-3 text-right">Item</th>
                        <th className="py-2.5 px-3 text-right">Total</th>
                        <th className="py-2.5 px-3">Status</th>
                        <th className="py-2.5 px-3 text-right">Struk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {detailStats.txList.map((tx) => (
                        <tr key={tx.id} className="hover:bg-[#F5F7FB]/70">
                          <td className="py-2.5 px-3 font-mono font-semibold text-[#2563EB]">
                            {tx.txNumber}
                          </td>
                          <td className="py-2.5 px-3 text-[#64748B] tabular-nums whitespace-nowrap">
                            {formatDateTime(tx.createdAt, settings.dateFormat)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {tx.itemCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-[#14243A] tabular-nums">
                            {formatRupiah(tx.total)}
                          </td>
                          <td className="py-2.5 px-3">
                            <StatusBadge
                              tone={tx.status === 'cancelled' ? 'danger' : 'success'}
                              label={tx.status === 'cancelled' ? 'Batal' : 'Selesai'}
                            />
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => onViewReceipt(tx)}
                              className="p-1.5 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#2563EB]/10 cursor-pointer"
                              title="Lihat Struk"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={!!deleteTarget}
        title="Hapus Data Pelanggan?"
        message={`Pelanggan "${deleteTarget?.name}" (${deleteTarget?.code}) akan dihapus dari daftar pelanggan. Riwayat transaksi penjualan lama yang sudah tercatat tetap aman di database.`}
        confirmLabel="Ya, Hapus Pelanggan"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
