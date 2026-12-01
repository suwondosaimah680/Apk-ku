import React, { useState } from 'react';
import sipWelcomeImg from '../assets/images/sip_chan_welcome_1795957521739.jpg';
import sipHappyImg from '../assets/images/sip_chan_happy_1795957522455.jpg';
import sipConfusedImg from '../assets/images/sip_chan_confused_1795957523194.jpg';
import sipLowStockImg from '../assets/images/sip_chan_low_stock_1795957524979.jpg';

export type MascotExpression = 'welcome' | 'happy' | 'confused' | 'low_stock';

const EXPRESSION_META: Record<
  MascotExpression,
  { src: string; label: string; ringClass: string }
> = {
  welcome: {
    src: sipWelcomeImg,
    label: 'SIP-chan menyambut Anda',
    ringClass: 'border-[#2563EB]/25 bg-white',
  },
  happy: {
    src: sipHappyImg,
    label: 'SIP-chan senang transaksi berhasil',
    ringClass: 'border-[#16A34A]/30 bg-white',
  },
  confused: {
    src: sipConfusedImg,
    label: 'SIP-chan bingung ada kendala',
    ringClass: 'border-[#DC2626]/25 bg-white',
  },
  low_stock: {
    src: sipLowStockImg,
    label: 'SIP-chan mengingatkan stok menipis',
    ringClass: 'border-amber-500/30 bg-white',
  },
};

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'w-10 h-10 rounded-xl',
  sm: 'w-14 h-14 rounded-2xl',
  md: 'w-20 h-20 rounded-2xl',
  lg: 'w-28 h-28 rounded-2xl',
};

interface SipChanMascotProps {
  expression?: MascotExpression;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  alt?: string;
}

export const SipChanMascot: React.FC<SipChanMascotProps> = ({
  expression = 'welcome',
  size = 'md',
  className = '',
  alt,
}) => {
  const [failed, setFailed] = useState(false);
  const meta = EXPRESSION_META[expression];

  return (
    <div
      className={`relative overflow-hidden border shrink-0 flex items-center justify-center shadow-2xs ${meta.ringClass} ${SIZE_CLASSES[size]} ${className}`}
    >
      {failed ? (
        <div className="w-full h-full bg-[#14243A] text-white flex flex-col items-center justify-center p-1 text-center">
          <span className="text-[10px] font-bold tracking-tight">SIP</span>
          <span className="text-[8px] text-blue-300">chan</span>
        </div>
      ) : (
        <img
          src={meta.src}
          alt={alt || meta.label}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-top select-none"
          loading="lazy"
        />
      )}
    </div>
  );
};

interface SipChanCalloutProps {
  expression?: MascotExpression;
  title: string;
  message: string;
  tone?: 'info' | 'success' | 'warning' | 'danger';
  action?: React.ReactNode;
  className?: string;
}

const CALLOUT_TONES: Record<'info' | 'success' | 'warning' | 'danger', string> = {
  info: 'bg-white border-slate-200',
  success: 'bg-[#16A34A]/6 border-[#16A34A]/25',
  warning: 'bg-amber-50/70 border-amber-200',
  danger: 'bg-[#DC2626]/6 border-[#DC2626]/25',
};

export const SipChanCallout: React.FC<SipChanCalloutProps> = ({
  expression = 'welcome',
  title,
  message,
  tone = 'info',
  action,
  className = '',
}) => (
  <div
    className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${CALLOUT_TONES[tone]} ${className}`}
  >
    <div className="flex items-center gap-3 min-w-0">
      <SipChanMascot expression={expression} size="sm" />
      <div className="min-w-0">
        <div className="text-xs sm:text-sm font-bold text-[#14243A]">{title}</div>
        <p className="text-xs text-[#64748B] mt-0.5 leading-relaxed">{message}</p>
      </div>
    </div>
    {action && <div className="shrink-0">{action}</div>}
  </div>
);
