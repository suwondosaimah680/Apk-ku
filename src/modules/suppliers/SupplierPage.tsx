import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, Plus, Trash2, Truck } from 'lucide-react';
import type { Supplier, User } from '../../types/pos';
import { generateId } from '../../utils/format';
import { getDB } from '../../db/database';
import { ConfirmModal } from '../../components/ConfirmModal';
import { Button, EmptyState, Modal, Pagination, SearchBar } from '../../components/ui';

interface SupplierPageProps {
  suppliers: Supplier[];
  user: User;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const PAGE_SIZE = 15;

export const SupplierPage: React.FC<SupplierPageProps> = ({
  suppliers,
  user,
  onRefresh,
  onNotify,
}) => {
  const canEdit = user.role === 'admin' || user.permissions.canManageStock;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Supplier | null>(null);

  const [name, setName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    setPage(1);
  }, [search]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return suppliers
      .filter((s) =>
        q
          ? s.name.toLowerCase().includes(q) ||
            s.contactName.toLowerCase().includes(q) ||
            s.phone.toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [suppliers, search]);

  const paginated = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filtered.slice(start, start + PAGE_SIZE);
  }, [filtered, page]);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setContactName('');
    setPhone('');
    setAddress('');
    setNotes('');
    setFormOpen(true);
  };

  const openEdit = (s: Supplier) => {
    setEditingId(s.id);
    setName(s.name);
    setContactName(s.contactName);
    setPhone(s.phone);
    setAddress(s.address);
    setNotes(s.notes);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const db = await getDB();
    const now = new Date().toISOString();
    const existing = editingId ? suppliers.find((s) => s.id === editingId) : null;
    await db.put('suppliers', {
      id: editingId || generateId('sup'),
      name: name.trim(),
      contactName: contactName.trim(),
      phone: phone.trim(),
      address: address.trim(),
      notes: notes.trim(),
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });
    await onRefresh();
    setFormOpen(false);
    onNotify(editingId ? 'Data supplier diperbarui.' : 'Supplier baru ditambahkan.');
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const db = await getDB();
    await db.delete('suppliers', deleteTarget.id);
    setDeleteTarget(null);
    await onRefresh();
    onNotify('Supplier berhasil dihapus.');
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#14243A]">Data Supplier</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Kelola pemasok barang dagangan toko Anda ({suppliers.length} supplier)
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Cari supplier atau telepon..."
            className="sm:w-64"
          />
          {canEdit && (
            <Button variant="primary" onClick={openCreate}>
              <Plus className="w-4 h-4" />
              <span>Tambah Supplier</span>
            </Button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        {filtered.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="Belum ada data supplier"
            description="Tambahkan supplier untuk memudahkan pencatatan pembelian stok barang."
            action={
              canEdit ? (
                <Button variant="primary" size="sm" onClick={openCreate}>
                  <Plus className="w-4 h-4" />
                  <span>Tambah Supplier</span>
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
                    <th className="py-3 px-4">Nama Supplier</th>
                    <th className="py-3 px-4">Kontak</th>
                    <th className="py-3 px-4">Telepon</th>
                    <th className="py-3 px-4">Alamat</th>
                    <th className="py-3 px-4">Catatan</th>
                    {canEdit && <th className="py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginated.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F5F7FB]/80 transition-colors">
                      <td className="py-3 px-4 font-semibold text-[#14243A]">{s.name}</td>
                      <td className="py-3 px-4 text-slate-700">{s.contactName || '-'}</td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">
                        {s.phone || '-'}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B]">{s.address || '-'}</td>
                      <td className="py-3 px-4 text-xs text-[#64748B]">{s.notes || '-'}</td>
                      {canEdit && (
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(s)}
                              className="p-2 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#2563EB]/10 cursor-pointer"
                              title="Edit Supplier"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(s)}
                              className="p-2 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#DC2626]/10 cursor-pointer"
                              title="Hapus Supplier"
                            >
                              <Trash2 className="w-4 h-4" />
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
              totalItems={filtered.length}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Supplier' : 'Tambah Supplier Baru'}
        maxWidthClass="sm:max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" form="supplier-form" variant="primary">
              Simpan Supplier
            </Button>
          </div>
        }
      >
        <form id="supplier-form" onSubmit={handleSave} className="p-5 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Supplier *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: PT Sumber Makmur"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
              required
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Kontak / Sales
              </label>
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor Telepon
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Catatan</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={!!deleteTarget}
        title="Hapus Supplier?"
        message={`Hapus supplier "${deleteTarget?.name}" dari daftar?`}
        confirmLabel="Ya, Hapus"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
