import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  BadgeCheck,
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  FileDown,
  GraduationCap,
  QrCode,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import {
  Planet,
  PredictorOptionKey,
  UserNatalData,
} from '../types';
import { calculateVedicPlanets, generateDaivaPayload } from '../utils/vedicAstrologyEngine';
import { generatePredictorReport } from '../utils/predictorEngine';
import { generatePredictorPdfReport } from '../utils/predictorPdfGenerator';
import { useFirebase } from './FirebaseProvider';
import { soundEngine } from '../utils/soundEngine';

interface PredictorSectionProps {
  currentUserNatal: UserNatalData;
  onUpdateNatal: (data: UserNatalData) => void;
}

const CHOICE_META: {
  key: PredictorOptionKey;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    key: 'avatar',
    label: 'Avatar',
    subtitle: 'Vedic Persona, Guardian Graha & Yantra Crest',
    icon: Sparkles,
  },
  {
    key: 'education',
    label: 'Education Recommendations',
    subtitle: '5th & 9th Bhava Academic Streams & Learning Style',
    icon: GraduationCap,
  },
  {
    key: 'jobs',
    label: 'Job Recommendations',
    subtitle: '10th Karma Bhava Roles, Work Style & Leadership Path',
    icon: Briefcase,
  },
  {
    key: 'traits',
    label: 'Traits',
    subtitle: 'Strengths, Temperament, Growth Edge & Element Balance',
    icon: User,
  },
];

export const PredictorSection: React.FC<PredictorSectionProps> = ({
  currentUserNatal,
  onUpdateNatal,
}) => {
  const { user, isVerified, myProfile, sharedSeekers } = useFirebase();

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('self');
  const [uploadedPhoto, setUploadedPhoto] = useState<string>('');
  const [selectedChoices, setSelectedChoices] = useState<Record<PredictorOptionKey, boolean>>({
    avatar: true,
    education: true,
    jobs: true,
    traits: true,
  });

  const [showIdCard, setShowIdCard] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [pdfConfirmation, setPdfConfirmation] = useState<{
    filename: string;
    modules: string[];
  } | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState<boolean>(false);
  const [isDownloadingCard, setIsDownloadingCard] = useState<boolean>(false);

  const idCardQrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const idCardSectionRef = useRef<HTMLDivElement | null>(null);

  // Resolve subject profile (linked Google profile when signed in & unoverridden, or active natal data, or selected peer)
  const activeSubject = useMemo(() => {
    if (selectedSubjectId !== 'self' && isVerified) {
      const peer = sharedSeekers.find((s) => s.id === selectedSubjectId);
      if (peer) {
        return {
          natal: {
            name: peer.name,
            date: peer.date,
            time: peer.time,
            city: peer.city,
            latitude: peer.latitude,
            longitude: peer.longitude,
            gender: peer.gender,
            maritalStatus: peer.maritalStatus,
            profilePhoto: peer.profilePhoto || '',
          } as UserNatalData,
          planets: peer.planets,
          ascendantDegree: peer.ascendantDegree,
          isPeer: peer.id !== user?.uid && peer.ownerUid !== user?.uid,
          isIdVerified: Boolean(peer.isIdVerified),
        };
      }
    }

    const useLinkedMyProfile =
      Boolean(isVerified && myProfile) &&
      currentUserNatal.name === 'Vedic Seeker';

    const resolvedNatal: UserNatalData = useLinkedMyProfile && myProfile
      ? {
          name: myProfile.name,
          date: myProfile.date,
          time: myProfile.time,
          city: myProfile.city,
          latitude: myProfile.latitude,
          longitude: myProfile.longitude,
          gender: myProfile.gender,
          maritalStatus: myProfile.maritalStatus,
          profilePhoto: myProfile.profilePhoto || '',
        }
      : currentUserNatal;

    const computed = calculateVedicPlanets(resolvedNatal);
    return {
      natal: resolvedNatal,
      planets: computed.planets as Planet[],
      ascendantDegree: computed.ascendantDegree,
      isPeer: false,
      isIdVerified: Boolean(myProfile?.isIdVerified),
    };
  }, [selectedSubjectId, isVerified, sharedSeekers, myProfile, currentUserNatal, user?.uid]);

  const effectivePhoto = useMemo(() => {
    if (uploadedPhoto) return uploadedPhoto;
    if (activeSubject.natal.profilePhoto) return activeSubject.natal.profilePhoto;
    if (!activeSubject.isPeer && user?.photoURL) return user.photoURL;
    return '';
  }, [uploadedPhoto, activeSubject, user?.photoURL]);

  // Deterministic Daiva QR Patrika payload
  const daivaPayload = useMemo(() => {
    const cleanTag =
      (activeSubject.natal.name || 'SEEKER')
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 6)
        .toUpperCase() || 'SEEKER';
    const systemUid = `DAIVA-${cleanTag}-${Math.round(activeSubject.ascendantDegree)}`;
    return generateDaivaPayload(
      systemUid,
      activeSubject.natal.name,
      activeSubject.planets,
      activeSubject.ascendantDegree
    );
  }, [activeSubject]);

  // Always-up-to-date computed report preview for the ID Card & Report generation
  const liveComputedReport = useMemo(
    () =>
      generatePredictorReport(
        activeSubject.natal,
        activeSubject.planets,
        activeSubject.ascendantDegree
      ),
    [activeSubject]
  );

  // Render QR Patrika onto the ID card canvas whenever ID Card is displayed or subject updates
  useEffect(() => {
    if (!showIdCard || !idCardQrCanvasRef.current) return;
    QRCode.toCanvas(
      idCardQrCanvasRef.current,
      daivaPayload.secretData,
      {
        width: 180,
        margin: 3,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
        errorCorrectionLevel: 'M',
      },
      (err) => {
        if (err) console.error('ID Card QR Patrika generation error:', err);
      }
    );
  }, [showIdCard, daivaPayload.secretData]);

  const selectedCount = useMemo(
    () => CHOICE_META.filter((c) => selectedChoices[c.key]).length,
    [selectedChoices]
  );

  const toggleChoice = (key: PredictorOptionKey) => {
    setNotice(null);
    setSelectedChoices((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleAll = () => {
    setNotice(null);
    const allSelected = selectedCount === CHOICE_META.length;
    setSelectedChoices({
      avatar: !allSelected,
      education: !allSelected,
      jobs: !allSelected,
      traits: !allSelected,
    });
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (!dataUrl) return;
      setUploadedPhoto(dataUrl);
      if (!activeSubject.isPeer) {
        onUpdateNatal({ ...currentUserNatal, profilePhoto: dataUrl });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateIdCard = () => {
    setNotice(null);
    soundEngine.playChime(740, 'triangle', 0.25);
    setShowIdCard(true);
    window.setTimeout(() => {
      idCardSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 60);
  };

  const handleGenerateReport = async () => {
    const activeChoices = CHOICE_META.filter((c) => selectedChoices[c.key]);
    const activeKeys = activeChoices.map((c) => c.key);
    if (activeKeys.length === 0) {
      setPdfConfirmation(null);
      setNotice('Select at least one choice (Avatar, Education Recommendations, Job Recommendations, or Traits) to generate your PDF report.');
      return;
    }
    setNotice(null);
    setPdfConfirmation(null);
    setIsGeneratingPdf(true);
    try {
      soundEngine.playChime(880, 'triangle', 0.25);
      const filename = await generatePredictorPdfReport({
        natalData: activeSubject.natal,
        planets: activeSubject.planets,
        ascendantDegree: activeSubject.ascendantDegree,
        report: liveComputedReport,
        selectedChoices: activeKeys,
        photoUrl: effectivePhoto,
        isIdVerified: activeSubject.isIdVerified,
      });
      setPdfConfirmation({
        filename,
        modules: activeChoices.map((c) => c.label),
      });
    } catch (err) {
      console.error('PDF report generation error:', err);
      setNotice('Could not generate the PDF report. Please try again.');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Export crisp 1028 x 648 PNG (exact ISO credit-card 85.6 x 53.98 aspect ratio)
  const handleDownloadIdCardPng = async () => {
    setIsDownloadingCard(true);
    try {
      const width = 1028;
      const height = 648; // 1028 / 648 = 1.5864 ≈ 85.6 / 53.98
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Background deep obsidian gradient
      const bg = ctx.createLinearGradient(0, 0, width, height);
      bg.addColorStop(0, '#070b19');
      bg.addColorStop(0.55, '#0f172a');
      bg.addColorStop(1, '#111827');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.roundRect(0, 0, width, height, 34);
      ctx.fill();

      // Subtle holographic radial glow
      const rad = ctx.createRadialGradient(width * 0.25, height * 0.2, 20, width * 0.25, height * 0.2, 520);
      rad.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
      rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, width, height);

      // Metallic border
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.roundRect(10, 10, width - 20, height - 20, 28);
      ctx.stroke();

      // Header branding
      ctx.fillStyle = '#f0f9ff';
      ctx.font = '800 34px Outfit, sans-serif';
      ctx.fillText('DAIVA', 42, 68);

      ctx.fillStyle = '#fcd34d';
      ctx.font = '600 17px "JetBrains Mono", monospace';
      ctx.fillText('VEDIC PATRIKA IDENTITY', 176, 65);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 17px "JetBrains Mono", monospace';
      ctx.fillText(liveComputedReport.patrikaSerial, width - 42, 65);
      ctx.textAlign = 'left';

      // Divider
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(42, 92);
      ctx.lineTo(width - 42, 92);
      ctx.stroke();

      // Photo frame on left
      const photoX = 42;
      const photoY = 124;
      const photoSize = 210;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(photoX, photoY, photoSize, photoSize, 22);
      ctx.clip();
      ctx.fillStyle = '#090d16';
      ctx.fillRect(photoX, photoY, photoSize, photoSize);

      let drewPhoto = false;
      if (effectivePhoto) {
        try {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Image load failed'));
            img.src = effectivePhoto;
          });
          const scale = Math.max(photoSize / img.width, photoSize / img.height);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          ctx.drawImage(
            img,
            photoX + (photoSize - drawW) / 2,
            photoY + (photoSize - drawH) / 2,
            drawW,
            drawH
          );
          drewPhoto = true;
        } catch {
          drewPhoto = false;
        }
      }
      if (!drewPhoto) {
        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 68px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          (activeSubject.natal.name || 'D').slice(0, 1).toUpperCase(),
          photoX + photoSize / 2,
          photoY + photoSize / 2 + 24
        );
        ctx.textAlign = 'left';
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(photoX, photoY, photoSize, photoSize, 22);
      ctx.stroke();

      // Identity Details beside Photo
      const infoX = 278;
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 32px "Plus Jakarta Sans", sans-serif';
      ctx.fillText((activeSubject.natal.name || 'Vedic Seeker').slice(0, 22), infoX, 160);

      ctx.fillStyle = '#38bdf8';
      ctx.font = '600 18px "JetBrains Mono", monospace';
      ctx.fillText(
        `${liveComputedReport.lagnaSymbol} ${liveComputedReport.lagnaSanskrit} Lagna`,
        infoX,
        198
      );

      ctx.fillStyle = '#fde68a';
      ctx.font = '600 17px "JetBrains Mono", monospace';
      ctx.fillText(
        `${liveComputedReport.moonNakshatra} · Pada ${liveComputedReport.moonPada}`,
        infoX,
        232
      );

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 16px "JetBrains Mono", monospace';
      ctx.fillText(`DOB: ${activeSubject.natal.date} · ${activeSubject.natal.time}`, infoX, 272);
      ctx.fillText(`CITY: ${(activeSubject.natal.city || 'India').slice(0, 28)}`, infoX, 302);
      ctx.fillText(
        `${activeSubject.natal.gender || 'Seeker'} · ${activeSubject.natal.maritalStatus || 'Single'}`,
        infoX,
        332
      );

      // Left bottom signature strip
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.beginPath();
      ctx.roundRect(42, 370, 595, 198, 18);
      ctx.fill();

      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText('VEDIC AVATAR SIGNATURE', 62, 405);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 21px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(liveComputedReport.avatar.title.slice(0, 40), 62, 440);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 15px "JetBrains Mono", monospace';
      ctx.fillText(
        `Moon: ${liveComputedReport.moonRashi}  |  Sun: ${liveComputedReport.sunRashi}`,
        62,
        482
      );
      ctx.fillStyle = '#34d399';
      ctx.fillText(
        activeSubject.isIdVerified
          ? 'SIDEREAL LAHIRI • NATIONAL ID VERIFIED'
          : 'SIDEREAL LAHIRI • DAIVA ENCRYPTED',
        62,
        526
      );

      // Right Side: QR Patrika Box
      const qrBoxX = 674;
      const qrBoxY = 124;
      const qrBoxW = 312;
      const qrBoxH = 444;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.roundRect(qrBoxX, qrBoxY, qrBoxW, qrBoxH, 22);
      ctx.fill();

      const offscreenQr = document.createElement('canvas');
      await QRCode.toCanvas(offscreenQr, daivaPayload.secretData, {
        width: 268,
        margin: 3,
        color: { dark: '#0f172a', light: '#ffffff' },
        errorCorrectionLevel: 'M',
      });
      ctx.drawImage(offscreenQr, qrBoxX + 22, qrBoxY + 34, 268, 268);

      ctx.fillStyle = '#0f172a';
      ctx.textAlign = 'center';
      ctx.font = '800 20px "JetBrains Mono", monospace';
      ctx.fillText('QR PATRIKA', qrBoxX + qrBoxW / 2, qrBoxY + 342);
      ctx.fillStyle = '#475569';
      ctx.font = '600 14px "JetBrains Mono", monospace';
      ctx.fillText('DAIVA QR PATRIKA', qrBoxX + qrBoxW / 2, qrBoxY + 372);
      ctx.fillStyle = '#0369a1';
      ctx.fillText(liveComputedReport.patrikaSerial, qrBoxX + qrBoxW / 2, qrBoxY + 404);
      ctx.textAlign = 'left';

      // Footer strip
      ctx.fillStyle = '#64748b';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.fillText('DAIVA ASTROLOGY OBSERVATORY • ISO 7810 ID-1 CREDIT CARD RATIO', 42, height - 28);

      const url = canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = url;
      link.download = `${liveComputedReport.patrikaSerial}-ID-Card.png`;
      link.click();
    } finally {
      setIsDownloadingCard(false);
    }
  };

  return (
    <div className="relative z-10 w-full flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 lg:px-8 pt-2 sm:pt-3 pb-14 sm:pb-28 font-sans">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Top Subject Bar & Photo Controls */}
        <section className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative w-14 h-14 rounded-2xl overflow-hidden border border-violet-400/40 bg-slate-950 flex items-center justify-center shrink-0">
              {effectivePhoto ? (
                <img
                  src={effectivePhoto}
                  alt={activeSubject.natal.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <User className="w-7 h-7 text-violet-300" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-white truncate">
                  {activeSubject.natal.name}
                </h3>
                {activeSubject.isIdVerified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-emerald-300">
                    <BadgeCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>ID Verified</span>
                  </span>
                )}
              </div>
              <p className="text-xs font-mono text-slate-300 truncate">
                {liveComputedReport.lagnaSymbol} {liveComputedReport.lagnaSanskrit} Lagna · {liveComputedReport.moonNakshatra} · {activeSubject.natal.city}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isVerified && sharedSeekers.length > 0 && (
              <select
                value={selectedSubjectId}
                onChange={(e) => {
                  setSelectedSubjectId(e.target.value);
                  setUploadedPhoto('');
                }}
                aria-label="Select chart subject"
                className="px-3 py-2 min-h-[44px] rounded-xl bg-slate-950 border border-white/15 text-xs font-mono text-slate-100 focus:outline-none focus:border-violet-400 cursor-pointer"
              >
                <option value="self">My Active Chart</option>
                {sharedSeekers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.city})
                  </option>
                ))}
              </select>
            )}

            <label className="px-3.5 py-2 min-h-[44px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono font-semibold text-violet-200 flex items-center gap-2 cursor-pointer transition-colors">
              <Camera className="w-4 h-4 text-violet-300" />
              <span>{effectivePhoto ? 'Change Photo' : 'Upload Photo'}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handlePhotoUpload}
              />
            </label>
          </div>
        </section>

        {/* Selection Choices + Action Buttons */}
        <section className="rounded-2xl bg-slate-900/80 border border-white/10 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white font-mono uppercase tracking-wider">
                Select Predictor Modules
              </h3>
              <p className="text-xs text-slate-400">
                Choose the insights to include in your Predictor&apos;s Report
              </p>
            </div>

            <button
              type="button"
              onClick={handleToggleAll}
              className="px-3 py-1.5 min-h-[36px] rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-[11px] font-mono text-violet-200 cursor-pointer whitespace-nowrap"
            >
              {selectedCount === CHOICE_META.length ? 'Clear All' : 'Select All'}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {CHOICE_META.map((choice) => {
              const Icon = choice.icon;
              const checked = selectedChoices[choice.key];
              return (
                <button
                  key={choice.key}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={() => toggleChoice(choice.key)}
                  className={`text-left p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3 min-h-[76px] ${
                    checked
                      ? 'bg-violet-600/20 border-violet-400/60 shadow-[0_0_18px_rgba(139,92,246,0.18)]'
                      : 'bg-slate-950/70 border-white/10 hover:border-white/25 opacity-75 hover:opacity-100'
                  }`}
                >
                  <div
                    className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                      checked
                        ? 'bg-violet-500 border-violet-300 text-white'
                        : 'bg-slate-900 border-white/25 text-transparent'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${checked ? 'text-violet-300' : 'text-slate-400'}`} />
                      <span className="text-xs font-bold text-white leading-snug">
                        {choice.label}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-snug">
                      {choice.subtitle}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {notice && (
            <div className="rounded-xl bg-amber-950/70 border border-amber-500/40 px-3.5 py-2.5 text-xs text-amber-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          {pdfConfirmation && (
            <div className="rounded-xl bg-emerald-950/70 border border-emerald-500/40 px-3.5 py-2.5 text-xs text-emerald-200 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold text-emerald-100">
                  Complete PDF Report Downloaded: <span className="font-mono">{pdfConfirmation.filename}</span>
                </p>
                <p className="text-[11px] text-emerald-300/90">
                  Included full natal chart, planetary positions, Vimshottari Dasha, and: {pdfConfirmation.modules.join(', ')}.
                </p>
              </div>
            </div>
          )}

          {/* Two Primary Generation Options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={handleGenerateIdCard}
              className="w-full py-3 px-5 min-h-[48px] rounded-xl bg-gradient-to-r from-amber-600/80 to-cyan-600/80 hover:from-amber-500 hover:to-cyan-500 border border-amber-300/40 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(245,158,11,0.2)] transition-all cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              <span>Generate ID Card</span>
            </button>

            <button
              type="button"
              disabled={isGeneratingPdf}
              onClick={() => void handleGenerateReport()}
              className="w-full py-3 px-5 min-h-[48px] rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 disabled:opacity-60 border border-violet-300/40 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.25)] transition-all cursor-pointer"
            >
              <FileDown className="w-4 h-4" />
              <span>
                {isGeneratingPdf
                  ? 'Generating PDF Report...'
                  : `Generate Predictor's Report PDF (${selectedCount})`}
              </span>
            </button>
          </div>
        </section>

        {/* GENERATED DAIVA CREDIT-CARD-RATIO ID CARD (85.6mm x 53.98mm -> 85.6 / 53.98) */}
        {showIdCard && (
          <section
            ref={idCardSectionRef}
            className="rounded-2xl bg-slate-900/75 border border-amber-400/25 p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-amber-200 font-mono uppercase tracking-wider">
                  DAIVA Patrika ID Card · Credit Card Ratio (85.6 × 53.98 mm)
                </h3>
                <p className="text-[11px] text-slate-400">
                  User photo paired with live DAIVA 4x4 Encrypted QR Patrika
                </p>
              </div>
              <button
                type="button"
                disabled={isDownloadingCard}
                onClick={() => void handleDownloadIdCardPng()}
                className="px-3.5 py-2 min-h-[40px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{isDownloadingCard ? 'Rendering...' : 'Download PNG'}</span>
              </button>
            </div>

            {/* Exact ISO/IEC 7810 ID-1 Credit Card Aspect Container */}
            <div className="w-full max-w-[470px] mx-auto aspect-[85.6/53.98] relative rounded-2xl bg-gradient-to-br from-[#070b18] via-[#0e172d] to-[#131b33] border border-amber-300/55 shadow-[0_18px_45px_rgba(0,0,0,0.65),0_0_30px_rgba(56,189,248,0.16)] overflow-hidden p-3 sm:p-4 flex flex-col justify-between select-none">
              {/* Subtle metallic sheen & grid */}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-[radial-gradient(circle_at_20%_15%,rgba(56,189,248,0.18),transparent_55%),radial-gradient(circle_at_85%_85%,rgba(251,191,36,0.14),transparent_50%)] pointer-events-none"
              />

              {/* Top Card Band */}
              <div className="relative z-10 flex items-center justify-between gap-2 border-b border-white/15 pb-1.5">
                <div className="flex items-baseline gap-2 min-w-0">
                  <span className="text-xs sm:text-base font-extrabold tracking-[0.28em] text-sky-50 font-sans">
                    DAIVA
                  </span>
                  <span className="text-[8px] sm:text-[10px] font-mono font-semibold text-amber-300 tracking-wider truncate">
                    PATRIKA ID
                  </span>
                </div>
                <span className="text-[8px] sm:text-[10px] font-mono text-slate-300 shrink-0 tabular-nums">
                  {liveComputedReport.patrikaSerial}
                </span>
              </div>

              {/* Middle Split: User Photo + Details (Left) | QR Patrika Side (Right) */}
              <div className="relative z-10 flex-1 min-h-0 flex items-center justify-between gap-2.5 sm:gap-4 py-1.5">
                {/* User Photo & Identity Column */}
                <div className="flex-1 min-w-0 flex items-center gap-2.5 sm:gap-3">
                  <div className="w-[34%] max-w-[84px] aspect-square rounded-xl overflow-hidden border border-sky-300/50 bg-slate-950 flex items-center justify-center shrink-0 shadow-inner">
                    {effectivePhoto ? (
                      <img
                        src={effectivePhoto}
                        alt={activeSubject.natal.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-sky-300">
                        <User className="w-6 h-6 sm:w-8 sm:h-8" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-0.5 sm:space-y-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <h4 className="text-[11px] sm:text-sm font-bold text-white truncate">
                        {activeSubject.natal.name}
                      </h4>
                      {activeSubject.isIdVerified && (
                        <BadgeCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[9px] sm:text-[11px] font-mono text-sky-300 font-semibold truncate">
                      {liveComputedReport.lagnaSymbol} {liveComputedReport.lagnaSanskrit} Lagna
                    </p>
                    <p className="text-[8px] sm:text-[10px] font-mono text-amber-200 truncate">
                      {liveComputedReport.moonNakshatra} · P{liveComputedReport.moonPada}
                    </p>
                    <p className="text-[8px] sm:text-[10px] font-mono text-slate-300 truncate tabular-nums">
                      {activeSubject.natal.date} · {activeSubject.natal.time}
                    </p>
                    <p className="text-[8px] sm:text-[10px] font-mono text-slate-400 truncate">
                      {activeSubject.natal.city}
                    </p>
                  </div>
                </div>

                {/* QR Patrika Side */}
                <div className="w-[33%] max-w-[132px] shrink-0 h-full flex flex-col items-center justify-center rounded-xl bg-white p-1.5 sm:p-2 shadow-lg">
                  <canvas
                    ref={idCardQrCanvasRef}
                    className="w-full max-w-[92px] sm:max-w-[104px] aspect-square h-auto rounded"
                  />
                  <div className="mt-1 flex items-center gap-1 text-[7px] sm:text-[9px] font-mono font-extrabold text-slate-900 tracking-tight whitespace-nowrap">
                    <QrCode className="w-2.5 h-2.5 text-cyan-700 shrink-0" />
                    <span>QR PATRIKA</span>
                  </div>
                </div>
              </div>

              {/* Bottom Micro Footer Strip */}
              <div className="relative z-10 flex items-center justify-between gap-2 border-t border-white/15 pt-1 text-[7px] sm:text-[9px] font-mono text-slate-300">
                <span className="flex items-center gap-1 text-emerald-300 font-semibold truncate">
                  <ShieldCheck className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                  <span className="truncate">
                    {activeSubject.isIdVerified ? 'NATIONAL ID & SIDEREAL LAHIRI' : 'SIDEREAL LAHIRI PATRIKA'}
                  </span>
                </span>
                <span className="text-slate-400 shrink-0">
                  {activeSubject.natal.gender || 'Seeker'}
                </span>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
};
