import React, { useMemo, useState } from 'react';
import { Banknote, CheckCircle2, CreditCard, ArrowLeftRight } from 'lucide-react';
import type { PaymentMethod, StoreSettings } from '../../types/pos';
import { formatRupiah } from '../../utils/format';
import { Button, Modal } from '../../components/ui';

interface PaymentModalProps {
  open: boolean;
  grandTotal: number;
  itemCount: number;
  settings: StoreSettings;
  onConfirm: (payment: {
    paymentMethod: PaymentMethod;
    paymentMethodLabel: string;
    amountPaid: number;
    transferRef: string;
    paymentStatus: 'received' | 'pending';
  }) => Promise<void>;
  onClose: () => void;
}

export const PaymentModal: React.FC<PaymentModalProps> = ({
  open,
  grandTotal,
  itemCount,
  settings,
  onConfirm,
  onClose,
}) => {
  const [tab, setTab] = useState<'cash' | 'transfer' | 'other'>('cash');
  const [cashInput, setCashInput] = useState<string>(String(grandTotal));
  const [transferRef, setTransferRef] = useState('');
  const [paymentStatus, setPaymentStatus] = useState<'received' | 'pending'>('received');
  const [otherMethod, setOtherMethod] = useState<string>(
    settings.customPaymentMethods[0] || 'QRIS Manual'
  );
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (open) {
      setCashInput(String(grandTotal));
      setTransferRef('');
      setPaymentStatus('received');
      setOtherMethod(settings.customPaymentMethods[0] || 'QRIS Manual');
      setConfirmStep(false);
      setError('');
      setSubmitting(false);
      setTab('cash');
    }
  }, [open, grandTotal, settings.customPaymentMethods]);

  const parsedCash = Number(cashInput.replace(/[^0-9]/g, '')) || 0;
  const change = Math.max(0, parsedCash - grandTotal);

  const quickDenominations = useMemo(() => {
    const base = [10000, 20000, 50000, 100000];
    const nextRound = Math.ceil(grandTotal / 50000) * 50000;
    const set = new Set<number>([grandTotal, ...base.filter((v) => v >= grandTotal)]);
    if (nextRound > grandTotal) set.add(nextRound);
    return Array.from(set).sort((a, b) => a - b).slice(0, 5);
  }, [grandTotal]);

  const currentPaymentMethod = (): {
    paymentMethod: PaymentMethod;
    paymentMethodLabel: string;
    amountPaid: number;
    transferRef: string;
    paymentStatus: 'received' | 'pending';
  } => {
    if (tab === 'cash') {
      return {
        paymentMethod: 'cash',
        paymentMethodLabel: 'Tunai',
        amountPaid: parsedCash,
        transferRef: '',
        paymentStatus: 'received',
      };
    }
    if (tab === 'transfer') {
      return {
        paymentMethod: 'transfer',
        paymentMethodLabel: 'Transfer Bank',
        amountPaid: grandTotal,
        transferRef,
        paymentStatus,
      };
    }
    return {
      paymentMethod: otherMethod.toLowerCase().includes('qris') ? 'qris' : 'debit',
      paymentMethodLabel: otherMethod,
      amountPaid: grandTotal,
      transferRef,
      paymentStatus,
    };
  };

  const handleValidateAndAskConfirm = () => {
    setError('');
    if (tab === 'cash' && parsedCash < grandTotal) {
      setError(`Uang diterima kurang ${formatRupiah(grandTotal - parsedCash)} dari total belanja.`);
      return;
    }
    setConfirmStep(true);
  };

  const handleFinalize = async () => {
    setError('');
    setSubmitting(true);
    try {
      await onConfirm(currentPaymentMethod());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transaksi gagal disimpan.');
      setConfirmStep(false);
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pembayaran Kasir"
      subtitle={`${itemCount} barang · Pencatatan offline lokal`}
      headerDark={true}
      maxWidthClass="sm:max-w-lg"
      footer={
        <div className="flex items-center gap-3">
          {!confirmStep ? (
            <>
              <Button variant="secondary" size="lg" onClick={onClose}>
                Batal
              </Button>
              <Button
                variant="success"
                size="lg"
                className="flex-1"
                onClick={handleValidateAndAskConfirm}
              >
                Proses Pembayaran
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => setConfirmStep(false)}
                disabled={submitting}
              >
                Kembali
              </Button>
              <Button
                variant="success"
                size="lg"
                className="flex-1"
                onClick={handleFinalize}
                disabled={submitting}
              >
                {submitting ? 'Menyimpan Transaksi...' : 'Selesaikan & Simpan Transaksi'}
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="p-5 space-y-5">
        {/* Total Banner */}
        <div className="rounded-2xl bg-[#F5F7FB] border border-slate-200 p-4 flex items-center justify-between">
          <span className="text-sm font-medium text-[#64748B]">Total Tagihan</span>
          <span className="text-2xl font-bold text-[#14243A] font-mono tabular-nums">
            {formatRupiah(grandTotal)}
          </span>
        </div>

        {!confirmStep ? (
          <>
            {/* Payment Method Tabs */}
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F5F7FB] border border-slate-200 rounded-xl">
              <button
                type="button"
                onClick={() => setTab('cash')}
                className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  tab === 'cash'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-[#64748B] hover:text-slate-900'
                }`}
              >
                <Banknote className="w-4 h-4" />
                <span>Tunai</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('transfer')}
                className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  tab === 'transfer'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-[#64748B] hover:text-slate-900'
                }`}
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>Transfer</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('other')}
                className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  tab === 'other'
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-[#64748B] hover:text-slate-900'
                }`}
              >
                <CreditCard className="w-4 h-4" />
                <span>Lainnya</span>
              </button>
            </div>

            {tab === 'cash' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Uang Tunai Diterima (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={cashInput}
                    onChange={(e) => setCashInput(e.target.value)}
                    className="w-full min-h-[50px] px-4 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-lg font-bold font-mono text-[#14243A] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none tabular-nums"
                    autoFocus
                  />
                </div>

                <div>
                  <div className="text-xs font-medium text-[#64748B] mb-2">Nominal Cepat</div>
                  <div className="flex flex-wrap gap-2">
                    {quickDenominations.map((val) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setCashInput(String(val))}
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-semibold font-mono tabular-nums transition-colors cursor-pointer ${
                          parsedCash === val
                            ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB]'
                            : 'border-slate-200 bg-white text-slate-700 hover:bg-[#F5F7FB]'
                        }`}
                      >
                        {val === grandTotal ? 'Uang Pas' : formatRupiah(val)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-[#F5F7FB] p-3.5 flex items-center justify-between">
                  <span className="text-sm font-medium text-[#64748B]">Kembalian</span>
                  <span
                    className={`text-xl font-bold font-mono tabular-nums ${
                      parsedCash >= grandTotal ? 'text-[#16A34A]' : 'text-[#DC2626]'
                    }`}
                  >
                    {parsedCash >= grandTotal
                      ? formatRupiah(change)
                      : `Kurang ${formatRupiah(grandTotal - parsedCash)}`}
                  </span>
                </div>
              </div>
            )}

            {tab === 'transfer' && (
              <div className="space-y-4">
                <div className="rounded-xl bg-[#2563EB]/8 border border-[#2563EB]/20 p-3 text-xs text-[#14243A]">
                  Pembayaran transfer dicatat secara manual oleh kasir tanpa koneksi gateway online.
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nomor Referensi / Catatan Transfer (Opsional)
                  </label>
                  <input
                    type="text"
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="Contoh: BCA 8812 / Nama Pengirim"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Status Penerimaan Dana
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPaymentStatus('received')}
                      className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        paymentStatus === 'received'
                          ? 'border-[#16A34A] bg-[#16A34A]/10 text-[#15803D]'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      Sudah Diterima
                    </button>
                    <button
                      type="button"
                      onClick={() => setPaymentStatus('pending')}
                      className={`min-h-[44px] rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        paymentStatus === 'pending'
                          ? 'border-amber-500 bg-amber-50 text-amber-800'
                          : 'border-slate-200 bg-white text-slate-700'
                      }`}
                    >
                      Menunggu Konfirmasi
                    </button>
                  </div>
                </div>
              </div>
            )}

            {tab === 'other' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Pilih Metode Pembayaran Non-Tunai
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(settings.customPaymentMethods.length > 0
                      ? settings.customPaymentMethods
                      : ['QRIS Manual', 'Kartu Debit/Kredit']
                    ).map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => setOtherMethod(method)}
                        className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold text-left transition-colors cursor-pointer ${
                          otherMethod === method
                            ? 'border-[#2563EB] bg-[#2563EB]/10 text-[#2563EB]'
                            : 'border-slate-200 bg-white text-slate-700'
                        }`}
                      >
                        {method}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nomor Referensi / Approval Code (Opsional)
                  </label>
                  <input
                    type="text"
                    value={transferRef}
                    onChange={(e) => setTransferRef(e.target.value)}
                    placeholder="Contoh: Trace No / QRIS Ref"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-2xl border border-[#16A34A]/25 bg-[#16A34A]/8 p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-[#15803D] font-bold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              <span>Konfirmasi Penyelesaian Transaksi</span>
            </div>
            <div className="text-xs text-slate-800 space-y-1.5 tabular-nums">
              <div className="flex justify-between">
                <span>Metode Pembayaran:</span>
                <strong>{currentPaymentMethod().paymentMethodLabel}</strong>
              </div>
              <div className="flex justify-between">
                <span>Total Tagihan:</span>
                <strong>{formatRupiah(grandTotal)}</strong>
              </div>
              <div className="flex justify-between">
                <span>Dibayar:</span>
                <strong>{formatRupiah(currentPaymentMethod().amountPaid)}</strong>
              </div>
              {tab === 'cash' && (
                <div className="flex justify-between">
                  <span>Kembalian:</span>
                  <strong className="text-[#16A34A]">{formatRupiah(change)}</strong>
                </div>
              )}
            </div>
            <p className="text-xs text-[#15803D] pt-1">
              Stok produk akan otomatis berkurang dan transaksi tersimpan permanen di database perangkat.
            </p>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/20 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
            {error}
          </div>
        )}
      </div>
    </Modal>
  );
};
