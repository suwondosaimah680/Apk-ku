import React, { useState } from 'react';
import { Edit3, Plus, Shield, UserCheck } from 'lucide-react';
import type { User, UserPermissions, UserRole } from '../../types/pos';
import { generateSalt, hashPassword } from '../../utils/crypto';
import { generateId } from '../../utils/format';
import { getDB } from '../../db/database';
import { Button, Modal, StatusBadge } from '../../components/ui';

interface PenggunaPageProps {
  users: User[];
  currentUser: User;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const PenggunaPage: React.FC<PenggunaPageProps> = ({
  users,
  currentUser,
  onRefresh,
  onNotify,
}) => {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('kasir');
  const [isActive, setIsActive] = useState(true);
  const [permissions, setPermissions] = useState<UserPermissions>({
    canViewHistory: true,
    canManageProducts: false,
    canManageStock: false,
    canVoidTransaction: false,
    canOverridePrice: false,
  });

  if (currentUser.role !== 'admin') {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div className="w-12 h-12 rounded-2xl bg-[#DC2626]/10 text-[#DC2626] flex items-center justify-center mx-auto mb-3">
          <Shield className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-[#14243A]">Akses Terbatas</h3>
        <p className="text-xs text-[#64748B] mt-1">
          Hanya pengguna dengan peran Admin yang dapat mengelola akun dan hak akses.
        </p>
      </div>
    );
  }

  const openCreate = () => {
    setEditingId(null);
    setFullName('');
    setUsername('');
    setPassword('');
    setRole('kasir');
    setIsActive(true);
    setPermissions({
      canViewHistory: true,
      canManageProducts: false,
      canManageStock: false,
      canVoidTransaction: false,
      canOverridePrice: false,
    });
    setModalOpen(true);
  };

  const openEdit = (u: User) => {
    setEditingId(u.id);
    setFullName(u.fullName);
    setUsername(u.username);
    setPassword('');
    setRole(u.role);
    setIsActive(u.isActive);
    setPermissions({
      canViewHistory: u.permissions.canViewHistory,
      canManageProducts: u.permissions.canManageProducts,
      canManageStock: u.permissions.canManageStock,
      canVoidTransaction: u.permissions.canVoidTransaction,
      canOverridePrice: !!u.permissions.canOverridePrice,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim().toLowerCase();
    if (!fullName.trim() || !cleanUser) {
      onNotify('Nama lengkap dan username wajib diisi.', 'error');
      return;
    }
    if (!editingId && password.length < 4) {
      onNotify('Password akun baru minimal 4 karakter.', 'error');
      return;
    }

    const db = await getDB();
    const existingByUsername = await db.getFromIndex('users', 'by-username', cleanUser);
    if (existingByUsername && existingByUsername.id !== editingId) {
      onNotify('Username tersebut sudah digunakan.', 'error');
      return;
    }

    const now = new Date().toISOString();
    const existing = editingId ? users.find((u) => u.id === editingId) : null;

    let salt = existing?.salt || generateSalt();
    let passwordHash = existing?.passwordHash || '';

    if (password.trim()) {
      if (password.length < 4) {
        onNotify('Password baru minimal 4 karakter.', 'error');
        return;
      }
      salt = generateSalt();
      passwordHash = await hashPassword(password, salt);
    }

    const finalPermissions: UserPermissions =
      role === 'admin'
        ? {
            canViewHistory: true,
            canManageProducts: true,
            canManageStock: true,
            canVoidTransaction: true,
            canOverridePrice: true,
          }
        : permissions;

    await db.put('users', {
      id: editingId || generateId('usr'),
      username: cleanUser,
      fullName: fullName.trim(),
      role,
      passwordHash,
      salt,
      isActive,
      permissions: finalPermissions,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    });

    await onRefresh();
    setModalOpen(false);
    onNotify(editingId ? 'Data pengguna diperbarui.' : 'Pengguna baru berhasil ditambahkan.');
  };

  const inputClass =
    'w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none transition-colors';

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div>
          <h2 className="text-lg font-bold text-[#14243A]">Pengguna &amp; Hak Akses Lokal</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Password disimpan aman dengan PBKDF2-SHA256 · Atur izin per kasir
          </p>
        </div>
        <Button variant="primary" size="md" onClick={openCreate}>
          <Plus className="w-4 h-4" />
          <span>Tambah Pengguna</span>
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                <th className="py-3 px-4">Nama Lengkap</th>
                <th className="py-3 px-4">Username</th>
                <th className="py-3 px-4">Peran</th>
                <th className="py-3 px-4">Izin Fitur</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-[#F5F7FB]/60 transition-colors">
                  <td className="py-3 px-4 font-semibold text-slate-900">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">
                        <UserCheck className="w-3.5 h-3.5" />
                      </div>
                      <span>{u.fullName}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-[#64748B]">{u.username}</td>
                  <td className="py-3 px-4">
                    <StatusBadge
                      tone={u.role === 'admin' ? 'info' : 'neutral'}
                      label={u.role.toUpperCase()}
                      withIcon={false}
                    />
                  </td>
                  <td className="py-3 px-4 text-xs text-[#64748B]">
                    {u.role === 'admin'
                      ? 'Akses Penuh'
                      : [
                          u.permissions.canViewHistory && 'Riwayat',
                          u.permissions.canManageProducts && 'Produk',
                          u.permissions.canManageStock && 'Stok',
                          u.permissions.canVoidTransaction && 'Batal Trx',
                          u.permissions.canOverridePrice && 'Ubah Harga',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Kasir Standar'}
                  </td>
                  <td className="py-3 px-4">
                    <StatusBadge
                      tone={u.isActive ? 'success' : 'danger'}
                      label={u.isActive ? 'Aktif' : 'Nonaktif'}
                    />
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(u)}
                      className="p-2 rounded-xl text-[#64748B] hover:text-[#2563EB] hover:bg-[#2563EB]/10 transition-colors"
                      aria-label="Edit pengguna"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Pengguna' : 'Tambah Pengguna Baru'}
        maxWidthClass="sm:max-w-md"
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" form="user-form" variant="primary">
              Simpan Pengguna
            </Button>
          </div>
        }
      >
        <form id="user-form" onSubmit={handleSave} className="p-5 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nama Lengkap *
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className={inputClass}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Username *
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={`${inputClass} font-mono`}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Peran</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className={inputClass}
              >
                <option value="kasir">Kasir</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {editingId ? 'Password Baru (Kosongkan jika tidak diubah)' : 'Password *'}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Min. 4 karakter"
              className={inputClass}
              required={!editingId}
            />
          </div>

          {role === 'kasir' && (
            <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[#14243A]">Izin Tambahan Kasir</div>
              {[
                { key: 'canViewHistory', label: 'Lihat riwayat transaksi' },
                { key: 'canManageProducts', label: 'Tambah & edit data produk' },
                { key: 'canManageStock', label: 'Kelola stok & pembelian supplier' },
                { key: 'canVoidTransaction', label: 'Batalkan transaksi' },
                { key: 'canOverridePrice', label: 'Pilih / ubah harga manual di kasir' },
              ].map((perm) => (
                <label
                  key={perm.key}
                  className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={permissions[perm.key as keyof UserPermissions]}
                    onChange={(e) =>
                      setPermissions((p) => ({ ...p, [perm.key]: e.target.checked }))
                    }
                    className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
                  />
                  <span>{perm.label}</span>
                </label>
              ))}
            </div>
          )}

          <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
            />
            <span>Akun Aktif</span>
          </label>
        </form>
      </Modal>
    </div>
  );
};
