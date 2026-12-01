import type { BluetoothPrinterType } from '../types/pos';

// Known GATT Service & Characteristic UUIDs for BLE thermal receipt printers
const BLE_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // Generic Thermal Printer Service
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2', // Star / ESC-POS BLE Service
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // ISSC Transparent UART
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART Service
  '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-10 / Serial BLE
  '0000ae30-0000-1000-8000-00805f9b34fb', // Common Chinese 58mm BLE printer
];

export type PrinterConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'bluetooth_off'
  | 'permission_denied'
  | 'not_found'
  | 'print_error'
  | 'print_success';

export interface DiscoveredPrinter {
  id: string;
  name: string;
  address?: string;
  transport: 'capacitor_spp' | 'capacitor_ble' | 'web_ble';
}

export interface PrinterRuntimeSnapshot {
  state: PrinterConnectionState;
  connectedPrinter: DiscoveredPrinter | null;
  discoveredList: DiscoveredPrinter[];
  statusMessage: string;
  lastError: string | null;
  environment: 'capacitor_android' | 'web_bluetooth' | 'unsupported_browser';
  webBluetoothSupported: boolean;
  capacitorBridgeAvailable: boolean;
}

interface NativePrinterPlugin {
  scanPrinters?: (opts?: { type?: string }) => Promise<{
    printers: Array<{ id: string; name: string; address: string; type: 'classic_spp' | 'ble' }>;
  }>;
  connectPrinter?: (opts: { id?: string; address: string; type?: string }) => Promise<{
    connected: boolean;
    name: string;
    address: string;
  }>;
  disconnectPrinter?: () => Promise<void>;
  writeEscPosBase64?: (opts: { base64: string }) => Promise<{ bytesWritten: number }>;
  getPrinterStatus?: () => Promise<{
    bluetoothEnabled: boolean;
    permissionGranted: boolean;
    connected: boolean;
    printerName?: string;
    printerAddress?: string;
  }>;
}

function getNativePlugin(): NativePrinterPlugin | null {
  const cap = (
    window as unknown as {
      Capacitor?: {
        isNativePlatform?: () => boolean;
        Plugins?: { SipMartBluetoothPrinter?: NativePrinterPlugin };
      };
    }
  ).Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.SipMartBluetoothPrinter) {
    return cap.Plugins.SipMartBluetoothPrinter;
  }
  return null;
}

interface WebBluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<WebBluetoothGattServerLike>;
    disconnect: () => void;
  };
  addEventListener?: (type: string, cb: () => void) => void;
}

interface WebBluetoothGattServerLike {
  connected: boolean;
  getPrimaryServices: () => Promise<WebBluetoothServiceLike[]>;
}

interface WebBluetoothServiceLike {
  getCharacteristics: () => Promise<WebBluetoothCharacteristicLike[]>;
}

interface WebBluetoothCharacteristicLike {
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
  };
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface NavigatorBluetoothLike {
  getAvailability?: () => Promise<boolean>;
  getDevices?: () => Promise<WebBluetoothDeviceLike[]>;
  requestDevice: (options: {
    filters?: Array<{ services?: string[]; namePrefix?: string }>;
    acceptAllDevices?: boolean;
    optionalServices?: string[];
  }) => Promise<WebBluetoothDeviceLike>;
}

function getWebBluetooth(): NavigatorBluetoothLike | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as unknown as { bluetooth?: NavigatorBluetoothLike };
  return nav.bluetooth || null;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

class BluetoothPrinterService {
  private snapshot: PrinterRuntimeSnapshot;
  private listeners = new Set<(snap: PrinterRuntimeSnapshot) => void>();
  private bleDevice: WebBluetoothDeviceLike | null = null;
  private bleChar: WebBluetoothCharacteristicLike | null = null;

  constructor() {
    const native = getNativePlugin();
    const webBle = getWebBluetooth();
    this.snapshot = {
      state: 'disconnected',
      connectedPrinter: null,
      discoveredList: [],
      statusMessage: 'Printer tidak terhubung',
      lastError: null,
      environment: native
        ? 'capacitor_android'
        : webBle
        ? 'web_bluetooth'
        : 'unsupported_browser',
      webBluetoothSupported: !!webBle,
      capacitorBridgeAvailable: !!native,
    };
  }

  getSnapshot(): PrinterRuntimeSnapshot {
    return this.snapshot;
  }

  subscribe(listener: (snap: PrinterRuntimeSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(partial: Partial<PrinterRuntimeSnapshot>) {
    const native = getNativePlugin();
    const webBle = getWebBluetooth();
    this.snapshot = {
      ...this.snapshot,
      ...partial,
      environment: native
        ? 'capacitor_android'
        : webBle
        ? 'web_bluetooth'
        : 'unsupported_browser',
      webBluetoothSupported: !!webBle,
      capacitorBridgeAvailable: !!native,
    };
    this.listeners.forEach((fn) => fn(this.snapshot));
  }

  async checkEnvironment(): Promise<PrinterRuntimeSnapshot> {
    const native = getNativePlugin();
    if (native?.getPrinterStatus) {
      try {
        const res = await native.getPrinterStatus();
        if (!res.permissionGranted) {
          this.emit({
            state: 'permission_denied',
            statusMessage: 'Izin Bluetooth belum diberikan pada perangkat Android.',
            lastError: 'Izin BLUETOOTH_CONNECT / BLUETOOTH_SCAN belum aktif.',
          });
          return this.snapshot;
        }
        if (!res.bluetoothEnabled) {
          this.emit({
            state: 'bluetooth_off',
            statusMessage: 'Bluetooth belum aktif pada perangkat.',
            lastError: 'Aktifkan Bluetooth terlebih dahulu.',
          });
          return this.snapshot;
        }
        if (res.connected && res.printerAddress) {
          this.emit({
            state: 'connected',
            connectedPrinter: {
              id: res.printerAddress,
              name: res.printerName || 'Printer Bluetooth',
              address: res.printerAddress,
              transport: 'capacitor_spp',
            },
            statusMessage: `Printer terhubung: ${res.printerName || res.printerAddress}`,
            lastError: null,
          });
        }
      } catch (err) {
        this.emit({
          state: 'disconnected',
          lastError: err instanceof Error ? err.message : 'Gagal memeriksa status Bluetooth native.',
        });
      }
      return this.snapshot;
    }

    const webBle = getWebBluetooth();
    if (webBle?.getAvailability) {
      try {
        const available = await webBle.getAvailability();
        if (!available) {
          this.emit({
            state: 'bluetooth_off',
            statusMessage: 'Bluetooth belum aktif atau adapter Bluetooth tidak tersedia.',
            lastError: 'Perangkat tidak mendeteksi radio Bluetooth aktif.',
          });
          return this.snapshot;
        }
      } catch {
        // Ignore if getAvailability is restricted
      }
    }

    return this.snapshot;
  }

  async searchAndConnect(printerType: BluetoothPrinterType): Promise<DiscoveredPrinter | null> {
    if (printerType === 'system_print') {
      this.emit({
        state: 'disconnected',
        statusMessage: 'Mode Cetak Sistem OS/Browser aktif (menggunakan dialog cetak perangkat).',
        lastError: null,
      });
      return null;
    }

    const native = getNativePlugin();
    if (native) {
      return this.scanNativeAndroid(native, printerType);
    }

    if (printerType === 'classic_spp') {
      this.emit({
        state: 'print_error',
        statusMessage: 'Bluetooth Classic SPP tidak didukung langsung oleh browser PWA.',
        lastError:
          'Browser Chrome hanya mendukung BLE (Bluetooth Low Energy) via Web Bluetooth API. Untuk printer Bluetooth Classic SPP (RFCOMM), jalankan aplikasi sebagai APK Android (Capacitor) atau pilih mode BLE / Cetak Sistem.',
      });
      return null;
    }

    const webBle = getWebBluetooth();
    if (!webBle) {
      this.emit({
        state: 'print_error',
        statusMessage: 'Browser ini tidak mendukung Web Bluetooth API.',
        lastError:
          'Gunakan Google Chrome / Microsoft Edge di Windows atau Android (HTTPS), atau gunakan APK Android dengan plugin native.',
      });
      return null;
    }

    if (webBle.getAvailability) {
      try {
        const avail = await webBle.getAvailability();
        if (!avail) {
          this.emit({
            state: 'bluetooth_off',
            statusMessage: 'Bluetooth belum aktif pada perangkat.',
            lastError: 'Nyalakan Bluetooth di PC/HP Anda lalu coba lagi.',
          });
          return null;
        }
      } catch {
        // continue to requestDevice
      }
    }

    this.emit({
      state: 'connecting',
      statusMessage: 'Mencari printer Bluetooth BLE terdekat...',
      lastError: null,
    });

    try {
      const device = await webBle.requestDevice({
        acceptAllDevices: true,
        optionalServices: BLE_PRINTER_SERVICES,
      });

      return await this.connectWebBleDevice(device);
    } catch (err) {
      const domName = err instanceof Error ? err.name : '';
      const msg = err instanceof Error ? err.message : String(err);

      if (domName === 'NotAllowedError' || domName === 'SecurityError') {
        this.emit({
          state: 'permission_denied',
          statusMessage: 'Izin Bluetooth belum diberikan.',
          lastError: 'Berikan izin akses Bluetooth pada browser lalu coba hubungkan kembali.',
        });
      } else if (domName === 'NotFoundError') {
        this.emit({
          state: 'not_found',
          statusMessage: 'Printer tidak ditemukan atau pencarian dibatalkan.',
          lastError: 'Pastikan printer thermal menyala, dalam jangkauan, dan mendukung BLE.',
        });
      } else if (/bluetooth.*off|adapter.*not.*available/i.test(msg)) {
        this.emit({
          state: 'bluetooth_off',
          statusMessage: 'Bluetooth belum aktif.',
          lastError: msg,
        });
      } else {
        this.emit({
          state: 'print_error',
          statusMessage: 'Gagal menghubungkan ke printer Bluetooth.',
          lastError: msg,
        });
      }
      return null;
    }
  }

  private async connectWebBleDevice(device: WebBluetoothDeviceLike): Promise<DiscoveredPrinter> {
    if (!device.gatt) {
      throw new Error('Perangkat Bluetooth ini tidak mendukung koneksi GATT.');
    }

    this.emit({
      state: 'connecting',
      statusMessage: `Menghubungkan ke ${device.name || 'Printer BLE'}...`,
      lastError: null,
    });

    const server = await device.gatt.connect();
    const services = await server.getPrimaryServices();

    let writableChar: WebBluetoothCharacteristicLike | null = null;
    for (const svc of services) {
      const chars = await svc.getCharacteristics();
      for (const ch of chars) {
        if (ch.properties.writeWithoutResponse || ch.properties.write) {
          writableChar = ch;
          break;
        }
      }
      if (writableChar) break;
    }

    if (!writableChar) {
      device.gatt.disconnect();
      throw new Error(
        'Printer tidak menyediakan GATT characteristic tulis (Kemungkinan printer hanya mendukung Bluetooth Classic SPP, bukan BLE).'
      );
    }

    device.addEventListener?.('gattserverdisconnected', () => {
      this.bleChar = null;
      this.emit({
        state: 'disconnected',
        connectedPrinter: null,
        statusMessage: 'Koneksi printer terputus.',
      });
    });

    this.bleDevice = device;
    this.bleChar = writableChar;

    const info: DiscoveredPrinter = {
      id: device.id,
      name: device.name || 'Printer BLE',
      transport: 'web_ble',
    };

    this.emit({
      state: 'connected',
      connectedPrinter: info,
      discoveredList: [info],
      statusMessage: `Printer terhubung: ${info.name}`,
      lastError: null,
    });

    return info;
  }

  private async scanNativeAndroid(
    native: NativePrinterPlugin,
    printerType: BluetoothPrinterType
  ): Promise<DiscoveredPrinter | null> {
    this.emit({
      state: 'connecting',
      statusMessage: 'Memindai printer Bluetooth Android...',
      lastError: null,
    });

    try {
      const res = await native.scanPrinters?.({ type: printerType });
      const list: DiscoveredPrinter[] = (res?.printers || []).map((p) => ({
        id: p.id || p.address,
        name: p.name || 'Printer Thermal',
        address: p.address,
        transport: p.type === 'ble' ? 'capacitor_ble' : 'capacitor_spp',
      }));

      if (list.length === 0) {
        this.emit({
          state: 'not_found',
          discoveredList: [],
          statusMessage: 'Printer tidak ditemukan.',
          lastError: 'Pasangkan (Pair) printer di pengaturan Bluetooth Android atau nyalakan printer.',
        });
        return null;
      }

      this.emit({
        state: 'disconnected',
        discoveredList: list,
        statusMessage: `Ditemukan ${list.length} printer Bluetooth. Pilih untuk menghubungkan.`,
        lastError: null,
      });

      return list[0];
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memindai Bluetooth Android.';
      if (/permission/i.test(msg)) {
        this.emit({
          state: 'permission_denied',
          statusMessage: 'Izin Bluetooth belum diberikan.',
          lastError: msg,
        });
      } else if (/disabled|off/i.test(msg)) {
        this.emit({
          state: 'bluetooth_off',
          statusMessage: 'Bluetooth belum aktif.',
          lastError: msg,
        });
      } else {
        this.emit({
          state: 'print_error',
          statusMessage: 'Gagal mencari printer Android.',
          lastError: msg,
        });
      }
      return null;
    }
  }

  async connectNativeByAddress(printer: DiscoveredPrinter): Promise<boolean> {
    const native = getNativePlugin();
    if (!native?.connectPrinter || !printer.address) return false;

    this.emit({
      state: 'connecting',
      statusMessage: `Menghubungkan ke ${printer.name}...`,
      lastError: null,
    });

    try {
      await native.connectPrinter({
        id: printer.id,
        address: printer.address,
        type: printer.transport === 'capacitor_ble' ? 'ble' : 'classic_spp',
      });
      this.emit({
        state: 'connected',
        connectedPrinter: printer,
        statusMessage: `Printer terhubung: ${printer.name}`,
        lastError: null,
      });
      return true;
    } catch (err) {
      this.emit({
        state: 'print_error',
        statusMessage: 'Gagal menghubungkan ke printer.',
        lastError: err instanceof Error ? err.message : 'Koneksi Bluetooth gagal.',
      });
      return false;
    }
  }

  async reconnectSavedBle(savedPrinterId: string): Promise<boolean> {
    const webBle = getWebBluetooth();
    if (!webBle?.getDevices) return false;
    try {
      const permitted = await webBle.getDevices();
      const target = permitted.find((d) => d.id === savedPrinterId);
      if (!target) return false;
      await this.connectWebBleDevice(target);
      return true;
    } catch {
      return false;
    }
  }

  async disconnect(): Promise<void> {
    const native = getNativePlugin();
    if (native?.disconnectPrinter) {
      try {
        await native.disconnectPrinter();
      } catch {
        // ignore
      }
    }
    if (this.bleDevice?.gatt?.connected) {
      try {
        this.bleDevice.gatt.disconnect();
      } catch {
        // ignore
      }
    }
    this.bleDevice = null;
    this.bleChar = null;
    this.emit({
      state: 'disconnected',
      connectedPrinter: null,
      statusMessage: 'Printer tidak terhubung',
      lastError: null,
    });
  }

  async sendEscPosBytes(bytes: Uint8Array): Promise<boolean> {
    const native = getNativePlugin();
    if (native?.writeEscPosBase64 && this.snapshot.connectedPrinter) {
      try {
        await native.writeEscPosBase64({ base64: uint8ToBase64(bytes) });
        this.emit({
          state: 'print_success',
          statusMessage: 'Struk berhasil dikirim ke printer.',
          lastError: null,
        });
        return true;
      } catch (err) {
        this.emit({
          state: 'print_error',
          statusMessage: 'Gagal mencetak ke printer Bluetooth.',
          lastError: err instanceof Error ? err.message : 'Error menulis ke socket Bluetooth.',
        });
        return false;
      }
    }

    if (!this.bleDevice?.gatt?.connected || !this.bleChar) {
      this.emit({
        state: 'disconnected',
        connectedPrinter: null,
        statusMessage: 'Printer tidak terhubung.',
        lastError: 'Hubungkan printer terlebih dahulu melalui menu Pengaturan Printer.',
      });
      return false;
    }

    try {
      // Chunk writes in 20-byte MTU-safe packets with brief pacing for thermal buffer stability
      const chunkSize = 20;
      for (let offset = 0; offset < bytes.length; offset += chunkSize) {
        const slice = bytes.slice(offset, offset + chunkSize);
        if (this.bleChar.properties.writeWithoutResponse && this.bleChar.writeValueWithoutResponse) {
          await this.bleChar.writeValueWithoutResponse(slice);
        } else if (this.bleChar.writeValueWithResponse) {
          await this.bleChar.writeValueWithResponse(slice);
        } else if (this.bleChar.writeValue) {
          await this.bleChar.writeValue(slice);
        } else {
          throw new Error('Characteristic Bluetooth tidak mendukung operasi tulis.');
        }
        await new Promise((r) => setTimeout(r, 12));
      }

      this.emit({
        state: 'print_success',
        statusMessage: 'Struk berhasil dikirim ke printer.',
        lastError: null,
      });
      return true;
    } catch (err) {
      this.emit({
        state: 'print_error',
        statusMessage: 'Gagal mencetak ke printer Bluetooth.',
        lastError: err instanceof Error ? err.message : 'Terjadi kesalahan saat mengirim data ESC/POS.',
      });
      return false;
    }
  }
}

export const bluetoothPrinter = new BluetoothPrinterService();
