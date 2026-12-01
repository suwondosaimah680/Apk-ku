import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Contact,
  DatabaseBackup,
  FolderTree,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Printer,
  QrCode,
  Settings,
  ShoppingBag,
  ShoppingCart,
  Truck,
  Users,
  Wallet,
  WifiOff,
  X,
  AlertCircle,
} from 'lucide-react';
import type {
  AppView,
  Category,
  Customer,
  Expense,
  Product,
  Purchase,
  Shift,
  StockMovement,
  StoreSettings,
  Supplier,
  Transaction,
  User,
} from './types/pos';
import { createDefaultSettings, getDB, getOrInitSettings } from './db/database';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReceiptModal } from './components/ReceiptModal';
import { SipChanMascot } from './components/SipChanMascot';
import { Button } from './components/ui';
import { AuthScreen } from './modules/auth/AuthScreen';
import { DashboardPage } from './modules/dashboard/DashboardPage';
import { KasirPage } from './modules/pos/KasirPage';
import { ProdukPage } from './modules/products/ProdukPage';
import { BarcodePage } from './modules/barcode/BarcodePage';
import { StokPage } from './modules/stock/StokPage';
import { SupplierPage } from './modules/suppliers/SupplierPage';
import { PembelianPage } from './modules/purchases/PembelianPage';
import { PelangganPage } from './modules/customers/PelangganPage';
import { RiwayatPage } from './modules/transactions/RiwayatPage';
import { LaporanPage } from './modules/reports/LaporanPage';
import { ShiftPage } from './modules/shift/ShiftPage';
import { PengeluaranPage } from './modules/expenses/PengeluaranPage';
import { PenggunaPage } from './modules/users/PenggunaPage';
import { PrinterSettingsPage } from './modules/printer/PrinterSettingsPage';
import { PengaturanPage } from './modules/settings/PengaturanPage';
import { BackupPage } from './modules/backup/BackupPage';
import { BantuanPage } from './modules/help/BantuanPage';

interface NavItem {
  id: AppView;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  permission?: keyof User['permissions'];
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'kasir', label: 'Kasir', icon: ShoppingCart },
  { id: 'barcode', label: 'Scan Barcode', icon: QrCode },
  { id: 'pelanggan', label: 'Pelanggan', icon: Contact },
  { id: 'produk', label: 'Produk', icon: Package },
  { id: 'kategori', label: 'Kategori', icon: FolderTree, permission: 'canManageProducts' },
  { id: 'stok', label: 'Stok', icon: Boxes },
  { id: 'pembelian', label: 'Pembelian', icon: ShoppingBag },
  { id: 'supplier', label: 'Supplier', icon: Truck },
  { id: 'riwayat', label: 'Transaksi', icon: History, permission: 'canViewHistory' },
  { id: 'laporan', label: 'Laporan', icon: BarChart3, adminOnly: true },
  { id: 'shift', label: 'Shift Kasir', icon: Clock },
  { id: 'pengeluaran', label: 'Pengeluaran', icon: Wallet },
  { id: 'pengguna', label: 'Pengguna', icon: Users, adminOnly: true },
  { id: 'printer', label: 'Printer Bluetooth', icon: Printer },
  { id: 'pengaturan', label: 'Pengaturan', icon: Settings, adminOnly: true },
  { id: 'backup', label: 'Backup', icon: DatabaseBackup },
  { id: 'bantuan', label: 'Bantuan', icon: HelpCircle },
];

const SIDEBAR_COLLAPSE_KEY = 'sipmart_sidebar_collapsed';

export default function App() {
  const isOnline = useOnlineStatus();

  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<StoreSettings>(createDefaultSettings);
  const [users, setUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);

  const [view, setView] = useState<AppView>('kasir');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  };

  const notify = useCallback((msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3500);
  }, []);

  const loadAllData = useCallback(async () => {
    const db = await getDB();
    const [
      loadedSettings,
      loadedUsers,
      loadedProducts,
      loadedCats,
      loadedCustomers,
      loadedTx,
      loadedMoves,
      loadedSuppliers,
      loadedPurchases,
      loadedShifts,
      loadedExpenses,
    ] = await Promise.all([
      getOrInitSettings(),
      db.getAll('users'),
      db.getAll('products'),
      db.getAll('categories'),
      db.getAll('customers'),
      db.getAll('transactions'),
      db.getAll('stockMovements'),
      db.getAll('suppliers'),
      db.getAll('purchases'),
      db.getAll('shifts'),
      db.getAll('expenses'),
    ]);

    setSettings(loadedSettings);
    setUsers(loadedUsers);
    setProducts(loadedProducts);
    setCategories(loadedCats);
    setCustomers(loadedCustomers);
    setTransactions(loadedTx);
    setMovements(loadedMoves);
    setSuppliers(loadedSuppliers);
    setPurchases(loadedPurchases);
    setShifts(loadedShifts);
    setExpenses(loadedExpenses);
  }, []);

  useEffect(() => {
    loadAllData()
      .catch((err) => {
        console.error('Database init error:', err);
      })
      .finally(() => {
        setReady(true);
        const splash = document.getElementById('app-splash');
        if (splash) {
          splash.classList.add('hidden-splash');
          setTimeout(() => splash.remove(), 220);
        }
      });
  }, [loadAllData]);

  const activeShift = useMemo(
    () => shifts.find((s) => s.status === 'open') || null,
    [shifts]
  );

  const allowedNavItems = useMemo(() => {
    if (!currentUser) return [];
    return NAV_ITEMS.filter((item) => {
      if (currentUser.role === 'admin') return true;
      if (item.adminOnly) return false;
      if (item.permission && !currentUser.permissions[item.permission]) return false;
      return true;
    });
  }, [currentUser]);

  const currentNavLabel = useMemo(
    () => NAV_ITEMS.find((n) => n.id === view)?.label || 'SIP MART',
    [view]
  );

  const handleNavigate = (nextView: AppView) => {
    setView(nextView);
    setMobileMenuOpen(false);
  };

  if (!ready) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm flex items-center gap-4">
          <SipChanMascot expression="welcome" size="md" />
          <div>
            <div className="text-sm font-bold text-[#14243A]">SIP MART POS OFFLINE</div>
            <div className="text-xs text-[#64748B] mt-0.5">Menyiapkan database lokal perangkat...</div>
          </div>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthScreen
        hasExistingUsers={users.length > 0}
        settings={settings}
        onAuthenticated={(user, updatedSettings) => {
          setCurrentUser(user);
          if (updatedSettings) setSettings(updatedSettings);
          void loadAllData();
          setView(user.role === 'admin' ? 'dashboard' : 'kasir');
        }}
        onBackupRestored={async () => {
          await loadAllData();
          notify('Backup berhasil dipulihkan. Silakan login dengan akun Anda.');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-slate-900 flex">
      {/* PC Left Collapsible Navy Sidebar */}
      <aside
        className={`hidden lg:flex shrink-0 bg-[#14243A] text-white flex-col sticky top-0 h-screen transition-[width] duration-200 ease-out border-r border-[#0F1B2D] ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[252px]'
        }`}
      >
        {/* Brand Header */}
        <div
          className={`h-16 px-4 border-b border-white/10 flex items-center shrink-0 ${
            sidebarCollapsed ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon.svg"
              alt="SIP MART"
              className="w-9 h-9 rounded-xl shrink-0 bg-white/10 p-0.5"
            />
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <div className="text-sm font-bold tracking-tight truncate text-white">
                  SIP MART
                </div>
                <div className="text-[11px] text-slate-300 truncate">
                  {settings.storeName || 'POS Offline'}
                </div>
              </div>
            )}
          </div>

          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={toggleSidebar}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              title="Perkecil Sidebar"
              aria-label="Perkecil Sidebar"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Expand toggle when collapsed */}
        {sidebarCollapsed && (
          <div className="px-3 pt-2.5 flex justify-center">
            <button
              type="button"
              onClick={toggleSidebar}
              className="w-11 h-9 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
              title="Perluas Sidebar"
              aria-label="Perluas Sidebar"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto thin-scrollbar px-3 py-3 space-y-1">
          {allowedNavItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full min-h-[42px] flex items-center rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3.5'
                } ${
                  active
                    ? 'bg-[#2563EB] text-white font-semibold shadow-xs'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-[18px] h-[18px] shrink-0 ${
                    active ? 'text-white' : 'text-slate-300'
                  }`}
                />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-white/10 space-y-2.5 shrink-0">
          <PWAInstallButton iconOnly={sidebarCollapsed} />

          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setCurrentUser(null)}
              className="w-11 h-11 mx-auto rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
              title={`Keluar (${currentUser.fullName})`}
              aria-label="Keluar / Ganti Akun"
            >
              <LogOut className="w-4 h-4" />
            </button>
          ) : (
            <div className="rounded-xl bg-white/8 border border-white/10 px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {currentUser.fullName}
                </div>
                <div className="text-[11px] text-slate-300 uppercase tracking-wide">
                  {currentUser.role}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCurrentUser(null)}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                title="Keluar / Ganti Akun"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* PC Top Header */}
        <header className="hidden lg:flex h-16 bg-white border-b border-slate-200 px-6 items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-base font-bold text-[#14243A] whitespace-nowrap truncate">
              {currentNavLabel}
            </h1>
          </div>

          <div className="flex items-center gap-4 text-xs text-[#64748B] whitespace-nowrap shrink-0">
            <span>
              {activeShift ? (
                <>
                  Shift Aktif: <strong className="text-slate-800">{activeShift.cashierName}</strong>
                </>
              ) : (
                'Shift Belum Dibuka'
              )}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span
              className={`font-semibold ${
                isOnline ? 'text-[#16A34A]' : 'text-amber-700'
              }`}
            >
              {isOnline ? 'Online · Lokal Siap' : 'Mode Offline Aktif'}
            </span>

            {view !== 'kasir' && (
              <Button variant="primary" size="sm" onClick={() => handleNavigate('kasir')}>
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>Buka Kasir</span>
              </Button>
            )}
          </div>
        </header>

        {/* Mobile Compact Top Bar (52px) */}
        <header className="lg:hidden h-[52px] bg-[#14243A] text-white px-3.5 flex items-center justify-between gap-3 sticky top-0 z-30 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src="/icon.svg" alt="SIP MART" className="w-7 h-7 rounded-lg shrink-0" />
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{currentNavLabel}</div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300">
                <WifiOff className="w-3.5 h-3.5" />
                <span>Offline</span>
              </span>
            )}
            <PWAInstallButton compact={true} />
            <button
              type="button"
              onClick={() => setCurrentUser(null)}
              className="p-2 rounded-lg text-slate-300 hover:text-white"
              aria-label="Keluar"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Scrollable Viewport */}
        <main className="flex-1 p-3 sm:p-5 lg:p-6 pb-24 lg:pb-6 max-w-[1600px] w-full mx-auto">
          {view === 'dashboard' && (
            <DashboardPage
              products={products}
              transactions={transactions}
              activeShift={activeShift}
              user={currentUser}
              settings={settings}
              isOnline={isOnline}
              onNavigate={handleNavigate}
              onViewReceipt={(tx) => setReceiptTx(tx)}
            />
          )}

          {view === 'kasir' && (
            <KasirPage
              products={products}
              categories={categories}
              customers={customers}
              user={currentUser}
              activeShift={activeShift}
              settings={settings}
              onTransactionCompleted={async (tx) => {
                await loadAllData();
                setReceiptTx(tx);
                notify(`Transaksi ${tx.txNumber} berhasil disimpan.`);
              }}
              onCustomerCreated={loadAllData}
              onNotify={notify}
            />
          )}

          {view === 'barcode' && (
            <BarcodePage
              products={products}
              onNavigate={handleNavigate}
              onNotify={notify}
            />
          )}

          {(view === 'produk' || view === 'kategori') && (
            <ProdukPage
              products={products}
              categories={categories}
              user={currentUser}
              settings={settings}
              sectionMode={view === 'kategori' ? 'categories' : 'products'}
              onNavigate={handleNavigate}
              onRefresh={loadAllData}
              onNotify={notify}
            />
          )}

          {view === 'stok' && (
            <StokPage
              products={products}
              movements={movements}
              user={currentUser}
              settings={settings}
              onRefresh={loadAllData}
              onNotify={notify}
            />
          )}

          {view === 'pembelian' && (
            <PembelianPage
              purchases={purchases}
              suppliers={suppliers}
              products={products}
              user={currentUser}
              settings={settings}
              onRefresh={loadAllData}
              onNotify={notify}
            />
          )}

          {view === 'supplier' && (
            <SupplierPage
              suppliers={suppliers}
              user={currentUser}
              onRefresh={loadAllData}
              onNotify={notify}
            />
          )}

          {view === 'pelanggan' && (
            <PelangganPage
              customers={customers}
              transactions={transactions}
              settings={settings}
              onRefresh={loadAllData}
              onViewReceipt={(tx) => setReceiptTx(tx)}
              onNotify={notify}
            />
          )}

          {view === 'riwayat' && (
            <RiwayatPage
              transactions={transactions}
              users={users}
              currentUser={currentUser}
              settings={settings}
              onRefresh={loadAllData}
              onViewReceipt={(tx) => setReceiptTx(tx)}
              onNotify={notify}
            />
          )}

          {view === 'laporan' && (
            <LaporanPage
              transactions={transactions}
              products={products}
              expenses={expenses}
              users={users}
              settings={settings}
              onNotify={notify}
            />
          )}

          {view === 'shift' && (
            <ShiftPage
              shifts={shifts}
              activeShift={activeShift}
              user={currentUser}
              settings={settings}
              onRefresh={loadAllData}
              onNotify={notify}
            />
          )}

          {view === 'pengeluaran' && (
            <PengeluaranPage
              expenses={expenses}
              activeShift={activeShift}
              user={currentUser}
              settings={settings}
              onRefresh={loadAllData}
              onNotify={notify}
            />
          )}

          {view === 'pengguna' && (
            <PenggunaPage
              users={users}
              currentUser={currentUser}
              onRefresh={loadAllData}
              onNotify={notify}
            />
          )}

          {view === 'printer' && (
            <PrinterSettingsPage
              settings={settings}
              user={currentUser}
              onSettingsUpdated={(updated) => setSettings(updated)}
              onNotify={notify}
            />
          )}

          {view === 'pengaturan' && (
            <PengaturanPage
              settings={settings}
              user={currentUser}
              onSettingsUpdated={(updated) => setSettings(updated)}
              onNotify={notify}
            />
          )}

          {view === 'backup' && (
            <BackupPage
              settings={settings}
              user={currentUser}
              counts={{
                products: products.length,
                transactions: transactions.length,
                movements: movements.length,
                suppliers: suppliers.length,
                purchases: purchases.length,
                shifts: shifts.length,
                customers: customers.length,
              }}
              onRestored={loadAllData}
              onNotify={notify}
            />
          )}

          {view === 'bantuan' && <BantuanPage onNavigate={handleNavigate} />}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (64px) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-16 pb-safe bg-white border-t border-slate-200 grid grid-cols-5 items-center shadow-[0_-1px_6px_rgba(20,36,58,0.06)]">
        {[
          { id: 'dashboard' as AppView, label: 'Beranda', icon: LayoutDashboard },
          { id: 'kasir' as AppView, label: 'Kasir', icon: ShoppingCart },
          { id: 'produk' as AppView, label: 'Produk', icon: Package },
          { id: 'riwayat' as AppView, label: 'Transaksi', icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = view === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleNavigate(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                active ? 'text-[#2563EB] font-bold' : 'text-[#64748B]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] tracking-tight">{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
            mobileMenuOpen ? 'text-[#2563EB] font-bold' : 'text-[#64748B]'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span className="text-[10px] tracking-tight">Menu</span>
        </button>
      </nav>

      {/* Mobile Full Menu Bottom Sheet */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#14243A]/60 flex items-end"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="w-full max-h-[84dvh] rounded-t-3xl bg-white overflow-hidden flex flex-col shadow-2xl animate-sheet-in">
            <div className="w-10 h-1 bg-slate-300 rounded-full mx-auto mt-2.5 shrink-0" />
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <div>
                <div className="text-sm font-bold text-[#14243A]">{settings.storeName}</div>
                <div className="text-xs text-[#64748B]">
                  {currentUser.fullName} · {currentUser.role.toUpperCase()}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 rounded-xl text-[#64748B] hover:bg-slate-100"
                aria-label="Tutup Menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-2 gap-2.5">
              {allowedNavItems.map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`min-h-[50px] flex items-center gap-2.5 px-3.5 rounded-xl border text-left text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#2563EB] bg-[#2563EB] text-white shadow-xs'
                        : 'border-slate-200 bg-[#F5F7FB] text-slate-800 hover:bg-slate-100'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-white' : 'text-[#2563EB]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      <ReceiptModal
        transaction={receiptTx}
        settings={settings}
        onClose={() => setReceiptTx(null)}
        onOpenPrinterSettings={() => {
          setReceiptTx(null);
          handleNavigate('printer');
        }}
        onNewTransaction={
          view === 'kasir'
            ? () => {
                setReceiptTx(null);
              }
            : undefined
        }
      />

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-16 lg:top-20 right-4 z-50 max-w-sm rounded-xl px-4 py-3 text-xs font-semibold text-white shadow-lg flex items-center gap-2.5 animate-modal-in ${
            toast.type === 'error' ? 'bg-[#DC2626]' : 'bg-[#16A34A]'
          }`}
          role="status"
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{toast.msg}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-0.5 rounded hover:bg-white/20"
            aria-label="Tutup notifikasi"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
