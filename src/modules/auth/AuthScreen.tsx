import React, { useRef, useState } from 'react';
import { Lock, ShieldCheck, Store, Upload, UserCheck } from 'lucide-react';
import type { StoreSettings, User } from '../../types/pos';
import { generateSalt, hashPassword, verifyPassword } from '../../utils/crypto';
import { generateId } from '../../utils/format';
import {
  getDB,
  restoreBackupPayload,
  saveSettings,
  validateBackupPayload,
} from '../../db/database';
import { Button } from '../../components/ui';

interface AuthScreenProps {
  hasExistingUsers: boolean;
  settings: StoreSettings;
  onAuthenticated: (user: User, updatedSettings?: StoreSettings) => void;
  onBackupRestored: () => Promise<void>;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  hasExistingUsers,
  settings,
  onAuthenticated,
  onBackupRestored,
}) => {
  const [storeName, setStoreName] = useState(settings.storeName || 'SIP MART');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const handleSetupAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!storeName.trim() || !fullName.trim() || !username.trim()) {
      setError('Nama toko, nama lengkap, dan username wajib diisi.');
      return;
    }
    if (password.length < 4) {
      setError('Password minimal 4 karakter.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi password tidak cocok.');
      return;
    }

    setLoading(true);
    try {
      const db = await getDB();
      const now = new Date().toISOString();
      const salt = generateSalt();
      const passwordHash = await hashPassword(password, salt);
      const cleanUsername = username.trim().toLowerCase();

      const adminUser: User = {
        id: generateId('usr'),
        username: cleanUsername,
        fullName: fullName.trim(),
        role: 'admin',
        passwordHash,
        salt,
        isActive: true,
        permissions: {
          canViewHistory: true,
          canManageProducts: true,
          canManageStock: true,
          canVoidTransaction: true,
          canOverridePrice: true,
        },
        createdAt: now,
        updatedAt: now,
      };

      await db.put('users', adminUser);
      const updatedSettings = await saveSettings({
        ...settings,
        storeName: storeName.trim(),
      });

      onAuthenticated(adminUser, updatedSettings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan akun admin.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanUsername = username.trim().toLowerCase();
    if (!cleanUsername || !password) {
      setError('Masukkan username dan password.');
      return;
    }

    setLoading(true);
    try {
      const db = await getDB();
      const user = await db.getFromIndex('users', 'by-username', cleanUsername);
      if (!user) {
        setError('Username atau password salah.');
        setLoading(false);
        return;
      }
      if (!user.isActive) {
        setError('Akun pengguna ini sedang dinonaktifkan oleh Admin.');
        setLoading(false);
        return;
      }
      const ok = await verifyPassword(password, user.salt, user.passwordHash);
      if (!ok) {
        setError('Username atau password salah.');
        setLoading(false);
        return;
      }
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memverifikasi login.');
    } finally {
      setLoading(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setLoading(true);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const payload = validateBackupPayload(json);
      await restoreBackupPayload(payload);
      await onBackupRestored();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memulihkan file backup.');
    } finally {
      setLoading(false);
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-lg overflow-hidden animate-modal-in">
        {/* Navy Brand Header */}
        <div className="bg-[#14243A] text-white px-6 py-6">
          <div className="flex items-center gap-3.5">
            <img
              src="/icon.svg"
              alt="SIP MART"
              className="w-11 h-11 rounded-xl shrink-0 bg-white/10 p-0.5"
            />
            <div>
              <h1 className="text-lg font-bold tracking-tight">SIP MART POS OFFLINE</h1>
              <p className="text-xs text-slate-300 mt-0.5">
                {hasExistingUsers ? settings.storeName : 'Aktivasi Database Lokal Perangkat'}
              </p>
            </div>
          </div>
        </div>

        <div className="p-6">
          {!hasExistingUsers ? (
            <form onSubmit={handleSetupAdmin} className="space-y-4">
              <div className="rounded-xl bg-[#2563EB]/8 border border-[#2563EB]/20 p-3.5 text-xs text-[#14243A] leading-relaxed">
                <strong>Pengaturan Awal:</strong> Buat akun Admin lokal untuk mengamankan toko Anda. Semua data transaksi dan password tersimpan terenkripsi di perangkat ini.
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Toko / Usaha
                </label>
                <div className="relative">
                  <Store className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="Contoh: Toko Berkah Jaya"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nama Lengkap Admin
                </label>
                <div className="relative">
                  <UserCheck className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nama pemilik atau kepala toko"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Username Login
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                  autoComplete="username"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Password
                  </label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min. 4 karakter"
                    autoComplete="new-password"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Ulangi Password
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Konfirmasi"
                    autoComplete="new-password"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/20 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
                  {error}
                </div>
              )}

              <Button type="submit" variant="primary" size="lg" fullWidth disabled={loading}>
                <ShieldCheck className="w-4 h-4" />
                <span>{loading ? 'Menyimpan...' : 'Aktifkan Toko & Masuk'}</span>
              </Button>

              <div className="pt-3 border-t border-slate-200 text-center">
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleRestoreFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2563EB] hover:underline py-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Punya file backup? Pulihkan data toko</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#14243A]">Masuk ke Kasir</h2>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Gunakan akun Admin atau Kasir yang terdaftar di perangkat ini.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Username
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Masukkan username"
                  autoComplete="username"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                  autoFocus
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Masukkan password"
                    autoComplete="current-password"
                    className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
                    required
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/20 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
                  {error}
                </div>
              )}

              <Button type="submit" variant="primary" size="lg" fullWidth disabled={loading}>
                {loading ? 'Memeriksa...' : 'Masuk'}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
