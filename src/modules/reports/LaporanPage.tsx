import React, { useMemo, useState } from 'react';
import { BarChart3, Download, Printer } from 'lucide-react';
import type { Expense, Product, StoreSettings, Transaction, User } from '../../types/pos';
import { formatDateTime, formatRupiah, getLocalDateKey } from '../../utils/format';
import { exportRowsToCSV, exportRowsToExcel } from '../../utils/spreadsheet';
import { Button, EmptyState } from '../../components/ui';

interface LaporanPageProps {
  transactions: Transaction[];
  products: Product[];
  expenses: Expense[];
  users: User[];
  settings: StoreSettings;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type PeriodPreset = 'today' | 'yesterday' | 'weekly' | 'monthly' | 'custom';
type ReportTab = 'profit' | 'cashier' | 'product' | 'category' | 'payment';

export const LaporanPage: React.FC<LaporanPageProps> = ({
  transactions,
  products,
  expenses,
  settings,
  onNotify,
}) => {
  const [preset, setPreset] = useState<PeriodPreset>('today');
  const [tab, setTab] = useState<ReportTab>('profit');

  const today = getLocalDateKey();
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);

  const dateRange = useMemo(() => {
    const now = new Date();
    if (preset === 'today') {
      const k = getLocalDateKey(now);
      return { from: k, to: k };
    }
    if (preset === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const k = getLocalDateKey(y);
      return { from: k, to: k };
    }
    if (preset === 'weekly') {
      const w = new Date(now);
      w.setDate(w.getDate() - 6);
      return { from: getLocalDateKey(w), to: getLocalDateKey(now) };
    }
    if (preset === 'monthly') {
      const m = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: getLocalDateKey(m), to: getLocalDateKey(now) };
    }
    return { from: customFrom, to: customTo };
  }, [preset, customFrom, customTo]);

  const productCategoryMap = useMemo(
    () => new Map(products.map((p) => [p.id, p.categoryName || 'Umum'])),
    [products]
  );

  const productBaseUnitMap = useMemo(
    () => new Map(products.map((p) => [p.id, p.unit || 'pcs'])),
    [products]
  );

  const analytics = useMemo(() => {
    const inRange = transactions.filter((t) => {
      const k = getLocalDateKey(new Date(t.createdAt));
      return (!dateRange.from || k >= dateRange.from) && (!dateRange.to || k <= dateRange.to);
    });

    const completed = inRange.filter((t) => t.status === 'completed');
    const cancelled = inRange.filter((t) => t.status === 'cancelled');

    const totalSales = completed.reduce((s, t) => s + t.total, 0);
    const totalTax = completed.reduce((s, t) => s + t.taxAmount, 0);
    const totalDiscount = completed.reduce(
      (s, t) => s + t.itemDiscountTotal + t.txDiscountAmount,
      0
    );

    const totalCost = completed.reduce(
      (s, t) =>
        s +
        t.items.reduce((itemSum, it) => {
          const baseQty = it.baseQty ?? it.qty * (it.conversion ?? 1);
          return itemSum + it.buyPriceSnapshot * baseQty;
        }, 0),
      0
    );
    const grossProfit = completed.reduce((s, t) => s + t.grossProfit, 0);
    const totalCancelledAmount = cancelled.reduce((s, t) => s + t.total, 0);

    const rangeExpenses = expenses.filter((e) => {
      const k = e.date.slice(0, 10);
      return (!dateRange.from || k >= dateRange.from) && (!dateRange.to || k <= dateRange.to);
    });
    const totalExpenses = rangeExpenses.reduce((s, e) => s + e.amount, 0);
    const netProfit = grossProfit - totalExpenses;

    const cashierMap = new Map<
      string,
      { name: string; count: number; total: number; profit: number }
    >();
    for (const t of completed) {
      const cur = cashierMap.get(t.cashierId) || {
        name: t.cashierName,
        count: 0,
        total: 0,
        profit: 0,
      };
      cur.count += 1;
      cur.total += t.total;
      cur.profit += t.grossProfit;
      cashierMap.set(t.cashierId, cur);
    }

    const prodMap = new Map<
      string,
      {
        name: string;
        unit: string;
        conversion: number;
        baseUnit: string;
        qty: number;
        baseQty: number;
        revenue: number;
        cost: number;
        profit: number;
      }
    >();
    const catMap = new Map<string, { name: string; qty: number; revenue: number; profit: number }>();

    for (const t of completed) {
      for (const it of t.items) {
        const conversion = it.conversion ?? 1;
        const baseQty = it.baseQty ?? it.qty * conversion;
        const baseUnit = it.baseUnit || productBaseUnitMap.get(it.productId) || it.unit;
        const cost = it.buyPriceSnapshot * baseQty;
        const key = `${it.productId}__${it.unit}`;
        const pCur = prodMap.get(key) || {
          name: it.name,
          unit: it.unit,
          conversion,
          baseUnit,
          qty: 0,
          baseQty: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
        };
        pCur.qty += it.qty;
        pCur.baseQty += baseQty;
        pCur.revenue += it.subtotal;
        pCur.cost += cost;
        pCur.profit += it.profit;
        prodMap.set(key, pCur);

        const catName = productCategoryMap.get(it.productId) || 'Umum';
        const cCur = catMap.get(catName) || { name: catName, qty: 0, revenue: 0, profit: 0 };
        cCur.qty += baseQty;
        cCur.revenue += it.subtotal;
        cCur.profit += it.profit;
        catMap.set(catName, cCur);
      }
    }

    const payMap = new Map<string, { label: string; count: number; total: number }>();
    for (const t of completed) {
      const label = t.paymentMethodLabel || t.paymentMethod;
      const cur = payMap.get(label) || { label, count: 0, total: 0 };
      cur.count += 1;
      cur.total += t.total;
      payMap.set(label, cur);
    }

    return {
      completed,
      cancelled,
      totalSales,
      totalTax,
      totalDiscount,
      totalCost,
      grossProfit,
      totalCancelledAmount,
      totalExpenses,
      netProfit,
      byCashier: Array.from(cashierMap.values()).sort((a, b) => b.total - a.total),
      byProduct: Array.from(prodMap.values()).sort((a, b) => b.revenue - a.revenue),
      byCategory: Array.from(catMap.values()).sort((a, b) => b.revenue - a.revenue),
      byPayment: Array.from(payMap.values()).sort((a, b) => b.total - a.total),
    };
  }, [transactions, expenses, dateRange, productCategoryMap, productBaseUnitMap]);

  const handleExport = (type: 'csv' | 'excel') => {
    let rows: Record<string, string | number>[] = [];
    let title = 'laporan_penjualan';

    if (tab === 'profit') {
      title = 'laporan_keuntungan';
      rows = analytics.completed.map((t) => ({
        NoTransaksi: t.txNumber,
        Tanggal: formatDateTime(t.createdAt, settings.dateFormat),
        Kasir: t.cashierName,
        Metode: t.paymentMethodLabel,
        RincianItemSatuan: t.items
          .map((it) => {
            const bQty = it.baseQty ?? it.qty * (it.conversion ?? 1);
            const bUnit = it.baseUnit || it.unit;
            return (it.conversion ?? 1) > 1
              ? `${it.name}: ${it.qty} ${it.unit} (${bQty} ${bUnit})`
              : `${it.name}: ${it.qty} ${it.unit}`;
          })
          .join('; '),
        Penjualan: t.total,
        Modal: t.totalCost,
        Diskon: t.itemDiscountTotal + t.txDiscountAmount,
        KeuntunganKotor: t.grossProfit,
      }));
    } else if (tab === 'cashier') {
      title = 'laporan_per_kasir';
      rows = analytics.byCashier.map((r) => ({
        Kasir: r.name,
        JumlahTransaksi: r.count,
        TotalPenjualan: r.total,
        KeuntunganKotor: r.profit,
      }));
    } else if (tab === 'product') {
      title = 'laporan_per_produk';
      rows = analytics.byProduct.map((r) => ({
        Produk: r.name,
        SatuanTransaksi: r.unit,
        QtySatuan: r.qty,
        TotalSatuanDasar: r.baseQty,
        SatuanDasar: r.baseUnit,
        TotalPenjualan: r.revenue,
        Modal: r.cost,
        Keuntungan: r.profit,
      }));
    } else if (tab === 'category') {
      title = 'laporan_per_kategori';
      rows = analytics.byCategory.map((r) => ({
        Kategori: r.name,
        TotalSatuanDasar: r.qty,
        TotalPenjualan: r.revenue,
        Keuntungan: r.profit,
      }));
    } else {
      title = 'laporan_per_metode_bayar';
      rows = analytics.byPayment.map((r) => ({
        MetodePembayaran: r.label,
        JumlahTransaksi: r.count,
        TotalNominal: r.total,
      }));
    }

    if (rows.length === 0) {
      onNotify('Tidak ada data pada periode ini untuk diexport.', 'error');
      return;
    }

    if (type === 'csv') {
      exportRowsToCSV(rows, `${title}_${dateRange.from}_${dateRange.to}.csv`);
    } else {
      exportRowsToExcel(rows, 'Laporan', `${title}_${dateRange.from}_${dateRange.to}.xlsx`);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#14243A]">Laporan Penjualan &amp; Keuntungan</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Keuntungan dihitung menggunakan modal satuan dasar &amp; jumlah dasar saat transaksi berlangsung
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => handleExport('csv')}>
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => handleExport('excel')}>
              <Download className="w-4 h-4" />
              <span>Export Excel</span>
            </Button>
            <Button variant="primary" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              <span>Cetak Laporan</span>
            </Button>
          </div>
        </div>

        {/* Period Selectors */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'today', label: 'Hari Ini' },
            { id: 'yesterday', label: 'Kemarin' },
            { id: 'weekly', label: '7 Hari' },
            { id: 'monthly', label: 'Bulan Ini' },
            { id: 'custom', label: 'Rentang Tanggal' },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPreset(p.id as PeriodPreset)}
              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border transition-colors ${
                preset === p.id
                  ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-xs'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {p.label}
            </button>
          ))}

          {preset === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-xs text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
              <span className="text-xs text-[#64748B]">s/d</span>
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-xs text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
            </div>
          )}
        </div>
      </div>

      {/* Printable Report Body */}
      <div id="print-area" className="print-report space-y-4">
        {/* Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
            <div className="text-xs font-medium text-[#64748B]">
              Total Penjualan ({analytics.completed.length} trx)
            </div>
            <div className="text-lg sm:text-xl font-bold text-[#14243A] mt-1 tabular-nums">
              {formatRupiah(analytics.totalSales)}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1 tabular-nums">
              Diskon: {formatRupiah(analytics.totalDiscount)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
            <div className="text-xs font-medium text-[#64748B]">Modal Barang Terjual (HPP)</div>
            <div className="text-lg sm:text-xl font-bold text-slate-900 mt-1 tabular-nums">
              {formatRupiah(analytics.totalCost)}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1 tabular-nums">
              Pajak terkumpul: {formatRupiah(analytics.totalTax)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
            <div className="text-xs font-medium text-[#64748B]">Keuntungan Kotor</div>
            <div className="text-lg sm:text-xl font-bold text-[#16A34A] mt-1 tabular-nums">
              {formatRupiah(analytics.grossProfit)}
            </div>
            <div className="text-[11px] text-[#DC2626] mt-1 tabular-nums">
              Pembatalan ({analytics.cancelled.length}): {formatRupiah(analytics.totalCancelledAmount)}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
            <div className="text-xs font-medium text-[#64748B]">
              Laba Bersih (Setelah Pengeluaran)
            </div>
            <div
              className={`text-lg sm:text-xl font-bold mt-1 tabular-nums ${
                analytics.netProfit >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
              }`}
            >
              {formatRupiah(analytics.netProfit)}
            </div>
            <div className="text-[11px] text-[#64748B] mt-1 tabular-nums">
              Pengeluaran toko: {formatRupiah(analytics.totalExpenses)}
            </div>
          </div>
        </div>

        {/* Breakdown Tabs */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
          <div className="no-print flex items-center gap-1.5 p-2.5 border-b border-slate-200 bg-[#F5F7FB] overflow-x-auto thin-scrollbar">
            {[
              { id: 'profit', label: 'Detail Keuntungan' },
              { id: 'product', label: 'Per Produk & Satuan' },
              { id: 'category', label: 'Per Kategori' },
              { id: 'cashier', label: 'Per Kasir' },
              { id: 'payment', label: 'Per Metode Bayar' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as ReportTab)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  tab === t.id
                    ? 'bg-[#2563EB] text-white shadow-xs'
                    : 'text-[#64748B] hover:text-slate-900 hover:bg-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto">
            {tab === 'profit' &&
              (analytics.completed.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="Belum ada transaksi selesai"
                  description="Tidak ada transaksi selesai pada rentang tanggal yang dipilih."
                />
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                      <th className="py-3 px-4">No. Transaksi</th>
                      <th className="py-3 px-4">Tanggal</th>
                      <th className="py-3 px-4">Satuan &amp; Jumlah Dasar</th>
                      <th className="py-3 px-4 text-right">Penjualan</th>
                      <th className="py-3 px-4 text-right">Modal (Snapshot)</th>
                      <th className="py-3 px-4 text-right">Diskon</th>
                      <th className="py-3 px-4 text-right">Keuntungan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.completed.map((t) => (
                      <tr key={t.id} className="hover:bg-[#F5F7FB]/60 transition-colors">
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-[#2563EB]">
                          {t.txNumber}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-[#64748B] tabular-nums whitespace-nowrap">
                          {formatDateTime(t.createdAt, settings.dateFormat)}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-700">
                          <div className="space-y-0.5 max-w-[300px]">
                            {t.items.map((it, idx) => {
                              const bQty = it.baseQty ?? it.qty * (it.conversion ?? 1);
                              const bUnit = it.baseUnit || it.unit;
                              return (
                                <div key={idx} className="truncate">
                                  <span className="font-medium text-slate-900">{it.name}:</span>{' '}
                                  <span className="font-mono">
                                    {it.qty} {it.unit}
                                    {(it.conversion ?? 1) > 1 ? ` (${bQty} ${bUnit})` : ''}
                                  </span>
                                  {it.tierName &&
                                    it.tierName !== 'Harga Normal' &&
                                    it.tierName !== `Harga ${it.unit}` && (
                                      <span className="text-[11px] text-[#16A34A] font-medium">
                                        {' '}
                                        · {it.tierName}
                                      </span>
                                    )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums">
                          {formatRupiah(t.total)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#64748B] tabular-nums">
                          {formatRupiah(t.totalCost)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#DC2626] tabular-nums">
                          {formatRupiah(t.itemDiscountTotal + t.txDiscountAmount)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-[#16A34A] tabular-nums">
                          {formatRupiah(t.grossProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}

            {tab === 'product' &&
              (analytics.byProduct.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="Belum ada penjualan produk"
                  description="Belum ada data penjualan produk pada periode ini."
                />
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                      <th className="py-3 px-4">Produk</th>
                      <th className="py-3 px-4">Satuan Transaksi</th>
                      <th className="py-3 px-4 text-right">Qty Satuan</th>
                      <th className="py-3 px-4 text-right">Jumlah Satuan Dasar</th>
                      <th className="py-3 px-4 text-right">Penjualan</th>
                      <th className="py-3 px-4 text-right">Modal</th>
                      <th className="py-3 px-4 text-right">Keuntungan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.byProduct.map((r, i) => (
                      <tr key={i} className="hover:bg-[#F5F7FB]/60 transition-colors">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{r.name}</td>
                        <td className="py-2.5 px-4 text-xs text-slate-700">
                          <span className="font-semibold text-[#14243A]">{r.unit}</span>
                          {r.conversion > 1 && (
                            <span className="text-[11px] text-[#64748B]">
                              {' '}
                              (1 = {r.conversion} {r.baseUnit})
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                          {r.qty} {r.unit}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono text-slate-700 tabular-nums">
                          {r.baseQty} {r.baseUnit}
                        </td>
                        <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                          {formatRupiah(r.revenue)}
                        </td>
                        <td className="py-2.5 px-4 text-right text-[#64748B] tabular-nums">
                          {formatRupiah(r.cost)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-[#16A34A] tabular-nums">
                          {formatRupiah(r.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}

            {tab === 'category' &&
              (analytics.byCategory.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="Belum ada data kategori"
                  description="Belum ada transaksi per kategori pada periode ini."
                />
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                      <th className="py-3 px-4">Kategori</th>
                      <th className="py-3 px-4 text-right">Qty Satuan Dasar</th>
                      <th className="py-3 px-4 text-right">Penjualan</th>
                      <th className="py-3 px-4 text-right">Keuntungan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.byCategory.map((r, i) => (
                      <tr key={i} className="hover:bg-[#F5F7FB]/60 transition-colors">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{r.name}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.qty}</td>
                        <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                          {formatRupiah(r.revenue)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-[#16A34A] tabular-nums">
                          {formatRupiah(r.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}

            {tab === 'cashier' &&
              (analytics.byCashier.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="Belum ada transaksi kasir"
                  description="Belum ada penjualan per kasir pada periode ini."
                />
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                      <th className="py-3 px-4">Nama Kasir</th>
                      <th className="py-3 px-4 text-right">Jumlah Transaksi</th>
                      <th className="py-3 px-4 text-right">Total Penjualan</th>
                      <th className="py-3 px-4 text-right">Keuntungan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.byCashier.map((r, i) => (
                      <tr key={i} className="hover:bg-[#F5F7FB]/60 transition-colors">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{r.name}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.count}</td>
                        <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                          {formatRupiah(r.total)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-bold text-[#16A34A] tabular-nums">
                          {formatRupiah(r.profit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}

            {tab === 'payment' &&
              (analytics.byPayment.length === 0 ? (
                <EmptyState
                  icon={BarChart3}
                  title="Belum ada data pembayaran"
                  description="Belum ada metode pembayaran tercatat pada periode ini."
                />
              ) : (
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                      <th className="py-3 px-4">Metode Pembayaran</th>
                      <th className="py-3 px-4 text-right">Jumlah Transaksi</th>
                      <th className="py-3 px-4 text-right">Total Nominal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {analytics.byPayment.map((r, i) => (
                      <tr key={i} className="hover:bg-[#F5F7FB]/60 transition-colors">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{r.label}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{r.count}</td>
                        <td className="py-2.5 px-4 text-right font-bold text-[#14243A] tabular-nums">
                          {formatRupiah(r.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ))}
          </div>
        </div>
      </div>
    </div>
  );
};
