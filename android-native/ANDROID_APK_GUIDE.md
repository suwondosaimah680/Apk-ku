# Panduan Build APK Android — SIP MART POS OFFLINE

Aplikasi web PWA SIP MART POS OFFLINE mendukung Web Bluetooth (BLE GATT) di Chrome PC/Android. Namun, banyak printer thermal Bluetooth 58mm/80mm ekonomis hanya menggunakan **Bluetooth Classic SPP (RFCOMM)**. Untuk dukungan penuh Bluetooth Classic SPP di HP Android, bungkus proyek web ini menjadi APK Android dengan **Capacitor**.

## Prasyarat Sistem
1. Node.js 20+ dan npm
2. Android Studio + Android SDK (API 33+) & JDK 17

## Langkah Build APK
1. Build aplikasi web produksi:
   ```bash
   npm run build
   ```
2. Pasang Capacitor CLI dan Android runtime (di lingkungan lokal Anda yang terhubung Android SDK):
   ```bash
   npm install @capacitor/core @capacitor/android
   npm install -D @capacitor/cli
   npx cap add android
   ```
3. Salin file plugin native ke proyek Android:
   - Salin `android-native/SipMartBluetoothPrinterPlugin.kt` ke:
     `android/app/src/main/java/id/sipmart/pos/printer/SipMartBluetoothPrinterPlugin.kt`
   - Daftarkan plugin di `MainActivity.java` / `MainActivity.kt`:
     ```kotlin
     registerPlugin(SipMartBluetoothPrinterPlugin::class.java)
     ```
   - Tambahkan izin dari `android-native/AndroidManifest.permissions.xml` ke:
     `android/app/src/main/AndroidManifest.xml`
4. Sinkronkan asset web & build APK:
   ```bash
   npx cap sync android
   npx cap open android
   ```
   Atau langsung dari terminal Android:
   ```bash
   cd android && ./gradlew assembleDebug
   ```
5. Sebelum mencetak di HP Android, pasangkan (Pair) printer thermal melalui menu **Pengaturan Bluetooth Android** (PIN standar umumnya `0000` atau `1234`), lalu buka menu **Printer Bluetooth** di aplikasi SIP MART.
