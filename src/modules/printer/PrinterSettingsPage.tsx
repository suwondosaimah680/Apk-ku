import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bluetooth,
  BluetoothConnected,
  BluetoothOff,
  CheckCircle2,
  FileText,
  Printer,
  RefreshCw,
  Save,
  Search,
  Smartphone,
  Unplug,
} from 'lucide-react';
import type {
  BluetoothPrinterType,
  StoreSettings,
  ThermalPaperWidth,
  User,
} from '../../types/pos';
import { saveSettings } from '../../db/database';
import { useMediaBlobUrl } from '../../hooks/useMediaBlobUrl';
import {
  bluetoothPrinter,
  type DiscoveredPrinter,
  type PrinterRuntimeSnapshot,
} from '../../services/bluetoothPrinter';
import { buildTestReceiptEscPos, repeatEscPosBuffer } from '../../utils/escpos';
import { SipChanCallout, type MascotExpression } from '../../components/SipChanMascot';
import { Button, StatusBadge } from '../../components/ui';

interface PrinterSettingsPageProps {
  settings: StoreSettings;
  user: User;
  onSettingsUpdated: (updated: StoreSettings) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const PrinterSettingsPage: React.FC<PrinterSettingsPageProps> = ({
  settings,
  user,
  onSettingsUpdated,
  onNotify,
}) => {
  const logoUrl = useMediaBlobUrl(settings.logoBlobId);
  const [runtime, setRuntime] = useState<PrinterRuntimeSnapshot>(() =>
    bluetoothPrinter.getSnapshot()
  );

  const [printerType, setPrinterType] = useState<BluetoothPrinterType>(
    settings.printerType || 'ble_escpos'
  );
  const [paperWidth, setPaperWidth] = useState<ThermalPaperWidth>(
    settings.thermalPaperWidth || '58mm'
  );
  const [copies, setCopies] = useState<number>(settings.printerCopies || 1);
  const [printLogo, setPrintLogo] = useState<boolean>(settings.printerPrintLogo ?? true);
  const [autoCut, setAutoCut] = useState<boolean>(settings.printerAutoCut ?? true);
  const [savedPrinterId, setSavedPrinterId] = useState<string | null>(
    settings.savedPrinterId || null
  );
  const [savedPrinterName, setSavedPrinterName] = useState<string | null>(
    settings.savedPrinterName || null
  );
  const [savedPrinterAddress, setSavedPrinterAddress] = useState<string | null>(
    settings.savedPrinterAddress || null
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unsub = bluetoothPrinter.subscribe(setRuntime);
    void bluetoothPrinter.checkEnvironment();
    return unsub;
  }, []);

  const persistPrinterSettings = async (override?: Partial<StoreSettings>) => {
    const updated = await saveSettings({
      ...settings,
      printerType,
      thermalPaperWidth: paperWidth,
      receiptSize: paperWidth,
      printerCopies: Math.max(1, Math.min(5, copies)),
      printerPrintLogo: printLogo,
      printerAutoCut: autoCut,
      savedPrinterId,
      savedPrinterName,
      savedPrinterAddress,
      ...override,
    });
    onSettingsUpdated(updated);
    return updated;
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await persistPrinterSettings();
      onNotify('Pengaturan printer Bluetooth berhasil disimpan.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan printer.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSearchAndConnect = async () => {
    setBusy(true);
    try {
      const found = await bluetoothPrinter.searchAndConnect(printerType);
      if (found && bluetoothPrinter.getSnapshot().state === 'connected') {
        setSavedPrinterId(found.id);
        setSavedPrinterName(found.name);
        setSavedPrinterAddress(found.address || found.id);
        await persistPrinterSettings({
          savedPrinterId: found.id,
          savedPrinterName: found.name,
          savedPrinterAddress: found.address || found.id,
        });
        onNotify(`Printer "${found.name}" berhasil terhubung & disimpan.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSelectNativePrinter = async (printer: DiscoveredPrinter) => {
    setBusy(true);
    try {
      const ok = await bluetoothPrinter.connectNativeByAddress(printer);
      if (ok) {
        setSavedPrinterId(printer.id);
        setSavedPrinterName(printer.name);
        setSavedPrinterAddress(printer.address || printer.id);
        await persistPrinterSettings({
          savedPrinterId: printer.id,
          savedPrinterName: printer.name,
          savedPrinterAddress: printer.address || printer.id,
        });
        onNotify(`Terhubung ke "${printer.name}".`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReconnectSaved = async () => {
    if (!savedPrinterId) return;
    setBusy(true);
    try {
      const ok = await bluetoothPrinter.reconnectSavedBle(savedPrinterId);
      if (ok) {
        onNotify(`Printer "${savedPrinterName || 'Tersimpan'}" terhubung kembali.`);
      } else {
        await handleSearchAndConnect();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await bluetoothPrinter.disconnect();
      onNotify('Koneksi printer Bluetooth diputuskan.');
    } finally {
      setBusy(false);
    }
  };

  const handleTestPrint = async () => {
    if (printerType === 'system_print') {
      window.print();
      return;
    }

    setBusy(true);
    try {
      const rawBytes = await buildTestReceiptEscPos({
        settings,
        logoUrl,
        printerName: runtime.connectedPrinter?.name || savedPrinterName,
        paperWidth,
        printLogo,
        autoCut,
      });
      const finalBytes = repeatEscPosBuffer(rawBytes, copies);
      const ok = await bluetoothPrinter.sendEscPosBytes(finalBytes);
      if (ok) {
        onNotify('Struk percobaan berhasil dikirim ke printer.');
      } else {
        const snap = bluetoothPrinter.getSnapshot();
        onNotify(snap.lastError || snap.statusMessage, 'error');
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal membuat struk percobaan.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const statusVisual: {
    expression: MascotExpression;
    tone: 'info' | 'success' | 'warning' | 'danger';
    badgeTone: 'info' | 'success' | 'warning' | 'danger' | 'neutral';
    badgeLabel: string;
    title: string;
  } = (() => {
    switch (runtime.state) {
      case 'connected':
        return {
          expression: 'happy',
          tone: 'success',
          badgeTone: 'success',
          badgeLabel: 'Printer Terhubung',
          title: `Printer Terhubung: ${runtime.connectedPrinter?.name || 'Bluetooth Thermal'}`,
        };
      case 'print_success':
        return {
          expression: 'happy',
          tone: 'success',
          badgeTone: 'success',
          badgeLabel: 'Struk Berhasil Dikirim',
          title: 'Struk Berhasil Dikirim ke Printer!',
        };
      case 'connecting':
        return {
          expression: 'welcome',
          tone: 'info',
          badgeTone: 'info',
          badgeLabel: 'Menghubungkan...',
          title: 'Sedang Mencari / Menghubungkan Printer...',
        };
      case 'bluetooth_off':
        return {
          expression: 'confused',
          tone: 'warning',
          badgeTone: 'warning',
          badgeLabel: 'Bluetooth Belum Aktif',
          title: 'Bluetooth Belum Aktif di Perangkat',
        };
      case 'permission_denied':
        return {
          expression: 'confused',
          tone: 'danger',
          badgeTone: 'danger',
          badgeLabel: 'Izin Bluetooth Ditolak',
          title: 'Izin Bluetooth Belum Diberikan',
        };
      case 'not_found':
        return {
          expression: 'confused',
          tone: 'warning',
          badgeTone: 'warning',
          badgeLabel: 'Printer Tidak Ditemukan',
          title: 'Printer Bluetooth Tidak Ditemukan',
        };
      case 'print_error':
        return {
          expression: 'confused',
          tone: 'danger',
          badgeTone: 'danger',
          badgeLabel: 'Gagal Mencetak',
          title: 'Gagal Menghubungkan / Mencetak Struk',
        };
      default:
        return {
          expression: 'welcome',
          tone: 'info',
          badgeTone: 'neutral',
          badgeLabel: 'Printer Tidak Terhubung',
          title: 'Printer Belum Terhubung',
        };
    }
  })();

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Live Status Callout with SIP-chan */}
      <SipChanCallout
        expression={statusVisual.expression}
        tone={statusVisual.tone}
        title={statusVisual.title}
        message={
          runtime.lastError
            ? `${runtime.statusMessage} — ${runtime.lastError}`
            : runtime.statusMessage
        }
        action={
          <StatusBadge tone={statusVisual.badgeTone} label={statusVisual.badgeLabel} />
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
        {/* Connection & Actions Card */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="text-lg font-bold text-[#14243A]">Koneksi Printer Thermal Bluetooth</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                Protokol ESC/POS · Lingkungan aktif:{' '}
                <strong className="text-[#14243A]">
                  {runtime.environment === 'capacitor_android'
                    ? 'Android Native (Capacitor SPP + BLE)'
                    : runtime.environment === 'web_bluetooth'
                    ? 'Browser PWA (Web Bluetooth BLE GATT)'
                    : 'Browser Tanpa Web Bluetooth'}
                </strong>
              </p>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => void bluetoothPrinter.checkEnvironment()}
              disabled={busy}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Cek Status</span>
            </Button>
          </div>

          {/* Printer Type Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">
              1. Pilih Jenis Printer &amp; Jalur Koneksi
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  id: 'ble_escpos' as BluetoothPrinterType,
                  title: 'Bluetooth BLE (Web / APK)',
                  desc: 'Printer thermal BLE GATT (Chrome PC/Android & APK)',
                  icon: Bluetooth,
                },
                {
                  id: 'classic_spp' as BluetoothPrinterType,
                  title: 'Bluetooth Classic SPP',
                  desc: 'Printer thermal 58mm/80mm umum (khusus APK Android)',
                  icon: Smartphone,
                },
                {
                  id: 'system_print' as BluetoothPrinterType,
                  title: 'Cetak Sistem / USB / PDF',
                  desc: 'Dialog cetak Windows / Android OS & Simpan PDF',
                  icon: FileText,
                },
              ].map((opt) => {
                const Icon = opt.icon;
                const active = printerType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPrinterType(opt.id)}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-[#2563EB] bg-[#2563EB]/8 ring-1 ring-[#2563EB]'
                        : 'border-slate-200 bg-[#F5F7FB] hover:bg-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-[#14243A]">
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-[#2563EB]' : 'text-[#64748B]'
                        }`}
                      />
                      <span>{opt.title}</span>
                    </div>
                    <p className="text-[11px] text-[#64748B] mt-1 leading-snug">{opt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Saved Printer Info */}
          <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  runtime.connectedPrinter
                    ? 'bg-[#16A34A]/15 text-[#16A34A]'
                    : 'bg-white border border-slate-200 text-[#64748B]'
                }`}
              >
                {runtime.connectedPrinter ? (
                  <BluetoothConnected className="w-5 h-5" />
                ) : runtime.state === 'bluetooth_off' ? (
                  <BluetoothOff className="w-5 h-5 text-amber-600" />
                ) : (
                  <Bluetooth className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-[#14243A] truncate">
                  {runtime.connectedPrinter
                    ? `Terhubung: ${runtime.connectedPrinter.name}`
                    : savedPrinterName
                    ? `Printer Tersimpan: ${savedPrinterName}`
                    : 'Belum ada printer pilihan tersimpan'}
                </div>
                <div className="text-[11px] text-[#64748B] font-mono truncate">
                  {runtime.connectedPrinter?.address ||
                    runtime.connectedPrinter?.id ||
                    savedPrinterAddress ||
                    savedPrinterId ||
                    'Klik Cari & Hubungkan Printer untuk memilih perangkat'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!runtime.connectedPrinter && savedPrinterId && printerType === 'ble_escpos' && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleReconnectSaved()}
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Sambung Ulang</span>
                </Button>
              )}
              {runtime.connectedPrinter ? (
                <Button
                  variant="danger"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleDisconnect()}
                >
                  <Unplug className="w-3.5 h-3.5" />
                  <span>Putuskan</span>
                </Button>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleSearchAndConnect()}
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Cari &amp; Hubungkan Printer</span>
                </Button>
              )}
            </div>
          </div>

          {/* Native Android Discovered Devices List (when running inside Capacitor) */}
          {runtime.discoveredList.length > 0 && runtime.capacitorBridgeAvailable && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">
                Printer Bluetooth Terpasang (Android Paired Devices)
              </div>
              <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-hidden">
                {runtime.discoveredList.map((p) => {
                  const isConnected = runtime.connectedPrinter?.id === p.id;
                  return (
                    <div
                      key={p.id}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#14243A] truncate">{p.name}</div>
                        <div className="text-[11px] text-[#64748B] font-mono">
                          {p.address || p.id} ·{' '}
                          {p.transport === 'capacitor_ble' ? 'BLE' : 'Classic SPP'}
                        </div>
                      </div>
                      <Button
                        variant={isConnected ? 'success' : 'secondary'}
                        size="sm"
                        disabled={busy || isConnected}
                        onClick={() => void handleSelectNativePrinter(p)}
                      >
                        {isConnected ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Terhubung</span>
                          </>
                        ) : (
                          <span>Hubungkan</span>
                        )}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Paper, Copies, Logo & Test Print Form */}
          <form onSubmit={handleSavePreferences} className="space-y-4 pt-2 border-t border-slate-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  2. Ukuran Kertas Struk Thermal
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['58mm', '80mm'] as ThermalPaperWidth[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setPaperWidth(w)}
                      className={`h-10 rounded-xl border text-xs font-bold cursor-pointer ${
                        paperWidth === w
                          ? 'border-[#2563EB] bg-[#2563EB] text-white'
                          : 'border-slate-200 bg-[#F5F7FB] text-slate-800'
                      }`}
                    >
                      {w} ({w === '58mm' ? '32 kolom' : '48 kolom'})
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  3. Jumlah Salinan Cetak
                </label>
                <select
                  value={copies}
                  onChange={(e) => setCopies(Number(e.target.value) || 1)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono focus:border-[#2563EB] focus:outline-none"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}x Salinan Struk
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-[#F5F7FB] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#14243A]">Cetak Logo Toko</div>
                  <div className="text-[11px] text-[#64748B]">
                    Konversi logo menjadi bitmap ESC/POS (GS v 0)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={printLogo}
                  onChange={(e) => setPrintLogo(e.target.checked)}
                  className="w-4 h-4 accent-[#2563EB]"
                />
              </label>

              <label className="flex items-center justify-between p-3 rounded-xl border border-slate-200 bg-[#F5F7FB] cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[#14243A]">Auto-Cut Kertas</div>
                  <div className="text-[11px] text-[#64748B]">
                    Kirim perintah GS V B potong kertas (printer 80mm)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoCut}
                  onChange={(e) => setAutoCut(e.target.checked)}
                  className="w-4 h-4 accent-[#2563EB]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void handleTestPrint()}
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Struk Percobaan</span>
              </Button>

              <Button
                type="submit"
                variant="primary"
                disabled={busy || (user.role !== 'admin' && !settings.storeName)}
              >
                <Save className="w-4 h-4" />
                <span>Simpan Printer Pilihan</span>
              </Button>
            </div>
          </form>
        </div>

        {/* Right Info Card: ESC/POS Preview & PWA vs Native APK Limitations */}
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] space-y-3">
            <h3 className="text-sm font-bold text-[#14243A]">Isi Struk ESC/POS</h3>
            <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5 font-mono text-[11px] text-slate-800 space-y-1">
              <div className="text-center font-bold">
                [LOGO SIP MART]
                <br />
                {(settings.storeName || 'SIP MART').toUpperCase()}
              </div>
              {settings.storeAddress && (
                <div className="text-center text-[10px] text-[#64748B]">
                  {settings.storeAddress}
                </div>
              )}
              <div className="border-t border-dashed border-slate-300 my-1.5" />
              <div className="flex justify-between">
                <span>No. Struk</span>
                <span>TRX-2026-0001</span>
              </div>
              <div className="flex justify-between">
                <span>Pelanggan</span>
                <span>Ibu Siti</span>
              </div>
              <div className="border-t border-dashed border-slate-300 my-1.5" />
              <div>Minyak Goreng 2L</div>
              <div className="flex justify-between">
                <span>2 Pcs x Rp 34.000</span>
                <span>Rp 68.000</span>
              </div>
              <div className="border-t border-dashed border-slate-300 my-1.5" />
              <div className="flex justify-between font-bold">
                <span>TOTAL</span>
                <span>Rp 68.000</span>
              </div>
              <div className="flex justify-between">
                <span>Bayar / Kembali</span>
                <span>Rp 100rb / 32rb</span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] space-y-2.5 text-xs text-slate-700 leading-relaxed">
            <div className="flex items-center gap-2 font-bold text-[#14243A]">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Batasan Browser PWA vs APK Android</span>
            </div>
            <p>
              • <strong>Browser Chrome (PWA):</strong> Menggunakan <em>Web Bluetooth API</em>{' '}
              yang secara spesifikasi hanya mendukung printer <strong>BLE (GATT)</strong> pada
              konteks HTTPS/localhost.
            </p>
            <p>
              • <strong>Printer Bluetooth Classic SPP (RFCOMM):</strong> Banyak printer thermal
              58mm murah (mis. Eppos/VSC/ZJiang lawas) hanya memakai Bluetooth Classic SPP. Untuk
              printer jenis ini, aplikasi perlu dibungkus menjadi <strong>APK Android</strong>{' '}
              memakai file native Capacitor + plugin Kotlin di folder{' '}
              <span className="font-mono text-[11px] bg-slate-100 px-1 rounded">
                android-native/
              </span>
              .
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
