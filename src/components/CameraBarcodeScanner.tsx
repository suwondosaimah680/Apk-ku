import React, { useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { Camera, CameraOff, RefreshCw, Keyboard } from 'lucide-react';
import { playBeep } from '../utils/format';

interface CameraBarcodeScannerProps {
  onDetected: (barcode: string) => void;
  active?: boolean;
  compact?: boolean;
}

export const CameraBarcodeScanner: React.FC<CameraBarcodeScannerProps> = ({
  onDetected,
  active = true,
  compact = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const scanSessionRef = useRef(0);
  const mountedRef = useRef(true);
  const lastCodeRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const onDetectedRef = useRef(onDetected);
  onDetectedRef.current = onDetected;

  const [status, setStatus] = useState<'idle' | 'starting' | 'scanning' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const [manualInput, setManualInput] = useState('');

  const stopTracksOnVideo = () => {
    if (videoRef.current && videoRef.current.srcObject) {
      const stream = videoRef.current.srcObject as MediaStream;
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      videoRef.current.srcObject = null;
    }
  };

  const stopControlsSafely = (ctrl: IScannerControls | null) => {
    if (!ctrl) return;
    try {
      // @zxing/browser overrides controls.stop() as an async function when torch capability is detected,
      // calling track.applyConstraints({ torch: false }) after stopping tracks, which can reject
      // asynchronously with "setPhotoOptions failed". Always swallow that cleanup rejection.
      const maybePromise = ctrl.stop() as unknown;
      void Promise.resolve(maybePromise).catch(() => {});
    } catch {
      // ignore synchronous stop error
    }
  };

  const stopScanner = () => {
    scanSessionRef.current += 1;
    const ctrl = controlsRef.current;
    controlsRef.current = null;
    stopControlsSafely(ctrl);
    stopTracksOnVideo();
  };

  const startScanner = async (deviceId?: string) => {
    if (!active || !videoRef.current) return;
    stopScanner();
    const sessionId = ++scanSessionRef.current;
    setStatus('starting');
    setErrorMsg('');

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Browser tidak mendukung akses kamera.');
      }

      const reader = new BrowserMultiFormatReader();
      const videoDevices = await BrowserMultiFormatReader.listVideoInputDevices();
      if (!mountedRef.current || sessionId !== scanSessionRef.current) return;
      setDevices(videoDevices);

      // Prefer back/environment camera on mobile
      let targetDeviceId = deviceId;
      if (!targetDeviceId && videoDevices.length > 0) {
        const backCam = videoDevices.find((d) =>
          /back|rear|environment/i.test(d.label)
        );
        targetDeviceId = (backCam || videoDevices[videoDevices.length - 1]).deviceId;
        setSelectedDeviceId(targetDeviceId);
      }

      if (!videoRef.current) return;

      const controls = await reader.decodeFromVideoDevice(
        targetDeviceId || undefined,
        videoRef.current,
        (result, err) => {
          if (result) {
            const text = result.getText().trim();
            const now = Date.now();
            // Cooldown 1.6 seconds for identical code to avoid accidental double scans
            if (
              text &&
              (text !== lastCodeRef.current.code || now - lastCodeRef.current.time > 1600)
            ) {
              lastCodeRef.current = { code: text, time: now };
              playBeep(true);
              onDetectedRef.current(text);
            }
          }
          if (err && err.name !== 'NotFoundException') {
            // Non-fatal decode frame miss is normal
          }
        }
      );

      if (!mountedRef.current || sessionId !== scanSessionRef.current) {
        stopControlsSafely(controls);
        stopTracksOnVideo();
        return;
      }

      controlsRef.current = controls;
      setStatus('scanning');
    } catch (err) {
      if (!mountedRef.current || sessionId !== scanSessionRef.current) return;
      setStatus('error');
      const message =
        err instanceof Error
          ? err.message
          : 'Kamera tidak dapat diakses. Pastikan izin kamera diaktifkan.';
      setErrorMsg(message);
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    if (active) {
      void startScanner(selectedDeviceId || undefined);
    } else {
      stopScanner();
    }
    return () => {
      mountedRef.current = false;
      stopScanner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const handleSwitchCamera = (newId: string) => {
    setSelectedDeviceId(newId);
    void startScanner(newId);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualInput.trim();
    if (!trimmed) return;
    playBeep(true);
    onDetected(trimmed);
    setManualInput('');
  };

  return (
    <div className="space-y-3">
      <div
        className={`relative overflow-hidden rounded-2xl bg-[#14243A] border border-slate-800 ${
          compact ? 'h-56' : 'h-72 sm:h-80'
        }`}
      >
        <video
          ref={videoRef}
          className="w-full h-full object-cover"
          muted
          playsInline
        />

        {/* Aiming frame overlay */}
        {status === 'scanning' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="w-64 max-w-[80%] h-32 rounded-xl border-2 border-[#16A34A]/90 shadow-[0_0_0_9999px_rgba(20,36,58,0.4)]">
              <div className="w-full h-0.5 bg-[#16A34A]/90 mt-15" />
            </div>
          </div>
        )}

        {status === 'starting' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#14243A]/90 text-white gap-2">
            <Camera className="w-7 h-7 text-blue-300" />
            <span className="text-sm font-medium">Menyalakan kamera scanner...</span>
          </div>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#14243A]/95 text-white p-5 text-center gap-3">
            <CameraOff className="w-8 h-8 text-red-400" />
            <div className="text-sm font-medium text-red-200 max-w-sm">{errorMsg}</div>
            <button
              type="button"
              onClick={() => void startScanner(selectedDeviceId || undefined)}
              className="min-h-[40px] flex items-center gap-2 px-4 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Coba Nyalakan Kamera Lagi
            </button>
          </div>
        )}
      </div>

      {/* Camera selector & manual fallback */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        {devices.length > 1 && (
          <select
            value={selectedDeviceId}
            onChange={(e) => handleSwitchCamera(e.target.value)}
            className="min-h-[44px] rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white px-3 text-sm text-slate-800 focus:border-[#2563EB] focus:outline-none"
          >
            {devices.map((d, i) => (
              <option key={d.deviceId || i} value={d.deviceId}>
                {d.label || `Kamera ${i + 1}`}
              </option>
            ))}
          </select>
        )}

        <form onSubmit={handleManualSubmit} className="flex-1 flex gap-2">
          <div className="relative flex-1">
            <Keyboard className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Ketik barcode manual / scanner USB..."
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 bg-[#F5F7FB] focus:bg-white text-sm text-slate-900 font-mono focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/15 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            Cari
          </button>
        </form>
      </div>
    </div>
  );
};
