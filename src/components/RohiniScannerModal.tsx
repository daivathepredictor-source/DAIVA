import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Eye,
  FileUp,
  Scan,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Planet, SeekerConnectionRecord, UserNatalData } from '../types';
import { INITIAL_PLANETS } from '../data/vedicData';
import {
  generateDaivaPayload,
  parseDaivaPayload,
} from '../utils/vedicAstrologyEngine';
import {
  ChartInput,
  CompatibilityAssessment,
  calculateCompatibilityAssessment,
} from '../utils/compatibilityEngine';
import { formatDMS } from '../utils/astronomical';
import { soundEngine } from '../utils/soundEngine';
import { VedicKundaliChart } from './VedicKundaliChart';

interface RohiniScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The QR payload of the chart card from which Rohini Scanner was opened */
  initialQrPayload: string;
  /** Metadata of the chart currently displaying the QR code */
  targetNatal: UserNatalData;
  targetPlanets: Planet[];
  targetAscendantDegree: number;
  /** The person who is performing the scan (active user) */
  scannerChart: ChartInput;
  /** Saved connections to allow scanning any other person's QR directly */
  availableSeekers?: SeekerConnectionRecord[];
  /** If true (e.g., opened from another person's QRC modal), delve immediately */
  autoScanTarget?: boolean;
}

interface DecodedScanSession {
  scannedChart: ChartInput;
  assessment: CompatibilityAssessment;
  metaLine: string;
}

const SCAN_STAGES = [
  { label: 'Locking Optical QR Patrika', detail: 'Reading Daiva QR Patrika stream' },
  { label: 'Extracting Sidereal Longitudes', detail: 'Resolving Moon Rashi, Nakshatra & Padas' },
  { label: 'Computing Compatibility Parity', detail: 'Evaluating Ashtakoota, Mangal & Papasamyam' },
  { label: 'Traversing Behavioral Silo', detail: 'Analyzing conjunction orbs, dignities & degrees' },
];

function parseDegMinStr(degStr: string): number {
  const [dPart, mPart] = (degStr || '0.00').split('.');
  const d = parseInt(dPart, 10) || 0;
  const m = parseInt(mPart, 10) || 0;
  return d + m / 60;
}

export const RohiniScannerModal: React.FC<RohiniScannerModalProps> = ({
  isOpen,
  onClose,
  initialQrPayload,
  targetNatal,
  targetPlanets,
  targetAscendantDegree,
  scannerChart,
  availableSeekers = [],
  autoScanTarget = false,
}) => {
  const [scanPhase, setScanPhase] = useState<'select' | 'delving' | 'result'>('select');
  const [stageIndex, setStageIndex] = useState(0);
  const [scanProgress, setScanProgress] = useState(0);
  const [pastePayload, setPastePayload] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const [showKundaliChart, setShowKundaliChart] = useState(false);
  const [session, setSession] = useState<DecodedScanSession | null>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cameraCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const delveTimersRef = useRef<number[]>([]);

  const clearDelveTimers = () => {
    delveTimersRef.current.forEach((t) => window.clearTimeout(t));
    delveTimersRef.current = [];
  };

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((tr) => tr.stop());
      cameraStreamRef.current = null;
    }
    setIsCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      clearDelveTimers();
      stopCamera();
      setScanError(null);
      setShowDetails(false);
      setShowKundaliChart(false);
      setSession(null);
      setScanPhase('select');
      return;
    }

    const isSamePersonAsScanner =
      targetNatal.name.trim().toLowerCase() === scannerChart.name.trim().toLowerCase() &&
      Math.abs(targetAscendantDegree - scannerChart.ascendantDegree) < 0.05;

    if (autoScanTarget || !isSamePersonAsScanner) {
      runDelveScan(initialQrPayload, `${targetNatal.gender || 'Seeker'} · ${targetNatal.city}`, targetNatal.gender);
    } else {
      setScanPhase('select');
    }

    return () => {
      clearDelveTimers();
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const reconstructChartFromPayload = (
    qrPayload: string,
    fallbackGender?: 'Male' | 'Female' | 'Other'
  ): ChartInput | null => {
    const parsed = parseDaivaPayload(qrPayload.trim());
    if (!parsed) return null;

    const reconstructedPlanets: Planet[] = parsed.planets.map((dp) => {
      const template =
        INITIAL_PLANETS.find((p) => p.id === dp.id) ||
        targetPlanets.find((p) => p.id === dp.id);
      return {
        id: (dp.id as Planet['id']) || 'sun',
        name: template?.name || dp.id,
        vedicName: template?.vedicName || dp.id,
        symbol: template?.symbol || '✦',
        color: template?.color || '#38bdf8',
        glowColor: template?.glowColor || 'rgba(56, 189, 248, 0.5)',
        textureGradient:
          template?.textureGradient || 'radial-gradient(circle, #38bdf8 0%, #0f172a 100%)',
        currentDegree: dp.calculatedDegree,
        isRetrograde: template?.isRetrograde || false,
        speed: template?.speed || 1,
        rulerOf: template?.rulerOf || 'Zodiac Sign',
        significance: template?.significance || 'Planetary longitude',
        element: template?.element || 'Ether',
      };
    });

    const ascDegreeVal = (parsed.ascRashi - 1) * 30 + parseDegMinStr(parsed.ascDegStr);

    return {
      name: parsed.name || 'Scanned Seeker',
      ascendantDegree: ascDegreeVal,
      planets: reconstructedPlanets,
      gender: fallbackGender,
    };
  };

  const runDelveScan = (
    qrPayload: string,
    metaLine = 'Daiva QR Patrika',
    genderHint?: 'Male' | 'Female' | 'Other'
  ) => {
    setScanError(null);
    stopCamera();

    const scannedChart = reconstructChartFromPayload(qrPayload, genderHint);
    if (!scannedChart) {
      setScanError('Unrecognized QR payload. Please scan or paste a valid Daiva Vedic QR code.');
      return;
    }

    const assessment = calculateCompatibilityAssessment(scannedChart, scannerChart);

    clearDelveTimers();
    setShowDetails(false);
    setShowKundaliChart(false);
    setScanPhase('delving');
    setStageIndex(0);
    setScanProgress(12);

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      setSession({ scannedChart, assessment, metaLine });
      setScanPhase('result');
      return;
    }

    soundEngine.playChime(520, 'sine', 0.16);

    const steps = [
      { delay: 420, stage: 1, progress: 38, freq: 620 },
      { delay: 920, stage: 2, progress: 68, freq: 740 },
      { delay: 1440, stage: 3, progress: 92, freq: 860 },
    ];

    steps.forEach((step) => {
      const tid = window.setTimeout(() => {
        setStageIndex(step.stage);
        setScanProgress(step.progress);
        soundEngine.playChime(step.freq, 'sine', 0.14);
      }, step.delay);
      delveTimersRef.current.push(tid);
    });

    const finishId = window.setTimeout(() => {
      setScanProgress(100);
      soundEngine.playChime(980, 'triangle', 0.24);
      setSession({ scannedChart, assessment, metaLine });
      setScanPhase('result');
    }, 1950);
    delveTimersRef.current.push(finishId);
  };

  const handleSeekerSelect = (seeker: SeekerConnectionRecord) => {
    const payload = generateDaivaPayload(
      `ROHINI-${seeker.id.slice(-6).toUpperCase()}`,
      seeker.name,
      seeker.planets,
      seeker.ascendantDegree
    );
    runDelveScan(
      payload.secretData,
      `Age ${seeker.age} · ${seeker.gender} · ${seeker.city}`,
      seeker.gender
    );
  };

  const decodeQrFromCanvas = (canvas: HTMLCanvasElement): string | null => {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx || canvas.width <= 0 || canvas.height <= 0) return null;

    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const direct = jsQR(imgData.data, imgData.width, imgData.height, {
      inversionAttempts: 'attemptBoth',
    });
    if (direct?.data) return direct.data;

    // High-contrast grayscale / binarized pass for low-contrast photos or bright screens
    const data = imgData.data;
    const binary = new Uint8ClampedArray(data.length);
    let lumSum = 0;
    const pixelCount = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      lumSum += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    }
    const threshold = Math.max(70, Math.min(185, lumSum / Math.max(1, pixelCount)));
    for (let i = 0; i < data.length; i += 4) {
      const lum = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
      const val = lum >= threshold ? 255 : 0;
      binary[i] = val;
      binary[i + 1] = val;
      binary[i + 2] = val;
      binary[i + 3] = 255;
    }
    const contrasted = jsQR(binary, imgData.width, imgData.height, {
      inversionAttempts: 'attemptBoth',
    });
    return contrasted?.data || null;
  };

  const tryNativeBarcodeDetector = async (
    source: HTMLImageElement | HTMLCanvasElement | HTMLVideoElement
  ): Promise<string | null> => {
    const Detector = (window as any).BarcodeDetector;
    if (!Detector) return null;
    try {
      const detector = new Detector({ formats: ['qr_code'] });
      const results = await detector.detect(source);
      if (Array.isArray(results) && results.length > 0 && typeof results[0]?.rawValue === 'string' && results[0].rawValue) {
        return results[0].rawValue;
      }
    } catch {
      // Fallback to jsQR passes
    }
    return null;
  };

  const decodeQrFromImageElement = async (img: HTMLImageElement): Promise<string | null> => {
    const nativeHit = await tryNativeBarcodeDetector(img);
    if (nativeHit) return nativeHit;

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;

    const scanRegion = (
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      maxDim: number
    ): string | null => {
      const scale = Math.min(1, maxDim / Math.max(sw, sh));
      const outW = Math.max(1, Math.round(sw * scale));
      const outH = Math.max(1, Math.round(sh * scale));
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
      return decodeQrFromCanvas(canvas);
    };

    // Pass 1: Full image at original (clamped <= 1400), medium (960), and compact (640) scales
    for (const dim of [Math.min(1400, Math.max(w, h)), 960, 640]) {
      const hit = scanRegion(0, 0, w, h, dim);
      if (hit) return hit;
    }

    // Pass 2: Region crops (center + right-half for DAIVA ID Cards + left-half + quadrants)
    const regions: [number, number, number, number][] = [
      [Math.round(w * 0.5), 0, Math.round(w * 0.5), h], // Right half (ID cards)
      [Math.round(w * 0.15), Math.round(h * 0.15), Math.round(w * 0.7), Math.round(h * 0.7)], // Center
      [0, 0, Math.round(w * 0.5), h], // Left half
      [Math.round(w * 0.5), Math.round(h * 0.5), Math.round(w * 0.5), Math.round(h * 0.5)], // Bottom-right
      [Math.round(w * 0.5), 0, Math.round(w * 0.5), Math.round(h * 0.5)], // Top-right
    ];

    for (const [rx, ry, rw, rh] of regions) {
      const hit = scanRegion(rx, ry, rw, rh, 760);
      if (hit) return hit;
    }

    return null;
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const decoded = await decodeQrFromImageElement(img);
        if (decoded) {
          runDelveScan(decoded, `Decoded from QR Image (${file.name})`);
        } else {
          setScanError('No readable Daiva QR code found in that image. Try cropping closer to the QR code or use Paste Daiva QR Payload.');
        }
      };
      img.onerror = () => setScanError('Failed to read the selected image file.');
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const scanCurrentVideoFrame = async (): Promise<string | null> => {
    const video = videoRef.current;
    const canvas = cameraCanvasRef.current;
    if (!video || !canvas || video.readyState < video.HAVE_CURRENT_DATA || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }

    const nativeHit = await tryNativeBarcodeDetector(video);
    if (nativeHit) return nativeHit;

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // Pass A: Center reticle ROI crop (fast and crisp for phone/laptop cameras)
    const boxSize = Math.round(Math.min(vw, vh) * 0.65);
    const sx = Math.round((vw - boxSize) / 2);
    const sy = Math.round((vh - boxSize) / 2);
    const roiDim = Math.min(540, boxSize);
    canvas.width = roiDim;
    canvas.height = roiDim;
    const roiCtx = canvas.getContext('2d', { willReadFrequently: true });
    if (roiCtx) {
      roiCtx.drawImage(video, sx, sy, boxSize, boxSize, 0, 0, roiDim, roiDim);
      const roiHit = decodeQrFromCanvas(canvas);
      if (roiHit) return roiHit;
    }

    // Pass B: Downscaled full frame
    const scale = Math.min(1, 720 / Math.max(vw, vh));
    canvas.width = Math.max(1, Math.round(vw * scale));
    canvas.height = Math.max(1, Math.round(vh * scale));
    const fullCtx = canvas.getContext('2d', { willReadFrequently: true });
    if (fullCtx) {
      fullCtx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const fullHit = decodeQrFromCanvas(canvas);
      if (fullHit) return fullHit;
    }

    return null;
  };

  // Attach MediaStream reliably once <video> mounts and run throttled optical scan loop
  useEffect(() => {
    if (!isCameraActive || !cameraStreamRef.current) return;

    let cancelled = false;
    let lastScanAt = 0;
    let scanningFrame = false;

    const video = videoRef.current;
    if (video) {
      video.srcObject = cameraStreamRef.current;
      video.play().catch(() => {});
    }

    const loop = (now: number) => {
      if (cancelled) return;
      if (!scanningFrame && now - lastScanAt >= 90) {
        lastScanAt = now;
        scanningFrame = true;
        scanCurrentVideoFrame()
          .then((hit) => {
            if (!cancelled && hit) {
              stopCamera();
              runDelveScan(hit, 'Live Optical Camera Capture');
            }
          })
          .finally(() => {
            scanningFrame = false;
            if (!cancelled) {
              rafRef.current = requestAnimationFrame(loop);
            }
          });
      } else {
        rafRef.current = requestAnimationFrame(loop);
      }
    };

    rafRef.current = requestAnimationFrame(loop);

    return () => {
      cancelled = true;
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCameraActive]);

  const startCameraScan = async () => {
    setScanError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setScanError('Camera access is not supported in this browser context. Use Upload QR Image or Paste Payload.');
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      cameraStreamRef.current = stream;
      setIsCameraActive(true);
    } catch {
      setScanError('Camera permission denied or unavailable. You can upload a QR image, select a seeker, or paste a payload.');
      setIsCameraActive(false);
    }
  };

  if (!isOpen) return null;

  const otherSeekers = availableSeekers.filter(
    (s) => s.name.trim().toLowerCase() !== scannerChart.name.trim().toLowerCase()
  );

  return (
    <div className="fixed inset-0 z-70 flex items-center justify-center p-3 sm:p-6 bg-[#02040A]/90 backdrop-blur-xl font-sans">
      <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-[#070B16] border border-slate-700/60 shadow-[0_0_70px_rgba(6,182,212,0.16)] overflow-hidden">
        
        {/* Top Bar */}
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-800 bg-[#0B1020]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Scan className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold tracking-tight text-slate-100 truncate">
                Rohini Scanner
              </h2>
              <p className="text-xs text-slate-400 truncate">
                Scanner: <span className="text-slate-200 font-medium">{scannerChart.name}</span>
                {session && (
                  <>
                    <span className="mx-1.5 text-slate-600" aria-hidden="true">·</span>
                    <span>Scanned: <span className="text-cyan-300 font-medium">{session.assessment.scannedName}</span></span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {scanPhase === 'result' && (
              <button
                type="button"
                onClick={() => {
                  setScanPhase('select');
                  setSession(null);
                  setShowDetails(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Scan Another QR
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Rohini Scanner"
              className="p-2 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700 text-slate-400 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          
          {/* PHASE 1: SELECT OR CAPTURE QR */}
          {scanPhase === 'select' && (
            <div className="space-y-6">
              {scanError && (
                <div className="p-3.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-3">
                  <span>{scanError}</span>
                  <button
                    type="button"
                    onClick={() => setScanError(null)}
                    className="text-rose-300 hover:text-white cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {/* Optical Capture Options */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
                {/* Left: Image Upload / Camera / Paste */}
                <div className="p-5 rounded-xl bg-[#0B1120] border border-slate-800 flex flex-col justify-between space-y-4">
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-100">
                      Optical QR Capture
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Scan another person&apos;s Daiva QR code via image upload, live camera, or QR Patrika payload to compare against {scannerChart.name}&apos;s chart.
                    </p>
                  </div>

                  {isCameraActive ? (
                    <div className="relative rounded-xl overflow-hidden border border-cyan-500/40 bg-black aspect-video">
                      <video ref={videoRef} className="w-full h-full object-cover" autoPlay muted playsInline />
                      <canvas ref={cameraCanvasRef} className="hidden" />
                      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                        <div className="w-44 h-44 border-2 border-cyan-400/80 rounded-xl relative overflow-hidden shadow-[0_0_24px_rgba(34,211,238,0.25)]">
                          <div className="absolute inset-x-0 h-0.5 bg-cyan-400 shadow-[0_0_12px_#22d3ee] rohini-laser" />
                        </div>
                      </div>
                      <div className="absolute bottom-2.5 inset-x-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const hit = await scanCurrentVideoFrame();
                            if (hit) {
                              stopCamera();
                              runDelveScan(hit, 'Live Optical Camera Capture');
                            } else {
                              setScanError('Hold the Daiva QR steady inside the cyan square and try again.');
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-cyan-600/90 hover:bg-cyan-500 border border-cyan-300/40 text-xs font-semibold text-white cursor-pointer"
                        >
                          Snap &amp; Scan
                        </button>
                        <button
                          type="button"
                          onClick={stopCamera}
                          className="px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700 text-xs font-medium text-slate-200 hover:text-white cursor-pointer"
                        >
                          Stop Camera
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-100 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <FileUp className="w-4 h-4 text-cyan-400" />
                        <span>Upload QR Image</span>
                      </button>
                      <button
                        type="button"
                        onClick={startCameraScan}
                        className="py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-100 flex items-center justify-center gap-2 transition-colors cursor-pointer"
                      >
                        <Camera className="w-4 h-4 text-cyan-400" />
                        <span>Use Camera</span>
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleImageUpload}
                      />
                    </div>
                  )}

                  {/* Paste Encrypted Payload */}
                  <div className="space-y-2 pt-2 border-t border-slate-800/80">
                    <label htmlFor="daiva-qr-paste" className="block text-xs font-medium text-slate-300">
                      Paste Daiva QR Payload
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="daiva-qr-paste"
                        type="text"
                        value={pastePayload}
                        onChange={(e) => setPastePayload(e.target.value)}
                        placeholder="Paste encrypted Daiva QR string..."
                        className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-[#060913] border border-slate-700 text-xs font-mono text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-cyan-500"
                      />
                      <button
                        type="button"
                        onClick={() => runDelveScan(pastePayload, 'QR Patrika Payload')}
                        disabled={!pastePayload.trim()}
                        className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Scan QR
                      </button>
                    </div>
                  </div>
                </div>

                {/* Right: Quick Scan Saved Seeker QRs */}
                <div className="p-5 rounded-xl bg-[#0B1120] border border-slate-800 flex flex-col justify-between space-y-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-100">
                      Scan Saved Seeker QR
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Select any seeker profile below to decode their Vedic QR Patrika and run compatibility analysis.
                    </p>
                  </div>

                  <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                    {otherSeekers.length > 0 ? (
                      otherSeekers.map((seeker) => (
                        <button
                          key={seeker.id}
                          type="button"
                          onClick={() => handleSeekerSelect(seeker)}
                          className="w-full p-3 rounded-xl bg-[#060913] hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/40 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer group"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 group-hover:text-cyan-300 transition-colors truncate">
                              {seeker.name}
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                              Age {seeker.age} · {seeker.gender} · {seeker.city}
                            </div>
                          </div>
                          <span className="text-xs font-medium text-cyan-400 shrink-0 whitespace-nowrap">
                            Scan QR
                          </span>
                        </button>
                      ))
                    ) : (
                      <div className="p-4 rounded-xl bg-[#060913] border border-slate-800 text-xs text-slate-400">
                        No other saved seekers found yet. Add seekers in Birth Chart Align or paste a Daiva QR payload.
                      </div>
                    )}
                  </div>

                  {/* Direct Scan of Active Displayed QR */}
                  <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-3">
                    <span className="text-xs text-slate-400 truncate">
                      Currently viewing: <span className="text-slate-200">{targetNatal.name}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        runDelveScan(
                          initialQrPayload,
                          `${targetNatal.gender || 'Seeker'} · ${targetNatal.city}`,
                          targetNatal.gender
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Scan Displayed QR
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PHASE 2: IMMERSIVE DELVING ANIMATION */}
          {scanPhase === 'delving' && (
            <div className="py-10 px-4 flex flex-col items-center justify-center text-center space-y-6">
              {/* Concentric Astrolabe Delving Reticle */}
              <div className="relative w-52 h-52 flex items-center justify-center">
                {/* Outer Rotating Ring */}
                <svg
                  viewBox="0 0 200 200"
                  className="absolute inset-0 w-full h-full rohini-orbit-cw"
                  aria-hidden="true"
                >
                  <circle
                    cx="100"
                    cy="100"
                    r="94"
                    fill="none"
                    stroke="rgba(34, 211, 238, 0.28)"
                    strokeWidth="1"
                    strokeDasharray="8 6"
                  />
                  <circle
                    cx="100"
                    cy="100"
                    r="84"
                    fill="none"
                    stroke="rgba(59, 130, 246, 0.35)"
                    strokeWidth="1.5"
                    strokeDasharray="24 14 4 14"
                  />
                </svg>

                {/* Counter-Rotating Inner Ring */}
                <svg
                  viewBox="0 0 200 200"
                  className="absolute inset-4 w-[calc(100%-2rem)] h-[calc(100%-2rem)] rohini-orbit-ccw"
                  aria-hidden="true"
                >
                  <circle
                    cx="100"
                    cy="100"
                    r="72"
                    fill="none"
                    stroke="rgba(245, 158, 11, 0.3)"
                    strokeWidth="1"
                    strokeDasharray="3 7"
                  />
                  <polygon
                    points="100,26 164,136 36,136"
                    fill="none"
                    stroke="rgba(34, 211, 238, 0.22)"
                    strokeWidth="1"
                  />
                  <polygon
                    points="100,174 164,64 36,64"
                    fill="none"
                    stroke="rgba(34, 211, 238, 0.22)"
                    strokeWidth="1"
                  />
                </svg>

                {/* Center Matrix Core + Laser Sweep */}
                <div className="relative w-24 h-24 rounded-xl bg-[#050811] border border-cyan-400/50 overflow-hidden flex flex-col items-center justify-center shadow-[0_0_30px_rgba(34,211,238,0.2)]">
                  {/* Corner targeting brackets */}
                  <span className="absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t-2 border-l-2 border-cyan-400" />
                  <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t-2 border-r-2 border-cyan-400" />
                  <span className="absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b-2 border-l-2 border-cyan-400" />
                  <span className="absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b-2 border-r-2 border-cyan-400" />

                  <div className="text-xl font-mono font-bold text-cyan-300 tabular-nums">
                    {scanProgress}%
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 uppercase tracking-wider mt-0.5">
                    Delving
                  </div>

                  {/* Optical Laser Beam */}
                  <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-transparent via-cyan-300 to-transparent shadow-[0_0_14px_#22d3ee] rohini-laser" />
                </div>
              </div>

              {/* Progressive Phase Telemetry */}
              <div className="w-full max-w-md space-y-3">
                <div>
                  <h3 className="text-base font-semibold text-slate-100">
                    {SCAN_STAGES[stageIndex]?.label}
                  </h3>
                  <p className="text-xs text-cyan-300 font-mono mt-1">
                    {SCAN_STAGES[stageIndex]?.detail}
                  </p>
                </div>

                {/* Progress Bar */}
                <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden border border-slate-800">
                  <div
                    className="h-full bg-cyan-400 transition-all duration-300 ease-out"
                    style={{ width: `${scanProgress}%` }}
                  />
                </div>

                {/* 4-Step Check List */}
                <div className="grid grid-cols-2 gap-2 pt-2 text-left text-[11px] font-mono">
                  {SCAN_STAGES.map((st, idx) => {
                    const done = idx < stageIndex;
                    const active = idx === stageIndex;
                    return (
                      <div
                        key={st.label}
                        className={`px-3 py-2 rounded-lg border ${
                          done
                            ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                            : active
                            ? 'bg-cyan-950/40 border-cyan-400/50 text-cyan-200'
                            : 'bg-[#0B1120] border-slate-800/80 text-slate-500'
                        }`}
                      >
                        <span className="tabular-nums mr-1.5">0{idx + 1}.</span>
                        <span>{st.label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* PHASE 3: RESULT VIEW */}
          {scanPhase === 'result' && session && (
            <div className="space-y-6">
              {/* Identity Metadata Strip (Zero-Pill Unboxed Text) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-800 text-xs text-slate-400">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-100">{session.assessment.scannedName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{session.metaLine}</span>
                </div>
                <div className="font-mono text-[11px] text-slate-400">
                  Moon: {session.assessment.gunaMilan.scannedMoon.rashiName} ({session.assessment.gunaMilan.scannedMoon.nakshatraName})
                  <span className="mx-1.5 text-slate-600" aria-hidden="true">/</span>
                  vs {session.assessment.scannerName}: {session.assessment.gunaMilan.scannerMoon.rashiName} ({session.assessment.gunaMilan.scannerMoon.nakshatraName})
                </div>
              </div>

              {/* PRIMARY RESULT: SINGLE TOTAL COMPATIBILITY ASSESSMENT PERCENTAGE */}
              <div className="p-6 rounded-2xl bg-[#0B1120] border border-slate-800 flex flex-col items-center text-center space-y-4">
                <div className="text-xs font-mono uppercase tracking-widest text-slate-400">
                  Total Compatibility Assessment
                </div>

                {/* Single Percentage Gauge */}
                <div className="relative w-36 h-36 flex items-center justify-center">
                  <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" aria-hidden="true">
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      fill="none"
                      stroke="rgba(30, 41, 59, 0.9)"
                      strokeWidth="8"
                    />
                    <circle
                      cx="60"
                      cy="60"
                      r="52"
                      fill="none"
                      stroke={
                        session.assessment.totalPercentage >= 70
                          ? '#10b981'
                          : session.assessment.totalPercentage >= 50
                          ? '#06b6d4'
                          : '#f59e0b'
                      }
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={`${(session.assessment.totalPercentage / 100) * 326.73} 326.73`}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-4xl font-mono font-bold text-white tabular-nums tracking-tight">
                      {session.assessment.totalPercentage}%
                    </span>
                  </div>
                </div>

                <div className="space-y-1">
                  <div
                    className={`text-sm font-semibold ${
                      session.assessment.totalPercentage >= 70
                        ? 'text-emerald-300'
                        : session.assessment.totalPercentage >= 50
                        ? 'text-cyan-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {session.assessment.verdictLabel}
                  </div>
                  <p className="text-xs text-slate-400 max-w-md">
                    Synthesized from {session.assessment.scannedName}&apos;s QR planetary longitudes and {session.assessment.scannerName}&apos;s natal chart.
                  </p>
                </div>

                {/* Small "See Details" Button (All math hidden until clicked) */}
                <button
                  type="button"
                  onClick={() => setShowDetails((prev) => !prev)}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-medium text-cyan-300 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{showDetails ? 'Hide Details' : 'See Details'}</span>
                  {showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              </div>

              {/* HIDDEN BREAKDOWN REVEALED BY "SEE DETAILS" */}
              {showDetails && (
                <div className="space-y-5 p-5 rounded-2xl bg-[#090E1A] border border-slate-800">
                  
                  {/* 1. GUNA MILAN (ASHTAKOOTA 36 PTS) */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-800 pb-2.5">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-100">
                          1. Guna Milan (Ashtakoota)
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Scanned Moon: {session.assessment.gunaMilan.scannedMoon.rashiName} · {session.assessment.gunaMilan.scannedMoon.nakshatraName} (Pada {session.assessment.gunaMilan.scannedMoon.pada})
                          <span className="mx-2 text-slate-600" aria-hidden="true">|</span>
                          Scanner Moon: {session.assessment.gunaMilan.scannerMoon.rashiName} · {session.assessment.gunaMilan.scannerMoon.nakshatraName} (Pada {session.assessment.gunaMilan.scannerMoon.pada})
                        </p>
                      </div>
                      <div className="font-mono text-sm font-bold text-cyan-300 tabular-nums">
                        {session.assessment.gunaMilan.totalPoints} / {session.assessment.gunaMilan.maxPoints} pts ({session.assessment.gunaMilan.percentage}%)
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                            <th className="py-2 pr-3 font-medium">Koota</th>
                            <th className="py-2 pr-3 font-medium">Scanned ({session.assessment.scannedName})</th>
                            <th className="py-2 pr-3 font-medium">Scanner ({session.assessment.scannerName})</th>
                            <th className="py-2 pr-3 font-medium">Interpretation</th>
                            <th className="py-2 text-right font-medium">Score</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70">
                          {session.assessment.gunaMilan.kootas.map((k) => (
                            <tr key={k.key}>
                              <td className="py-2.5 pr-3 align-top">
                                <div className="font-medium text-slate-200">{k.name}</div>
                                <div className="text-[11px] text-slate-500">{k.description}</div>
                              </td>
                              <td className="py-2.5 pr-3 text-slate-300 font-mono text-[11px] align-top">
                                {k.scannedValue}
                              </td>
                              <td className="py-2.5 pr-3 text-slate-300 font-mono text-[11px] align-top">
                                {k.scannerValue}
                              </td>
                              <td className="py-2.5 pr-3 text-slate-400 text-[11px] align-top">
                                {k.note}
                              </td>
                              <td className="py-2.5 text-right font-mono font-semibold tabular-nums align-top whitespace-nowrap">
                                <span
                                  className={
                                    k.points >= k.maxPoints * 0.7
                                      ? 'text-emerald-300'
                                      : k.points > 0
                                      ? 'text-amber-300'
                                      : 'text-rose-400'
                                  }
                                >
                                  {k.points} / {k.maxPoints}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* 2. MANGAL DOSHA INDICATORS (INTENSITY) & 3. PAPASAMYAM */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
                    
                    {/* 2. Mangal Dosha Intensity */}
                    <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800 space-y-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <h4 className="text-sm font-semibold text-slate-100">
                          2. Mangal Dosha Intensity
                        </h4>
                        <span className="font-mono text-xs font-semibold text-cyan-300 tabular-nums">
                          Match: {session.assessment.mangalDosha.compatibilityScore}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-lg bg-[#060913] border border-slate-800 space-y-1">
                          <div className="text-[11px] text-slate-400">Scanned Average</div>
                          <div className="font-mono text-lg font-bold text-slate-100 tabular-nums">
                            {session.assessment.mangalDosha.scanned.averageIntensity}%{' '}
                            <span className="text-xs font-normal text-amber-300">
                              ({session.assessment.mangalDosha.scanned.intensityLabel})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Mars in {session.assessment.mangalDosha.scanned.marsRashiName} ({session.assessment.mangalDosha.scanned.marsDignity})
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Sign effect: {session.assessment.mangalDosha.scanned.signEffectLabel}
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-[#060913] border border-slate-800 space-y-1">
                          <div className="text-[11px] text-slate-400">Scanner Average</div>
                          <div className="font-mono text-lg font-bold text-slate-100 tabular-nums">
                            {session.assessment.mangalDosha.scanner.averageIntensity}%{' '}
                            <span className="text-xs font-normal text-amber-300">
                              ({session.assessment.mangalDosha.scanner.intensityLabel})
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Mars in {session.assessment.mangalDosha.scanner.marsRashiName} ({session.assessment.mangalDosha.scanner.marsDignity})
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Sign effect: {session.assessment.mangalDosha.scanner.signEffectLabel}
                          </div>
                        </div>
                      </div>

                      {/* 3 Reference breakdown for Scanned */}
                      <div className="space-y-1.5 text-[11px] font-mono">
                        <div className="text-slate-400">Scanned Chart 3-Reference Breakdown:</div>
                        <div className="grid grid-cols-3 gap-2">
                          {session.assessment.mangalDosha.scanned.references.map((ref) => (
                            <div key={ref.reference} className="p-2 rounded bg-[#060913] border border-slate-800/80">
                              <div className="text-slate-400">{ref.reference}</div>
                              <div className="text-slate-100 font-semibold tabular-nums mt-0.5">
                                H{ref.houseFromRef} · {ref.adjustedIntensity}%
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-400">
                        {session.assessment.mangalDosha.statusSummary}
                      </p>
                    </div>

                    {/* 3. Papasamyam */}
                    <div className="p-4 rounded-xl bg-[#0B1120] border border-slate-800 space-y-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <h4 className="text-sm font-semibold text-slate-100">
                          3. Papasamyam (Papas)
                        </h4>
                        <span className="font-mono text-xs font-semibold text-cyan-300 tabular-nums">
                          Match: {session.assessment.papasamyam.compatibilityScore}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-lg bg-[#060913] border border-slate-800 space-y-1.5">
                          <div className="text-[11px] text-slate-400">Scanned Papas</div>
                          <div className="font-mono text-lg font-bold text-slate-100 tabular-nums">
                            {session.assessment.papasamyam.scanned.totalPapas} Doshas
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 tabular-nums space-y-0.5">
                            <div>From Ascendant: {session.assessment.papasamyam.scanned.fromAscendant}</div>
                            <div>From Moon: {session.assessment.papasamyam.scanned.fromMoon}</div>
                            <div>From Venus: {session.assessment.papasamyam.scanned.fromVenus}</div>
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-[#060913] border border-slate-800 space-y-1.5">
                          <div className="text-[11px] text-slate-400">Scanner Papas</div>
                          <div className="font-mono text-lg font-bold text-slate-100 tabular-nums">
                            {session.assessment.papasamyam.scanner.totalPapas} Doshas
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 tabular-nums space-y-0.5">
                            <div>From Ascendant: {session.assessment.papasamyam.scanner.fromAscendant}</div>
                            <div>From Moon: {session.assessment.papasamyam.scanner.fromMoon}</div>
                            <div>From Venus: {session.assessment.papasamyam.scanner.fromVenus}</div>
                          </div>
                        </div>
                      </div>

                      <div className="p-2.5 rounded-lg bg-[#060913] border border-slate-800/80 flex items-center justify-between text-xs">
                        <span className="text-slate-300">{session.assessment.papasamyam.parityLabel}</span>
                        <span className="font-mono font-semibold text-slate-200 tabular-nums">
                          Δ {session.assessment.papasamyam.difference}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* SIDE-BY-SIDE GREEN FLAGS & RED FLAGS */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-100">
                    Scanned Chart Trait Profile ({session.assessment.scannedName})
                  </h3>
                  <span className="text-xs text-slate-400">
                    Derived from conjunctions, sign dignities, house placements &amp; degrees
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
                  
                  {/* GREEN FLAGS COLUMN (Good / Better / Best) */}
                  <div className="p-4 rounded-2xl bg-[#0B1120] border border-emerald-500/25 flex flex-col space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-400" />
                        <h4 className="text-sm font-semibold text-emerald-300">
                          Green Flags
                        </h4>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        Good · Better · Best
                      </span>
                    </div>

                    <div className="space-y-2.5 flex-1">
                      {session.assessment.greenFlags.map((flag) => (
                        <div
                          key={flag.id}
                          className="p-3 rounded-xl bg-[#060913] border border-slate-800/90 space-y-1.5"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-100">
                              {flag.title}
                            </span>
                            <span
                              className={`text-[11px] font-mono font-semibold shrink-0 ${
                                flag.tier === 'Best'
                                  ? 'text-emerald-300'
                                  : flag.tier === 'Better'
                                  ? 'text-teal-300'
                                  : 'text-cyan-300'
                              }`}
                            >
                              {flag.tier}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-emerald-400/90">
                            {flag.astroBasis}
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            {flag.explanation}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* RED FLAGS COLUMN (Possible / Likely / Able) */}
                  <div className="p-4 rounded-2xl bg-[#0B1120] border border-rose-500/25 flex flex-col space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-rose-400" />
                        <h4 className="text-sm font-semibold text-rose-300">
                          Red Flags
                        </h4>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400">
                        Possible · Likely · Able
                      </span>
                    </div>

                    <div className="space-y-2.5 flex-1">
                      {session.assessment.redFlags.map((flag) => (
                        <div
                          key={flag.id}
                          className="p-3 rounded-xl bg-[#060913] border border-slate-800/90 space-y-1.5"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-100">
                              {flag.title}
                            </span>
                            <span
                              className={`text-[11px] font-mono font-semibold shrink-0 ${
                                flag.tier === 'Able'
                                  ? 'text-rose-300'
                                  : flag.tier === 'Likely'
                                  ? 'text-amber-300'
                                  : 'text-slate-300'
                              }`}
                            >
                              {flag.tier}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-rose-400/90">
                            {flag.astroBasis}
                          </div>
                          <p className="text-xs text-slate-400 leading-relaxed">
                            {flag.explanation}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* SECONDARY COLLAPSIBLE: DECODED KUNDALI & PLANETARY LONGITUDES */}
              <div className="pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowKundaliChart((prev) => !prev)}
                  className="text-xs font-medium text-slate-300 hover:text-cyan-300 flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>
                    {showKundaliChart
                      ? 'Hide Decoded Kundali Chart'
                      : 'View Decoded Kundali Chart & Degrees'}
                  </span>
                </button>

                {showKundaliChart && (
                  <div className="mt-4 p-4 rounded-2xl bg-[#0B1120] border border-slate-800 space-y-4">
                    <VedicKundaliChart
                      planets={session.scannedChart.planets}
                      ascendantDegree={session.scannedChart.ascendantDegree}
                      chartType="north"
                      userName={session.scannedChart.name}
                    />
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px]">
                      {session.scannedChart.planets.map((p) => (
                        <div
                          key={p.id}
                          className="p-2.5 rounded-lg bg-[#060913] border border-slate-800 flex items-center justify-between"
                        >
                          <span className="font-semibold" style={{ color: p.color }}>
                            {p.symbol} {p.name}
                          </span>
                          <span className="text-slate-200 tabular-nums">
                            {formatDMS(p.currentDegree % 30)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
