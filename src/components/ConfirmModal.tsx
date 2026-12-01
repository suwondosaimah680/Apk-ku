import React, { useState, useEffect } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button, Modal } from './ui';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  requireReason?: boolean;
  reasonPlaceholder?: string;
  onConfirm: (reason?: string) => void | Promise<void>;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  message,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  variant = 'primary',
  requireReason = false,
  reasonPlaceholder = 'Masukkan alasan...',
  onConfirm,
  onCancel,
}) => {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setReason('');
      setError('');
      setSubmitting(false);
    }
  }, [open]);

  const handleConfirm = async () => {
    if (requireReason && !reason.trim()) {
      setError('Alasan wajib diisi sebelum melanjutkan.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onConfirm(requireReason ? reason.trim() : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan.');
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={title}
      maxWidthClass="sm:max-w-md"
      mobileSheet={false}
      footer={
        <div className="flex items-center justify-end gap-2.5">
          <Button variant="secondary" onClick={onCancel} disabled={submitting}>
            {cancelLabel}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            onClick={handleConfirm}
            disabled={submitting}
          >
            {submitting ? 'Memproses...' : confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              variant === 'danger'
                ? 'bg-[#DC2626]/10 text-[#DC2626]'
                : 'bg-[#2563EB]/10 text-[#2563EB]'
            }`}
          >
            <AlertTriangle className="w-5 h-5" />
          </div>
          <p className="text-sm text-slate-600 leading-relaxed pt-0.5">{message}</p>
        </div>

        {requireReason && (
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Alasan / Catatan
            </label>
            <input
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
              autoFocus
            />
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
