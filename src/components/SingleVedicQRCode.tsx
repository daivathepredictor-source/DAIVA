import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { UserNatalData, Planet, SeekerConnectionRecord } from '../types';
import { VimshottariDashaStructure } from '../utils/dashaEngine';
import { generateDaivaPayload } from '../utils/vedicAstrologyEngine';
import { ChartInput } from '../utils/compatibilityEngine';
import { RohiniScannerModal } from './RohiniScannerModal';
import { Download, QrCode, Scan, ShieldCheck } from 'lucide-react';

interface SingleVedicQRCodeProps {
  natalData: UserNatalData;
  planets: Planet[];
  ascendantDegree: number;
  dashaData: VimshottariDashaStructure;
  scannerChart?: ChartInput;
  availableSeekers?: SeekerConnectionRecord[];
  autoScanTarget?: boolean;
}

export const SingleVedicQRCode: React.FC<SingleVedicQRCodeProps> = ({
  natalData,
  planets,
  ascendantDegree,
  scannerChart,
  availableSeekers = [],
  autoScanTarget = false,
}) => {
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Deterministic Daiva Encrypted Payload
  const daivaPayload = useMemo(() => {
    const cleanTag = (natalData.name || 'SEEKER')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 6)
      .toUpperCase() || 'SEEKER';
    const systemUid = `ROHINI-${cleanTag}-${Math.round(ascendantDegree)}`;
    return generateDaivaPayload(systemUid, natalData.name, planets, ascendantDegree);
  }, [natalData.name, planets, ascendantDegree]);

  const singleQRPayload = daivaPayload.secretData;

  useEffect(() => {
    if (qrCanvasRef.current) {
      QRCode.toCanvas(
        qrCanvasRef.current,
        singleQRPayload,
        {
          width: 240,
          margin: 3,
          color: {
            dark: '#000000',
            light: '#ffffff',
          },
          errorCorrectionLevel: 'M',
        },
        (err) => {
          if (err) console.error('QR code generation error:', err);
        }
      );
    }
  }, [singleQRPayload]);

  const handleDownloadQrPng = () => {
    if (!qrCanvasRef.current) return;
    const url = qrCanvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    const safeName = (natalData.name || 'daiva-qr').replace(/[^a-zA-Z0-9_-]/g, '_');
    a.download = `${safeName}-Kundali-QR.png`;
    a.click();
  };

  const resolvedScannerChart: ChartInput = scannerChart || {
    name: natalData.name || 'Seeker',
    ascendantDegree,
    planets,
    gender: natalData.gender,
  };

  return (
    <div className="flex flex-col items-center w-full font-sans space-y-4">
      
      {/* Header Label */}
      <div className="flex items-center gap-2 text-xs font-mono tracking-wider text-cyan-300 uppercase font-semibold text-center">
        <QrCode className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        <span>Daiva Encrypted Kundali QR</span>
      </div>

      {/* QR Code Canvas */}
      <div className="relative p-3.5 sm:p-4 rounded-2xl bg-white shadow-[0_0_36px_rgba(6,182,212,0.22)] border border-slate-700/60 flex flex-col items-center max-w-full">
        <canvas ref={qrCanvasRef} className="rounded-lg max-w-[200px] sm:max-w-[220px] h-auto" />

        <div className="mt-3 flex items-center gap-1.5 text-slate-800 text-[10px] font-mono font-bold text-center">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          <span>DAIVA ENCRYPTED KUNDALI QR</span>
        </div>
      </div>

      {/* Rohini Scanner & Save QR Actions */}
      <div className="w-full max-w-xs flex items-center gap-2">
        <button
          type="button"
          onClick={() => setIsScannerOpen(true)}
          className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/50 text-cyan-100 text-xs font-semibold tracking-wide flex items-center justify-center gap-2 shadow-[0_0_20px_rgba(6,182,212,0.2)] transition-colors cursor-pointer"
        >
          <Scan className="w-4 h-4 text-cyan-300" />
          <span>Rohini Scanner</span>
        </button>
        <button
          type="button"
          onClick={handleDownloadQrPng}
          title="Download QR image"
          aria-label="Download QR image"
          className="py-2.5 px-3 rounded-xl bg-slate-800/80 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-mono font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <Download className="w-4 h-4 text-cyan-300" />
        </button>
      </div>

      {/* Rohini Scanner Modal */}
      <RohiniScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        initialQrPayload={singleQRPayload}
        targetNatal={natalData}
        targetPlanets={planets}
        targetAscendantDegree={ascendantDegree}
        scannerChart={resolvedScannerChart}
        availableSeekers={availableSeekers}
        autoScanTarget={autoScanTarget}
      />
    </div>
  );
};
