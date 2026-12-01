import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Calendar,
  CreditCard,
  Package,
  Receipt,
  ShoppingBag,
  ShoppingCart,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { AppView, Product, Shift, StoreSettings, Transaction, User } from '../../types/pos';
import { formatDateTime, formatRupiah, getLocalDateKey } from '../../utils/format';
import { SipChanMascot } from '../../components/SipChanMascot';
import { Button, EmptyState, StatusBadge } from '../../components/ui';

interface DashboardPageProps {
  products: Product[];
  transactions: Transaction[];
  activeShift: Shift | null;
  user: User;
  settings: StoreSettings;
  isOnline: boolean;
  onNavigate: (view: AppView) => void;
  onViewReceipt: (tx: Transaction) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  products,
  transactions,
  activeShift,
  user,
  settings,
  isOnline,
  onNavigate,
  onViewReceipt,
}) => {
  const todayKey = getLocalDateKey(new Date());
  const todayLabel = useMemo(
    () =>
      new Date().toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    []
  );

  const stats = useMemo(() => {
    const todayCompleted = transactions.filter(
      (t) => t.status === 'completed' && getLocalDateKey(new Date(t.createdAt)) === todayKey
    );

    const salesToday = todayCompleted.reduce((sum, t) => sum + t.total, 0);
    const txCountToday = todayCompleted.length;
    const grossProfitToday = todayCompleted.reduce((sum, t) => sum + t.grossProfit, 0);

    // Payment method breakdown today
    const payMap = new Map<string, { label: string; count: number; total: number }>();
    for (const t of todayCompleted) {
      const label = t.paymentMethodLabel || t.paymentMethod || 'Lainnya';
      const cur = payMap.get(label) || { label, count: 0, total: 0 };
      cur.count += 1;
      cur.total += t.total;
      payMap.set(label, cur);
    }
    const paymentBreakdown = Array.from(payMap.values()).sort((a, b) => b.total - a.total);

    const activeProducts = products.filter((p) => p.isActive);
    const outOfStock = activeProducts.filter((p) => p.stock <= 0);
    const lowStock = activeProducts.filter((p) => p.stock > 0 && p.stock <= p.minStock);

    // 7-day sales chart data
    const chartDays: Array<{ key: string; label: string; total: number; count: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = getLocalDateKey(d);
      const dayLabel = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' });
      const dayTx = transactions.filter(
        (t) => t.status === 'completed' && getLocalDateKey(new Date(t.createdAt)) === key
      );
      chartDays.push({
        key,
        label: dayLabel,
        total: dayTx.reduce((s, t) => s + t.total, 0),
        count: dayTx.length,
      });
    }

    const chartWeekTotal = chartDays.reduce((s, d) => s + d.total, 0);
    const maxChartTotal = Math.max(1, ...chartDays.map((d) => d.total));
    const recentTx = [...transactions]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 7);

    return {
      salesToday,
      txCountToday,
      grossProfitToday,
      paymentBreakdown,
      productCount: products.length,
      activeProductCount: activeProducts.length,
      lowStockCount: lowStock.length,
      outOfStockCount: outOfStock.length,
      alertTotalCount: lowStock.length + outOfStock.length,
      lowStockList: [...outOfStock, ...lowStock].slice(0, 6),
      chartDays,
      chartWeekTotal,
      maxChartTotal,
      recentTx,
    };
  }, [products, transactions, todayKey]);

  return (
    <div className="space-y-5">
      {/* Top Greeting & Quick POS Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <SipChanMascot
            expression={stats.alertTotalCount > 0 ? 'low_stock' : 'welcome'}
            size="md"
          />
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg sm:text-xl font-bold text-[#14243A] tracking-tight">
                Halo, {user.fullName}
              </h2>
              <StatusBadge
                tone={isOnline ? 'success' : 'warning'}
                label={isOnline ? 'Online · Database Lokal Siap' : 'Mode Offline'}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#64748B]">
              <span className="inline-flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>{todayLabel}</span>
              </span>
              <span aria-hidden="true" className="text-slate-300">
                ·
              </span>
              <span>
                {activeShift
                  ? `Shift aktif: ${activeShift.cashierName} (Modal ${formatRupiah(
                      activeShift.openingCash
                    )})`
                  : 'Shift kasir belum dibuka'}
              </span>
            </div>
            {stats.alertTotalCount > 0 && (
              <div className="text-xs font-medium text-amber-700">
                SIP-chan mengingatkan: {stats.alertTotalCount} produk perlu cek stok.
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!activeShift && (
            <Button variant="secondary" onClick={() => onNavigate('shift')}>
              Buka Shift
            </Button>
          )}
          <Button variant="primary" size="lg" onClick={() => onNavigate('kasir')}>
            <ShoppingCart className="w-4 h-4" />
            <span>Buka Kasir</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#64748B]">Penjualan Hari Ini</div>
            <div className="text-xl sm:text-2xl font-bold text-[#14243A] mt-2 font-mono tabular-nums truncate">
              {formatRupiah(stats.salesToday)}
            </div>
            <div className="text-xs text-[#16A34A] font-medium mt-1.5 tabular-nums">
              Laba kotor: {formatRupiah(stats.grossProfitToday)}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">
            <Banknote className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#64748B]">Total Transaksi</div>
            <div className="text-2xl sm:text-3xl font-bold text-[#14243A] mt-1.5 font-mono tabular-nums">
              {stats.txCountToday}
            </div>
            <div className="text-xs text-[#64748B] mt-1.5">Selesai hari ini</div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-[#16A34A]/10 text-[#16A34A] flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#64748B]">Total Produk</div>
            <div className="text-2xl sm:text-3xl font-bold text-[#14243A] mt-1.5 font-mono tabular-nums">
              {stats.productCount}
            </div>
            <div className="text-xs text-[#64748B] mt-1.5 tabular-nums">
              {stats.activeProductCount} aktif di kasir
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-[#14243A]/8 text-[#14243A] flex items-center justify-center shrink-0">
            <Package className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#64748B]">Stok Menipis</div>
            <div
              className={`text-2xl sm:text-3xl font-bold mt-1.5 font-mono tabular-nums ${
                stats.alertTotalCount > 0 ? 'text-[#DC2626]' : 'text-[#14243A]'
              }`}
            >
              {stats.alertTotalCount}
            </div>
            <div className="text-xs text-[#64748B] mt-1.5 tabular-nums">
              {stats.lowStockCount} menipis · {stats.outOfStockCount} habis
            </div>
          </div>
          <div
            className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
              stats.alertTotalCount > 0
                ? 'bg-[#DC2626]/10 text-[#DC2626]'
                : 'bg-slate-100 text-[#64748B]'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Middle Row: 7-Day Sales Chart + Today Payment Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5 items-stretch">
        {/* Daily Sales Chart */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col">
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#14243A]">
                Grafik Penjualan 7 Hari Terakhir
              </h3>
              <p className="text-xs text-[#64748B] mt-0.5 tabular-nums">
                Total 7 hari:{' '}
                <strong className="text-slate-900 font-mono">
                  {formatRupiah(stats.chartWeekTotal)}
                </strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('laporan')}
              className="text-xs font-semibold text-[#2563EB] hover:underline whitespace-nowrap cursor-pointer"
            >
              Lihat Laporan →
            </button>
          </div>

          <div className="flex-1 min-h-[210px] flex items-end justify-between gap-2 sm:gap-4 pt-6 pb-2 border-b border-slate-200">
            {stats.chartDays.map((day) => {
              const heightPct =
                day.total > 0 ? Math.max(8, Math.round((day.total / stats.maxChartTotal) * 100)) : 4;
              const isToday = day.key === todayKey;
              return (
                <div
                  key={day.key}
                  className="flex-1 flex flex-col items-center h-full justify-end group"
                >
                  <div className="text-[10px] font-mono text-[#64748B] mb-1.5 tabular-nums text-center truncate w-full">
                    {day.total > 0 ? formatRupiah(day.total).replace('Rp ', '') : '0'}
                  </div>
                  <div className="w-full max-w-[44px] flex-1 flex items-end">
                    <div
                      className={`w-full rounded-t-lg transition-all duration-200 ${
                        isToday
                          ? 'bg-[#2563EB] group-hover:bg-[#1D4ED8]'
                          : day.total > 0
                          ? 'bg-[#14243A]/75 group-hover:bg-[#14243A]'
                          : 'bg-slate-200'
                      }`}
                      style={{ height: `${heightPct}%` }}
                      title={`${day.label}: ${formatRupiah(day.total)} (${day.count} transaksi)`}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-between gap-2 sm:gap-4 pt-2.5">
            {stats.chartDays.map((day) => (
              <div
                key={day.key}
                className={`flex-1 text-center text-[11px] truncate ${
                  day.key === todayKey ? 'font-bold text-[#2563EB]' : 'text-[#64748B]'
                }`}
              >
                {day.label}
              </div>
            ))}
          </div>
        </div>

        {/* Today Payment Summary */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-[#14243A]">Ringkasan Pembayaran</h3>
              <p className="text-xs text-[#64748B] mt-0.5">Komposisi transaksi hari ini</p>
            </div>
            <div className="w-8 h-8 rounded-xl bg-[#F5F7FB] border border-slate-200 flex items-center justify-center text-[#64748B]">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>

          {stats.paymentBreakdown.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <ShoppingBag className="w-8 h-8 text-slate-300 mb-2" />
              <p className="text-xs text-[#64748B]">
                Belum ada pembayaran selesai hari ini.
              </p>
            </div>
          ) : (
            <div className="flex-1 space-y-3.5">
              {stats.paymentBreakdown.map((item) => {
                const pct =
                  stats.salesToday > 0
                    ? Math.round((item.total / stats.salesToday) * 100)
                    : 0;
                const isCash = item.label.toLowerCase().includes('tunai');
                return (
                  <div key={item.label} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-800 truncate">
                        {item.label}{' '}
                        <span className="font-normal text-[#64748B]">({item.count}x)</span>
                      </span>
                      <span className="font-mono font-bold text-[#14243A] tabular-nums shrink-0">
                        {formatRupiah(item.total)}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#F5F7FB] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          isCash ? 'bg-[#16A34A]' : 'bg-[#2563EB]'
                        }`}
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-3 mt-4 border-t border-slate-200 flex items-center justify-between text-xs">
            <span className="text-[#64748B] flex items-center gap-1.5">
              {isOnline ? (
                <Wifi className="w-3.5 h-3.5 text-[#16A34A]" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-600" />
              )}
              <span>{settings.storeName}</span>
            </span>
            <span className="font-mono font-bold text-[#14243A] tabular-nums">
              {formatRupiah(stats.salesToday)}
            </span>
          </div>
        </div>
      </div>

      {/* Bottom Row: Recent Transactions + Low Stock Products */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Recent Transactions */}
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h3 className="text-sm font-bold text-[#14243A]">Transaksi Terbaru</h3>
            <button
              type="button"
              onClick={() => onNavigate('riwayat')}
              className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
            >
              Semua Transaksi →
            </button>
          </div>

          {stats.recentTx.length === 0 ? (
            <EmptyState
              icon={Receipt}
              mascot="welcome"
              title="Belum ada transaksi tercatat"
              description="Transaksi penjualan yang diselesaikan di halaman Kasir akan langsung tampil di sini."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                    <th className="py-3 px-4">No. Struk</th>
                    <th className="py-3 px-4">Waktu</th>
                    <th className="py-3 px-4">Kasir</th>
                    <th className="py-3 px-4">Metode</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {stats.recentTx.map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => onViewReceipt(tx)}
                      className="hover:bg-[#F5F7FB] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#2563EB]">
                        {tx.txNumber}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                        {formatDateTime(tx.createdAt, settings.dateFormat)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">{tx.cashierName}</td>
                      <td className="py-3 px-4 text-xs text-slate-700">{tx.paymentMethodLabel}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#14243A] tabular-nums">
                        {formatRupiah(tx.total)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <StatusBadge
                          tone={tx.status === 'cancelled' ? 'danger' : 'success'}
                          label={tx.status === 'cancelled' ? 'Batal' : 'Selesai'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Low / Out of Stock Products */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-[#14243A]">Produk Stok Menipis</h3>
            <button
              type="button"
              onClick={() => onNavigate('stok')}
              className="text-xs font-semibold text-[#2563EB] hover:underline cursor-pointer"
            >
              Kelola Stok →
            </button>
          </div>

          {stats.lowStockList.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <div className="w-11 h-11 rounded-2xl bg-[#F5F7FB] border border-slate-200 flex items-center justify-center mb-2.5 text-[#64748B]">
                <Package className="w-5 h-5" />
              </div>
              <p className="text-xs text-[#64748B] max-w-[220px]">
                {products.length === 0
                  ? 'Belum ada produk terdaftar. Tambahkan produk pertama Anda.'
                  : 'Semua stok produk berada di atas batas minimum.'}
              </p>
              {products.length === 0 && (
                <Button
                  variant="primary"
                  size="sm"
                  className="mt-3"
                  onClick={() => onNavigate('produk')}
                >
                  Tambah Produk
                </Button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {stats.lowStockList.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{p.name}</div>
                    <div className="text-xs text-[#64748B]">
                      Min: {p.minStock} {p.unit}
                    </div>
                  </div>
                  <StatusBadge
                    tone={p.stock <= 0 ? 'danger' : 'warning'}
                    label={p.stock <= 0 ? 'HABIS' : `${p.stock} ${p.unit}`}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
