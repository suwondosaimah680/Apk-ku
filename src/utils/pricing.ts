import type { PriceTier, Product, ProductUnit } from '../types/pos';

export interface ResolvedUnitOption {
  unitId: string;
  name: string;
  code: string;
  conversion: number;
  sellPrice: number;
  barcode: string;
  isBase: boolean;
}

export function getProductUnitOptions(product: Product): ResolvedUnitOption[] {
  const baseOption: ResolvedUnitOption = {
    unitId: 'base',
    name: product.unit || 'pcs',
    code: (product.unit || 'PCS').toUpperCase(),
    conversion: 1,
    sellPrice: product.sellPrice,
    barcode: product.barcode || '',
    isBase: true,
  };

  const extra: ResolvedUnitOption[] = (product.units || [])
    .filter((u) => u.name.trim() && u.conversion > 0)
    .map((u) => ({
      unitId: u.id,
      name: u.name.trim(),
      code: (u.code || u.name).trim().toUpperCase(),
      conversion: u.conversion,
      sellPrice: u.sellPrice,
      barcode: u.barcode || '',
      isBase: false,
    }));

  return [baseOption, ...extra];
}

export function resolveUnitOption(product: Product, unitId?: string): ResolvedUnitOption {
  const options = getProductUnitOptions(product);
  if (!unitId || unitId === 'base') return options[0];
  return options.find((o) => o.unitId === unitId) || options[0];
}

export function getTiersForUnit(product: Product, unitId: string): PriceTier[] {
  const unitOpt = resolveUnitOption(product, unitId);
  return (product.priceTiers || [])
    .filter(
      (t) =>
        t.unitId === unitOpt.unitId ||
        (t.unitName && t.unitName.toLowerCase() === unitOpt.name.toLowerCase())
    )
    .sort((a, b) => a.minQty - b.minQty);
}

export function resolveTieredPrice(params: {
  product: Product;
  unitId: string;
  qty: number;
  manualPrice?: number | null;
  manualTierName?: string | null;
}): {
  unitOption: ResolvedUnitOption;
  unitPrice: number;
  tierName: string;
  matchedTier: PriceTier | null;
  baseQty: number;
} {
  const { product, unitId, qty, manualPrice, manualTierName } = params;
  const unitOption = resolveUnitOption(product, unitId);
  const safeQty = Math.max(1, qty);
  const baseQty = safeQty * unitOption.conversion;

  if (manualPrice !== null && manualPrice !== undefined && manualPrice >= 0) {
    return {
      unitOption,
      unitPrice: manualPrice,
      tierName: manualTierName || 'Harga Manual',
      matchedTier: null,
      baseQty,
    };
  }

  const unitTiers = getTiersForUnit(product, unitOption.unitId);
  const matched = unitTiers.find(
    (t) => safeQty >= t.minQty && (t.maxQty === null || safeQty <= t.maxQty)
  );

  if (matched) {
    return {
      unitOption,
      unitPrice: matched.price,
      tierName: matched.name,
      matchedTier: matched,
      baseQty,
    };
  }

  return {
    unitOption,
    unitPrice: unitOption.sellPrice,
    tierName: unitOption.isBase ? 'Harga Normal' : `Harga ${unitOption.name}`,
    matchedTier: null,
    baseQty,
  };
}

export function validateUnitsAndTiers(
  baseSellPrice: number,
  units: ProductUnit[],
  priceTiers: PriceTier[]
): string | null {
  if (!Number.isFinite(baseSellPrice) || baseSellPrice < 0) {
    return 'Harga jual satuan dasar tidak boleh negatif.';
  }

  const seenUnitNames = new Set<string>();
  for (const u of units) {
    if (!u.name.trim()) {
      return 'Nama satuan tambahan wajib diisi.';
    }
    const key = u.name.trim().toLowerCase();
    if (seenUnitNames.has(key)) {
      return `Nama satuan "${u.name}" duplikat.`;
    }
    seenUnitNames.add(key);

    if (!Number.isFinite(u.conversion) || u.conversion <= 0) {
      return `Konversi satuan "${u.name}" harus lebih besar dari 0.`;
    }
    if (!Number.isFinite(u.sellPrice) || u.sellPrice < 0) {
      return `Harga jual satuan "${u.name}" tidak boleh negatif.`;
    }
  }

  // Group tiers by unitId to validate ranges and prevent overlaps
  const byUnit = new Map<string, PriceTier[]>();
  for (const tier of priceTiers) {
    if (!tier.name.trim()) {
      return 'Nama tingkat harga wajib diisi.';
    }
    if (!Number.isFinite(tier.minQty) || tier.minQty < 1) {
      return `Minimal pembelian pada "${tier.name}" harus minimal 1.`;
    }
    if (tier.maxQty !== null && (!Number.isFinite(tier.maxQty) || tier.maxQty < tier.minQty)) {
      return `Maksimal pembelian pada "${tier.name}" tidak boleh lebih kecil dari minimal pembelian (${tier.minQty}).`;
    }
    if (!Number.isFinite(tier.price) || tier.price < 0) {
      return `Harga pada tingkat "${tier.name}" tidak boleh negatif.`;
    }

    const list = byUnit.get(tier.unitId) || [];
    list.push(tier);
    byUnit.set(tier.unitId, list);
  }

  for (const [, list] of byUnit.entries()) {
    const sorted = [...list].sort((a, b) => a.minQty - b.minQty);
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const a = sorted[i];
        const b = sorted[j];
        const aMax = a.maxQty === null ? Number.POSITIVE_INFINITY : a.maxQty;
        const bMax = b.maxQty === null ? Number.POSITIVE_INFINITY : b.maxQty;
        if (a.minQty <= bMax && b.minQty <= aMax) {
          return `Rentang jumlah tingkat harga "${a.name}" (${a.minQty}–${
            a.maxQty ?? '∞'
          }) bertabrakan dengan "${b.name}" (${b.minQty}–${b.maxQty ?? '∞'}) pada satuan yang sama.`;
        }
      }
    }
  }

  return null;
}

export function findProductAndUnitByBarcode(
  products: Product[],
  codeOrBarcode: string
): { product: Product; unitId: string } | null {
  const q = codeOrBarcode.trim().toLowerCase();
  if (!q) return null;

  // Check unit-specific barcodes first so scanning a box barcode selects that unit!
  for (const p of products) {
    if (p.units && p.units.length > 0) {
      const matchedUnit = p.units.find(
        (u) => u.barcode && u.barcode.trim().toLowerCase() === q
      );
      if (matchedUnit) {
        return { product: p, unitId: matchedUnit.id };
      }
    }
  }

  // Fallback to base barcode or product code
  const baseMatch = products.find(
    (p) => p.barcode.toLowerCase() === q || p.code.toLowerCase() === q
  );
  if (baseMatch) {
    return { product: baseMatch, unitId: 'base' };
  }

  return null;
}
