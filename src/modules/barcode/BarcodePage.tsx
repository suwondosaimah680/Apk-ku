import React, { useState } from 'react';
import { CheckCircle2, Plus, ShoppingCart, AlertCircle, QrCode } from 'lucide-react';
import type { AppView, Product } from '../../types/pos';
import { formatRupiah } from '../../utils/format';
import {
  findProductAndUnitByBarcode,
  getProductUnitOptions,
  resolveTieredPrice,
} from '../../utils/pricing';
import { getCartDraft, saveCartDraft } from '../../db/database';
import { CameraBarcodeScanner } from '../../components/CameraBarcodeScanner';
import { ProductImage } from '../../components/ProductImage';
import { Button, EmptyState } from '../../components/ui';

interface BarcodePageProps {
  products: Product[];
  onNavigate: (view: AppView) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export const BarcodePage: React.FC<BarcodePageProps> = ({
  products,
  onNavigate,
  onNotify,
}) => {
  const [lastScannedCode, setLastScannedCode] = useState<string>('');
  const [matchedProduct, setMatchedProduct] = useState<Product | null>(null);
  const [selectedUnitId, setSelectedUnitId] = useState<string>('base');
  const [notFound, setNotFound] = useState(false);

  const handleScanCode = (rawCode: string) => {
    const code = rawCode.trim();
    setLastScannedCode(code);
    const match = findProductAndUnitByBarcode(products, code);
    if (match) {
      setMatchedProduct(match.product);
      setSelectedUnitId(match.unitId);
      setNotFound(false);
    } else {
      setMatchedProduct(null);
      setSelectedUnitId('base');
      setNotFound(true);
      onNotify(`Barcode "${code}" tidak ditemukan di database.`, 'error');
    }
  };

  const handleAddMatchedToCart = async (goToKasir: boolean) => {
    if (!matchedProduct) return;
    if (!matchedProduct.isActive) {
      onNotify(`Produk "${matchedProduct.name}" sedang dinonaktifkan.`, 'error');
      return;
    }
    if (matchedProduct.stock <= 0) {
      onNotify(`Stok "${matchedProduct.name}" habis.`, 'error');
      return;
    }

    const draft = await getCartDraft();
    const items = [...(draft.items || [])];
    const idx = items.findIndex(
      (i) => i.productId === matchedProduct.id && (i.unitId || 'base') === selectedUnitId
    );

    const usedOtherBase = items
      .filter(
        (i) => !(i.productId === matchedProduct.id && (i.unitId || 'base') === selectedUnitId)
      )
      .filter((i) => i.productId === matchedProduct.id)
      .reduce((s, i) => s + i.qty * (i.conversion || 1), 0);

    if (idx >= 0) {
      const nextQty = items[idx].qty + 1;
      const resolved = resolveTieredPrice({
        product: matchedProduct,
        unitId: selectedUnitId,
        qty: nextQty,
      });
      if (usedOtherBase + resolved.baseQty > matchedProduct.stock) {
        onNotify(`Stok maksimal ${matchedProduct.stock} ${matchedProduct.unit}.`, 'error');
        return;
      }
      items[idx] = {
        ...items[idx],
        qty: nextQty,
        baseQty: resolved.baseQty,
        sellPrice: resolved.unitPrice,
        tierName: resolved.tierName,
        maxStock: matchedProduct.stock,
      };
    } else {
      const resolved = resolveTieredPrice({
        product: matchedProduct,
        unitId: selectedUnitId,
        qty: 1,
      });
      if (usedOtherBase + resolved.baseQty > matchedProduct.stock) {
        onNotify(
          `Stok tidak cukup untuk 1 ${resolved.unitOption.name} (${resolved.baseQty} ${matchedProduct.unit}).`,
          'error'
        );
        return;
      }
      items.push({
        productId: matchedProduct.id,
        barcode: resolved.unitOption.barcode || matchedProduct.barcode,
        code: matchedProduct.code,
        name: matchedProduct.name,
        unitId: resolved.unitOption.unitId,
        unit: resolved.unitOption.name,
        baseUnit: matchedProduct.unit,
        conversion: resolved.unitOption.conversion,
        baseQty: resolved.baseQty,
        sellPrice: resolved.unitPrice,
        buyPrice: matchedProduct.buyPrice,
        qty: 1,
        discountAmount: 0,
        tierName: resolved.tierName,
        manualPrice: null,
        manualTierName: null,
        maxStock: matchedProduct.stock,
        imageBlobId: matchedProduct.imageBlobId,
      });
    }

    await saveCartDraft({
      items,
      txDiscountType: draft.txDiscountType || 'amount',
      txDiscountValue: draft.txDiscountValue || 0,
    });
    onNotify(`"${matchedProduct.name}" masuk ke keranjang kasir.`);
    if (goToKasir) {
      onNavigate('kasir');
    }
  };

  const resolvedPreview = matchedProduct
    ? resolveTieredPrice({ product: matchedProduct, unitId: selectedUnitId, qty: 1 })
    : null;
  const unitOptions = matchedProduct ? getProductUnitOptions(matchedProduct) : [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Scanner Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] space-y-4">
        <div>
          <h2 className="text-lg font-bold text-[#14243A]">Scan & Cari Barcode</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Mendukung barcode produk utama maupun barcode khusus satuan (Dus / Pack / Karton).
          </p>
        </div>

        <CameraBarcodeScanner active={true} onDetected={handleScanCode} />
      </div>

      {/* Result Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-[0_1px_2px_rgba(20,36,58,0.04)] flex flex-col">
        <h3 className="text-sm font-bold text-[#14243A] mb-3">Hasil Pembacaan Barcode</h3>

        {!lastScannedCode && (
          <div className="flex-1 flex items-center justify-center">
            <EmptyState
              icon={QrCode}
              title="Siap Memindai Barcode"
              description="Arahkan kamera ke barcode produk atau ketik kode barcode di kolom scanner."
            />
          </div>
        )}

        {lastScannedCode && notFound && (
          <div className="rounded-2xl border border-[#DC2626]/25 bg-[#DC2626]/8 p-5 space-y-3">
            <div className="flex items-center gap-2 text-[#DC2626] font-bold text-sm">
              <AlertCircle className="w-5 h-5" />
              <span>Barcode Tidak Ditemukan</span>
            </div>
            <p className="text-xs text-slate-800">
              Kode <span className="font-mono font-bold">{lastScannedCode}</span> belum terdaftar di database produk perangkat ini.
            </p>
            <Button variant="primary" size="sm" onClick={() => onNavigate('produk')}>
              Daftarkan di Menu Produk
            </Button>
          </div>
        )}

        {matchedProduct && resolvedPreview && (
          <div className="rounded-2xl border border-slate-200 bg-[#F5F7FB] p-4 space-y-4">
            <div className="flex items-start gap-4">
              <div className="w-20 h-20 rounded-xl bg-white border border-slate-200 overflow-hidden shrink-0">
                <ProductImage blobId={matchedProduct.imageBlobId} alt={matchedProduct.name} />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#16A34A] mb-1">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Produk Ditemukan</span>
                </div>
                <h4 className="text-base font-bold text-[#14243A]">{matchedProduct.name}</h4>
                <div className="text-xs text-[#64748B] font-mono mt-0.5">
                  Barcode: {resolvedPreview.unitOption.barcode || matchedProduct.barcode || '-'} · Kode: {matchedProduct.code}
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <div>
                    <span className="text-lg font-bold font-mono text-[#14243A]">
                      {formatRupiah(resolvedPreview.unitPrice)}
                    </span>
                    <span className="text-xs text-[#64748B] ml-1">
                      /{resolvedPreview.unitOption.name}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-bold font-mono ${
                      matchedProduct.stock <= 0 ? 'text-[#DC2626]' : 'text-slate-700'
                    }`}
                  >
                    Stok: {matchedProduct.stock} {matchedProduct.unit}
                  </span>
                </div>
              </div>
            </div>

            {unitOptions.length > 1 && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Pilih Satuan
                </label>
                <div className="flex flex-wrap gap-2">
                  {unitOptions.map((u) => (
                    <button
                      key={u.unitId}
                      type="button"
                      onClick={() => setSelectedUnitId(u.unitId)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                        selectedUnitId === u.unitId
                          ? 'bg-[#2563EB] border-[#2563EB] text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {u.name} · {formatRupiah(u.sellPrice)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <Button
                variant="success"
                size="lg"
                disabled={matchedProduct.stock <= 0}
                onClick={() => void handleAddMatchedToCart(false)}
              >
                <Plus className="w-4 h-4" />
                <span>Tambah ke Keranjang</span>
              </Button>
              <Button
                variant="primary"
                size="lg"
                disabled={matchedProduct.stock <= 0}
                onClick={() => void handleAddMatchedToCart(true)}
              >
                <ShoppingCart className="w-4 h-4" />
                <span>Tambah & Buka Kasir</span>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
