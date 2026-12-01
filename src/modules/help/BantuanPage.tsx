import React from 'react';
import {
  Bluetooth,
  Boxes,
  Contact,
  DatabaseBackup,
  HelpCircle,
  Layers,
  ShoppingCart,
} from 'lucide-react';
import type { AppView } from '../../types/pos';
import { SipChanMascot, type MascotExpression } from '../../components/SipChanMascot';
import { Button } from '../../components/ui';

interface BantuanPageProps {
  onNavigate: (view: AppView) => void;
}

interface GuideCard {
  title: string;
  expression: MascotExpression;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  steps: string[];
  actionLabel: string;
  targetView: AppView;
}

const GUIDES: GuideCard[] = [
  {
    title: 'Transaksi Kasir & Pelanggan',
    expression: 'welcome',
    badge: 'Kasir Harian',
    icon: ShoppingCart,
    steps: [
      'Cari produk berdasarkan nama, kode, atau scan barcode produk/satuan via kamera maupun scanner USB.',
      'Pilih pelanggan terdaftar atau tambah pelanggan baru langsung dari panel Keranjang, atau biarkan "Pelanggan Umum".',
      'Klik Bayar Sekarang, pilih metode Tunai / Transfer / QRIS / Kartu, lalu cetak struk.',
    ],
    actionLabel: 'Buka Kasir',
    targetView: 'kasir',
  },
  {
    title: 'Multi-Satuan & Harga Bertingkat',
    expression: 'happy',
    badge: 'Grosir Otomatis',
    icon: Layers,
    steps: [
      'Atur satuan tambahan (mis. 1 Dus = 12 Pcs, 1 Karton = 24 Pcs) di menu Produk.',
      'Tambahkan Harga Bertingkat (mis. 1–11 Pcs eceran, 12+ Pcs grosir) per satuan.',
      'Saat kasir mengubah jumlah atau satuan di keranjang, harga dan pengurangan stok dasar terhitung otomatis.',
    ],
    actionLabel: 'Kelola Produk',
    targetView: 'produk',
  },
  {
    title: 'Peringatan Stok & Pembelian',
    expression: 'low_stock',
    badge: 'Pantau Stok',
    icon: Boxes,
    steps: [
      'Produk dengan stok di bawah batas minimum akan muncul di Dashboard dan halaman Stok.',
      'Catat kulakan dari supplier pada menu Pembelian agar stok bertambah otomatis sesuai konversi satuan beli.',
      'Semua perubahan stok (penjualan, pembatalan, pembelian, stok opname) terekam di riwayat stok lokal.',
    ],
    actionLabel: 'Cek Stok Barang',
    targetView: 'stok',
  },
  {
    title: 'Printer Thermal Bluetooth & Kendala Koneksi',
    expression: 'confused',
    badge: 'ESC/POS Thermal',
    icon: Bluetooth,
    steps: [
      'Pastikan Bluetooth perangkat aktif, printer menyala, dan izin Bluetooth browser/Android sudah diberikan.',
      'Di Browser Chrome PWA, pilih mode Bluetooth BLE (GATT). Jika printer hanya mendukung Classic SPP, gunakan versi APK Android (Capacitor).',
      'Gunakan tombol Cetak Struk Percobaan di Pengaturan Printer sebelum melayani transaksi ramai.',
    ],
    actionLabel: 'Pengaturan Printer',
    targetView: 'printer',
  },
  {
    title: 'Daftar Pelanggan & Riwayat Belanja',
    expression: 'happy',
    badge: 'Pelanggan Tetap',
    icon: Contact,
    steps: [
      'Catat pelanggan tetap lengkap dengan ID Pelanggan (PLG-xxxx), nomor telepon, dan alamat.',
      'Buka detail pelanggan untuk melihat akumulasi total belanja dan klik transaksi mana pun untuk cetak ulang struk.',
      'Export daftar pelanggan ke CSV atau Excel kapan saja secara offline.',
    ],
    actionLabel: 'Buka Pelanggan',
    targetView: 'pelanggan',
  },
  {
    title: 'Database Offline, Backup & Sinkronisasi',
    expression: 'welcome',
    badge: '100% Lokal',
    icon: DatabaseBackup,
    steps: [
      'Seluruh data tersimpan di IndexedDB perangkat Anda dan dapat berjalan tanpa koneksi internet setelah instalasi PWA.',
      'Lakukan Export Backup JSON secara berkala dan simpan file cadangan di folder aman atau flashdisk.',
      'Untuk menggabungkan transaksi antara HP Android dan PC Windows, gunakan Paket Sinkronisasi di menu Backup.',
    ],
    actionLabel: 'Buka Backup',
    targetView: 'backup',
  },
];

export const BantuanPage: React.FC<BantuanPageProps> = ({ onNavigate }) => {
  return (
    <div className="space-y-5 max-w-6xl">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <SipChanMascot expression="welcome" size="lg" />
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#2563EB] uppercase tracking-wider">
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Pusat Bantuan Offline · SIP-chan</span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold text-[#14243A] mt-0.5">
              Panduan Penggunaan SIP MART POS OFFLINE
            </h2>
            <p className="text-xs text-[#64748B] mt-1 max-w-2xl leading-relaxed">
              Semua panduan di halaman ini tersimpan lokal di aplikasi sehingga tetap bisa dibuka
              kapan saja meskipun toko tidak memiliki akses internet.
            </p>
          </div>
        </div>
      </div>

      {/* Guide Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
        {GUIDES.map((g) => {
          const Icon = g.icon;
          return (
            <div
              key={g.title}
              className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <SipChanMascot expression={g.expression} size="sm" />
                    <div>
                      <span className="text-[11px] font-semibold text-[#2563EB]">{g.badge}</span>
                      <h3 className="text-sm font-bold text-[#14243A] leading-snug">{g.title}</h3>
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-xl bg-[#F5F7FB] border border-slate-200 flex items-center justify-center text-[#64748B] shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                </div>

                <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed pl-1">
                  {g.steps.map((step, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="font-mono font-bold text-[#2563EB] shrink-0">
                        {i + 1}.
                      </span>
                      <span>{step}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-slate-100 flex justify-end">
                <Button variant="secondary" size="sm" onClick={() => onNavigate(g.targetView)}>
                  {g.actionLabel} →
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
