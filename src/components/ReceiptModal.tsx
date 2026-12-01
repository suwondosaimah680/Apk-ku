import React, { useEffect, useState } from 'react';
import { Bluetooth, CheckCircle2, FileDown, Printer, Settings2, X } from 'lucide-react';
import type { ReceiptSize, StoreSettings, Transaction } from '../types/pos';
import { formatDateTime, formatRupiah } from '../utils/format';
import { useMediaBlobUrl } from '../hooks/useMediaBlobUrl';
import {
  bluetoothPrinter,
  type PrinterRuntimeSnapshot,
} from '../services/bluetoothPrinter';
import { buildReceiptEscPos, repeatEscPosBuffer } from '../utils/escpos';
import { SipChanCallout } from './SipChanMascot';
import { Button, StatusBadge } from './ui';

interface ReceiptModalProps {
  transaction: Transaction | null;
  settings: StoreSettings;
  onClose: () => void;
  onNewTransaction?: () => void;
  onOpenPrinterSettings?: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  transaction,
  settings,
  onClose,
  onNewTransaction,
  onOpenPrinterSettings,
}) => {
  const [size, setSize] = useState<ReceiptSize>(settings.receiptSize || '80mm');
  const [btSnapshot, setBtSnapshot] = useState<PrinterRuntimeSnapshot>(() =>
    bluetoothPrinter.getSnapshot()
  );
  const [btBusy, setBtBusy] = useState(false);
  const [btFeedback, setBtFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const logoUrl = useMediaBlobUrl(settings.logoBlobId);

  useEffect(() => {
    const unsub = bluetoothPrinter.subscribe(setBtSnapshot);
    return unsub;
  }, []);

  useEffect(() => {
    setBtFeedback(null);
  }, [transaction?.id]);

  if (!transaction) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleBluetoothPrint = async () => {
    if (settings.printerType === 'system_print') {
      window.print();
      return;
    }

    setBtBusy(true);
    setBtFeedback(null);
    try {
      const thermalWidth =
        size === '58mm' || size === '80mm' ? size : settings.thermalPaperWidth || '58mm';
      const rawBytes = await buildReceiptEscPos({
        transaction,
        settings,
        logoUrl,
        paperWidth: thermalWidth,
        printLogo: settings.printerPrintLogo ?? true,
        autoCut: settings.printerAutoCut ?? true,
      });
      const finalBytes = repeatEscPosBuffer(rawBytes, settings.printerCopies || 1);
      const ok = await bluetoothPrinter.sendEscPosBytes(finalBytes);
      const latest = bluetoothPrinter.getSnapshot();
      setBtFeedback({
        ok,
        message: ok
          ? `Struk berhasil dikirim ke printer (${
              latest.connectedPrinter?.name || 'Bluetooth Thermal'
            }).`
          : latest.lastError || latest.statusMessage,
      });
    } catch (err) {
      setBtFeedback({
        ok: false,
        message: err instanceof Error ? err.message : 'Gagal mencetak ke printer Bluetooth.',
      });
    } finally {
      setBtBusy(false);
    }
  };

  const sizeClass =
    size === '58mm'
      ? 'receipt-58mm max-w-[240px] text-[11px]'
      : size === '80mm'
      ? 'receipt-80mm max-w-[320px] text-xs'
      : 'receipt-A4 max-w-[680px] text-sm';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#14243A]/65 backdrop-blur-[1px] p-3 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] animate-modal-in">
        {/* Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-[#F5F7FB] border-b border-slate-200">
          <div className="flex items-center gap-3">
            <span className="text-sm font-bold text-[#14243A]">Struk Transaksi</span>
            <div className="flex items-center gap-1 p-1 bg-slate-200/75 rounded-xl">
              {(['58mm', '80mm', 'A4'] as ReceiptSize[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setSize(opt)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    size === opt
                      ? 'bg-white text-[#2563EB] shadow-2xs'
                      : 'text-[#64748B] hover:text-slate-900'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <StatusBadge
              tone={btSnapshot.connectedPrinter ? 'success' : 'neutral'}
              label={
                btSnapshot.connectedPrinter
                  ? `BT: ${btSnapshot.connectedPrinter.name}`
                  : 'BT Tidak Terhubung'
              }
            />
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-[#64748B] hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
            aria-label="Tutup Struk"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Preview Area */}
        <div className="flex-1 overflow-y-auto bg-[#F5F7FB] p-4 sm:p-5 space-y-4 thin-scrollbar">
          {/* SIP-chan Transaksi Sukses Banner (non-print) */}
          {transaction.status === 'completed' && !btFeedback && (
            <div className="no-print">
              <SipChanCallout
                expression="happy"
                tone="success"
                title={`Transaksi ${transaction.txNumber} Berhasil!`}
                message={`Total ${formatRupiah(transaction.total)} · ${
                  transaction.paymentMethodLabel
                }${
                  transaction.customerName && transaction.customerName !== 'Pelanggan Umum'
                    ? ` · Pelanggan: ${transaction.customerName}`
                    : ''
                }`}
              />
            </div>
          )}

          {/* Bluetooth Print Feedback Banner (non-print) */}
          {btFeedback && (
            <div className="no-print">
              <SipChanCallout
                expression={btFeedback.ok ? 'happy' : 'confused'}
                tone={btFeedback.ok ? 'success' : 'danger'}
                title={
                  btFeedback.ok
                    ? 'Struk Berhasil Dikirim ke Printer!'
                    : 'Gagal Mencetak via Bluetooth'
                }
                message={btFeedback.message}
                action={
                  !btFeedback.ok && onOpenPrinterSettings ? (
                    <Button variant="secondary" size="sm" onClick={onOpenPrinterSettings}>
                      <Settings2 className="w-3.5 h-3.5" />
                      <span>Pengaturan Printer</span>
                    </Button>
                  ) : undefined
                }
              />
            </div>
          )}

          <div className="flex justify-center">
            <div
              id="print-area"
              className={`${sizeClass} w-full bg-white text-slate-900 p-4 sm:p-5 border border-slate-200 rounded-xl shadow-xs font-mono`}
            >
              {/* Header Toko */}
              <div className="text-center border-b border-dashed border-slate-400 pb-3 mb-3">
                {logoUrl && (
                  <img
                    src={logoUrl}
                    alt={settings.storeName}
                    className="mx-auto mb-2 max-h-12 w-auto object-contain"
                  />
                )}
                <div className="font-bold text-sm uppercase tracking-wide">
                  {settings.storeName || 'SIP MART'}
                </div>
                {settings.storeAddress && (
                  <div className="text-[11px] text-slate-700 mt-0.5">{settings.storeAddress}</div>
                )}
                {settings.storePhone && (
                  <div className="text-[11px] text-slate-700">Telp: {settings.storePhone}</div>
                )}
              </div>

              {/* Meta Transaksi */}
              <div className="space-y-1 border-b border-dashed border-slate-400 pb-2.5 mb-2.5">
                <div className="flex justify-between gap-2">
                  <span>No. Struk</span>
                  <span className="font-semibold">{transaction.txNumber}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Tanggal</span>
                  <span>{formatDateTime(transaction.createdAt, settings.dateFormat)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Kasir</span>
                  <span>{transaction.cashierName}</span>
                </div>
                {transaction.customerName && (
                  <div className="flex justify-between gap-2">
                    <span>Pelanggan</span>
                    <span className="font-semibold text-right">
                      {transaction.customerName}
                    </span>
                  </div>
                )}
                {transaction.status === 'cancelled' && (
                  <div className="mt-1 py-1 text-center font-bold border border-[#DC2626] text-[#DC2626]">
                    TRANSAKSI DIBATALKAN
                  </div>
                )}
              </div>

              {/* Items */}
              <div className="border-b border-dashed border-slate-400 pb-2.5 mb-2.5 space-y-2">
                {transaction.items.map((item, idx) => {
                  const conversion = item.conversion ?? 1;
                  const baseQty = item.baseQty ?? item.qty * conversion;
                  const showTier =
                    item.tierName &&
                    item.tierName !== 'Harga Normal' &&
                    item.tierName !== `Harga ${item.unit}`;
                  return (
                    <div key={`${item.productId}_${idx}`}>
                      <div className="font-semibold">{item.name}</div>
                      <div className="flex justify-between gap-2 tabular-nums">
                        <span>
                          {item.qty} {item.unit} x {formatRupiah(item.sellPrice)}
                        </span>
                        <span className="font-semibold">
                          {formatRupiah(item.sellPrice * item.qty)}
                        </span>
                      </div>
                      {(conversion > 1 || showTier) && (
                        <div className="text-[10px] text-slate-600 tabular-nums">
                          {conversion > 1 && (
                            <span>
                              Isi: {baseQty} {item.baseUnit || ''} (1 {item.unit} = {conversion}{' '}
                              {item.baseUnit || ''})
                            </span>
                          )}
                          {conversion > 1 && showTier && ' · '}
                          {showTier && <span>{item.tierName}</span>}
                        </div>
                      )}
                      {item.discountAmount > 0 && (
                        <div className="flex justify-between text-slate-600 tabular-nums">
                          <span>  Diskon item</span>
                          <span>-{formatRupiah(item.discountAmount)}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Totals */}
              <div className="space-y-1 border-b border-dashed border-slate-400 pb-2.5 mb-2.5 tabular-nums">
                <div className="flex justify-between">
                  <span>Subtotal ({transaction.itemCount} item)</span>
                  <span>{formatRupiah(transaction.subtotal)}</span>
                </div>
                {transaction.txDiscountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Diskon Transaksi</span>
                    <span>-{formatRupiah(transaction.txDiscountAmount)}</span>
                  </div>
                )}
                {transaction.taxEnabled && transaction.taxAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Pajak ({transaction.taxRate}%)</span>
                    <span>{formatRupiah(transaction.taxAmount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm pt-1 border-t border-slate-300">
                  <span>TOTAL</span>
                  <span>{formatRupiah(transaction.total)}</span>
                </div>
              </div>

              {/* Payment */}
              <div className="space-y-1 border-b border-dashed border-slate-400 pb-2.5 mb-3 tabular-nums">
                <div className="flex justify-between">
                  <span>Metode</span>
                  <span className="font-semibold">{transaction.paymentMethodLabel}</span>
                </div>
                <div className="flex justify-between">
                  <span>Bayar</span>
                  <span>{formatRupiah(transaction.amountPaid)}</span>
                </div>
                <div className="flex justify-between font-semibold">
                  <span>Kembali</span>
                  <span>{formatRupiah(transaction.changeAmount)}</span>
                </div>
                {transaction.transferRef && (
                  <div className="flex justify-between">
                    <span>Ref</span>
                    <span>{transaction.transferRef}</span>
                  </div>
                )}
                {transaction.paymentMethod !== 'cash' && (
                  <div className="flex justify-between">
                    <span>Status Bayar</span>
                    <span>
                      {transaction.paymentStatus === 'received'
                        ? 'Sudah Diterima'
                        : 'Belum Dikonfirmasi'}
                    </span>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="text-center text-[11px] text-slate-700 whitespace-pre-line">
                {settings.receiptFooter || 'Terima kasih atas kunjungan Anda!'}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2.5 px-5 py-4 bg-white border-t border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              disabled={btBusy}
              onClick={() => void handleBluetoothPrint()}
            >
              <Bluetooth className="w-4 h-4" />
              <span>{btBusy ? 'Mengirim...' : 'Cetak Bluetooth'}</span>
            </Button>
            <Button variant="secondary" onClick={handlePrint}>
              <Printer className="w-4 h-4" />
              <span>Cetak Sistem</span>
            </Button>
            <Button variant="secondary" onClick={handlePrint}>
              <FileDown className="w-4 h-4" />
              <span>PDF</span>
            </Button>
          </div>

          {onNewTransaction ? (
            <Button variant="success" onClick={onNewTransaction}>
              <CheckCircle2 className="w-4 h-4" />
              <span>Transaksi Baru</span>
            </Button>
          ) : (
            <Button variant="secondary" onClick={onClose}>
              Tutup
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
