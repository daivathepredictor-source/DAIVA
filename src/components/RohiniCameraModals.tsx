import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Camera,
  CheckCircle2,
  Compass,
  Loader2,
  MapPin,
  QrCode,
  RefreshCw,
  ScanFace,
  Upload,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { User as FirebaseUser } from 'firebase/auth';
import { SeekerConnectionRecord } from '../types';
import { matchRohiniMemberByPhoto, MemberPhotoMatchResult } from '../utils/aiVerificationClient';
import { isSeekerOnline } from '../utils/firestoreConnections';

interface LiveCameraCaptureProps {
  facingMode?: 'user' | 'environment';
  onCaptureDataUrl: (dataUrl: string) => void;
  onCancel: () => void;
  guideType: 'face' | 'id_card';
  captureLabel: string;
}

export const LiveCameraFrame: React.FC<LiveCameraCaptureProps> = ({
  facingMode = 'environment',
  onCaptureDataUrl,
  onCancel,
  guideType,
  captureLabel,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraMode, setCameraMode] = useState<'user' | 'environment'>(facingMode);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let active = true;
    setIsReady(false);
    setCameraError(null);

    const stopStream = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const start = async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera access is not available in this browser. Please upload an image instead.');
        return;
      }
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: cameraMode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
          if (active) setIsReady(true);
        }
      } catch {
        if (active) {
          setCameraError('Camera permission denied or device camera unavailable.');
        }
      }
    };

    void start();
    return () => {
      active = false;
      stopStream();
    };
  }, [cameraMode]);

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const canvas = document.createElement('canvas');

    if (guideType === 'id_card') {
      // Crop generously around the centered 85.6:53.98 ID card outline so edges stay crisp and legible
      const cardAspect = 85.6 / 53.98;
      let cropW = vw * 0.9;
      let cropH = cropW / cardAspect;
      if (cropH > vh * 0.9) {
        cropH = vh * 0.9;
        cropW = cropH * cardAspect;
      }
      const sx = Math.max(0, Math.round((vw - cropW) / 2));
      const sy = Math.max(0, Math.round((vh - cropH) / 2));
      const sw = Math.min(vw - sx, Math.round(cropW));
      const sh = Math.min(vh - sy, Math.round(cropH));

      const targetW = Math.min(1280, Math.max(800, sw));
      const targetH = Math.round(targetW * (sh / sw));
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
    } else {
      const maxDim = 900;
      const scale = Math.min(1, maxDim / Math.max(vw, vh));
      canvas.width = Math.max(1, Math.round(vw * scale));
      canvas.height = Math.max(1, Math.round(vh * scale));
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      if (cameraMode === 'user') {
        ctx.translate(canvas.width, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }

    const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
    onCaptureDataUrl(dataUrl);
  };

  return (
    <div className="space-y-3">
      {cameraError ? (
        <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 p-4 text-xs text-rose-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{cameraError}</span>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="px-2.5 py-1 rounded-lg bg-white/10 text-white font-mono text-[11px] cursor-pointer shrink-0"
          >
            Close
          </button>
        </div>
      ) : (
        <div className="relative rounded-2xl overflow-hidden border border-cyan-500/40 bg-black aspect-[4/3] sm:aspect-video">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className={`w-full h-full object-cover ${cameraMode === 'user' && guideType === 'face' ? '-scale-x-100' : ''}`}
          />

          {/* Overlay Guides */}
          {guideType === 'id_card' ? (
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center p-4 bg-black/30">
              {/* ISO Credit / Aadhaar Card Aspect Outline */}
              <div className="w-[86%] max-w-[390px] aspect-[85.6/53.98] relative rounded-xl border-2 border-dashed border-emerald-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.52)] bg-emerald-400/[0.03] flex flex-col justify-between p-2.5 sm:p-3">
                {/* Corner Brackets */}
                <span className="absolute -top-0.5 -left-0.5 w-4 h-4 border-t-3 border-l-3 border-emerald-300 rounded-tl-md" />
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 border-t-3 border-r-3 border-emerald-300 rounded-tr-md" />
                <span className="absolute -bottom-0.5 -left-0.5 w-4 h-4 border-b-3 border-l-3 border-emerald-300 rounded-bl-md" />
                <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 border-b-3 border-r-3 border-emerald-300 rounded-br-md" />

                <div className="text-[9px] sm:text-[10px] font-mono font-bold text-emerald-200 tracking-wider uppercase text-center bg-slate-950/75 rounded py-0.5 px-2 self-center">
                  Align Aadhaar / ID Card Inside Outline
                </div>

                {/* Inner Aadhaar Layout Guides: Photo Zone + Name/DOB Lines */}
                <div className="flex items-center gap-3 flex-1 py-1.5 px-1">
                  <div className="w-[26%] aspect-[3/4] rounded-md border-2 border-dashed border-cyan-300/85 bg-cyan-400/10 flex flex-col items-center justify-center text-center p-1">
                    <User className="w-4 h-4 text-cyan-200/80" />
                    <span className="text-[8px] font-mono text-cyan-100 font-bold leading-tight mt-0.5">
                      ID PHOTO
                    </span>
                  </div>
                  <div className="flex-1 space-y-1.5">
                    <div className="h-2.5 w-4/5 rounded bg-white/15" />
                    <div className="text-[8px] font-mono text-emerald-200/85 uppercase">
                      Name &amp; DOB Visible
                    </div>
                    <div className="h-2 w-2/3 rounded bg-white/15" />
                    <div className="h-2 w-1/2 rounded bg-white/10" />
                  </div>
                </div>

                <div className="text-[8px] font-mono text-slate-200/85 text-center">
                  Ensure Name, DOB &amp; Portrait Photo are sharp &amp; glare-free
                </div>
              </div>
            </div>
          ) : (
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
              <div className="w-40 h-48 sm:w-48 sm:h-56 rounded-[50%] border-2 border-dashed border-cyan-400/80 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] flex items-end justify-center pb-3">
                <span className="text-[10px] font-mono font-bold text-cyan-200 bg-slate-950/80 px-2 py-0.5 rounded">
                  Center Face Clearly
                </span>
              </div>
            </div>
          )}

          {/* Camera Action Controls */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCameraMode((prev) => (prev === 'user' ? 'environment' : 'user'))}
              title="Switch Front / Rear Camera"
              className="p-2 rounded-lg bg-slate-900/85 hover:bg-slate-800 border border-white/15 text-slate-200 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Stop camera"
              className="p-2 rounded-lg bg-slate-900/85 hover:bg-rose-900/80 border border-white/15 text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="absolute bottom-3 inset-x-3 flex justify-center">
            <button
              type="button"
              disabled={!isReady}
              onClick={handleSnap}
              className="px-4 py-2 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 border border-emerald-300/50 text-white font-mono text-xs font-bold flex items-center gap-2 shadow-lg cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>{isReady ? captureLabel : 'Starting Camera...'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface AvatarSelfieModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCaptured: (dataUrl: string) => void;
}

export const AvatarSelfieModal: React.FC<AvatarSelfieModalProps> = ({
  isOpen,
  onClose,
  onCaptured,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-6 bg-slate-950/90 backdrop-blur-xl font-sans">
      <div className="relative w-full max-w-lg rounded-2xl bg-[#070B16] border border-cyan-500/35 shadow-[0_0_60px_rgba(6,182,212,0.2)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Camera className="w-4 h-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-white font-mono uppercase">
              Capture Profile Picture
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <LiveCameraFrame
          facingMode="user"
          guideType="face"
          captureLabel="Capture Face Photo"
          onCaptureDataUrl={(dataUrl) => {
            onCaptured(dataUrl);
            onClose();
          }}
          onCancel={onClose}
        />
      </div>
    </div>
  );
};

interface FindMemberByPhotoModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: FirebaseUser | null;
  seekers: SeekerConnectionRecord[];
  myUid?: string;
  myProfileExists: boolean;
  onPreviewBirthChart: (record: SeekerConnectionRecord) => void;
  onOpenQrMatch: (record: SeekerConnectionRecord) => void;
  onSendConnect: (record: SeekerConnectionRecord) => Promise<void>;
  onJumpToDiscoverCard: (record: SeekerConnectionRecord) => void;
}

export const FindMemberByPhotoModal: React.FC<FindMemberByPhotoModalProps> = ({
  isOpen,
  onClose,
  user,
  seekers,
  myUid,
  myProfileExists,
  onPreviewBirthChart,
  onOpenQrMatch,
  onSendConnect,
  onJumpToDiscoverCard,
}) => {
  const [mode, setMode] = useState<'camera' | 'upload'>('camera');
  const [capturedPreview, setCapturedPreview] = useState<string>('');
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [matchResult, setMatchResult] = useState<MemberPhotoMatchResult | null>(null);
  const [matchedMember, setMatchedMember] = useState<SeekerConnectionRecord | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setCapturedPreview('');
      setIsSearching(false);
      setError(null);
      setMatchResult(null);
      setMatchedMember(null);
      setMode('camera');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const searchableMembers = seekers.filter(
    (s) => typeof s.profilePhoto === 'string' && s.profilePhoto.trim().length >= 20
  );

  const runPhotoMatch = async (source: File | string, previewUrl: string) => {
    if (!user) {
      setError('Sign in with Google to search Rohini members by photo.');
      return;
    }
    setCapturedPreview(previewUrl);
    setError(null);
    setMatchResult(null);
    setMatchedMember(null);
    setIsSearching(true);

    try {
      const result = await matchRohiniMemberByPhoto({
        user,
        capturedSource: source,
        candidates: searchableMembers,
      });
      setMatchResult(result);
      if (result.matchedMemberId) {
        const found = searchableMembers.find((s) => s.id === result.matchedMemberId) || null;
        setMatchedMember(found);
        if (found) {
          onJumpToDiscoverCard(found);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to match photo against Rohini members.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const url = typeof ev.target?.result === 'string' ? ev.target.result : '';
      if (url) void runPhotoMatch(file, url);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const isSelf = matchedMember && myUid && (matchedMember.id === myUid || matchedMember.ownerUid === myUid);
  const online = matchedMember ? isSeekerOnline(matchedMember) : false;

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-3 sm:p-6 bg-slate-950/90 backdrop-blur-xl font-sans">
      <div className="relative w-full max-w-2xl max-h-[92vh] flex flex-col rounded-3xl bg-[#070B16] border border-cyan-500/35 shadow-[0_0_70px_rgba(6,182,212,0.22)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-[#0B1020]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
              <ScanFace className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white font-mono uppercase truncate">
                Find Rohini Member by Photo
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                Capture or upload a person&apos;s photo to locate their matching Rohini profile card
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {searchableMembers.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-6 text-center text-xs text-slate-300">
              No Rohini members have profile pictures available to match yet.
            </div>
          ) : (
            <>
              {/* Capture Mode Tabs */}
              {!matchedMember && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('camera');
                      setCapturedPreview('');
                      setMatchResult(null);
                      setError(null);
                    }}
                    className={`flex-1 py-2.5 px-3 rounded-xl font-mono text-xs font-bold flex items-center justify-center gap-2 border cursor-pointer ${
                      mode === 'camera'
                        ? 'bg-cyan-600/35 border-cyan-400/60 text-white'
                        : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Camera className="w-4 h-4" />
                    <span>Capture via Camera</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('upload');
                      setMatchResult(null);
                      setError(null);
                    }}
                    className={`flex-1 py-2.5 px-3 rounded-xl font-mono text-xs font-bold flex items-center justify-center gap-2 border cursor-pointer ${
                      mode === 'upload'
                        ? 'bg-cyan-600/35 border-cyan-400/60 text-white'
                        : 'bg-slate-900 border-white/10 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload Photo</span>
                  </button>
                </div>
              )}

              {error && (
                <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 p-3 text-xs text-rose-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {/* Camera / Upload Area */}
              {!isSearching && !matchedMember && (
                <>
                  {mode === 'camera' && !capturedPreview && (
                    <LiveCameraFrame
                      facingMode="environment"
                      guideType="face"
                      captureLabel="Capture & Find Member"
                      onCaptureDataUrl={(dataUrl) => void runPhotoMatch(dataUrl, dataUrl)}
                      onCancel={onClose}
                    />
                  )}

                  {mode === 'upload' && (
                    <label className="block rounded-2xl border border-dashed border-cyan-400/45 hover:border-cyan-400 bg-cyan-500/5 hover:bg-cyan-500/10 p-8 text-center cursor-pointer space-y-2 transition-colors">
                      <Upload className="w-8 h-8 text-cyan-400 mx-auto" />
                      <div className="text-xs font-mono font-bold text-cyan-100">
                        Select a Photo of the Person
                      </div>
                      <p className="text-[11px] text-slate-400">
                        AI will match their face against {searchableMembers.length} Rohini member profile picture(s)
                      </p>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handleFileSelect}
                      />
                    </label>
                  )}
                </>
              )}

              {/* Searching Loader */}
              {isSearching && (
                <div className="py-10 flex flex-col items-center justify-center text-center space-y-3 rounded-2xl bg-slate-900/75 border border-white/10">
                  {capturedPreview && (
                    <img
                      src={capturedPreview}
                      alt="Captured query"
                      className="w-20 h-20 rounded-2xl object-cover border-2 border-cyan-400/60 shadow-lg"
                    />
                  )}
                  <Loader2 className="w-7 h-7 text-cyan-400 animate-spin" />
                  <div className="text-xs font-mono font-bold text-cyan-200">
                    Matching face against {searchableMembers.length} Rohini member(s)...
                  </div>
                </div>
              )}

              {/* No Match Result */}
              {!isSearching && matchResult && !matchedMember && (
                <div className="rounded-2xl bg-amber-950/40 border border-amber-500/35 p-5 space-y-3 text-center">
                  <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
                  <div className="text-sm font-bold text-amber-100">
                    No Matching Rohini Member Found
                  </div>
                  <p className="text-xs text-slate-300 max-w-md mx-auto">
                    {matchResult.reason}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCapturedPreview('');
                      setMatchResult(null);
                      setError(null);
                    }}
                    className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-mono text-xs font-bold cursor-pointer"
                  >
                    Try Another Photo
                  </button>
                </div>
              )}

              {/* Matched Member Profile Card! */}
              {!isSearching && matchedMember && matchResult && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/40 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-emerald-200 font-mono">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        Profile Match Found ({matchResult.confidence}% match)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCapturedPreview('');
                        setMatchResult(null);
                        setMatchedMember(null);
                      }}
                      className="text-[11px] font-mono text-cyan-300 hover:text-white underline cursor-pointer"
                    >
                      Scan Another
                    </button>
                  </div>

                  {/* Direct Member Profile Card */}
                  <div className="relative rounded-2xl bg-slate-900/90 border border-cyan-400/50 p-5 space-y-4 shadow-[0_0_32px_rgba(34,211,238,0.18)]">
                    <div className="absolute top-4 right-4 inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          online ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]' : 'bg-slate-500'
                        }`}
                      />
                      <span className={online ? 'text-emerald-300' : 'text-slate-400'}>
                        {online ? 'Online' : 'Offline'}
                      </span>
                    </div>

                    <div className="flex items-start gap-4">
                      <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-cyan-400/60 bg-slate-950 shrink-0">
                        {matchedMember.profilePhoto ? (
                          <img
                            src={matchedMember.profilePhoto}
                            alt={matchedMember.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User className="w-8 h-8 text-slate-500 m-auto" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5 pr-16">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-base font-bold text-white truncate">
                            {matchedMember.name}
                          </h4>
                          {matchedMember.isIdVerified && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300">
                              <BadgeCheck className="w-3 h-3" />
                              <span>ID Verified</span>
                            </span>
                          )}
                          {isSelf && (
                            <span className="text-[10px] font-mono text-cyan-300 font-bold">
                              (Your Profile)
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs font-mono text-slate-300">
                          <div>Age: <span className="text-amber-300 font-semibold">{matchedMember.age} Yrs</span></div>
                          <div>Gender: <span className="text-sky-300 font-semibold">{matchedMember.gender}</span></div>
                          <div>Status: <span className="text-emerald-300 font-semibold">{matchedMember.maritalStatus}</span></div>
                          <div className="flex items-center gap-1 truncate">
                            <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                            <span className="truncate">{matchedMember.city}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-400">
                      {matchResult.reason}
                    </p>

                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onPreviewBirthChart(matchedMember);
                        }}
                        className="px-3 py-2 rounded-xl bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/40 text-blue-200 font-mono text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Compass className="w-3.5 h-3.5" />
                        <span>Birth Chart</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenQrMatch(matchedMember);
                        }}
                        className="px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 font-mono text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                        <span>QR Match</span>
                      </button>

                      {!isSelf && (
                        matchedMember.connectionStatus === 'connected' ? (
                          <span className="ml-auto px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-mono text-xs font-bold flex items-center gap-1.5">
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Connected</span>
                          </span>
                        ) : matchedMember.connectionStatus === 'none' || !matchedMember.connectionStatus ? (
                          <button
                            type="button"
                            onClick={() => void onSendConnect(matchedMember)}
                            className="ml-auto px-3.5 py-2 rounded-xl bg-cyan-600/40 hover:bg-cyan-600/60 border border-cyan-400/50 text-cyan-100 font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{myProfileExists ? 'Connect' : 'Link Profile to Connect'}</span>
                          </button>
                        ) : (
                          <span className="ml-auto px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 font-mono text-xs">
                            Request Pending
                          </span>
                        )
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
