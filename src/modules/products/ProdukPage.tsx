import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  FolderPlus,
  FolderTree,
  ImagePlus,
  Layers,
  Package,
  Plus,
  Printer,
  Tag,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppView,
  Category,
  PriceTier,
  Product,
  ProductUnit,
  StoreSettings,
  User,
} from '../../types/pos';
import { formatDateTime, formatRupiah, generateId } from '../../utils/format';
import { validateUnitsAndTiers } from '../../utils/pricing';
import { deleteMediaBlob, getDB, saveMediaBlob } from '../../db/database';
import { saveProductAtomic } from '../../db/transactions';
import {
  exportRowsToCSV,
  exportRowsToExcel,
  parseSpreadsheetFile,
} from '../../utils/spreadsheet';
import { ProductImage } from '../../components/ProductImage';
import { ConfirmModal } from '../../components/ConfirmModal';
import {
  Button,
  EmptyState,
  Modal,
  Pagination,
  SearchBar,
  StatusBadge,
} from '../../components/ui';

interface ProdukPageProps {
  products: Product[];
  categories: Category[];
  user: User;
  settings: StoreSettings;
  sectionMode?: 'products' | 'categories';
  onNavigate?: (view: AppView) => void;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

type ProductFormTab = 'info' | 'pricing' | 'units' | 'tiers';

const PAGE_SIZE = 15;

async function compressImageToBlob(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      try {
        const maxDim = 640;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (blob) resolve(blob);
            else resolve(file);
          },
          'image/webp',
          0.82
        );
      } catch (e) {
        URL.revokeObjectURL(url);
        reject(e);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('File gambar tidak dapat dibaca.'));
    };
    img.src = url;
  });
}

export const ProdukPage: React.FC<ProdukPageProps> = ({
  products,
  categories,
  user,
  settings,
  sectionMode = 'products',
  onNavigate,
  onRefresh,
  onNotify,
}) => {
  const canEdit = user.role === 'admin' || user.permissions.canManageProducts;

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'available' | 'low' | 'empty'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'stock_asc' | 'price_desc' | 'newest'>('name');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [formTab, setFormTab] = useState<ProductFormTab>('info');
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);

  // Product Form State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [barcode, setBarcode] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [buyPrice, setBuyPrice] = useState('0');
  const [sellPrice, setSellPrice] = useState('0');
  const [stock, setStock] = useState('0');
  const [minStock, setMinStock] = useState(String(settings.defaultMinStock || 5));
  const [isActive, setIsActive] = useState(true);
  const [imageBlobId, setImageBlobId] = useState<string | null>(null);
  const [pendingImageBlob, setPendingImageBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [stockReason, setStockReason] = useState('');
  const [productUnits, setProductUnits] = useState<ProductUnit[]>([]);
  const [priceTiers, setPriceTiers] = useState<PriceTier[]>([]);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Category Form State
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');

  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setPage(1);
  }, [search, catFilter, stockFilter, sortBy]);

  const categoryProductCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of products) {
      const key = p.categoryId || '';
      map.set(key, (map.get(key) || 0) + 1);
    }
    return map;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = products.filter((p) => {
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (stockFilter === 'available' && p.stock <= p.minStock) return false;
      if (stockFilter === 'low' && (p.stock <= 0 || p.stock > p.minStock)) return false;
      if (stockFilter === 'empty' && p.stock > 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        (p.units || []).some((u) => u.barcode.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'name') return a.name.localeCompare(b.name);
      if (sortBy === 'stock_asc') return a.stock - b.stock;
      if (sortBy === 'price_desc') return b.sellPrice - a.sellPrice;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [products, search, catFilter, stockFilter, sortBy]);

  const paginatedProducts = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, page]);

  const openCreateModal = () => {
    setEditingId(null);
    setBarcode('');
    setCode('');
    setName('');
    setCategoryId(categories[0]?.id || '');
    setUnit('pcs');
    setBuyPrice('');
    setSellPrice('');
    setStock('0');
    setMinStock(String(settings.defaultMinStock || 5));
    setIsActive(true);
    setImageBlobId(null);
    setPendingImageBlob(null);
    setPreviewUrl(null);
    setStockReason('');
    setProductUnits([]);
    setPriceTiers([]);
    setFormError('');
    setFormTab('info');
    setFormOpen(true);
  };

  const openEditModal = (p: Product) => {
    setEditingId(p.id);
    setBarcode(p.barcode);
    setCode(p.code);
    setName(p.name);
    setCategoryId(p.categoryId);
    setUnit(p.unit);
    setBuyPrice(String(p.buyPrice));
    setSellPrice(String(p.sellPrice));
    setStock(String(p.stock));
    setMinStock(String(p.minStock));
    setIsActive(p.isActive);
    setImageBlobId(p.imageBlobId);
    setPendingImageBlob(null);
    setPreviewUrl(null);
    setStockReason('');
    setProductUnits((p.units || []).map((u) => ({ ...u })));
    setPriceTiers((p.priceTiers || []).map((t) => ({ ...t })));
    setFormError('');
    setFormTab('info');
    setFormOpen(true);
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToBlob(file);
      setPendingImageBlob(compressed);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(URL.createObjectURL(compressed));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal memproses foto produk.', 'error');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setFormError('');
    if (!name.trim()) {
      setFormTab('info');
      setFormError('Nama produk wajib diisi.');
      return;
    }

    const parsedBuy = Number(buyPrice) || 0;
    const parsedSell = Number(sellPrice);
    const parsedStock = Math.max(0, Number(stock) || 0);
    const parsedMin = Math.max(0, Number(minStock) || 0);

    if (!Number.isFinite(parsedBuy) || parsedBuy < 0) {
      setFormTab('pricing');
      setFormError('Harga beli tidak boleh negatif.');
      return;
    }

    if (!Number.isFinite(parsedSell) || parsedSell <= 0) {
      setFormTab('pricing');
      setFormError('Harga jual satuan dasar wajib diisi dan lebih dari 0.');
      return;
    }

    const cleanUnits: ProductUnit[] = productUnits.map((u) => ({
      ...u,
      name: u.name.trim(),
      code: (u.code || u.name).trim().toUpperCase(),
      conversion: Number(u.conversion) || 0,
      sellPrice: Number(u.sellPrice) || 0,
      barcode: u.barcode.trim(),
    }));

    const baseUnitName = unit.trim() || 'pcs';
    const cleanTiers: PriceTier[] = priceTiers.map((t) => {
      const matchedUnit =
        t.unitId === 'base'
          ? baseUnitName
          : cleanUnits.find((u) => u.id === t.unitId)?.name || baseUnitName;
      return {
        ...t,
        name: t.name.trim(),
        unitName: matchedUnit,
        minQty: Number(t.minQty) || 0,
        maxQty: t.maxQty === null || t.maxQty === undefined ? null : Number(t.maxQty),
        price: Number(t.price) || 0,
      };
    });

    const validationError = validateUnitsAndTiers(parsedSell, cleanUnits, cleanTiers);
    if (validationError) {
      if (validationError.toLowerCase().includes('satuan')) {
        setFormTab('units');
      } else if (validationError.toLowerCase().includes('tingkat')) {
        setFormTab('tiers');
      }
      setFormError(validationError);
      return;
    }

    setSaving(true);
    try {
      let finalBlobId = imageBlobId;
      if (pendingImageBlob) {
        finalBlobId = await saveMediaBlob(pendingImageBlob, imageBlobId);
      }

      const catObj = categories.find((c) => c.id === categoryId);
      const id = editingId || generateId('prd');

      await saveProductAtomic({
        productData: {
          id,
          barcode: barcode.trim(),
          code: code.trim() || id.slice(-6).toUpperCase(),
          name: name.trim(),
          categoryId: catObj?.id || '',
          categoryName: catObj?.name || 'Umum',
          unit: baseUnitName,
          buyPrice: parsedBuy,
          sellPrice: parsedSell,
          stock: parsedStock,
          minStock: parsedMin,
          isActive,
          imageBlobId: finalBlobId,
          units: cleanUnits,
          priceTiers: cleanTiers,
        },
        isNew: !editingId,
        user,
        updateStockReason: stockReason,
      });

      await onRefresh();
      setFormOpen(false);
      onNotify(editingId ? 'Produk berhasil diperbarui.' : 'Produk baru berhasil ditambahkan.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menyimpan produk.';
      setFormError(msg);
      onNotify(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (p: Product) => {
    if (!canEdit) return;
    const db = await getDB();
    await db.put('products', {
      ...p,
      isActive: !p.isActive,
      updatedAt: new Date().toISOString(),
    });
    await onRefresh();
    onNotify(`Produk "${p.name}" ${!p.isActive ? 'diaktifkan' : 'dinonaktifkan'}.`);
  };

  const handleDeleteProduct = async () => {
    if (!deleteTarget || !canEdit) return;
    const db = await getDB();
    if (deleteTarget.imageBlobId) {
      await deleteMediaBlob(deleteTarget.imageBlobId);
    }
    await db.delete('products', deleteTarget.id);
    setDeleteTarget(null);
    await onRefresh();
    onNotify('Produk berhasil dihapus.');
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatName.trim()) return;
    const db = await getDB();
    await db.put('categories', {
      id: generateId('cat'),
      name: newCatName.trim(),
      description: newCatDesc.trim(),
      createdAt: new Date().toISOString(),
    });
    setNewCatName('');
    setNewCatDesc('');
    await onRefresh();
    onNotify('Kategori berhasil ditambahkan.');
  };

  const handleDeleteCategory = async (id: string) => {
    const db = await getDB();
    await db.delete('categories', id);
    await onRefresh();
    onNotify('Kategori dihapus.');
  };

  const buildExportRows = () =>
    filteredProducts.map((p) => ({
      Barcode: p.barcode,
      Kode: p.code,
      Nama: p.name,
      Kategori: p.categoryName || 'Umum',
      Satuan: p.unit,
      HargaBeli: p.buyPrice,
      HargaJual: p.sellPrice,
      Stok: p.stock,
      StokMinimum: p.minStock,
      Aktif: p.isActive ? 'YA' : 'TIDAK',
    }));

  const handleDownloadTemplate = () => {
    exportRowsToCSV(
      [
        {
          Barcode: '8991234567890',
          Kode: 'BRG001',
          Nama: 'Contoh Beras Premium 5kg',
          Kategori: 'Sembako',
          Satuan: 'sak',
          HargaBeli: 62000,
          HargaJual: 70000,
          Stok: 20,
          StokMinimum: 5,
        },
      ],
      'template_import_produk_sipmart.csv'
    );
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const rows = await parseSpreadsheetFile(file);
      if (rows.length === 0) throw new Error('File tidak berisi baris data.');

      const db = await getDB();
      const catMap = new Map(categories.map((c) => [c.name.toLowerCase(), c]));
      let imported = 0;

      for (const row of rows) {
        const rawName = String(row.Nama || row.nama || row.name || '').trim();
        if (!rawName) continue;

        const rawCat = String(row.Kategori || row.kategori || 'Umum').trim();
        let cat = catMap.get(rawCat.toLowerCase());
        if (!cat && rawCat) {
          cat = {
            id: generateId('cat'),
            name: rawCat,
            description: '',
            createdAt: new Date().toISOString(),
          };
          await db.put('categories', cat);
          catMap.set(rawCat.toLowerCase(), cat);
        }

        const prodId = generateId('prd');
        const stockVal = Math.max(0, Number(row.Stok ?? row.stok ?? 0) || 0);
        await saveProductAtomic({
          productData: {
            id: prodId,
            barcode: String(row.Barcode ?? row.barcode ?? '').trim(),
            code: String(row.Kode ?? row.kode ?? prodId.slice(-6).toUpperCase()).trim(),
            name: rawName,
            categoryId: cat?.id || '',
            categoryName: cat?.name || rawCat || 'Umum',
            unit: String(row.Satuan ?? row.satuan ?? 'pcs').trim() || 'pcs',
            buyPrice: Math.max(0, Number(row.HargaBeli ?? row.harga_beli ?? 0) || 0),
            sellPrice: Math.max(0, Number(row.HargaJual ?? row.harga_jual ?? 0) || 0),
            stock: stockVal,
            minStock: Math.max(
              0,
              Number(row.StokMinimum ?? row.stok_minimum ?? settings.defaultMinStock) || 5
            ),
            isActive: true,
            imageBlobId: null,
          },
          isNew: true,
          user,
        });
        imported++;
      }

      await onRefresh();
      onNotify(`Berhasil mengimport ${imported} produk.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Gagal mengimport file.', 'error');
    } finally {
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  /* ------------------------------------------------------------------------ */
  /*                     DEDICATED KATEGORI VIEW (SIDEBAR)                    */
  /* ------------------------------------------------------------------------ */
  if (sectionMode === 'categories') {
    return (
      <div className="space-y-4 max-w-4xl">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#14243A]">Kategori Produk</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Kelompokkan barang dagangan agar mudah dicari dan difilter di layar Kasir ({categories.length} kategori)
            </p>
          </div>
          {onNavigate && (
            <Button variant="secondary" onClick={() => onNavigate('produk')}>
              <Package className="w-4 h-4" />
              <span>Lihat Daftar Produk</span>
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
          {/* Form Tambah Kategori */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
            <h3 className="text-sm font-bold text-[#14243A] mb-3">Tambah Kategori Baru</h3>
            <form onSubmit={handleAddCategory} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Kategori *
                </label>
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  placeholder="Contoh: Sembako, Minuman"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Keterangan (Opsional)
                </label>
                <input
                  type="text"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  placeholder="Deskripsi singkat kategori"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <Button type="submit" variant="primary" fullWidth disabled={!canEdit}>
                <FolderPlus className="w-4 h-4" />
                <span>Simpan Kategori</span>
              </Button>
            </form>
          </div>

          {/* Daftar Kategori */}
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-[#14243A]">Daftar Kategori Tersimpan</span>
              <span className="text-xs text-[#64748B] font-mono">{categories.length} total</span>
            </div>
            {categories.length === 0 ? (
              <EmptyState
                icon={FolderTree}
                title="Belum ada kategori produk"
                description="Tambahkan kategori di formulir sebelah kiri untuk mengorganisir produk."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {categories.map((c) => {
                  const count = categoryProductCounts.get(c.id) || 0;
                  return (
                    <div
                      key={c.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[#F5F7FB] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#14243A]">{c.name}</div>
                        {c.description && (
                          <div className="text-xs text-[#64748B] truncate mt-0.5">
                            {c.description}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setCatFilter(c.id);
                            onNavigate?.('produk');
                          }}
                          className="text-xs font-semibold text-[#2563EB] hover:underline font-mono tabular-nums cursor-pointer"
                        >
                          {count} produk
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteCategory(c.id)}
                            className="p-2 rounded-lg text-slate-400 hover:text-[#DC2626] hover:bg-[#DC2626]/10 transition-colors cursor-pointer"
                            title="Hapus Kategori"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /*                           MAIN PRODUK MANAGEMENT                           */
  /* ------------------------------------------------------------------------ */
  return (
    <div className="space-y-4">
      {/* Header Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#14243A]">Manajemen Produk</h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              {products.length} produk tersimpan offline · Mendukung multi-satuan &amp; harga bertingkat
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canEdit && (
              <>
                <Button variant="secondary" size="sm" onClick={() => setCatModalOpen(true)}>
                  <FolderPlus className="w-4 h-4" />
                  <span>Kategori</span>
                </Button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".csv,.xlsx,.xls"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => importInputRef.current?.click()}
                >
                  <Upload className="w-4 h-4" />
                  <span>Import</span>
                </Button>
                <Button variant="secondary" size="sm" onClick={handleDownloadTemplate}>
                  <span>Template CSV</span>
                </Button>
              </>
            )}

            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                filteredProducts.length
                  ? exportRowsToCSV(buildExportRows(), 'daftar_produk_sipmart.csv')
                  : onNotify('Belum ada produk untuk diexport.', 'error')
              }
            >
              <Download className="w-4 h-4" />
              <span>CSV</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                filteredProducts.length
                  ? exportRowsToExcel(buildExportRows(), 'Produk', 'daftar_produk_sipmart.xlsx')
                  : onNotify('Belum ada produk untuk diexport.', 'error')
              }
            >
              <Download className="w-4 h-4" />
              <span>Excel</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="w-4 h-4" />
              <span className="hidden sm:inline">Cetak</span>
            </Button>

            {canEdit && (
              <Button variant="primary" size="md" onClick={openCreateModal}>
                <Plus className="w-4 h-4" />
                <span>Tambah Produk</span>
              </Button>
            )}
          </div>
        </div>

        {/* Search + Category + Stock + Sort Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Cari nama, barcode, atau SKU..."
          />

          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-800 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">Semua Kategori</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as typeof stockFilter)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-800 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">Semua Kondisi Stok</option>
            <option value="available">Stok Aman</option>
            <option value="low">Stok Menipis</option>
            <option value="empty">Stok Habis (0)</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-800 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="name">Urutkan: Nama A–Z</option>
            <option value="stock_asc">Urutkan: Stok Terendah</option>
            <option value="price_desc">Urutkan: Harga Tertinggi</option>
            <option value="newest">Urutkan: Terbaru</option>
          </select>
        </div>
      </div>

      {/* Product List (Printable Area) */}
      <div
        id="print-area"
        className="print-report bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(20,36,58,0.04)]"
      >
        {filteredProducts.length === 0 ? (
          <EmptyState
            icon={Package}
            title="Belum ada data produk"
            description="Tambahkan produk secara manual, import CSV/Excel, atau ubah filter pencarian."
            action={
              canEdit ? (
                <Button variant="primary" size="sm" onClick={openCreateModal}>
                  <Plus className="w-4 h-4" />
                  <span>Tambah Produk</span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            {/* PC Multi-column Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-[#F5F7FB] text-xs font-semibold text-[#64748B]">
                    <th className="py-3 px-4">Produk</th>
                    <th className="py-3 px-4">Barcode / SKU</th>
                    <th className="py-3 px-4">Kategori</th>
                    <th className="py-3 px-4 text-right">Harga Beli</th>
                    <th className="py-3 px-4 text-right">Harga Jual</th>
                    <th className="py-3 px-4 text-right">Stok</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    {canEdit && <th className="no-print py-3 px-4 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginatedProducts.map((p) => (
                    <tr key={p.id} className="hover:bg-[#F5F7FB]/80 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-[#F5F7FB] overflow-hidden shrink-0 border border-slate-200">
                            <ProductImage blobId={p.imageBlobId} alt={p.name} />
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-[#14243A] truncate max-w-[240px]">
                              {p.name}
                            </div>
                            <div className="text-[11px] text-[#64748B]">
                              Diperbarui {formatDateTime(p.updatedAt, settings.dateFormat)}
                              {(p.units?.length || 0) > 0 &&
                                ` · ${(p.units?.length || 0) + 1} satuan`}
                              {(p.priceTiers?.length || 0) > 0 &&
                                ` · ${p.priceTiers?.length} tingkat harga`}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">
                        <div>{p.barcode || '-'}</div>
                        <div className="text-[#64748B]">{p.code}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {p.categoryName || 'Umum'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#64748B] tabular-nums">
                        {formatRupiah(p.buyPrice)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#14243A] tabular-nums">
                        <div>{formatRupiah(p.sellPrice)}</div>
                        <div className="text-[11px] font-normal text-[#64748B]">
                          per {p.unit}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        <span
                          className={`font-bold ${
                            p.stock <= 0
                              ? 'text-[#DC2626]'
                              : p.stock <= p.minStock
                              ? 'text-amber-700'
                              : 'text-[#14243A]'
                          }`}
                        >
                          {p.stock} {p.unit}
                        </span>
                        <div className="text-[11px] text-[#64748B]">Min {p.minStock}</div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => void handleToggleActive(p)}
                          className="cursor-pointer disabled:cursor-default"
                          title={canEdit ? 'Klik untuk ubah status aktif' : undefined}
                        >
                          <StatusBadge
                            tone={p.isActive ? 'success' : 'neutral'}
                            label={p.isActive ? 'Aktif' : 'Nonaktif'}
                            withIcon={false}
                          />
                        </button>
                      </td>
                      {canEdit && (
                        <td className="no-print py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              className="p-2 rounded-lg text-[#64748B] hover:text-[#2563EB] hover:bg-[#2563EB]/10 transition-colors cursor-pointer"
                              title="Edit Produk"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(p)}
                              className="p-2 rounded-lg text-[#64748B] hover:text-[#DC2626] hover:bg-[#DC2626]/10 transition-colors cursor-pointer"
                              title="Hapus Produk"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100">
              {paginatedProducts.map((p) => (
                <div key={p.id} className="p-3.5 flex items-start gap-3">
                  <div className="w-14 h-14 rounded-xl bg-[#F5F7FB] overflow-hidden shrink-0 border border-slate-200">
                    <ProductImage blobId={p.imageBlobId} alt={p.name} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-sm text-[#14243A] truncate">
                        {p.name}
                      </div>
                      <span
                        className={`text-xs font-bold font-mono shrink-0 ${
                          p.stock <= 0
                            ? 'text-[#DC2626]'
                            : p.stock <= p.minStock
                            ? 'text-amber-700'
                            : 'text-slate-700'
                        }`}
                      >
                        {p.stock} {p.unit}
                      </span>
                    </div>
                    <div className="text-xs text-[#64748B] mt-0.5">
                      {p.categoryName || 'Umum'} · {p.barcode || p.code}
                      {(p.units?.length || 0) > 0 && ` · ${(p.units?.length || 0) + 1} satuan`}
                    </div>
                    <div className="flex items-center justify-between mt-2">
                      <div className="text-sm font-bold font-mono text-[#14243A] tabular-nums">
                        {formatRupiah(p.sellPrice)}/{p.unit}
                      </div>
                      {canEdit && (
                        <div className="flex items-center gap-1.5">
                          <Button variant="secondary" size="sm" onClick={() => openEditModal(p)}>
                            Edit
                          </Button>
                          <Button variant="danger" size="sm" onClick={() => setDeleteTarget(p)}>
                            Hapus
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="no-print">
              <Pagination
                currentPage={page}
                totalItems={filteredProducts.length}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </div>

      {/* Create / Edit Product Modal (2 columns PC, 1 column mobile, Tabbed sections) */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? 'Edit Produk' : 'Tambah Produk Baru'}
        subtitle="Lengkapi informasi produk, stok, multi-satuan, dan harga bertingkat"
        maxWidthClass="sm:max-w-3xl"
        footer={
          <div className="flex items-center justify-end gap-2.5">
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              Batal
            </Button>
            <Button type="submit" form="product-form" variant="primary" disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan Produk'}
            </Button>
          </div>
        }
      >
        <div className="border-b border-slate-200 bg-[#F5F7FB] px-4 pt-3 flex items-center gap-1.5 overflow-x-auto thin-scrollbar">
          {[
            { id: 'info', label: '1. Info & Foto', icon: Package },
            { id: 'pricing', label: '2. Harga & Stok', icon: Tag },
            {
              id: 'units',
              label: `3. Multi-Satuan${productUnits.length ? ` (${productUnits.length})` : ''}`,
              icon: Layers,
            },
            {
              id: 'tiers',
              label: `4. Harga Bertingkat${priceTiers.length ? ` (${priceTiers.length})` : ''}`,
              icon: Tag,
            },
          ].map((t) => {
            const Icon = t.icon;
            const active = formTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setFormTab(t.id as ProductFormTab)}
                className={`min-h-[38px] px-3.5 py-2 rounded-t-xl text-xs font-semibold flex items-center gap-1.5 border-b-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[#2563EB] border-[#2563EB]'
                    : 'text-[#64748B] border-transparent hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        <form id="product-form" onSubmit={handleSaveProduct} className="p-5 space-y-4">
          {formError && (
            <div className="rounded-xl bg-[#DC2626]/10 border border-[#DC2626]/20 px-3.5 py-2.5 text-xs font-medium text-[#DC2626]">
              {formError}
            </div>
          )}

          {/* TAB 1: INFO & FOTO */}
          {formTab === 'info' && (
            <div className="space-y-4">
              <div className="flex items-center gap-4 rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5">
                <div className="w-20 h-20 rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0">
                  {previewUrl ? (
                    <img src={previewUrl} alt="Preview" className="w-full h-full object-cover" />
                  ) : (
                    <ProductImage blobId={imageBlobId} alt={name || 'Produk'} />
                  )}
                </div>
                <div className="space-y-1.5">
                  <label className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#14243A] cursor-pointer shadow-2xs">
                    <ImagePlus className="w-4 h-4 text-[#2563EB]" />
                    <span>Pilih Foto dari Perangkat</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageSelect}
                      className="hidden"
                    />
                  </label>
                  <p className="text-[11px] text-[#64748B]">
                    Foto dikompresi &amp; disimpan lokal (IndexedDB) agar tampil saat offline.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Produk *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Minyak Goreng 1L"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Barcode Utama
                  </label>
                  <input
                    type="text"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="Scan atau ketik barcode"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kode Produk / SKU
                  </label>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="Otomatis jika dikosongkan"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori
                  </label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  >
                    <option value="">Umum</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end pb-2">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="w-4 h-4 rounded border-slate-300 text-[#2563EB]"
                    />
                    <span className="text-xs font-semibold text-slate-800">
                      Produk aktif (tampil di Kasir)
                    </span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: HARGA & STOK */}
          {formTab === 'pricing' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Satuan Dasar *
                </label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="pcs, botol, kg, bungkus"
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Harga Beli / Modal (per {unit.trim() || 'pcs'})
                </label>
                <input
                  type="number"
                  min={0}
                  value={buyPrice}
                  onChange={(e) => setBuyPrice(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono text-slate-900 tabular-nums focus:border-[#2563EB] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Harga Jual Normal (per {unit.trim() || 'pcs'}) *
                </label>
                <input
                  type="number"
                  min={0}
                  value={sellPrice}
                  onChange={(e) => setSellPrice(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono font-bold text-[#14243A] tabular-nums focus:border-[#2563EB] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {editingId ? 'Stok Saat Ini' : 'Stok Awal'} ({unit.trim() || 'pcs'})
                </label>
                <input
                  type="number"
                  min={0}
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono text-slate-900 tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Stok Minimum Peringatan
                </label>
                <input
                  type="number"
                  min={0}
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm font-mono text-slate-900 tabular-nums focus:border-[#2563EB] focus:outline-none"
                />
              </div>

              {editingId && (
                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Catatan Perubahan Stok (Jika stok diubah)
                  </label>
                  <input
                    type="text"
                    value={stockReason}
                    onChange={(e) => setStockReason(e.target.value)}
                    placeholder="Contoh: Koreksi hitung fisik"
                    className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MULTI-SATUAN */}
          {formTab === 'units' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-[#14243A] uppercase tracking-wide">
                    Multi-Satuan Produk
                  </h4>
                  <p className="text-xs text-[#64748B]">
                    Satuan dasar: <strong>{unit.trim() || 'pcs'}</strong> (
                    {formatRupiah(Number(sellPrice) || 0)}). Tambah satuan lain mis. Pack, Dus, Karton.
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setProductUnits((prev) => [
                      ...prev,
                      {
                        id: generateId('unit'),
                        name: '',
                        code: '',
                        conversion: 12,
                        sellPrice: 0,
                        barcode: '',
                      },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5 text-[#2563EB]" />
                  <span>Tambah Satuan</span>
                </Button>
              </div>

              {productUnits.length === 0 ? (
                <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-4 text-xs text-[#64748B]">
                  Belum ada satuan tambahan. Klik &quot;Tambah Satuan&quot; jika produk ini juga dijual per Pack / Dus / Karton.
                </div>
              ) : (
                <div className="space-y-3">
                  {productUnits.map((u, idx) => (
                    <div
                      key={u.id}
                      className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#14243A]">
                          Satuan Tambahan #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setProductUnits((prev) => prev.filter((x) => x.id !== u.id));
                            setPriceTiers((prev) => prev.filter((t) => t.unitId !== u.id));
                          }}
                          className="text-xs font-semibold text-[#DC2626] hover:underline cursor-pointer"
                        >
                          Hapus Satuan
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                            Nama Satuan *
                          </label>
                          <input
                            type="text"
                            value={u.name}
                            onChange={(e) =>
                              setProductUnits((prev) =>
                                prev.map((x) =>
                                  x.id === u.id ? { ...x, name: e.target.value } : x
                                )
                              )
                            }
                            placeholder="Dus / Pack"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                            Kode Satuan
                          </label>
                          <input
                            type="text"
                            value={u.code}
                            onChange={(e) =>
                              setProductUnits((prev) =>
                                prev.map((x) =>
                                  x.id === u.id ? { ...x, code: e.target.value } : x
                                )
                              )
                            }
                            placeholder="DUS"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                            Isi ({unit.trim() || 'pcs'}) *
                          </label>
                          <input
                            type="number"
                            min={0.01}
                            step="any"
                            value={u.conversion}
                            onChange={(e) =>
                              setProductUnits((prev) =>
                                prev.map((x) =>
                                  x.id === u.id
                                    ? { ...x, conversion: Number(e.target.value) || 0 }
                                    : x
                                )
                              )
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                            Harga Jual (Rp) *
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={u.sellPrice}
                            onChange={(e) =>
                              setProductUnits((prev) =>
                                prev.map((x) =>
                                  x.id === u.id
                                    ? { ...x, sellPrice: Number(e.target.value) || 0 }
                                    : x
                                )
                              )
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                            required
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                          Barcode Satuan (Opsional — scan otomatis pilih satuan ini)
                        </label>
                        <input
                          type="text"
                          value={u.barcode}
                          onChange={(e) =>
                            setProductUnits((prev) =>
                              prev.map((x) =>
                                x.id === u.id ? { ...x, barcode: e.target.value } : x
                              )
                            )
                          }
                          placeholder="Barcode khusus dus/karton jika berbeda dari eceran"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: HARGA BERTINGKAT */}
          {formTab === 'tiers' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-[#14243A] uppercase tracking-wide">
                    Harga Bertingkat (Grosir / Distributor)
                  </h4>
                  <p className="text-xs text-[#64748B]">
                    Otomatis menerapkan harga berdasarkan jumlah pembelian per satuan.
                  </p>
                </div>
                <Button
                  variant="success"
                  size="sm"
                  onClick={() =>
                    setPriceTiers((prev) => [
                      ...prev,
                      {
                        id: generateId('tier'),
                        name: prev.length === 0 ? 'Harga Grosir' : 'Harga Distributor',
                        unitId: 'base',
                        unitName: unit.trim() || 'pcs',
                        minQty: 12,
                        maxQty: null,
                        price: Number(sellPrice) || 0,
                      },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Tingkat Harga</span>
                </Button>
              </div>

              {priceTiers.length === 0 ? (
                <div className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-4 text-xs text-[#64748B]">
                  Belum ada harga bertingkat. Produk menggunakan harga normal satuan.
                </div>
              ) : (
                <div className="space-y-3">
                  {priceTiers.map((tier, idx) => (
                    <div
                      key={tier.id}
                      className="rounded-xl bg-[#F5F7FB] border border-slate-200 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-[#14243A]">
                          Tingkat Harga #{idx + 1}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setPriceTiers((prev) => prev.filter((t) => t.id !== tier.id))
                          }
                          className="text-xs font-semibold text-[#DC2626] hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                            Nama Tingkat Harga *
                          </label>
                          <input
                            type="text"
                            value={tier.name}
                            onChange={(e) =>
                              setPriceTiers((prev) =>
                                prev.map((t) =>
                                  t.id === tier.id ? { ...t, name: e.target.value } : t
                                )
                              )
                            }
                            placeholder="Contoh: Harga Grosir"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                            Berlaku untuk Satuan
                          </label>
                          <select
                            value={tier.unitId}
                            onChange={(e) =>
                              setPriceTiers((prev) =>
                                prev.map((t) =>
                                  t.id === tier.id ? { ...t, unitId: e.target.value } : t
                                )
                              )
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs"
                          >
                            <option value="base">{unit.trim() || 'pcs'} (Satuan Dasar)</option>
                            {productUnits.map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name || 'Satuan Baru'} (1 = {u.conversion} {unit.trim() || 'pcs'})
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                            Min. Jumlah *
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={tier.minQty}
                            onChange={(e) =>
                              setPriceTiers((prev) =>
                                prev.map((t) =>
                                  t.id === tier.id
                                    ? { ...t, minQty: Number(e.target.value) || 1 }
                                    : t
                                )
                              )
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                            required
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                            Maks. Jumlah (Kosong = ∞)
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={tier.maxQty === null ? '' : tier.maxQty}
                            onChange={(e) => {
                              const v = e.target.value.trim();
                              setPriceTiers((prev) =>
                                prev.map((t) =>
                                  t.id === tier.id
                                    ? { ...t, maxQty: v === '' ? null : Number(v) || 1 }
                                    : t
                                )
                              );
                            }}
                            placeholder="Ke atas"
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#64748B] mb-1">
                            Harga / Satuan (Rp) *
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={tier.price}
                            onChange={(e) =>
                              setPriceTiers((prev) =>
                                prev.map((t) =>
                                  t.id === tier.id
                                    ? { ...t, price: Number(e.target.value) || 0 }
                                    : t
                                )
                              )
                            }
                            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                            required
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </form>
      </Modal>

      {/* Quick Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title="Kelola Kategori Produk"
        maxWidthClass="sm:max-w-md"
      >
        <div className="p-5 space-y-4">
          <form onSubmit={handleAddCategory} className="space-y-2.5">
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder="Nama kategori baru (mis. Sembako, Minuman)"
              className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              required
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={newCatDesc}
                onChange={(e) => setNewCatDesc(e.target.value)}
                placeholder="Keterangan singkat (opsional)"
                className="flex-1 min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 focus:border-[#2563EB] focus:outline-none"
              />
              <Button type="submit" variant="primary">
                Tambah
              </Button>
            </div>
          </form>

          <div className="divide-y divide-slate-100 max-h-60 overflow-y-auto thin-scrollbar border border-slate-200 rounded-xl">
            {categories.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#64748B]">
                Belum ada kategori ditambahkan.
              </div>
            ) : (
              categories.map((c) => (
                <div key={c.id} className="px-3.5 py-2.5 flex items-center justify-between">
                  <div>
                    <div className="text-sm font-semibold text-[#14243A]">{c.name}</div>
                    {c.description && (
                      <div className="text-xs text-[#64748B]">{c.description}</div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCategory(c.id)}
                    className="p-1.5 text-slate-400 hover:text-[#DC2626] cursor-pointer"
                    title="Hapus Kategori"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>

      {/* Delete Product Confirm */}
      <ConfirmModal
        open={!!deleteTarget}
        title="Hapus Produk?"
        message={`Apakah Anda yakin ingin menghapus "${deleteTarget?.name}" secara permanen dari database lokal?`}
        confirmLabel="Ya, Hapus"
        variant="danger"
        onConfirm={handleDeleteProduct}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
