'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, Loader2, RefreshCw } from 'lucide-react';

interface QrScannerPanelProps {
  active: boolean;
  onDetected: (rawValue: string) => void;
  onFallbackManual: () => void;
}

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
}

export function QrScannerPanel({
  active,
  onDetected,
  onFallbackManual,
}: QrScannerPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectedRef = useRef(false);

  const [cameraState, setCameraState] = useState<
    'REQUESTING' | 'SCANNING' | 'DENIED' | 'UNAVAILABLE'
  >('REQUESTING');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startScanner = useCallback(async () => {
    stopCamera();
    detectedRef.current = false;
    setCameraError(null);
    setCameraState('REQUESTING');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraState('UNAVAILABLE');
      setCameraError(
        'Camera access is unavailable in this browser or requires HTTPS / localhost. Use manual pairing instead.',
      );
      return;
    }

    try {
      let stream: MediaStream;
      try {
        // Prefer mobile rear camera, falling back smoothly to laptop webcam
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraState('SCANNING');
    } catch (err) {
      const domName = err instanceof DOMException ? err.name : '';
      if (domName === 'NotAllowedError' || domName === 'PermissionDeniedError') {
        setCameraState('DENIED');
        setCameraError(
          'Camera permission was denied. Allow camera access in browser settings or switch to manual code pairing.',
        );
      } else if (domName === 'NotFoundError' || domName === 'DevicesNotFoundError') {
        setCameraState('UNAVAILABLE');
        setCameraError(
          'No camera was found on this device. You can still pair using the manual 6-character code.',
        );
      } else {
        setCameraState('UNAVAILABLE');
        setCameraError(
          'Unable to start camera preview. Check if another app is using the camera or use manual pairing.',
        );
      }
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!active) {
      stopCamera();
      return;
    }
    void startScanner();
    return () => {
      stopCamera();
    };
  }, [active, startScanner, stopCamera]);

  // Continuous QR frame scanning loop
  useEffect(() => {
    if (!active || cameraState !== 'SCANNING') return;

    const DetectorCtor = (
      window as unknown as {
        BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
      }
    ).BarcodeDetector;
    const detector = DetectorCtor
      ? new DetectorCtor({ formats: ['qr_code'] })
      : null;

    let cancelled = false;
    const interval = window.setInterval(async () => {
      if (cancelled || detectedRef.current) return;
      const video = videoRef.current;
      if (!video || video.readyState < 2 || video.videoWidth === 0) return;

      // 1) Try native Chromium BarcodeDetector when present
      if (detector) {
        try {
          const hits = await detector.detect(video);
          const value = hits.find((h) => h.rawValue)?.rawValue;
          if (value && !detectedRef.current) {
            detectedRef.current = true;
            stopCamera();
            onDetected(value);
            return;
          }
        } catch {
          // Fall through to jsQR
        }
      }

      // 2) Universal canvas + jsQR fallback (Firefox, Safari, Desktop Chrome/Edge)
      const canvas = canvasRef.current;
      if (!canvas) return;
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const code = jsQR(imgData.data, w, h, { inversionAttempts: 'dontInvert' });
      if (code?.data && !detectedRef.current) {
        detectedRef.current = true;
        stopCamera();
        onDetected(code.data);
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [active, cameraState, onDetected, stopCamera]);

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-950">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`aspect-video w-full object-cover ${
            cameraState === 'SCANNING' ? 'opacity-100' : 'opacity-20'
          }`}
        />
        <canvas ref={canvasRef} className="hidden" />

        {cameraState === 'SCANNING' && (
          <>
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-44 w-44 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.38)]" />
            </div>
            <div className="absolute inset-x-0 bottom-2.5 flex justify-center">
              <span className="inline-flex items-center gap-2 rounded-full bg-slate-900/80 px-3 py-1 text-xs font-medium text-white">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
                <span>Point camera at the TV QR code</span>
              </span>
            </div>
          </>
        )}

        {cameraState === 'REQUESTING' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-xs text-slate-200">
            <Camera className="h-6 w-6 text-emerald-400" />
            <span>Requesting camera permission...</span>
          </div>
        )}

        {(cameraState === 'DENIED' || cameraState === 'UNAVAILABLE') && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
            <CameraOff className="h-7 w-7 text-rose-400" />
            <p className="mt-2 max-w-xs text-xs font-medium text-slate-100">
              {cameraError}
            </p>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => void startScanner()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry Camera</span>
              </button>
              <button
                type="button"
                onClick={onFallbackManual}
                className="rounded-lg border border-emerald-400/60 bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600"
              >
                Use Manual Code
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
