import React, { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { Button, Modal } from './ui';

interface PWAInstallButtonProps {
  compact?: boolean;
  iconOnly?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  iconOnly = false,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="Install Aplikasi Offline"
        className={`flex items-center justify-center gap-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          iconOnly
            ? 'w-11 h-11 mx-auto'
            : compact
            ? 'px-3 py-1.5 text-xs min-h-[36px]'
            : 'w-full px-4 py-2.5 text-xs min-h-[42px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        {!iconOnly && <span>Install Aplikasi</span>}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          title="Install di iOS"
          className={`flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 hover:bg-white/15 text-white font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            iconOnly
              ? 'w-11 h-11 mx-auto'
              : compact
              ? 'px-3 py-1.5 text-xs min-h-[36px]'
              : 'w-full px-4 py-2.5 text-xs min-h-[42px]'
          }`}
        >
          <Smartphone className="w-4 h-4 shrink-0" />
          {!iconOnly && <span>Install iOS</span>}
        </button>

        <Modal
          open={showGuide}
          onClose={() => setShowGuide(false)}
          title="Install SIP MART di iPhone / iPad"
          maxWidthClass="sm:max-w-sm"
          mobileSheet={false}
          footer={
            <Button variant="primary" fullWidth onClick={() => setShowGuide(false)}>
              Mengerti
            </Button>
          }
        >
          <div className="p-5">
            <ol className="text-sm text-slate-600 space-y-2.5 list-decimal pl-4">
              <li>
                Ketuk tombol <strong>Bagikan (Share)</strong> di bilah Safari.
              </li>
              <li>
                Gulir ke bawah lalu pilih <strong>Tambahkan ke Layar Utama</strong>.
              </li>
              <li>
                Ketuk <strong>Tambah</strong> agar aplikasi berjalan offline.
              </li>
            </ol>
          </div>
        </Modal>
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        title="Cara Install Aplikasi Offline"
        className={`flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 hover:bg-white/15 text-slate-100 font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          iconOnly
            ? 'w-11 h-11 mx-auto'
            : compact
            ? 'px-3 py-1.5 text-xs min-h-[36px]'
            : 'w-full px-4 py-2.5 text-xs min-h-[42px]'
        }`}
      >
        <Download className="w-4 h-4 shrink-0" />
        {!iconOnly && <span>Install PWA</span>}
      </button>

      <Modal
        open={showGuide}
        onClose={() => setShowGuide(false)}
        title="Install SIP MART POS OFFLINE"
        maxWidthClass="sm:max-w-md"
        mobileSheet={false}
        footer={
          <Button variant="primary" fullWidth onClick={() => setShowGuide(false)}>
            Tutup
          </Button>
        }
      >
        <div className="p-5 space-y-3 text-sm text-slate-600">
          <p>
            Pasang aplikasi ke perangkat agar berjalan layaknya aplikasi kasir native tanpa internet:
          </p>
          <ul className="space-y-2 list-disc pl-4">
            <li>
              <strong>Chrome / Edge PC Windows:</strong> Klik ikon <em>Install</em> di sebelah kanan bilah alamat browser, atau buka menu titik tiga lalu pilih <strong>Install SIP MART POS OFFLINE</strong>.
            </li>
            <li>
              <strong>Chrome HP Android:</strong> Buka menu titik tiga di pojok kanan atas lalu pilih <strong>Tambahkan ke layar utama / Install aplikasi</strong>.
            </li>
          </ul>
        </div>
      </Modal>
    </>
  );
};
