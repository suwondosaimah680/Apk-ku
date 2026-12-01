export type UserRole = 'admin' | 'kasir';

export interface UserPermissions {
  canViewHistory: boolean;
  canManageProducts: boolean;
  canManageStock: boolean;
  canVoidTransaction: boolean;
  canOverridePrice?: boolean;
}

export interface User {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  passwordHash: string;
  salt: string;
  isActive: boolean;
  permissions: UserPermissions;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  createdAt: string;
}

export interface ProductUnit {
  id: string;
  name: string;
  code: string;
  conversion: number;
  sellPrice: number;
  barcode: string;
}

export interface PriceTier {
  id: string;
  name: string;
  unitId: string; // 'base' or ProductUnit.id
  unitName: string;
  minQty: number;
  maxQty: number | null; // null = tidak terbatas (ke atas)
  price: number;
}

export interface Product {
  id: string;
  barcode: string;
  code: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unit: string; // Satuan dasar
  buyPrice: number; // Harga beli per satuan dasar
  sellPrice: number; // Harga jual default satuan dasar
  stock: number; // Selalu disimpan dalam satuan dasar
  minStock: number; // Dalam satuan dasar
  isActive: boolean;
  imageBlobId: string | null;
  units?: ProductUnit[];
  priceTiers?: PriceTier[];
  createdAt: string;
  updatedAt: string;
}

export interface MediaBlobRecord {
  id: string;
  blob: Blob;
  mimeType: string;
  updatedAt: string;
}

export interface CartItem {
  productId: string;
  barcode: string;
  code: string;
  name: string;
  unitId: string; // 'base' or ProductUnit.id
  unit: string;
  baseUnit: string;
  conversion: number;
  baseQty: number;
  sellPrice: number;
  buyPrice: number; // Per satuan dasar
  qty: number;
  discountAmount: number;
  tierName: string;
  manualPrice: number | null;
  manualTierName: string | null;
  maxStock: number; // Dalam satuan dasar
  imageBlobId: string | null;
}

export interface Customer {
  id: string;
  code: string;
  name: string;
  phone: string;
  address: string;
  status: 'active' | 'inactive';
  notes: string;
  registeredAt: string;
  updatedAt: string;
}

export interface CartDraft {
  id: 'active_cart';
  items: CartItem[];
  txDiscountType: 'amount' | 'percent';
  txDiscountValue: number;
  customerId?: string | null;
  updatedAt: string;
}

export interface TransactionItem {
  productId: string;
  barcode: string;
  code: string;
  name: string;
  unitId?: string;
  unit: string;
  baseUnit?: string;
  conversion?: number;
  baseQty?: number;
  tierName?: string;
  qty: number;
  buyPriceSnapshot: number; // Harga beli per satuan dasar saat transaksi
  sellPrice: number; // Harga jual per satuan terpilih
  discountAmount: number;
  subtotal: number;
  profit: number;
}

export type PaymentMethod = 'cash' | 'transfer' | 'qris' | 'debit' | string;

export interface Transaction {
  id: string;
  txNumber: string;
  createdAt: string;
  cashierId: string;
  cashierName: string;
  shiftId: string | null;
  customerId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  items: TransactionItem[];
  itemCount: number;
  subtotal: number;
  itemDiscountTotal: number;
  txDiscountType: 'amount' | 'percent';
  txDiscountValue: number;
  txDiscountAmount: number;
  taxEnabled: boolean;
  taxRate: number;
  taxAmount: number;
  total: number;
  totalCost: number;
  grossProfit: number;
  paymentMethod: PaymentMethod;
  paymentMethodLabel: string;
  amountPaid: number;
  changeAmount: number;
  transferRef: string;
  paymentStatus: 'received' | 'pending';
  status: 'completed' | 'cancelled';
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  deviceId: string;
  syncStatus: 'local' | 'synced';
}

export type StockMovementType =
  | 'initial'
  | 'in'
  | 'out'
  | 'sale'
  | 'sale_cancel'
  | 'purchase'
  | 'purchase_cancel'
  | 'adjustment';

export interface StockMovement {
  id: string;
  createdAt: string;
  productId: string;
  productName: string;
  type: StockMovementType;
  qtyChange: number;
  stockBefore: number;
  stockAfter: number;
  reason: string;
  referenceId: string | null;
  userId: string;
  userName: string;
}

export interface Supplier {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  address: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseItem {
  productId: string;
  productName: string;
  barcode: string;
  unitId?: string;
  unit: string;
  baseUnit?: string;
  conversion?: number;
  baseQty?: number;
  qty: number;
  buyPrice: number;
  subtotal: number;
}

export interface Purchase {
  id: string;
  invoiceNumber: string;
  purchaseDate: string;
  supplierId: string;
  supplierName: string;
  items: PurchaseItem[];
  totalAmount: number;
  paymentStatus: 'paid' | 'unpaid' | 'partial';
  paidAmount: number;
  notes: string;
  status: 'completed' | 'cancelled';
  cancelledAt: string | null;
  cancelReason: string | null;
  userId: string;
  userName: string;
  createdAt: string;
}

export interface CashDrawerEntry {
  id: string;
  createdAt: string;
  amount: number;
  reason: string;
  userName: string;
}

export interface Shift {
  id: string;
  cashierId: string;
  cashierName: string;
  openedAt: string;
  closedAt: string | null;
  status: 'open' | 'closed';
  openingCash: number;
  cashSalesTotal: number;
  nonCashSalesTotal: number;
  cashAdditions: CashDrawerEntry[];
  cashWithdrawals: CashDrawerEntry[];
  expectedCash: number;
  actualCash: number | null;
  discrepancy: number | null;
  notes: string;
}

export interface Expense {
  id: string;
  date: string;
  category: string;
  description: string;
  amount: number;
  userId: string;
  userName: string;
  shiftId: string | null;
  createdAt: string;
}

export type ReceiptSize = '58mm' | '80mm' | 'A4';
export type BluetoothPrinterType = 'ble_escpos' | 'classic_spp' | 'system_print';
export type ThermalPaperWidth = '58mm' | '80mm';

export interface StoreSettings {
  id: 'store_settings';
  storeName: string;
  storeAddress: string;
  storePhone: string;
  logoBlobId: string | null;
  txNumberPrefix: string;
  dateFormat: 'dd/MM/yyyy' | 'yyyy-MM-dd' | 'dd MMM yyyy';
  receiptSize: ReceiptSize;
  receiptFooter: string;
  taxEnabled: boolean;
  taxRate: number;
  allowItemDiscount: boolean;
  allowTxDiscount: boolean;
  defaultMinStock: number;
  autoPrintReceipt: boolean;
  customPaymentMethods: string[];
  deviceId: string;
  compactMode: boolean;
  // Bluetooth & Thermal Printer preferences
  printerType: BluetoothPrinterType;
  thermalPaperWidth: ThermalPaperWidth;
  printerCopies: number;
  printerPrintLogo: boolean;
  printerAutoCut: boolean;
  savedPrinterId: string | null;
  savedPrinterName: string | null;
  savedPrinterAddress: string | null;
  updatedAt: string;
}

export interface SerializedMedia {
  id: string;
  mimeType: string;
  dataUrl: string;
  updatedAt: string;
}

export interface BackupPayload {
  app: 'SIP_MART_POS_OFFLINE';
  schemaVersion: number;
  exportedAt: string;
  scope: 'all' | 'products' | 'transactions' | 'stock' | 'suppliers' | 'settings';
  deviceId: string;
  data: {
    products?: Product[];
    categories?: Category[];
    media?: SerializedMedia[];
    customers?: Customer[];
    transactions?: Transaction[];
    stockMovements?: StockMovement[];
    suppliers?: Supplier[];
    purchases?: Purchase[];
    shifts?: Shift[];
    expenses?: Expense[];
    users?: User[];
    settings?: StoreSettings;
  };
}

export interface SyncPacket {
  app: 'SIP_MART_POS_OFFLINE_SYNC';
  packetId: string;
  sourceDeviceId: string;
  createdAt: string;
  transactions: Transaction[];
  products: Product[];
  categories: Category[];
  stockMovements: StockMovement[];
}

export type AppView =
  | 'dashboard'
  | 'kasir'
  | 'barcode'
  | 'produk'
  | 'kategori'
  | 'stok'
  | 'pembelian'
  | 'supplier'
  | 'pelanggan'
  | 'riwayat'
  | 'laporan'
  | 'shift'
  | 'pengeluaran'
  | 'pengguna'
  | 'printer'
  | 'pengaturan'
  | 'backup'
  | 'bantuan';
