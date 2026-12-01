import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  RefreshCw,
  Upload,
  Laptop,
  Smartphone,
} from 'lucide-react';
import type { BackupPayload, StoreSettings, User } from '../../types/pos';
import {
  createBackupPayload,
  restoreBackupPayload,
  validateBackupPayload,
} from '../../db/database';
import { buildSyncPacket, mergeSyncPacket } from '../sync/syncEngine';
import { downloadTextFile } from '../../utils/spreadsheet';
import { ConfirmModal } from '../../components/ConfirmModal';
import { Button } from '../../components/ui';

interface BackupPageProps {
  settings: StoreSettings;
  user: User;
  counts: {
    products: number;
    transactions: number;
    movements: number;
    suppliers: number;
    purchases: number;
    shifts: number;
    customers?: number;
  };
  onRestored: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const BackupPage: React.FC<BackupPageProps> = ({
  settings,
  user,
  counts,
  onRestored,
  onNotify,
}) => {
  const [busy, setBusy] = useState(false);
  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const syncInputRef = useRef<HTMLInputElement | null>(null);

  const handleBackup = async (scope: BackupPayload['scope']) => {
    setBusy(true);
    try {
      const payload = await createBackupPayload(scope);
      const dateStamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        JSON.stringify(payload, null, 2),
        `sipmart_backup_${scope}_${dateStamp}.json`,
        'application/json;charset=utf-8;'
      );
      onNotify(`Backup (${scope}) berhasil dibuat dan diunduh.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat backup.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const validated = validateBackupPayload(parsed);
      setPendingRestore(validated);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'File backup JSON tidak valid.',
        'error'
      );
    } finally {
      if (restoreInputRef.current) restoreInputRef.current.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore) return;
    setBusy(true);
    try {
      await restoreBackupPayload(pendingRestore);
      setPendingRestore(null);
      await onRestored();
      onNotify('Data berhasil dipulihkan dari file backup.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memulihkan data.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportSync = async () => {
    setBusy(true);
    try {
      const packet = await buildSyncPacket();
      const dateStamp = new Date().toISOString().slice(0, 10);
      downloadTextFile(
        JSON.stringify(packet, null, 2),
        `sipmart_sync_${settings.deviceId}_${dateStamp}.json`,
        'application/json;charset=utf-8;'
      );
      onNotify('Paket sinkronisasi antar perangkat berhasil dibuat.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat paket sinkronisasi.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleImportSync = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const res = await mergeSyncPacket(json);
      await onRestored();
      onNotify(
        `Sinkronisasi selesai: ${res.addedTransactions} transaksi baru digabungkan (${res.skippedDuplicateTx} duplikat dicegah), ${res.updatedProducts} produk diperbarui.`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menggabungkan paket sinkronisasi.', 'error');
    } finally {
      setBusy(false);
      if (syncInputRef.current) syncInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Database Stats */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-9 h-9 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">
            <Database className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#14243A]">Backup, Restore &amp; Data Perangkat</h2>
            <p className="text-xs text-[#64748B]">Ringkasan rekaman IndexedDB lokal di perangkat ini</p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-center">
          {[
            { label: 'Produk', val: counts.products },
            { label: 'Transaksi', val: counts.transactions },
            { label: 'Pelanggan', val: counts.customers ?? 0 },
            { label: 'Riwayat Stok', val: counts.movements },
            { label: 'Supplier', val: counts.suppliers },
            { label: 'Pembelian', val: counts.purchases },
            { label: 'Shift Kasir', val: counts.shifts },
          ].map((c) => (
            <div key={c.label} className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3">
              <div className="text-lg font-bold font-mono text-[#14243A] tabular-nums">{c.val}</div>
              <div className="text-xs text-[#64748B] mt-0.5">{c.label}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Backup Section */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
          <div>
            <h3 className="text-base font-bold text-[#14243A]">Export Backup JSON</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Unduh salinan database lokal dalam format JSON terstruktur (termasuk foto produk).
            </p>
          </div>

          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={busy}
            onClick={() => void handleBackup('all')}
          >
            <Download className="w-4 h-4" />
            <span>Backup Seluruh Data Toko (.json)</span>
          </Button>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[
              { scope: 'products', label: 'Produk & Foto' },
              { scope: 'transactions', label: 'Transaksi' },
              { scope: 'stock', label: 'Riwayat Stok' },
              { scope: 'suppliers', label: 'Supplier & Beli' },
              { scope: 'settings', label: 'Pengaturan' },
            ].map((item) => (
              <Button
                key={item.scope}
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => void handleBackup(item.scope as BackupPayload['scope'])}
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Restore Section */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
          <div>
            <h3 className="text-base font-bold text-[#14243A]">Restore Database dari Backup</h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              Pulihkan data dari file <span className="font-mono">.json</span> yang telah dibackup sebelumnya.
            </p>
          </div>

          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              <strong>Peringatan:</strong> Proses restore akan menggantikan data saat ini sesuai cakupan file backup yang dipilih. Pastikan Anda sudah membuat backup sebelum memulihkan.
            </span>
          </div>

          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleSelectRestoreFile}
            className="hidden"
          />

          <button
            type="button"
            disabled={busy || user.role !== 'admin'}
            onClick={() => restoreInputRef.current?.click()}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#2563EB]/40 bg-[#2563EB]/5 hover:bg-[#2563EB]/10 text-[#14243A] text-sm font-semibold transition-colors disabled:opacity-50"
          >
            <Upload className="w-4 h-4 text-[#2563EB]" />
            <span>
              {user.role === 'admin'
                ? 'Pilih File Backup (.json) untuk Restore'
                : 'Restore Hanya Tersedia untuk Admin'}
            </span>
          </button>
        </div>
      </div>

      {/* Multi-Device Local Architecture & Sync Module */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#14243A]">
              Data Antar Perangkat (PC &amp; HP) &amp; Penggabungan Offline
            </h3>
            <p className="text-xs text-[#64748B] mt-0.5">
              ID Perangkat Ini:{' '}
              <span className="font-mono font-bold text-slate-800">{settings.deviceId}</span>
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs text-[#64748B] bg-[#F5F7FB] border border-slate-200 px-3 py-1.5 rounded-xl">
            <Laptop className="w-4 h-4 text-[#14243A]" />
            <span>Database Lokal Terpisah</span>
            <Smartphone className="w-4 h-4 text-[#2563EB]" />
          </div>
        </div>

        <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-4 text-xs text-slate-700 leading-relaxed space-y-1.5">
          <p>
            • <strong>Penyimpanan Terpisah per Perangkat:</strong> Database pada PC Windows dan HP Android bersifat lokal di masing-masing perangkat (IndexedDB). Data tidak otomatis sama antara PC dan HP tanpa proses penggabungan data.
          </p>
          <p>
            • <strong>Modul Penggabungan Data Aman:</strong> Untuk menggabungkan catatan penjualan dari HP kasir keliling ke PC kasir utama (misalnya melalui transfer file Wi-Fi lokal/Bluetooth/kabel), gunakan fitur paket sinkronisasi di bawah. Nomor transaksi ganda otomatis dicegah.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" size="md" disabled={busy} onClick={() => void handleExportSync()}>
            <Download className="w-4 h-4" />
            <span>Export Paket Sinkronisasi Perangkat Ini</span>
          </Button>

          <input
            ref={syncInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportSync}
            className="hidden"
          />
          <Button
            variant="success"
            size="md"
            disabled={busy}
            onClick={() => syncInputRef.current?.click()}
          >
            <RefreshCw className="w-4 h-4" />
            <span>Gabungkan Paket dari Perangkat Lain</span>
          </Button>
        </div>
      </div>

      <ConfirmModal
        open={!!pendingRestore}
        title="Konfirmasi Restore Database"
        message={`Anda akan memulihkan backup cakupan "${pendingRestore?.scope}" yang dibuat pada ${pendingRestore?.exportedAt}. Data saat ini pada cakupan tersebut akan diganti. Lanjutkan?`}
        confirmLabel="Ya, Pulihkan Data"
        variant="danger"
        onConfirm={handleConfirmRestore}
        onCancel={() => setPendingRestore(null)}
      />
    </div>
  );
};
