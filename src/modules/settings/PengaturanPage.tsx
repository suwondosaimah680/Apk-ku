import React, { useState } from 'react';
import { ImagePlus, Save, Shield } from 'lucide-react';
import type { ReceiptSize, StoreSettings, User } from '../../types/pos';
import { saveMediaBlob, saveSettings } from '../../db/database';
import { useMediaBlobUrl } from '../../hooks/useMediaBlobUrl';
import { Button } from '../../components/ui';

interface PengaturanPageProps {
  settings: StoreSettings;
  user: User;
  onSettingsUpdated: (updated: StoreSettings) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const PengaturanPage: React.FC<PengaturanPageProps> = ({
  settings,
  user,
  onSettingsUpdated,
  onNotify,
}) => {
  const [form, setForm] = useState<StoreSettings>(settings);
  const [customMethodsText, setCustomMethodsText] = useState(
    (settings.customPaymentMethods || []).join(', ')
  );
  const [pendingLogoBlob, setPendingLogoBlob] = useState<Blob | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const existingLogoUrl = useMediaBlobUrl(form.logoBlobId);

  if (user.role !== 'admin') {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div className="w-12 h-12 rounded-2xl bg-[#DC2626]/10 text-[#DC2626] flex items-center justify-center mx-auto mb-3">
          <Shield className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-[#14243A]">Akses Pengaturan Terbatas</h3>
        <p className="text-xs text-[#64748B] mt-1">
          Hanya Admin yang dapat mengubah pengaturan toko, pajak, dan format struk.
        </p>
      </div>
    );
  }

  const handleLogoPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPendingLogoBlob(file);
    if (logoPreview) URL.revokeObjectURL(logoPreview);
    setLogoPreview(URL.createObjectURL(file));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      let logoBlobId = form.logoBlobId;
      if (pendingLogoBlob) {
        logoBlobId = await saveMediaBlob(pendingLogoBlob, form.logoBlobId);
      }

      const methods = customMethodsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const updated = await saveSettings({
        ...form,
        logoBlobId,
        customPaymentMethods: methods.length > 0 ? methods : ['QRIS Manual'],
      });
      onSettingsUpdated(updated);
      onNotify('Pengaturan toko berhasil disimpan ke database perangkat.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none transition-colors';

  return (
    <form onSubmit={handleSave} className="space-y-5 max-w-4xl">
      <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div>
          <h2 className="text-lg font-bold text-[#14243A]">Pengaturan Toko &amp; Sistem</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            ID Perangkat Lokal:{' '}
            <span className="font-mono font-bold text-slate-700">{form.deviceId}</span> · Semua
            pengaturan tersimpan offline
          </p>
        </div>
        <Button type="submit" variant="primary" size="md" disabled={saving}>
          <Save className="w-4 h-4" />
          <span>{saving ? 'Menyimpan...' : 'Simpan Pengaturan'}</span>
        </Button>
      </div>

      {/* Identitas Toko */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <h3 className="text-sm font-bold text-[#14243A] border-b border-slate-100 pb-2.5">
          Identitas Toko &amp; Logo Struk
        </h3>

        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#F5F7FB] border border-slate-200 flex items-center justify-center overflow-hidden shrink-0">
            {logoPreview || existingLogoUrl ? (
              <img
                src={logoPreview || existingLogoUrl || ''}
                alt="Logo Toko"
                className="w-full h-full object-contain p-1"
              />
            ) : (
              <span className="text-[11px] text-[#64748B]">Tanpa Logo</span>
            )}
          </div>
          <div>
            <label className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer transition-colors">
              <ImagePlus className="w-4 h-4 text-[#2563EB]" />
              <span>Upload Logo Toko</span>
              <input type="file" accept="image/*" onChange={handleLogoPick} className="hidden" />
            </label>
            <p className="text-[11px] text-[#64748B] mt-1.5">
              Logo dicetak pada bagian atas struk dan disimpan offline.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Toko *</label>
            <input
              type="text"
              value={form.storeName}
              onChange={(e) => setForm({ ...form, storeName: e.target.value })}
              className={inputClass}
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nomor Telepon Toko
            </label>
            <input
              type="text"
              value={form.storePhone}
              onChange={(e) => setForm({ ...form, storePhone: e.target.value })}
              className={`${inputClass} font-mono`}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Alamat Toko</label>
          <input
            type="text"
            value={form.storeAddress}
            onChange={(e) => setForm({ ...form, storeAddress: e.target.value })}
            className={inputClass}
          />
        </div>
      </div>

      {/* Transaksi, Pajak & Diskon */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <h3 className="text-sm font-bold text-[#14243A] border-b border-slate-100 pb-2.5">
          Format Transaksi, Pajak, Diskon &amp; Stok
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Awalan Nomor Transaksi
            </label>
            <input
              type="text"
              value={form.txNumberPrefix}
              onChange={(e) => setForm({ ...form, txNumberPrefix: e.target.value.toUpperCase() })}
              className={`${inputClass} font-mono`}
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Format Tanggal
            </label>
            <select
              value={form.dateFormat}
              onChange={(e) =>
                setForm({ ...form, dateFormat: e.target.value as StoreSettings['dateFormat'] })
              }
              className={inputClass}
            >
              <option value="dd/MM/yyyy">DD/MM/YYYY (29/11/2026)</option>
              <option value="dd MMM yyyy">DD MMM YYYY (29 Nov 2026)</option>
              <option value="yyyy-MM-dd">YYYY-MM-DD (2026-11-29)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Stok Minimum Default
            </label>
            <input
              type="number"
              min={0}
              value={form.defaultMinStock}
              onChange={(e) => setForm({ ...form, defaultMinStock: Number(e.target.value) || 0 })}
              className={`${inputClass} font-mono`}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div className="space-y-2.5">
            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.taxEnabled}
                onChange={(e) => setForm({ ...form, taxEnabled: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
              />
              <span>Aktifkan Pajak Penjualan (PPN)</span>
            </label>
            {form.taxEnabled && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Persentase Pajak (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={form.taxRate}
                  onChange={(e) => setForm({ ...form, taxRate: Number(e.target.value) || 0 })}
                  className="w-32 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono focus:border-[#2563EB] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="space-y-2.5">
            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowItemDiscount}
                onChange={(e) => setForm({ ...form, allowItemDiscount: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
              />
              <span>Izinkan Diskon per Produk di Kasir</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.allowTxDiscount}
                onChange={(e) => setForm({ ...form, allowTxDiscount: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
              />
              <span>Izinkan Diskon Total Transaksi di Kasir</span>
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Metode Pembayaran Lainnya (Pisahkan dengan koma)
          </label>
          <input
            type="text"
            value={customMethodsText}
            onChange={(e) => setCustomMethodsText(e.target.value)}
            placeholder="QRIS Manual, Kartu Debit/Kredit, Tempo/Kasbon"
            className={inputClass}
          />
        </div>
      </div>

      {/* Pengaturan Struk & Printer */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <h3 className="text-sm font-bold text-[#14243A] border-b border-slate-100 pb-2.5">
          Pengaturan Struk, Printer &amp; Tampilan
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ukuran Kertas Struk Default
            </label>
            <select
              value={form.receiptSize}
              onChange={(e) => setForm({ ...form, receiptSize: e.target.value as ReceiptSize })}
              className={inputClass}
            >
              <option value="58mm">Thermal 58 mm</option>
              <option value="80mm">Thermal 80 mm</option>
              <option value="A4">Kertas A4</option>
            </select>
          </div>

          <div className="flex flex-col justify-end space-y-2">
            <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={form.autoPrintReceipt}
                onChange={(e) => setForm({ ...form, autoPrintReceipt: e.target.checked })}
                className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
              />
              <span>Tampilkan dialog cetak otomatis setelah bayar</span>
            </label>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Ucapan Penutup di Bawah Struk
          </label>
          <textarea
            rows={2}
            value={form.receiptFooter}
            onChange={(e) => setForm({ ...form, receiptFooter: e.target.value })}
            className="w-full p-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none transition-colors"
          />
        </div>
      </div>
    </form>
  );
};
