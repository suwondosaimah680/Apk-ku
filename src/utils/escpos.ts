import type { StoreSettings, ThermalPaperWidth, Transaction } from '../types/pos';
import { formatDateTime, formatRupiah } from './format';

// ESC/POS byte constants
const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

const CMD_INIT = [ESC, 0x40]; // ESC @
const CMD_ALIGN_LEFT = [ESC, 0x61, 0x00];
const CMD_ALIGN_CENTER = [ESC, 0x61, 0x01];
const CMD_BOLD_ON = [ESC, 0x45, 0x01];
const CMD_BOLD_OFF = [ESC, 0x45, 0x00];
const CMD_SIZE_NORMAL = [GS, 0x21, 0x00];
const CMD_SIZE_DOUBLE_HEIGHT = [GS, 0x21, 0x01];
const CMD_CUT_PARTIAL = [GS, 0x56, 0x42, 0x00]; // GS V B 0

function encodeAscii(str: string): number[] {
  const normalized = str
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e\n]/g, ' ');
  const bytes: number[] = [];
  for (let i = 0; i < normalized.length; i++) {
    bytes.push(normalized.charCodeAt(i) & 0xff);
  }
  return bytes;
}

function getCols(paperWidth: ThermalPaperWidth): number {
  return paperWidth === '80mm' ? 48 : 32;
}

function padTwoCol(left: string, right: string, cols: number): string {
  const cleanLeft = left.trim();
  const cleanRight = right.trim();
  const spaceCount = cols - cleanLeft.length - cleanRight.length;
  if (spaceCount >= 1) {
    return `${cleanLeft}${' '.repeat(spaceCount)}${cleanRight}`;
  }
  const maxLeft = Math.max(4, cols - cleanRight.length - 1);
  const clippedLeft = cleanLeft.slice(0, maxLeft);
  const gap = Math.max(1, cols - clippedLeft.length - cleanRight.length);
  return `${clippedLeft}${' '.repeat(gap)}${cleanRight}`;
}

function wrapText(text: string, cols: number): string[] {
  const lines: string[] = [];
  const paragraphs = text.split(/\r?\n/);
  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let cur = '';
    for (const w of words) {
      if (!cur) {
        cur = w;
      } else if (cur.length + 1 + w.length <= cols) {
        cur += ` ${w}`;
      } else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

/**
 * Convert an image URL (store logo blob URL or local /icon.svg) into ESC/POS
 * GS v 0 monochrome raster bitmap bytes. Returns empty array if canvas fails.
 */
export async function imageUrlToEscPosRaster(
  imageUrl: string,
  maxWidthPx = 180
): Promise<number[]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const aspect = img.height / Math.max(1, img.width);
        const rawW = Math.min(maxWidthPx, img.width || maxWidthPx);
        const width = Math.max(8, Math.floor(rawW / 8) * 8);
        const height = Math.max(8, Math.min(140, Math.round(width * aspect)));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve([]);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const imgData = ctx.getImageData(0, 0, width, height).data;
        const bytesPerRow = width / 8;
        const raster: number[] = [
          GS,
          0x76,
          0x30,
          0x00,
          bytesPerRow & 0xff,
          (bytesPerRow >> 8) & 0xff,
          height & 0xff,
          (height >> 8) & 0xff,
        ];

        for (let y = 0; y < height; y++) {
          for (let bx = 0; bx < bytesPerRow; bx++) {
            let byte = 0;
            for (let bit = 0; bit < 8; bit++) {
              const x = bx * 8 + bit;
              const idx = (y * width + x) * 4;
              const r = imgData[idx];
              const g = imgData[idx + 1];
              const b = imgData[idx + 2];
              const a = imgData[idx + 3];
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              // Dark opaque pixels print as black dots
              if (a > 80 && lum < 170) {
                byte |= 1 << (7 - bit);
              }
            }
            raster.push(byte);
          }
        }
        raster.push(LF);
        resolve(raster);
      } catch {
        resolve([]);
      }
    };
    img.onerror = () => resolve([]);
    img.src = imageUrl;
  });
}

class EscPosBuilder {
  private buf: number[] = [];

  raw(bytes: number[]): this {
    this.buf.push(...bytes);
    return this;
  }

  line(text = ''): this {
    if (text) this.buf.push(...encodeAscii(text));
    this.buf.push(LF);
    return this;
  }

  divider(cols: number, ch = '-'): this {
    return this.line(ch.repeat(cols));
  }

  build(): Uint8Array {
    return new Uint8Array(this.buf);
  }
}

export async function buildReceiptEscPos(params: {
  transaction: Transaction;
  settings: StoreSettings;
  logoUrl?: string | null;
  paperWidth?: ThermalPaperWidth;
  printLogo?: boolean;
  autoCut?: boolean;
}): Promise<Uint8Array> {
  const {
    transaction,
    settings,
    logoUrl,
    paperWidth = settings.thermalPaperWidth || '58mm',
    printLogo = settings.printerPrintLogo ?? true,
    autoCut = settings.printerAutoCut ?? true,
  } = params;

  const cols = getCols(paperWidth);
  const esc = new EscPosBuilder();

  esc.raw(CMD_INIT).raw(CMD_ALIGN_CENTER);

  if (printLogo) {
    const targetLogo = logoUrl || '/icon.svg';
    const maxW = paperWidth === '80mm' ? 224 : 152;
    const raster = await imageUrlToEscPosRaster(targetLogo, maxW);
    if (raster.length > 0) {
      esc.raw(raster);
    }
  }

  esc
    .raw(CMD_BOLD_ON)
    .raw(CMD_SIZE_DOUBLE_HEIGHT)
    .line((settings.storeName || 'SIP MART').toUpperCase())
    .raw(CMD_SIZE_NORMAL)
    .raw(CMD_BOLD_OFF);

  if (settings.storeAddress) {
    for (const l of wrapText(settings.storeAddress, cols)) esc.line(l);
  }
  if (settings.storePhone) {
    esc.line(`Telp: ${settings.storePhone}`);
  }

  esc.raw(CMD_ALIGN_LEFT).divider(cols);

  esc.line(padTwoCol('No. Struk', transaction.txNumber, cols));
  esc.line(padTwoCol('Tanggal', formatDateTime(transaction.createdAt, settings.dateFormat), cols));
  esc.line(padTwoCol('Kasir', transaction.cashierName, cols));
  if (transaction.customerName && transaction.customerName !== 'Pelanggan Umum') {
    esc.line(padTwoCol('Pelanggan', transaction.customerName, cols));
  }

  if (transaction.status === 'cancelled') {
    esc.raw(CMD_ALIGN_CENTER).raw(CMD_BOLD_ON).line('*** TRANSAKSI DIBATALKAN ***').raw(CMD_BOLD_OFF).raw(CMD_ALIGN_LEFT);
  }

  esc.divider(cols);

  // Items
  for (const item of transaction.items) {
    for (const nameLine of wrapText(item.name, cols)) {
      esc.raw(CMD_BOLD_ON).line(nameLine).raw(CMD_BOLD_OFF);
    }
    const qtyPrice = `${item.qty} ${item.unit} x ${formatRupiah(item.sellPrice)}`;
    const lineGross = formatRupiah(item.sellPrice * item.qty);
    esc.line(padTwoCol(qtyPrice, lineGross, cols));

    const conv = item.conversion ?? 1;
    const baseQty = item.baseQty ?? item.qty * conv;
    const showTier =
      item.tierName &&
      item.tierName !== 'Harga Normal' &&
      item.tierName !== `Harga ${item.unit}`;

    if (conv > 1 || showTier) {
      const notes: string[] = [];
      if (conv > 1) notes.push(`Isi ${baseQty} ${item.baseUnit || ''}`);
      if (showTier) notes.push(item.tierName || '');
      esc.line(`  ${notes.join(' · ')}`.slice(0, cols));
    }

    if (item.discountAmount > 0) {
      esc.line(padTwoCol('  Diskon item', `-${formatRupiah(item.discountAmount)}`, cols));
    }
  }

  esc.divider(cols);

  esc.line(padTwoCol(`Subtotal (${transaction.itemCount} item)`, formatRupiah(transaction.subtotal), cols));
  if (transaction.txDiscountAmount > 0) {
    esc.line(padTwoCol('Diskon Nota', `-${formatRupiah(transaction.txDiscountAmount)}`, cols));
  }
  if (transaction.taxEnabled && transaction.taxAmount > 0) {
    esc.line(padTwoCol(`Pajak (${transaction.taxRate}%)`, formatRupiah(transaction.taxAmount), cols));
  }

  esc
    .raw(CMD_BOLD_ON)
    .line(padTwoCol('TOTAL', formatRupiah(transaction.total), cols))
    .raw(CMD_BOLD_OFF)
    .divider(cols);

  esc.line(padTwoCol('Metode', transaction.paymentMethodLabel, cols));
  esc.line(padTwoCol('Bayar', formatRupiah(transaction.amountPaid), cols));
  esc.line(padTwoCol('Kembali', formatRupiah(transaction.changeAmount), cols));
  if (transaction.transferRef) {
    esc.line(padTwoCol('Ref', transaction.transferRef, cols));
  }

  esc.divider(cols).raw(CMD_ALIGN_CENTER);
  const footerText = settings.receiptFooter || 'Terima kasih telah berbelanja di SIP MART!';
  for (const l of wrapText(footerText, cols)) {
    esc.line(l);
  }
  esc.line('').line('').line('');

  if (autoCut) {
    esc.raw(CMD_CUT_PARTIAL);
  }

  return esc.build();
}

export async function buildTestReceiptEscPos(params: {
  settings: StoreSettings;
  logoUrl?: string | null;
  printerName?: string | null;
  paperWidth?: ThermalPaperWidth;
  printLogo?: boolean;
  autoCut?: boolean;
}): Promise<Uint8Array> {
  const {
    settings,
    logoUrl,
    printerName,
    paperWidth = settings.thermalPaperWidth || '58mm',
    printLogo = settings.printerPrintLogo ?? true,
    autoCut = settings.printerAutoCut ?? true,
  } = params;

  const cols = getCols(paperWidth);
  const esc = new EscPosBuilder();

  esc.raw(CMD_INIT).raw(CMD_ALIGN_CENTER);

  if (printLogo) {
    const raster = await imageUrlToEscPosRaster(logoUrl || '/icon.svg', paperWidth === '80mm' ? 224 : 152);
    if (raster.length > 0) esc.raw(raster);
  }

  esc
    .raw(CMD_BOLD_ON)
    .raw(CMD_SIZE_DOUBLE_HEIGHT)
    .line((settings.storeName || 'SIP MART').toUpperCase())
    .raw(CMD_SIZE_NORMAL)
    .raw(CMD_BOLD_OFF);

  if (settings.storeAddress) {
    for (const l of wrapText(settings.storeAddress, cols)) esc.line(l);
  }

  esc.raw(CMD_ALIGN_LEFT).divider(cols);
  esc.raw(CMD_ALIGN_CENTER).raw(CMD_BOLD_ON).line('TES CETAK PRINTER THERMAL').raw(CMD_BOLD_OFF).raw(CMD_ALIGN_LEFT);
  esc.divider(cols);
  esc.line(padTwoCol('Ukuran Kertas', paperWidth, cols));
  esc.line(padTwoCol('Lebar Baris', `${cols} karakter`, cols));
  esc.line(padTwoCol('Printer', printerName || 'Bluetooth Thermal', cols));
  esc.line(padTwoCol('Waktu Tes', formatDateTime(new Date().toISOString(), settings.dateFormat), cols));
  esc.divider(cols);
  esc.line(padTwoCol('1x Contoh Produk A', formatRupiah(12500), cols));
  esc.line(padTwoCol('2x Contoh Produk B', formatRupiah(25000), cols));
  esc.divider(cols);
  esc.raw(CMD_BOLD_ON).line(padTwoCol('TOTAL PERCOBAAN', formatRupiah(37500), cols)).raw(CMD_BOLD_OFF);
  esc.divider(cols).raw(CMD_ALIGN_CENTER);
  esc.line('Koneksi ESC/POS berhasil!');
  esc.line(settings.receiptFooter || 'Terima kasih!');
  esc.line('').line('').line('');

  if (autoCut) esc.raw(CMD_CUT_PARTIAL);

  return esc.build();
}

export function repeatEscPosBuffer(chunk: Uint8Array, copies: number): Uint8Array {
  const safeCopies = Math.max(1, Math.min(5, Math.floor(copies)));
  if (safeCopies === 1) return chunk;
  const out = new Uint8Array(chunk.length * safeCopies);
  for (let i = 0; i < safeCopies; i++) {
    out.set(chunk, i * chunk.length);
  }
  return out;
}
