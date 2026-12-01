package id.sipmart.pos.printer

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Base64
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.OutputStream
import java.util.UUID

/**
 * Capacitor Android Native Plugin for ESC/POS Thermal Receipt Printers.
 * Supports Bluetooth Classic SPP (RFCOMM UUID 00001101-0000-1000-8000-00805F9B34FB)
 * used by most 58mm/80mm Android thermal printers.
 */
@CapacitorPlugin(
    name = "SipMartBluetoothPrinter",
    permissions = [
        Permission(
            alias = "bluetoothConnect",
            strings = [
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN
            ]
        ),
        Permission(
            alias = "bluetoothLegacy",
            strings = [
                Manifest.permission.BLUETOOTH,
                Manifest.permission.BLUETOOTH_ADMIN,
                Manifest.permission.ACCESS_FINE_LOCATION
            ]
        )
    ]
)
class SipMartBluetoothPrinterPlugin : Plugin() {

    companion object {
        private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    }

    private var socket: BluetoothSocket? = null
    private var outputStream: OutputStream? = null
    private var connectedName: String? = null
    private var connectedAddress: String? = null

    private fun getBluetoothAdapter(): BluetoothAdapter? {
        val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        return manager?.adapter
    }

    private fun hasBluetoothPermissions(): Boolean {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT) ==
                PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_SCAN) ==
                PackageManager.PERMISSION_GRANTED
        } else {
            ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH) ==
                PackageManager.PERMISSION_GRANTED
        }
    }

    @PluginMethod
    fun getPrinterStatus(call: PluginCall) {
        val adapter = getBluetoothAdapter()
        val granted = hasBluetoothPermissions()
        val enabled = adapter?.isEnabled == true
        val isConnected = socket?.isConnected == true

        val ret = JSObject()
        ret.put("bluetoothEnabled", enabled)
        ret.put("permissionGranted", granted)
        ret.put("connected", isConnected)
        if (isConnected) {
            ret.put("printerName", connectedName ?: "Printer Thermal")
            ret.put("printerAddress", connectedAddress ?: "")
        }
        call.resolve(ret)
    }

    @PluginMethod
    fun scanPrinters(call: PluginCall) {
        if (!hasBluetoothPermissions()) {
            val alias = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                "bluetoothConnect"
            } else {
                "bluetoothLegacy"
            }
            requestPermissionForAlias(alias, call, "onPermissionResult")
            return
        }
        resolvePairedPrinters(call)
    }

    @PermissionCallback
    private fun onPermissionResult(call: PluginCall) {
        if (hasBluetoothPermissions()) {
            resolvePairedPrinters(call)
        } else {
            call.reject("Izin Bluetooth ditolak oleh pengguna (permission denied).")
        }
    }

    @SuppressLint("MissingPermission")
    private fun resolvePairedPrinters(call: PluginCall) {
        val adapter = getBluetoothAdapter()
        if (adapter == null) {
            call.reject("Perangkat ini tidak memiliki adapter Bluetooth.")
            return
        }
        if (!adapter.isEnabled) {
            call.reject("Bluetooth disabled / belum aktif.")
            return
        }

        val bondedDevices: Set<BluetoothDevice> = adapter.bondedDevices ?: emptySet()
        val printersArray = JSArray()
        for (device in bondedDevices) {
            val obj = JSObject()
            obj.put("id", device.address)
            obj.put("name", device.name ?: "Printer (${device.address})")
            obj.put("address", device.address)
            obj.put("type", "classic_spp")
            printersArray.put(obj)
        }

        val ret = JSObject()
        ret.put("printers", printersArray)
        call.resolve(ret)
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    fun connectPrinter(call: PluginCall) {
        if (!hasBluetoothPermissions()) {
            call.reject("Izin Bluetooth belum diberikan.")
            return
        }

        val address = call.getString("address") ?: run {
            call.reject("Alamat MAC printer wajib diisi.")
            return
        }

        val adapter = getBluetoothAdapter()
        if (adapter == null || !adapter.isEnabled) {
            call.reject("Bluetooth belum aktif.")
            return
        }

        Thread {
            try {
                closeSocketQuietly()
                adapter.cancelDiscovery()
                val device = adapter.getRemoteDevice(address)
                val btSocket = device.createRfcommSocketToServiceRecord(SPP_UUID)
                btSocket.connect()

                socket = btSocket
                outputStream = btSocket.outputStream
                connectedName = device.name ?: "Printer Thermal"
                connectedAddress = device.address

                val ret = JSObject()
                ret.put("connected", true)
                ret.put("name", connectedName)
                ret.put("address", connectedAddress)
                call.resolve(ret)
            } catch (e: Exception) {
                closeSocketQuietly()
                call.reject("Gagal terhubung ke printer ($address): ${e.message}")
            }
        }.start()
    }

    @PluginMethod
    fun disconnectPrinter(call: PluginCall) {
        closeSocketQuietly()
        call.resolve()
    }

    @PluginMethod
    fun writeEscPosBase64(call: PluginCall) {
        val base64Str = call.getString("base64") ?: run {
            call.reject("Data ESC/POS kosong.")
            return
        }

        val stream = outputStream
        if (socket?.isConnected != true || stream == null) {
            call.reject("Printer tidak terhubung.")
            return
        }

        Thread {
            try {
                val bytes = Base64.decode(base64Str, Base64.DEFAULT)
                val chunkSize = 512
                var offset = 0
                while (offset < bytes.size) {
                    val end = minOf(offset + chunkSize, bytes.size)
                    stream.write(bytes, offset, end - offset)
                    stream.flush()
                    offset = end
                    Thread.sleep(15)
                }

                val ret = JSObject()
                ret.put("bytesWritten", bytes.size)
                call.resolve(ret)
            } catch (e: Exception) {
                call.reject("Gagal menulis data cetak ke printer: ${e.message}")
            }
        }.start()
    }

    private fun closeSocketQuietly() {
        try {
            outputStream?.close()
        } catch (_: Exception) {}
        try {
            socket?.close()
        } catch (_: Exception) {}
        outputStream = null
        socket = null
        connectedName = null
        connectedAddress = null
    }
}
