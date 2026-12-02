import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Compass,
  Crown,
  FileCheck2,
  Heart,
  IdCard,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  QrCode,
  ScanFace,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { IdDocumentType, SeekerConnectionRecord, UserNatalData } from '../types';
import { ChartInput } from '../utils/compatibilityEngine';
import { soundEngine } from '../utils/soundEngine';
import { useFirebase } from './FirebaseProvider';
import { VedicKundaliChart } from './VedicKundaliChart';
import { ConnectionQRModal } from './ConnectionQRModal';
import { SwayamvarSection } from './SwayamvarSection';
import {
  AadhaarAiVerificationResult,
  detectProfileFace,
} from '../utils/aiVerificationClient';
import {
  AvatarSelfieModal,
  FindMemberByPhotoModal,
  LiveCameraFrame,
} from './RohiniCameraModals';
import {
  VALID_ID_TYPES,
  acceptConnectionRequest,
  compressPhotoForFirestore,
  deleteSeekerProfile,
  isSeekerOnline,
  publishMyLinkedProfile,
  removeConnectionEdge,
  sendLinkedConnectionRequest,
  upsertUserPrivateProfile,
  verifyNationalIdentityCard,
} from '../utils/firestoreConnections';

interface RohiniSectionProps {
  currentUserNatal: UserNatalData;
  onUpdateNatal: (data: UserNatalData) => void;
  onLoadInKundali: (data: UserNatalData) => void;
  onOpenKundaliModal: () => void;
}

type RohiniSubTab = 'discover' | 'swayamvar' | 'requests' | 'connected' | 'profile';

function extractReadableError(err: any, fallback: string): string {
  const raw = err?.message ? String(err.message) : '';
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        return parsed.error;
      }
    } catch {
      // Plain error string
    }
    return raw;
  }
  return fallback;
}

export const RohiniSection: React.FC<RohiniSectionProps> = ({
  currentUserNatal,
  onUpdateNatal,
  onLoadInKundali,
  onOpenKundaliModal,
}) => {
  const {
    user,
    isVerified,
    sharedSeekers,
    myProfile,
    myIdentity,
    connectionEdges,
    pendingIncomingCount,
    cloudError,
    clearCloudError,
    signInWithGoogle,
    logout,
  } = useFirebase();

  const [subTab, setSubTab] = useState<RohiniSubTab>('discover');
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [verifiedOnly, setVerifiedOnly] = useState(false);

  const [toast, setToast] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Birth chart & QR inspection modals
  const [chartPreviewRecord, setChartPreviewRecord] = useState<SeekerConnectionRecord | null>(null);
  const [chartStyle, setChartStyle] = useState<'north' | 'south'>('north');
  const [qrRecord, setQrRecord] = useState<SeekerConnectionRecord | null>(null);

  // My Single Profile editor state
  const [profileForm, setProfileForm] = useState<UserNatalData>({ ...currentUserNatal });
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [confirmDeleteMyProfile, setConfirmDeleteMyProfile] = useState(false);
  const [avatarCameraOpen, setAvatarCameraOpen] = useState(false);
  const [avatarFaceState, setAvatarFaceState] = useState<{
    status: 'idle' | 'checking' | 'accepted' | 'rejected';
    reason?: string;
    checkedPhoto?: string;
  }>({ status: 'idle' });

  // National Identity Card Verification state (raw ID image is never persisted)
  const [idDocType, setIdDocType] = useState<IdDocumentType>('Aadhaar Card');
  const [idCardFile, setIdCardFile] = useState<File | null>(null);
  const [idCapturedDataUrl, setIdCapturedDataUrl] = useState<string>('');
  const [idCardPreviewUrl, setIdCardPreviewUrl] = useState<string>('');
  const [idCameraOpen, setIdCameraOpen] = useState(false);
  const [isVerifyingId, setIsVerifyingId] = useState(false);
  const [idVerificationBreakdown, setIdVerificationBreakdown] =
    useState<AadhaarAiVerificationResult | null>(null);

  // Snap-to-Find Rohini Member by Photo
  const [findByPhotoOpen, setFindByPhotoOpen] = useState(false);
  const [highlightedMemberId, setHighlightedMemberId] = useState<string | null>(null);

  const showToast = (text: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5500);
  };

  // Keep profileForm aligned with the user's existing linked profile when it loads
  useEffect(() => {
    if (myProfile) {
      const existingPhoto = myProfile.profilePhoto || '';
      setProfileForm({
        name: myProfile.name,
        date: myProfile.date,
        time: myProfile.time,
        city: myProfile.city,
        latitude: myProfile.latitude,
        longitude: myProfile.longitude,
        gender: myProfile.gender,
        maritalStatus: myProfile.maritalStatus,
        profilePhoto: existingPhoto,
      });
      if (existingPhoto.length >= 20) {
        setAvatarFaceState({
          status: 'accepted',
          reason: 'Saved ROHINI face profile',
          checkedPhoto: existingPhoto,
        });
      }
    } else {
      setProfileForm({
        ...currentUserNatal,
        name:
          currentUserNatal.name === 'Vedic Seeker' && user?.displayName
            ? user.displayName
            : currentUserNatal.name,
      });
    }
  }, [myProfile, currentUserNatal, user?.displayName]);

  // Revoke object URL preview cleanly on change/unmount
  useEffect(() => {
    return () => {
      if (idCardPreviewUrl && idCardPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(idCardPreviewUrl);
      }
    };
  }, [idCardPreviewUrl]);

  // Close top-right profile menu on outside click or Escape
  useEffect(() => {
    if (!profileMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  const peerProfiles = useMemo(() => {
    if (!user) return [];
    return sharedSeekers.filter(
      (rec) => rec.id !== user.uid && rec.ownerUid !== user.uid
    );
  }, [sharedSeekers, user]);

  const filteredDiscover = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return peerProfiles.filter((rec) => {
      if (verifiedOnly && !rec.isIdVerified) return false;
      if (!q) return true;
      return (
        rec.name.toLowerCase().includes(q) ||
        rec.city.toLowerCase().includes(q) ||
        rec.gender.toLowerCase().includes(q) ||
        rec.maritalStatus.toLowerCase().includes(q)
      );
    });
  }, [peerProfiles, searchQuery, verifiedOnly]);

  const incomingRequests = useMemo(() => {
    if (!user) return [];
    return connectionEdges
      .filter((edge) => edge.toOwnerUid === user.uid && edge.status === 'pending')
      .map((edge) => {
        const sender = sharedSeekers.find(
          (s) => s.id === edge.fromSeekerId || s.ownerUid === edge.fromUid
        );
        return { edge, sender };
      })
      .filter((item): item is { edge: typeof item.edge; sender: SeekerConnectionRecord } => Boolean(item.sender));
  }, [connectionEdges, sharedSeekers, user]);

  const outgoingRequests = useMemo(() => {
    if (!user) return [];
    return connectionEdges
      .filter((edge) => edge.fromUid === user.uid && edge.status === 'pending')
      .map((edge) => {
        const target = sharedSeekers.find(
          (s) => s.id === edge.toSeekerId || s.ownerUid === edge.toOwnerUid
        );
        return { edge, target };
      })
      .filter((item): item is { edge: typeof item.edge; target: SeekerConnectionRecord } => Boolean(item.target));
  }, [connectionEdges, sharedSeekers, user]);

  const connectedPeers = useMemo(() => {
    return peerProfiles.filter((rec) => rec.connectionStatus === 'connected');
  }, [peerProfiles]);

  const activeScannerChart: ChartInput | undefined = useMemo(() => {
    if (myProfile) {
      return {
        name: myProfile.name,
        ascendantDegree: myProfile.ascendantDegree,
        planets: myProfile.planets,
        gender: myProfile.gender,
      };
    }
    return undefined;
  }, [myProfile]);

  const isIdVerified = Boolean(
    myIdentity?.idVerificationStatus === 'verified' || myProfile?.isIdVerified
  );
  const isMarriageLockedOrSealed = Boolean(
    myProfile?.marriageLocked || (myProfile?.marriageSealId && myProfile.marriageSealId !== '')
  );

  // Actions
  const handleSendConnect = async (target: SeekerConnectionRecord) => {
    if (!user || !isVerified) {
      showToast('Sign in with Google first to send connection requests.', 'info');
      return;
    }
    if (!myProfile) {
      setSubTab('profile');
      showToast(
        'Create your single Google-linked ROHINI profile first. Connection requests can only be sent from your own linked profile.',
        'info'
      );
      return;
    }

    setBusyIds((prev) => ({ ...prev, [target.id]: true }));
    try {
      await sendLinkedConnectionRequest(user, target);
      soundEngine.playChime(880, 'triangle', 0.25);
      showToast(`Connection request sent to ${target.name} from ${myProfile.name}.`, 'success');
    } catch (err) {
      showToast(extractReadableError(err, 'Unable to send connection request.'), 'error');
    } finally {
      setBusyIds((prev) => ({ ...prev, [target.id]: false }));
    }
  };

  const handleAcceptRequest = async (edgeId: string, senderName: string) => {
    setBusyIds((prev) => ({ ...prev, [edgeId]: true }));
    try {
      await acceptConnectionRequest(edgeId);
      soundEngine.playChime(960, 'triangle', 0.25);
      showToast(`You are now connected with ${senderName} on ROHINI.`, 'success');
    } catch (err) {
      showToast(extractReadableError(err, 'Failed to accept connection request.'), 'error');
    } finally {
      setBusyIds((prev) => ({ ...prev, [edgeId]: false }));
    }
  };

  const handleRemoveEdge = async (edgeId: string, message: string) => {
    setBusyIds((prev) => ({ ...prev, [edgeId]: true }));
    try {
      await removeConnectionEdge(edgeId);
      soundEngine.playChime(480, 'sine', 0.2);
      showToast(message, 'info');
    } catch (err) {
      showToast(extractReadableError(err, 'Failed to update connection state.'), 'error');
    } finally {
      setBusyIds((prev) => ({ ...prev, [edgeId]: false }));
    }
  };

  const handleAvatarCandidate = async (source: File | string) => {
    if (!user || !isVerified) {
      showToast('Sign in with Google first to upload and verify your profile photo.', 'info');
      return;
    }
    if (typeof source !== 'string' && !source.type.startsWith('image/')) {
      showToast('Please select a valid image file (JPG, PNG, or WebP).', 'error');
      return;
    }

    setAvatarFaceState({ status: 'checking', reason: 'Checking image for a clear human face...' });
    try {
      const detection = await detectProfileFace(user, source);
      if (!detection.accepted) {
        setAvatarFaceState({
          status: 'rejected',
          reason: detection.reason || 'No clear single human face detected.',
        });
        showToast(
          `Photo rejected: ${detection.reason || 'No clear human face detected.'}`,
          'error'
        );
        return;
      }

      let rawDataUrl = typeof source === 'string' ? source : '';
      if (!rawDataUrl && typeof source !== 'string') {
        rawDataUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onload = (ev) => resolve(typeof ev.target?.result === 'string' ? ev.target.result : '');
          reader.onerror = () => resolve('');
          reader.readAsDataURL(source);
        });
      }

      const compact = await compressPhotoForFirestore(rawDataUrl);
      if (!compact || compact.length < 20) {
        setAvatarFaceState({
          status: 'rejected',
          reason: 'Unable to optimize profile picture. Please try another photo.',
        });
        showToast('Could not process profile picture. Please choose another image.', 'error');
        return;
      }

      setProfileForm((prev) => ({ ...prev, profilePhoto: compact }));
      setAvatarFaceState({
        status: 'accepted',
        reason: detection.reason || 'Clear human face detected.',
        checkedPhoto: compact,
      });
      soundEngine.playChime(860, 'sine', 0.2);
      showToast('Face detected and profile photo accepted.', 'success');
    } catch (err) {
      const msg = extractReadableError(err, 'AI face detection could not verify this photo.');
      setAvatarFaceState({ status: 'rejected', reason: msg });
      showToast(msg, 'error');
    }
  };

  const handleSaveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isVerified) {
      await signInWithGoogle();
      return;
    }
    if (!profileForm.name.trim()) {
      showToast('Please enter your display name.', 'error');
      return;
    }
    if (!profileForm.profilePhoto || profileForm.profilePhoto.length < 20) {
      showToast('Profile picture is mandatory for ROHINI. Upload or capture a clear photo of your face.', 'error');
      return;
    }
    if (avatarFaceState.status === 'checking') {
      showToast('Please wait for AI face detection to finish checking your photo.', 'info');
      return;
    }
    if (avatarFaceState.status === 'rejected') {
      showToast(avatarFaceState.reason || 'Your current photo did not pass face detection. Please upload a clear face photo.', 'error');
      return;
    }

    setIsSavingProfile(true);
    try {
      // Ensure photo was face-verified by AI if not already verified in this session
      if (avatarFaceState.checkedPhoto !== profileForm.profilePhoto) {
        const detection = await detectProfileFace(user, profileForm.profilePhoto);
        if (!detection.accepted) {
          setAvatarFaceState({
            status: 'rejected',
            reason: detection.reason || 'No clear human face detected.',
          });
          showToast(`Photo rejected: ${detection.reason}`, 'error');
          setIsSavingProfile(false);
          return;
        }
        setAvatarFaceState({
          status: 'accepted',
          reason: detection.reason,
          checkedPhoto: profileForm.profilePhoto,
        });
      }

      await publishMyLinkedProfile(user, profileForm);
      await upsertUserPrivateProfile(user, { displayName: profileForm.name });
      onUpdateNatal({ ...currentUserNatal, ...profileForm });
      soundEngine.playChime(780, 'sine', 0.25);
      showToast('Profile saved & face reference stored securely with your Name and DOB.', 'success');
    } catch (err) {
      showToast(extractReadableError(err, 'Unable to save your ROHINI profile.'), 'error');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleDeleteMyProfile = async () => {
    if (!user || !myProfile) return;
    setIsSavingProfile(true);
    try {
      await deleteSeekerProfile(myProfile.id);
      setConfirmDeleteMyProfile(false);
      showToast('Your ROHINI profile has been removed.', 'info');
    } catch (err) {
      showToast(extractReadableError(err, 'Unable to delete your profile.'), 'error');
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSelectIdCard = (file: File) => {
    if (idCardPreviewUrl && idCardPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(idCardPreviewUrl);
    }
    setIdCameraOpen(false);
    setIdCapturedDataUrl('');
    setIdCardFile(file);
    setIdCardPreviewUrl(URL.createObjectURL(file));
    setIdVerificationBreakdown(null);
  };

  const handleCapturedIdCard = (dataUrl: string) => {
    if (idCardPreviewUrl && idCardPreviewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(idCardPreviewUrl);
    }
    setIdCameraOpen(false);
    setIdCardFile(null);
    setIdCapturedDataUrl(dataUrl);
    setIdCardPreviewUrl(dataUrl);
    setIdVerificationBreakdown(null);
  };

  const handleVerifyIdCard = async () => {
    if (!user || !isVerified) {
      showToast('Sign in with Google first to verify your National Identity Card.', 'info');
      return;
    }
    const avatarSource = profileForm.profilePhoto || myIdentity?.verifiedAvatarPhoto || '';
    if (!avatarSource || avatarSource.length < 20) {
      showToast('Upload a face-verified profile picture first before verifying your ID.', 'error');
      return;
    }
    if (!profileForm.name.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(profileForm.date || '')) {
      showToast('Enter your Name and Date of Birth in your profile before verifying your ID.', 'error');
      return;
    }
    const idSource = idCapturedDataUrl || idCardFile;
    if (!idSource) {
      showToast('Scan your ID card with the camera outline or upload an image first.', 'error');
      return;
    }

    setIsVerifyingId(true);
    setIdVerificationBreakdown(null);
    try {
      const outcome = await verifyNationalIdentityCard({
        user,
        idImageSource: idSource,
        docType: idDocType,
        avatarPhoto: avatarSource,
        expectedName: profileForm.name,
        expectedDob: profileForm.date,
      });

      setIdVerificationBreakdown(outcome.aiResult);

      if (!outcome.verified) {
        soundEngine.playChime(320, 'sine', 0.25);
        showToast(
          outcome.aiResult.reason || 'ID verification failed: photo, name, or DOB did not match.',
          'error'
        );
        return;
      }

      soundEngine.playChime(980, 'triangle', 0.3);
      showToast(`Identity verified via ${outcome.docType}. Your Verified badge is now active.`, 'success');
      if (idCardPreviewUrl && idCardPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(idCardPreviewUrl);
      }
      setIdCardPreviewUrl('');
      setIdCardFile(null);
      setIdCapturedDataUrl('');
    } catch (err) {
      showToast(extractReadableError(err, 'Identity verification failed.'), 'error');
    } finally {
      setIsVerifyingId(false);
    }
  };

  const handlePreviewBirthChart = (record: SeekerConnectionRecord) => {
    soundEngine.playChime(700, 'sine', 0.2);
    setChartPreviewRecord(record);
  };

  // Strict privacy-safe peer card renderer: ONLY Avatar, Name, ID Verified badge, Age, Gender, Status, Location
  const renderPeerCard = (
    record: SeekerConnectionRecord,
    mode: 'discover' | 'incoming' | 'outgoing' | 'connected',
    edgeIdOverride?: string
  ) => {
    const edgeId = edgeIdOverride || record.connectionEdgeId;
    const isBusy = Boolean(busyIds[record.id] || (edgeId && busyIds[edgeId]));
    const online = isSeekerOnline(record, nowMs);

    return (
      <article
        key={edgeId || record.id}
        data-seeker-id={record.id}
        className={`relative rounded-2xl bg-slate-900/80 border p-4 flex flex-col justify-between gap-4 transition-all shadow-lg ${
          highlightedMemberId === record.id
            ? 'border-cyan-400 ring-2 ring-cyan-400/50 shadow-[0_0_30px_rgba(34,211,238,0.28)]'
            : 'border-white/10 hover:border-cyan-400/35'
        }`}
      >
        {/* Top-Right Online / Offline Presence Indicator */}
        <div
          className="absolute top-3.5 right-3.5 inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold select-none"
          aria-label={online ? 'Online' : 'Offline'}
          title={online ? 'Currently online' : 'Currently offline'}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              online
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                : 'bg-slate-500'
            }`}
          />
          <span className={online ? 'text-emerald-300' : 'text-slate-400'}>
            {online ? 'Online' : 'Offline'}
          </span>
        </div>

        {/* Card Header: Avatar + Name + ID Verified Badge + Age/Gender/Status/Location ONLY */}
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="relative w-14 h-14 rounded-2xl overflow-hidden border-2 border-white/20 bg-slate-950 flex items-center justify-center shrink-0 shadow-md">
            {record.profilePhoto ? (
              <img
                src={record.profilePhoto}
                alt={record.name}
                className="w-full h-full object-cover"
              />
            ) : (
              <User className="w-7 h-7 text-slate-500" />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap pr-16">
              <h3 className="text-sm font-bold text-white truncate">{record.name}</h3>
              {record.isIdVerified && (
                <span
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300 shrink-0"
                  title={record.verifiedIdType ? `Verified via ${record.verifiedIdType}` : 'National ID Verified'}
                >
                  <BadgeCheck className="w-3 h-3 text-emerald-400" />
                  <span>ID Verified</span>
                </span>
              )}
            </div>

            {/* Strictly ONLY Age, Gender, Status, Location */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] font-mono text-slate-300">
              <div className="truncate">
                <span className="text-slate-500">Age: </span>
                <span className="text-amber-300 font-semibold">{record.age} Yrs</span>
              </div>
              <div className="truncate">
                <span className="text-slate-500">Gender: </span>
                <span className="text-sky-300 font-semibold">{record.gender}</span>
              </div>
              <div className="truncate">
                <span className="text-slate-500">Status: </span>
                <span className="text-emerald-300 font-semibold">{record.maritalStatus}</span>
              </div>
              <div className="truncate flex items-center gap-1">
                <MapPin className="w-3 h-3 text-cyan-400 shrink-0" />
                <span className="text-slate-200 truncate">{record.city}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Actions Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10">
          {/* Retain Birth Chart Viewing */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handlePreviewBirthChart(record)}
              className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-blue-500/20 border border-white/15 hover:border-blue-400/40 text-blue-200 font-mono text-[11px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5 text-blue-400" />
              <span>Birth Chart</span>
            </button>

            <button
              type="button"
              onClick={() => {
                soundEngine.playChime(840, 'sine', 0.2);
                setQrRecord(record);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/40 text-amber-200 font-mono text-[11px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
              title="Compare Vedic QR Compatibility"
            >
              <QrCode className="w-3.5 h-3.5 text-amber-300" />
              <span>QR Match</span>
            </button>
          </div>

          {/* Unforgeable Linked-Profile Connection Actions */}
          <div className="flex items-center gap-2 ml-auto">
            {mode === 'discover' && (
              <>
                {record.connectionStatus === 'connected' ? (
                  <span className="px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-mono text-[11px] font-bold flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Connected</span>
                  </span>
                ) : record.connectionStatus === 'pending_sent' ? (
                  <button
                    type="button"
                    disabled={isBusy || !edgeId}
                    onClick={() => edgeId && void handleRemoveEdge(edgeId, `Cancelled connection request to ${record.name}.`)}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-rose-500/20 border border-amber-400/40 hover:border-rose-400/40 text-amber-200 hover:text-rose-200 font-mono text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isBusy ? 'Updating...' : 'Pending · Cancel'}
                  </button>
                ) : record.connectionStatus === 'pending_received' && edgeId ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleAcceptRequest(edgeId, record.name)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600/80 hover:bg-emerald-500 text-white font-mono text-[11px] font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Accept Request</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSendConnect(record)}
                    className="px-3.5 py-1.5 rounded-xl bg-cyan-600/35 hover:bg-cyan-600/55 border border-cyan-400/50 text-cyan-100 font-mono text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isBusy ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Sending...</span>
                      </>
                    ) : (
                      <>
                        <UserPlus className="w-3.5 h-3.5 text-cyan-300" />
                        <span>{myProfile ? 'Connect' : 'Link Profile to Connect'}</span>
                      </>
                    )}
                  </button>
                )}
              </>
            )}

            {mode === 'incoming' && edgeId && (
              <>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleAcceptRequest(edgeId, record.name)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-mono text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Accept</span>
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void handleRemoveEdge(edgeId, `Declined request from ${record.name}.`)}
                  className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 font-mono text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Decline
                </button>
              </>
            )}

            {mode === 'outgoing' && edgeId && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleRemoveEdge(edgeId, `Cancelled request to ${record.name}.`)}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-rose-500/20 border border-amber-400/40 hover:border-rose-400/40 text-amber-200 hover:text-rose-200 font-mono text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Cancel Request
              </button>
            )}

            {mode === 'connected' && edgeId && (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleRemoveEdge(edgeId, `Disconnected from ${record.name}.`)}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 font-mono text-[11px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Disconnect
              </button>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div
      className="relative z-10 w-full flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 lg:px-8 pt-0.5 sm:pt-1 pb-12 sm:pb-28 font-sans"
    >
      <div className="max-w-6xl mx-auto space-y-4 sm:space-y-5">
        {/* Centered Cursive Rohini Subtitle Beneath DAIVA with Top-Right Profile Avatar Menu */}
        <section className="relative z-40 flex items-center justify-center border-b border-white/10 pb-2.5 min-h-[44px]">
          <h2 className="rohini-subtitle-glow text-[22px] sm:text-[26px] leading-none text-center select-none">
            Rohini
          </h2>

          {isVerified && user && (
            <div className="absolute right-0 top-1/2 -translate-y-1/2 z-50 shrink-0" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                aria-label="Open profile menu"
                className="relative flex items-center gap-2 p-1 pr-2 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-white/15 hover:border-cyan-400/50 transition-colors min-h-[44px] cursor-pointer"
              >
                <div className="relative w-9 h-9 rounded-full overflow-hidden border border-cyan-400/50 bg-slate-950 flex items-center justify-center shrink-0">
                  {myProfile?.profilePhoto || user.photoURL ? (
                    <img
                      src={myProfile?.profilePhoto || user.photoURL || ''}
                      alt={myProfile?.name || user.displayName || 'Profile'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-4 h-4 text-cyan-300" />
                  )}
                </div>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-300 transition-transform ${
                    profileMenuOpen ? 'rotate-180' : ''
                  }`}
                />
                {pendingIncomingCount > 0 && (
                  <span
                    className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-mono font-bold flex items-center justify-center shadow"
                    title={`${pendingIncomingCount} pending request(s)`}
                  >
                    {pendingIncomingCount}
                  </span>
                )}
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl bg-[#070b17] border border-white/20 shadow-[0_24px_64px_rgba(0,0,0,0.95)] ring-1 ring-black/60 py-2 z-50"
                >
                  {/* Account Summary */}
                  <div className="px-4 py-2.5 border-b border-white/10 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-bold text-white truncate">
                        {myProfile?.name || user.displayName || 'Vedic Seeker'}
                      </span>
                      {isIdVerified && (
                        <BadgeCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      )}
                      {myProfile?.marriageLocked && (
                        <Lock className="w-3 h-3 text-emerald-300 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] font-mono text-slate-400 truncate">
                      {user.email}
                    </p>
                    <p className="text-[10px] font-mono text-slate-400 pt-0.5">
                      {isIdVerified ? 'National ID Verified' : 'ID Unverified'}
                    </p>
                  </div>

                  {/* Navigation Actions */}
                  <div className="py-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSubTab('profile');
                        setProfileMenuOpen(false);
                      }}
                      className={`w-full px-4 py-2.5 min-h-[44px] flex items-center justify-between text-xs font-mono transition-colors cursor-pointer ${
                        subTab === 'profile'
                          ? 'bg-cyan-500/15 text-cyan-200 font-bold'
                          : 'text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <IdCard className="w-4 h-4 text-emerald-400" />
                        <span>My Profile &amp; ID</span>
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {isIdVerified ? 'Verified' : 'Setup'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSubTab('requests');
                        setProfileMenuOpen(false);
                      }}
                      className={`w-full px-4 py-2.5 min-h-[44px] flex items-center justify-between text-xs font-mono transition-colors cursor-pointer ${
                        subTab === 'requests'
                          ? 'bg-cyan-500/15 text-cyan-200 font-bold'
                          : 'text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <UserPlus className="w-4 h-4 text-amber-300" />
                        <span>Requests</span>
                      </span>
                      <span
                        className={`text-[11px] tabular-nums ${
                          pendingIncomingCount > 0
                            ? 'text-rose-300 font-bold'
                            : 'text-slate-400'
                        }`}
                      >
                        {pendingIncomingCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setSubTab('connected');
                        setProfileMenuOpen(false);
                      }}
                      className={`w-full px-4 py-2.5 min-h-[44px] flex items-center justify-between text-xs font-mono transition-colors cursor-pointer ${
                        subTab === 'connected'
                          ? 'bg-cyan-500/15 text-cyan-200 font-bold'
                          : 'text-slate-200 hover:bg-white/5'
                      }`}
                    >
                      <span className="flex items-center gap-2.5">
                        <UserCheck className="w-4 h-4 text-cyan-300" />
                        <span>Connected</span>
                      </span>
                      <span className="text-[11px] tabular-nums text-slate-400">
                        {connectedPeers.length}
                      </span>
                    </button>
                  </div>

                  <div className="border-t border-white/10 pt-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void logout();
                      }}
                      className="w-full px-4 py-2.5 min-h-[44px] flex items-center gap-2.5 text-xs font-mono text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* Live Toast Banner */}
        {toast && (
          <div
            className={`px-4 py-2.5 rounded-xl border flex items-center justify-between gap-2 shadow-lg text-xs ${
              toast.type === 'success'
                ? 'bg-emerald-950/85 border-emerald-500/50 text-emerald-200'
                : toast.type === 'error'
                ? 'bg-rose-950/85 border-rose-500/50 text-rose-200'
                : 'bg-cyan-950/85 border-cyan-500/40 text-cyan-100'
            }`}
          >
            <div className="flex items-center gap-2 font-mono">
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : toast.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              ) : (
                <Sparkles className="w-4 h-4 text-cyan-300 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="p-1 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Sync Error Banner (if any) */}
        {cloudError && (
          <div className="rounded-xl bg-rose-950/70 border border-rose-500/40 px-3.5 py-2.5 text-xs text-rose-200 flex items-center justify-between gap-2">
            <span className="break-words">{cloudError}</span>
            <button
              type="button"
              onClick={clearCloudError}
              className="p-1 text-rose-300 hover:text-white shrink-0 cursor-pointer"
              aria-label="Dismiss sync notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Signed-out Gate */}
        {!isVerified ? (
          <div className="rounded-2xl bg-slate-900/80 border border-white/10 p-8 sm:p-12 text-center space-y-4">
            <Users className="w-11 h-11 text-cyan-400/70 mx-auto" />
            <div className="space-y-1.5 max-w-lg mx-auto">
              <h3 className="text-base font-bold text-white font-mono">Sign in to Enter ROHINI</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Sign in with your Google account to discover verified seekers, host or join Swayamvar, view birth charts, and connect safely.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signInWithGoogle().catch((err) => showToast(extractReadableError(err, 'Google sign-in failed.'), 'error'))}
              className="px-5 py-2.5 min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-mono text-xs font-bold shadow-[0_0_20px_rgba(6,182,212,0.3)] transition-colors cursor-pointer"
            >
              Sign in with Google
            </button>
          </div>
        ) : (
          <>
            {/* Upfront Navigation Tabs: ONLY Discover & 1. Swayamvar */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {[
                  { id: 'discover' as RohiniSubTab, label: 'Discover', count: peerProfiles.length },
                  { id: 'swayamvar' as RohiniSubTab, label: '1. Swayamvar', icon: Crown },
                ].map((tab) => {
                  const active = subTab === tab.id;
                  const TabIcon = tab.icon;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSubTab(tab.id)}
                      className={`px-4 py-2.5 min-h-[44px] rounded-xl font-mono text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                        active
                          ? tab.id === 'swayamvar'
                            ? 'bg-gradient-to-r from-amber-600/40 to-rose-600/35 border-amber-400/70 text-amber-100 shadow-[0_0_15px_rgba(245,158,11,0.22)]'
                            : 'bg-cyan-600/35 border-cyan-400/60 text-white shadow-[0_0_15px_rgba(34,211,238,0.2)]'
                          : 'bg-slate-900/70 border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                      }`}
                    >
                      {TabIcon && <TabIcon className="w-3.5 h-3.5 text-amber-300" />}
                      <span>{tab.label}</span>
                      {typeof tab.count === 'number' && (
                        <span className="text-[11px] text-slate-300 tabular-nums">
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {(subTab === 'requests' || subTab === 'connected' || subTab === 'profile') && (
                <button
                  type="button"
                  onClick={() => setSubTab('discover')}
                  className="px-3 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-xs font-mono text-cyan-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>
                    {subTab === 'requests'
                      ? 'Requests'
                      : subTab === 'connected'
                      ? 'Connected'
                      : 'My Profile & ID'}
                  </span>
                </button>
              )}
            </div>

            {/* Prompt banner if signed-in user hasn't created their single linked profile yet */}
            {!myProfile && subTab !== 'profile' && (
              <div className="rounded-2xl bg-amber-950/40 border border-amber-500/40 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-amber-100">
                  <strong className="font-mono uppercase text-amber-300 block">Action Needed: Link Your Single Profile</strong>
                  <span className="text-slate-300">
                    Each Google account holds 1 profile. Create your profile in <strong>My Profile &amp; ID</strong> before sending connection requests.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSubTab('profile')}
                  className="px-3.5 py-2 min-h-[44px] rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 font-mono text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Create My Profile
                </button>
              </div>
            )}

            {/* TAB 1: DISCOVER FEED */}
            {subTab === 'discover' && (
              <div className="space-y-4">
                {/* Search, Photo Lookup & Verified Filter */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/75 p-3 rounded-2xl border border-white/10">
                  <div className="relative flex-1 sm:max-w-md">
                    <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search by name, location, gender, or status..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950/90 border border-white/10 text-slate-100 placeholder:text-slate-500 font-mono text-xs focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setFindByPhotoOpen(true)}
                      className="px-3.5 py-2 min-h-[38px] rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/50 text-cyan-100 font-mono text-xs font-bold flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <ScanFace className="w-4 h-4 text-cyan-300" />
                      <span>Find by Photo</span>
                    </button>

                    <label className="flex items-center gap-2 text-xs font-mono text-slate-300 cursor-pointer select-none px-1">
                      <input
                        type="checkbox"
                        checked={verifiedOnly}
                        onChange={(e) => setVerifiedOnly(e.target.checked)}
                        className="w-4 h-4 rounded accent-emerald-400 cursor-pointer"
                      />
                      <BadgeCheck className="w-4 h-4 text-emerald-400" />
                      <span>ID Verified Only</span>
                    </label>
                  </div>
                </div>

                {filteredDiscover.length === 0 ? (
                  <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center space-y-2">
                    <Users className="w-9 h-9 text-slate-500 mx-auto" />
                    <p className="text-sm font-mono font-semibold text-slate-300">No Matching Seekers Found</p>
                    <p className="text-xs text-slate-400">
                      Other users appear here automatically as soon as they publish their linked ROHINI profile.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredDiscover.map((rec) => renderPeerCard(rec, 'discover'))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 1.5: 1. SWAYAMVAR */}
            {subTab === 'swayamvar' && (
              <SwayamvarSection
                onGoToProfileTab={() => setSubTab('profile')}
                onNotify={showToast}
              />
            )}

            {/* TAB 2: CONNECTION REQUESTS (INCOMING & OUTGOING) */}
            {subTab === 'requests' && (
              <div className="space-y-6">
                <section className="space-y-3">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-cyan-300 font-bold">
                    Incoming Requests ({incomingRequests.length})
                  </h3>
                  {incomingRequests.length === 0 ? (
                    <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-6 text-center text-xs text-slate-400">
                      No pending incoming connection requests right now.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {incomingRequests.map(({ edge, sender }) =>
                        renderPeerCard(sender, 'incoming', edge.id)
                      )}
                    </div>
                  )}
                </section>

                <section className="space-y-3">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-amber-300 font-bold">
                    Sent Requests ({outgoingRequests.length})
                  </h3>
                  {outgoingRequests.length === 0 ? (
                    <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-6 text-center text-xs text-slate-400">
                      You have no pending sent requests.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {outgoingRequests.map(({ edge, target }) =>
                        renderPeerCard(target, 'outgoing', edge.id)
                      )}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* TAB 3: CONNECTED CIRCLE */}
            {subTab === 'connected' && (
              <div className="space-y-3">
                {connectedPeers.length === 0 ? (
                  <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center space-y-2">
                    <UserCheck className="w-9 h-9 text-slate-500 mx-auto" />
                    <p className="text-sm font-mono font-semibold text-slate-300">No Connected Seekers Yet</p>
                    <p className="text-xs text-slate-400">
                      Send a connection request from Discover or accept an incoming request to build your ROHINI circle.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {connectedPeers.map((rec) => renderPeerCard(rec, 'connected'))}
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: MY SINGLE LINKED PROFILE & NATIONAL ID CARD VERIFICATION */}
            {subTab === 'profile' && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                {/* Column 1: Single Google-Linked ROHINI Profile Form */}
                <form
                  onSubmit={handleSaveMyProfile}
                  className="rounded-2xl bg-slate-900/85 border border-white/15 p-4 sm:p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-white font-mono uppercase">
                        My Single Linked ROHINI Profile
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        1 profile per Google account • Used exclusively when you send connection requests
                      </p>
                    </div>
                    {myProfile && (
                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono font-bold shrink-0">
                        ACTIVE
                      </span>
                    )}
                  </div>

                  {/* Public Card Preview Strip */}
                  <div className="rounded-xl bg-slate-950/80 border border-cyan-500/25 p-3 space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-cyan-300 font-bold">
                      What Others See On Your Public Card
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl overflow-hidden border border-white/20 bg-slate-900 flex items-center justify-center shrink-0">
                        {profileForm.profilePhoto ? (
                          <img src={profileForm.profilePhoto} alt={profileForm.name} className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white truncate">
                            {profileForm.name || 'Your Name'}
                          </span>
                          {isIdVerified && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-mono font-bold">
                              <BadgeCheck className="w-3 h-3" /> ID Verified
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-slate-300 mt-0.5">
                          {profileForm.gender || 'Male'} · {profileForm.maritalStatus || 'Single'} · {profileForm.city || 'Location'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Mandatory Face-Verified Avatar Upload / Capture */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className="text-amber-200 font-semibold">
                        Profile Picture <span className="text-rose-400">*Mandatory</span>
                      </span>
                      {avatarFaceState.status === 'checking' && (
                        <span className="inline-flex items-center gap-1 text-cyan-300">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Detecting face...</span>
                        </span>
                      )}
                      {avatarFaceState.status === 'accepted' && (
                        <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Face Detected</span>
                        </span>
                      )}
                      {avatarFaceState.status === 'rejected' && (
                        <span className="inline-flex items-center gap-1 text-rose-300 font-semibold">
                          <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                          <span>No Clear Face</span>
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-dashed border-amber-400/40 hover:border-amber-400 bg-amber-500/5 hover:bg-amber-500/10 text-xs font-mono text-amber-200 cursor-pointer transition-colors">
                        <Upload className="w-4 h-4 text-amber-400 shrink-0" />
                        <span>{profileForm.profilePhoto ? 'Replace Photo' : 'Upload Photo'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) void handleAvatarCandidate(file);
                            e.target.value = '';
                          }}
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() => setAvatarCameraOpen(true)}
                        className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border border-cyan-400/35 hover:border-cyan-400 bg-cyan-500/10 hover:bg-cyan-500/20 text-xs font-mono text-cyan-200 cursor-pointer transition-colors"
                      >
                        <Camera className="w-4 h-4 text-cyan-300 shrink-0" />
                        <span>Take Selfie</span>
                      </button>
                    </div>

                    {avatarFaceState.status === 'rejected' && avatarFaceState.reason && (
                      <div className="rounded-xl bg-rose-950/60 border border-rose-500/40 px-3 py-2 text-[11px] text-rose-200 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
                        <span>{avatarFaceState.reason}</span>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono text-blue-200 mb-1">Display Name</label>
                    <input
                      type="text"
                      required
                      value={profileForm.name}
                      onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 text-xs focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-mono text-blue-200 mb-1 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-blue-400" />
                        <span>Birth Date (Private)</span>
                      </label>
                      <input
                        type="date"
                        required
                        value={profileForm.date}
                        onChange={(e) => setProfileForm({ ...profileForm, date: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-blue-200 mb-1 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-blue-400" />
                        <span>Birth Time (Private)</span>
                      </label>
                      <input
                        type="time"
                        required
                        value={profileForm.time}
                        onChange={(e) => setProfileForm({ ...profileForm, time: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono text-blue-200 mb-1 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-blue-400" />
                      <span>Location (Public)</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={profileForm.city}
                      onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 text-xs focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-mono text-slate-400 mb-1">Birth Latitude (Private)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="-89.9"
                        max="89.9"
                        required
                        value={profileForm.latitude}
                        onChange={(e) => setProfileForm({ ...profileForm, latitude: parseFloat(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-mono text-slate-400 mb-1">Birth Longitude (Private)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="-180"
                        max="180"
                        required
                        value={profileForm.longitude}
                        onChange={(e) => setProfileForm({ ...profileForm, longitude: parseFloat(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-400"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-mono text-blue-200 mb-1">Gender (Public)</label>
                      <select
                        value={profileForm.gender || 'Male'}
                        onChange={(e) => setProfileForm({ ...profileForm, gender: e.target.value as any })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-400"
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-mono text-blue-200 mb-1 flex items-center gap-1">
                        <Heart className="w-3 h-3 text-pink-400" />
                        <span>Status (Public)</span>
                        {isMarriageLockedOrSealed && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] text-emerald-300 ml-1">
                            <Lock className="w-2.5 h-2.5" />
                            {myProfile?.marriageLocked ? 'Locked' : 'Sealed'}
                          </span>
                        )}
                      </label>
                      <select
                        value={isMarriageLockedOrSealed ? myProfile?.maritalStatus || 'Married' : profileForm.maritalStatus || 'Single'}
                        disabled={isMarriageLockedOrSealed}
                        onChange={(e) => setProfileForm({ ...profileForm, maritalStatus: e.target.value as any })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-white/15 disabled:opacity-60 text-slate-100 font-mono text-xs focus:outline-none focus:border-cyan-400"
                      >
                        <option value="Single">Single</option>
                        <option value="Married">Married</option>
                        <option value="Engaged">Engaged</option>
                        <option value="Divorced">Divorced</option>
                        <option value="Widowed">Widowed</option>
                      </select>
                    </div>
                  </div>

                  {isMarriageLockedOrSealed && (
                    <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/35 p-3 text-[11px] font-mono text-emerald-200 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>
                        {myProfile?.marriageLocked
                          ? `Permanently Locked as Married to ${myProfile.marriedPartnerName || 'your Swayamvar partner'}. Status & deletion are permanently locked.`
                          : `Sealed in 48h Swayamvar Marriage review with ${myProfile?.marriedPartnerName || 'your partner'}. Manage keep/cancel under 1. Swayamvar.`}
                      </span>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={isSavingProfile || avatarFaceState.status === 'checking'}
                      className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-mono text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      {isSavingProfile ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                      <span>{myProfile ? 'Update My Linked Profile' : 'Publish My Single Profile'}</span>
                    </button>

                    {myProfile && !isMarriageLockedOrSealed && (
                      confirmDeleteMyProfile ? (
                        <div className="flex items-center gap-1.5 bg-rose-950/80 border border-rose-500/50 rounded-xl px-2.5 py-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDeleteMyProfile()}
                            className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-mono text-[10px] font-bold cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteMyProfile(false)}
                            className="px-2 py-1 text-slate-300 hover:text-white font-mono text-[10px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteMyProfile(true)}
                          className="p-2.5 rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 cursor-pointer"
                          title="Delete my ROHINI profile"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )
                    )}
                  </div>
                </form>

                {/* Column 2: National Identity Card Verification */}
                <div className="rounded-2xl bg-slate-900/85 border border-emerald-500/25 p-4 sm:p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-400/40 flex items-center justify-center shrink-0">
                        <IdCard className="w-5 h-5 text-emerald-300" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-white font-mono uppercase">
                          National Identity Card Verification
                        </h3>
                        <p className="text-[11px] text-slate-400">
                          Earn a verified badge on your ROHINI profile card
                        </p>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold border shrink-0 ${
                        isIdVerified
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-300'
                          : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                      }`}
                    >
                      {isIdVerified ? 'ID VERIFIED' : 'UNVERIFIED'}
                    </span>
                  </div>

                  {isIdVerified && (
                    <div className="rounded-xl bg-emerald-950/50 border border-emerald-500/35 p-3.5 flex items-start gap-3 text-xs">
                      <BadgeCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-mono font-bold text-emerald-200">
                          Profile Verified ({myIdentity?.idDocumentType || myProfile?.verifiedIdType || 'Government ID'})
                        </div>
                        <p className="text-[11px] text-slate-300">
                          Your public ROHINI card displays the verified badge. Your uploaded ID card image is never stored or shared.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    {/* Stored Avatar Face, Name & DOB Reference Summary */}
                    <div className="rounded-xl bg-slate-950/80 border border-white/10 p-3 flex items-center gap-3">
                      <div className="w-11 h-11 rounded-xl overflow-hidden border border-emerald-400/40 bg-slate-900 flex items-center justify-center shrink-0">
                        {profileForm.profilePhoto || myIdentity?.verifiedAvatarPhoto ? (
                          <img
                            src={profileForm.profilePhoto || myIdentity?.verifiedAvatarPhoto}
                            alt="Avatar reference"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User className="w-5 h-5 text-slate-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 text-[11px] font-mono">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-400 uppercase text-[10px]">
                            Match Reference (Avatar + Name + DOB)
                          </span>
                          {myIdentity?.verifiedAvatarPhoto && (
                            <span className="text-[10px] text-emerald-300 font-semibold shrink-0">
                              Stored in DB
                            </span>
                          )}
                        </div>
                        <div className="text-white font-bold truncate mt-0.5">
                          {profileForm.name || 'Enter Name'} · {profileForm.date || 'YYYY-MM-DD'}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-mono text-slate-300 mb-1">
                        Document Type
                      </label>
                      <select
                        value={idDocType}
                        onChange={(e) => setIdDocType(e.target.value as IdDocumentType)}
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 font-mono text-xs focus:outline-none focus:border-emerald-400"
                      >
                        {VALID_ID_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {type}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Live Camera with ID Outline Toggle + Upload Dropzone */}
                    {idCameraOpen ? (
                      <LiveCameraFrame
                        facingMode="environment"
                        guideType="id_card"
                        captureLabel="Capture ID Card"
                        onCaptureDataUrl={handleCapturedIdCard}
                        onCancel={() => setIdCameraOpen(false)}
                      />
                    ) : (
                      <div className="space-y-2.5">
                        <button
                          type="button"
                          onClick={() => setIdCameraOpen(true)}
                          className="w-full py-2.5 px-4 rounded-xl bg-cyan-600/25 hover:bg-cyan-600/40 border border-cyan-400/50 text-cyan-100 font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <Camera className="w-4 h-4 text-cyan-300" />
                          <span>Scan {idDocType} with Camera Outline</span>
                        </button>

                        <label
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            const file = e.dataTransfer.files?.[0];
                            if (file) handleSelectIdCard(file);
                          }}
                          className="block rounded-2xl border border-dashed border-emerald-400/40 hover:border-emerald-400 bg-emerald-500/5 hover:bg-emerald-500/10 p-4 text-center cursor-pointer transition-colors space-y-2"
                        >
                          {idCardPreviewUrl ? (
                            <div className="space-y-2">
                              <img
                                src={idCardPreviewUrl}
                                alt="Selected National ID Card preview"
                                className="max-h-40 mx-auto rounded-xl border border-white/20 object-contain"
                              />
                              <div className="text-[11px] font-mono text-emerald-300 flex items-center justify-center gap-1.5">
                                <FileCheck2 className="w-4 h-4" />
                                <span>
                                  {idCapturedDataUrl
                                    ? 'Captured via Camera Outline (Ready to verify)'
                                    : `${idCardFile?.name} (Ready to verify)`}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <>
                              <Upload className="w-5 h-5 text-emerald-400 mx-auto" />
                              <div className="text-xs font-mono font-semibold text-emerald-200">
                                {isIdVerified ? 'Or Upload New ID Card Photo' : 'Or Upload ID Card Photo'}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                JPG, PNG, or WebP (max 10 MB)
                              </div>
                            </>
                          )}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) handleSelectIdCard(file);
                            }}
                          />
                        </label>
                      </div>
                    )}

                    {/* Detailed AI ID Verification Breakdown */}
                    {idVerificationBreakdown && (
                      <div
                        className={`rounded-xl border p-3 space-y-2 text-[11px] font-mono ${
                          idVerificationBreakdown.verified
                            ? 'bg-emerald-950/45 border-emerald-500/40 text-emerald-100'
                            : 'bg-rose-950/45 border-rose-500/40 text-rose-100'
                        }`}
                      >
                        <div className="font-bold">
                          {idVerificationBreakdown.verified
                            ? 'AI Identity Verification Passed'
                            : 'Verification Checks Failed'}
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                          <div>
                            Photo Section:{' '}
                            <span className={idVerificationBreakdown.photoSectionDetected ? 'text-emerald-300' : 'text-rose-300'}>
                              {idVerificationBreakdown.photoSectionDetected ? 'Detected ✓' : 'Missing ✕'}
                            </span>
                          </div>
                          <div>
                            Face Match:{' '}
                            <span className={idVerificationBreakdown.faceMatchesAvatar ? 'text-emerald-300' : 'text-rose-300'}>
                              {idVerificationBreakdown.faceMatchesAvatar
                                ? `Matched (${idVerificationBreakdown.faceMatchConfidence}%) ✓`
                                : `Mismatch (${idVerificationBreakdown.faceMatchConfidence}%) ✕`}
                            </span>
                          </div>
                          <div className="truncate">
                            Name:{' '}
                            <span className={idVerificationBreakdown.nameMatches ? 'text-emerald-300' : 'text-rose-300'}>
                              {idVerificationBreakdown.nameMatches ? 'Matched ✓' : `Mismatch (${idVerificationBreakdown.extractedName || 'N/A'}) ✕`}
                            </span>
                          </div>
                          <div className="truncate">
                            DOB:{' '}
                            <span className={idVerificationBreakdown.dobMatches ? 'text-emerald-300' : 'text-rose-300'}>
                              {idVerificationBreakdown.dobMatches ? 'Matched ✓' : `Mismatch (${idVerificationBreakdown.extractedDob || 'N/A'}) ✕`}
                            </span>
                          </div>
                        </div>
                        <p className="text-[11px] font-sans opacity-90">
                          {idVerificationBreakdown.reason}
                        </p>
                      </div>
                    )}

                    <div className="rounded-xl bg-slate-950/75 border border-white/10 p-3 text-[11px] text-slate-300 flex items-start gap-2.5 leading-relaxed">
                      <ShieldCheck className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                      <span>
                        AI inspects the ID photo section, extracted Name, and DOB against your stored avatar face, Name, and DOB. Your raw ID card photo is never saved to the database or shared.
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isVerifyingId || (!idCardFile && !idCapturedDataUrl)}
                      onClick={() => void handleVerifyIdCard()}
                      className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                    >
                      {isVerifyingId ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Verifying ID Photo, Name &amp; DOB...</span>
                        </>
                      ) : (
                        <>
                          <BadgeCheck className="w-4 h-4" />
                          <span>Verify {idDocType}</span>
                        </>
                      )}
                    </button>

                    <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
                      <span>Want full Kundali QR &amp; 120Y Dasha tables?</span>
                      <button
                        type="button"
                        onClick={onOpenKundaliModal}
                        className="text-cyan-300 hover:text-white font-mono underline cursor-pointer"
                      >
                        Open Kundali
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* PEER BIRTH CHART MODAL (Privacy-Safe: No raw DOB/Time/Email/Phone) */}
      {chartPreviewRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-slate-950/85 backdrop-blur-xl font-sans">
          <div className="relative w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-3xl bg-slate-950 border border-white/15 shadow-[0_0_60px_rgba(34,211,238,0.2)] overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b border-white/10 bg-white/5 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl overflow-hidden border border-cyan-400/40 bg-slate-900 flex items-center justify-center shrink-0">
                  {chartPreviewRecord.profilePhoto ? (
                    <img
                      src={chartPreviewRecord.profilePhoto}
                      alt={chartPreviewRecord.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-5 h-5 text-cyan-300" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-white truncate">
                      {chartPreviewRecord.name}&apos;s Birth Chart
                    </h3>
                    {chartPreviewRecord.isIdVerified && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300">
                        <BadgeCheck className="w-3 h-3" /> ID Verified
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 truncate">
                    Age {chartPreviewRecord.age} · {chartPreviewRecord.gender} · {chartPreviewRecord.maritalStatus} · {chartPreviewRecord.city}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setChartPreviewRecord(null)}
                className="p-1.5 rounded-full bg-white/5 border border-white/15 text-slate-400 hover:text-white cursor-pointer shrink-0"
                aria-label="Close birth chart"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-black/50 p-1 rounded-xl border border-white/10 text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => setChartStyle('north')}
                    className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                      chartStyle === 'north' ? 'bg-blue-600 text-white font-bold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    NORTH INDIAN
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartStyle('south')}
                    className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                      chartStyle === 'south' ? 'bg-blue-600 text-white font-bold' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    SOUTH INDIAN
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setQrRecord(chartPreviewRecord);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Compatibility QR</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onLoadInKundali({
                        name: chartPreviewRecord.name,
                        date: chartPreviewRecord.date,
                        time: chartPreviewRecord.time,
                        city: chartPreviewRecord.city,
                        latitude: chartPreviewRecord.latitude,
                        longitude: chartPreviewRecord.longitude,
                        gender: chartPreviewRecord.gender,
                        maritalStatus: chartPreviewRecord.maritalStatus,
                        profilePhoto: chartPreviewRecord.profilePhoto,
                      });
                      setChartPreviewRecord(null);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-cyan-600/30 hover:bg-cyan-600/50 border border-cyan-400/40 text-cyan-100 font-mono text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Load in Kundali</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <VedicKundaliChart
                planets={chartPreviewRecord.planets}
                ascendantDegree={chartPreviewRecord.ascendantDegree}
                chartType={chartStyle}
                userName={chartPreviewRecord.name}
                profilePhoto={chartPreviewRecord.profilePhoto}
              />
            </div>
          </div>
        </div>
      )}

      {/* QR & COMPATIBILITY MODAL */}
      <ConnectionQRModal
        isOpen={Boolean(qrRecord)}
        onClose={() => setQrRecord(null)}
        record={qrRecord}
        scannerChart={activeScannerChart}
        availableSeekers={sharedSeekers}
      />

      {/* SELFIE CAMERA MODAL FOR MANDATORY PROFILE PICTURE */}
      <AvatarSelfieModal
        isOpen={avatarCameraOpen}
        onClose={() => setAvatarCameraOpen(false)}
        onCaptured={(dataUrl) => void handleAvatarCandidate(dataUrl)}
      />

      {/* FIND ROHINI MEMBER BY CAPTURED PHOTO */}
      <FindMemberByPhotoModal
        isOpen={findByPhotoOpen}
        onClose={() => setFindByPhotoOpen(false)}
        user={user}
        seekers={sharedSeekers}
        myUid={user?.uid}
        myProfileExists={Boolean(myProfile)}
        onPreviewBirthChart={handlePreviewBirthChart}
        onOpenQrMatch={(record) => {
          soundEngine.playChime(840, 'sine', 0.2);
          setQrRecord(record);
        }}
        onSendConnect={handleSendConnect}
        onJumpToDiscoverCard={(record) => {
          setSubTab('discover');
          setSearchQuery('');
          setVerifiedOnly(false);
          setHighlightedMemberId(record.id);
          window.setTimeout(() => {
            const el = document.querySelector(`[data-seeker-id="${record.id}"]`);
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          }, 120);
        }}
      />
    </div>
  );
};
