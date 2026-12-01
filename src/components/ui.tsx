import React, { useEffect } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Search,
  X,
} from 'lucide-react';
import { SipChanMascot, type MascotExpression } from './SipChanMascot';

/* -------------------------------------------------------------------------- */
/*                                   BUTTON                                   */
/* -------------------------------------------------------------------------- */

export type ButtonVariant =
  | 'primary'
  | 'navy'
  | 'success'
  | 'danger'
  | 'secondary'
  | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#2563EB] hover:bg-[#1D4ED8] text-white border border-transparent shadow-xs disabled:bg-slate-300 disabled:text-slate-500',
  navy:
    'bg-[#14243A] hover:bg-[#0F1B2D] text-white border border-transparent shadow-xs disabled:bg-slate-300 disabled:text-slate-500',
  success:
    'bg-[#16A34A] hover:bg-[#15803D] text-white border border-transparent shadow-xs disabled:bg-slate-300 disabled:text-slate-500',
  danger:
    'bg-[#DC2626] hover:bg-[#B91C1C] text-white border border-transparent shadow-xs disabled:bg-slate-300 disabled:text-slate-500',
  secondary:
    'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300 shadow-2xs disabled:opacity-50',
  ghost:
    'bg-transparent hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-transparent disabled:opacity-50',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-3 py-1.5 text-xs rounded-xl',
  md: 'min-h-[42px] px-4 py-2 text-xs sm:text-sm rounded-xl',
  lg: 'min-h-[48px] px-5 py-2.5 text-sm rounded-xl',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className = '',
  type = 'button',
  children,
  ...props
}) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
      VARIANT_CLASSES[variant]
    } ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
    {...props}
  >
    {children}
  </button>
);

/* -------------------------------------------------------------------------- */
/*                                 SEARCH BAR                                 */
/* -------------------------------------------------------------------------- */

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
  autoFocus?: boolean;
}

export const SearchBar: React.FC<SearchBarProps> = ({
  value,
  onChange,
  onKeyDown,
  placeholder = 'Cari...',
  inputRef,
  className = '',
  autoFocus,
}) => (
  <div className={`relative ${className}`}>
    <Search className="w-4 h-4 text-[#64748B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
    <input
      ref={inputRef}
      type="text"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={onKeyDown}
      placeholder={placeholder}
      autoFocus={autoFocus}
      className="w-full min-h-[42px] pl-10 pr-9 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 placeholder:text-[#64748B] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none transition-colors"
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange('')}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-lg text-[#64748B] hover:text-slate-900 hover:bg-slate-200/70 transition-colors"
        aria-label="Hapus pencarian"
      >
        <X className="w-4 h-4" />
      </button>
    )}
  </div>
);

/* -------------------------------------------------------------------------- */
/*                                STATUS BADGE                                */
/* -------------------------------------------------------------------------- */

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

interface StatusBadgeProps {
  tone: StatusTone;
  label: string;
  withIcon?: boolean;
  className?: string;
}

const BADGE_STYLES: Record<StatusTone, string> = {
  success: 'bg-[#16A34A]/10 text-[#15803D] border-[#16A34A]/20',
  warning: 'bg-amber-500/10 text-amber-800 border-amber-500/25',
  danger: 'bg-[#DC2626]/10 text-[#DC2626] border-[#DC2626]/20',
  info: 'bg-[#2563EB]/10 text-[#2563EB] border-[#2563EB]/20',
  neutral: 'bg-slate-100 text-[#64748B] border-slate-200',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  tone,
  label,
  withIcon = true,
  className = '',
}) => {
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'warning'
      ? AlertTriangle
      : tone === 'danger'
      ? AlertCircle
      : Info;

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg border text-[11px] font-semibold whitespace-nowrap ${BADGE_STYLES[tone]} ${className}`}
    >
      {withIcon && <Icon className="w-3 h-3 shrink-0" />}
      <span>{label}</span>
    </span>
  );
};

/* -------------------------------------------------------------------------- */
/*                                   MODAL                                    */
/* -------------------------------------------------------------------------- */

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidthClass?: string;
  footer?: React.ReactNode;
  mobileSheet?: boolean;
  headerDark?: boolean;
  children: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  maxWidthClass = 'sm:max-w-lg',
  footer,
  mobileSheet = true,
  headerDark = false,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex ${
        mobileSheet ? 'items-end sm:items-center' : 'items-center p-4'
      } justify-center bg-[#14243A]/60 backdrop-blur-[1px] sm:p-4`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidthClass} ${
          mobileSheet ? 'rounded-t-2xl sm:rounded-2xl animate-sheet-in sm:animate-modal-in' : 'rounded-2xl animate-modal-in'
        } bg-white border border-slate-200 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col`}
      >
        <div
          className={`flex items-center justify-between px-5 py-4 border-b shrink-0 ${
            headerDark
              ? 'bg-[#14243A] text-white border-white/10'
              : 'bg-white text-slate-900 border-slate-200'
          }`}
        >
          <div className="min-w-0 pr-3">
            <h3 className="text-base font-bold truncate">{title}</h3>
            {subtitle && (
              <p
                className={`text-xs mt-0.5 truncate ${
                  headerDark ? 'text-slate-300' : 'text-[#64748B]'
                }`}
              >
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-2 rounded-xl transition-colors shrink-0 ${
              headerDark
                ? 'text-slate-300 hover:text-white hover:bg-white/10'
                : 'text-[#64748B] hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto thin-scrollbar">{children}</div>

        {footer && (
          <div className="px-5 py-3.5 bg-[#F5F7FB] border-t border-slate-200 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                                 PAGINATION                                 */
/* -------------------------------------------------------------------------- */

interface PaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}

export const Pagination: React.FC<PaginationProps> = ({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) return null;

  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  const pages: number[] = [];
  const half = 2;
  let from = Math.max(1, safePage - half);
  let to = Math.min(totalPages, safePage + half);
  if (safePage <= half) to = Math.min(totalPages, 5);
  if (safePage + half >= totalPages) from = Math.max(1, totalPages - 4);
  for (let i = from; i <= to; i++) pages.push(i);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 border-t border-slate-200 bg-white">
      <div className="text-xs text-[#64748B] tabular-nums">
        Menampilkan <span className="font-semibold text-slate-900">{start}–{end}</span> dari{' '}
        <span className="font-semibold text-slate-900">{totalItems}</span> data
      </div>

      <div className="flex items-center gap-1 self-end sm:self-auto">
        <button
          type="button"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          className="min-w-[34px] min-h-[34px] px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {pages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            className={`min-w-[34px] min-h-[34px] px-2.5 rounded-lg text-xs font-semibold tabular-nums transition-colors ${
              p === safePage
                ? 'bg-[#2563EB] text-white shadow-xs'
                : 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
            }`}
          >
            {p}
          </button>
        ))}

        <button
          type="button"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          className="min-w-[34px] min-h-[34px] px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-colors"
          aria-label="Halaman berikutnya"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*                            EMPTY & LOADING STATE                           */
/* -------------------------------------------------------------------------- */

interface EmptyStateProps {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  mascot?: MascotExpression;
  compact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  action,
  mascot,
  compact = false,
}) => (
  <div
    className={`${
      compact ? 'py-7 px-4' : 'py-12 px-6'
    } text-center flex flex-col items-center justify-center`}
  >
    {mascot ? (
      <SipChanMascot expression={mascot} size={compact ? 'sm' : 'md'} className="mb-3" />
    ) : (
      <div className="w-12 h-12 rounded-2xl bg-[#F5F7FB] border border-slate-200 flex items-center justify-center mb-3 text-[#64748B]">
        <Icon className="w-6 h-6" />
      </div>
    )}
    <p className="text-sm font-semibold text-slate-900">{title}</p>
    {description && (
      <p className="text-xs text-[#64748B] mt-1 max-w-sm leading-relaxed">{description}</p>
    )}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const LoadingState: React.FC<{ rows?: number; label?: string; withMascot?: boolean }> = ({
  rows = 5,
  label = 'Memuat data lokal...',
  withMascot = true,
}) => (
  <div className="p-5 space-y-3">
    {withMascot && (
      <div className="flex items-center gap-3 pb-1">
        <SipChanMascot expression="welcome" size="xs" />
        <div className="text-xs font-medium text-[#64748B]">{label}</div>
      </div>
    )}
    <div className="space-y-2.5 animate-pulse">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="h-11 rounded-xl bg-slate-100" />
      ))}
    </div>
  </div>
);
