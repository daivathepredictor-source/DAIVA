import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Crown,
  Flower2,
  HeartHandshake,
  Lock,
  Loader2,
  MapPin,
  MessageCircle,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import {
  SeekerConnectionRecord,
  SwayamvarEvent,
  SwayamvarMarriageSeal,
  SwayamvarMessage,
  SwayamvarParticipant,
} from '../types';
import { useFirebase } from './FirebaseProvider';
import { checkSwayamvarEligibility } from '../utils/firestoreConnections';
import {
  acceptVarmalaAndSealMarriage,
  cancelMarriageWithin48h,
  confirmKeepMarriageOrFinalizeLock,
  endSwayamvarEvent,
  hostSwayamvarEvent,
  notifyMarriageSealEmail,
  registerSwayamvarContact,
  requestJoinSwayamvar,
  respondToSwayamvarJoinRequest,
  sendSingleVarmala,
  sendSwayamvarChatMessage,
  subscribeToMyMarriageSeals,
  subscribeToPublicSwayamvars,
  subscribeToSwayamvarMessages,
  subscribeToSwayamvarParticipants,
} from '../utils/swayamvarFirestore';
import { soundEngine } from '../utils/soundEngine';
import { VedicKundaliChart } from './VedicKundaliChart';

interface SwayamvarSectionProps {
  onGoToProfileTab: () => void;
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

function formatDurationMs(ms: number): string {
  if (ms <= 0) return 'Ended';
  const totalSec = Math.floor(ms / 1000);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

function extractReadableError(err: any, fallback: string): string {
  const raw = err?.message ? String(err.message) : '';
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        return parsed.error;
      }
    } catch {
      // Plain error text
    }
    return raw;
  }
  return fallback;
}

export const SwayamvarSection: React.FC<SwayamvarSectionProps> = ({
  onGoToProfileTab,
  onNotify,
}) => {
  const { user, isVerified, sharedSeekers, myProfile, myIdentity } = useFirebase();

  const [swayamvars, setSwayamvars] = useState<SwayamvarEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [participants, setParticipants] = useState<SwayamvarParticipant[]>([]);
  const [messages, setMessages] = useState<SwayamvarMessage[]>([]);
  const [marriageSeals, setMarriageSeals] = useState<SwayamvarMarriageSeal[]>([]);

  // Live clock tick (15s) for 24h Swayamvar & 48h marriage seal countdowns
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);

  // Host creation form state
  const [hostTitle, setHostTitle] = useState('');
  const [hostDescription, setHostDescription] = useState('');
  const [isHosting, setIsHosting] = useState(false);

  // Chat composer & busy states
  const [chatText, setChatText] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Varmala target inspection modal (triggered by clicking a participant's photo)
  const [inspectedParticipant, setInspectedParticipant] = useState<SwayamvarParticipant | null>(null);
  const [confirmVarmalaTarget, setConfirmVarmalaTarget] = useState<SwayamvarParticipant | null>(null);
  const [chartInspectRecord, setChartInspectRecord] = useState<SeekerConnectionRecord | null>(null);
  const [chartStyle, setChartStyle] = useState<'north' | 'south'>('north');
  const [confirmEndEventId, setConfirmEndEventId] = useState<string | null>(null);
  const [confirmCancelMarriageId, setConfirmCancelMarriageId] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const syncedEmailSealRef = useRef<Record<string, boolean>>({});

  const eligibility = useMemo(
    () => checkSwayamvarEligibility(myProfile, myIdentity),
    [myProfile, myIdentity]
  );

  // 1. Subscribe to public Swayamvars & user's marriage seals once verified
  useEffect(() => {
    if (!user || !isVerified) {
      setSwayamvars([]);
      setMarriageSeals([]);
      return;
    }

    const unsubEvents = subscribeToPublicSwayamvars(
      (events) => setSwayamvars(events),
      (err) => console.error('Swayamvar list subscription error:', err)
    );
    const unsubSeals = subscribeToMyMarriageSeals(
      user.uid,
      (seals) => setMarriageSeals(seals),
      (err) => console.error('Marriage seals subscription error:', err)
    );

    return () => {
      unsubEvents();
      unsubSeals();
    };
  }, [user, isVerified]);

  const activeMarriageSeal = useMemo(() => {
    return (
      marriageSeals.find((s) => s.status === 'locked') ||
      marriageSeals.find((s) => s.status === 'cooling_off') ||
      null
    );
  }, [marriageSeals]);

  // Ensure host contact syncs to backend if a cooling_off marriage seal exists
  useEffect(() => {
    if (!user || !myProfile || !activeMarriageSeal || activeMarriageSeal.status !== 'cooling_off') {
      return;
    }
    if (syncedEmailSealRef.current[activeMarriageSeal.id]) return;
    syncedEmailSealRef.current[activeMarriageSeal.id] = true;

    void notifyMarriageSealEmail(user, {
      swayamvarId: activeMarriageSeal.swayamvarId,
      hostUid: activeMarriageSeal.hostUid,
      partnerUid: activeMarriageSeal.partnerUid,
      hostName: activeMarriageSeal.hostName,
      hostCity: myProfile.city,
      partnerName: activeMarriageSeal.partnerName,
      partnerCity: myProfile.city,
      callerPhone: myIdentity?.phone || '',
      callerName: myProfile.name,
      callerCity: myProfile.city,
    });
  }, [user, myProfile, myIdentity?.phone, activeMarriageSeal]);

  // Filter live/relevant Swayamvar events
  const activeSwayamvars = useMemo(() => {
    return swayamvars.filter(
      (ev) =>
        ev.status === 'active' ||
        ev.status === 'varmala_sent' ||
        (ev.status === 'varmala_accepted' &&
          (ev.hostUid === user?.uid || ev.varmalaTargetUid === user?.uid))
    );
  }, [swayamvars, user?.uid]);

  const myActiveHostedEvent = useMemo(() => {
    if (!user) return null;
    return (
      activeSwayamvars.find(
        (ev) =>
          ev.hostUid === user.uid &&
          (ev.status === 'active' || ev.status === 'varmala_sent') &&
          ev.expiresAtMs > nowMs
      ) || null
    );
  }, [activeSwayamvars, user, nowMs]);

  // Keep selectedEventId defaulted to user's own active event or first active Swayamvar
  useEffect(() => {
    if (selectedEventId && swayamvars.some((e) => e.id === selectedEventId)) {
      return;
    }
    if (myActiveHostedEvent) {
      setSelectedEventId(myActiveHostedEvent.id);
    } else if (activeSwayamvars.length > 0) {
      setSelectedEventId(activeSwayamvars[0].id);
    } else {
      setSelectedEventId(null);
    }
  }, [selectedEventId, swayamvars, myActiveHostedEvent, activeSwayamvars]);

  const selectedEvent = useMemo(
    () => swayamvars.find((e) => e.id === selectedEventId) || null,
    [swayamvars, selectedEventId]
  );

  const isHostOfSelected = Boolean(user && selectedEvent && selectedEvent.hostUid === user.uid);

  // Register contact when host opens their active Swayamvar so server has verified email ready
  useEffect(() => {
    if (!user || !myProfile || !selectedEvent || !isHostOfSelected) return;
    if (selectedEvent.status !== 'active' && selectedEvent.status !== 'varmala_sent') return;
    void registerSwayamvarContact(
      user,
      selectedEvent.id,
      myIdentity?.phone || '',
      myProfile.name,
      myProfile.city
    );
  }, [user, myProfile, myIdentity?.phone, selectedEvent, isHostOfSelected]);

  // 2. Subscribe to selected Swayamvar's participants
  useEffect(() => {
    if (!user || !isVerified || !selectedEvent) {
      setParticipants([]);
      return;
    }

    const unsub = subscribeToSwayamvarParticipants(
      selectedEvent.id,
      user.uid,
      isHostOfSelected,
      (list) => setParticipants(list),
      (err) => console.error('Swayamvar participants error:', err)
    );
    return () => unsub();
  }, [user, isVerified, selectedEvent, isHostOfSelected]);

  const myParticipantRecord = useMemo(
    () => participants.find((p) => p.uid === user?.uid) || null,
    [participants, user?.uid]
  );

  const isApprovedInSelected = Boolean(
    isHostOfSelected || myParticipantRecord?.status === 'approved'
  );

  // 3. Subscribe to Common Chat Room messages ONLY if host or approved participant
  useEffect(() => {
    if (!user || !isVerified || !selectedEvent || !isApprovedInSelected) {
      setMessages([]);
      return;
    }

    const unsub = subscribeToSwayamvarMessages(
      selectedEvent.id,
      (msgs) => setMessages(msgs),
      (err) => console.error('Swayamvar messages error:', err)
    );
    return () => unsub();
  }, [user, isVerified, selectedEvent, isApprovedInSelected]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const pendingJoinRequests = useMemo(
    () => participants.filter((p) => p.status === 'pending'),
    [participants]
  );

  const approvedParticipants = useMemo(
    () => participants.filter((p) => p.status === 'approved'),
    [participants]
  );

  const participantByUid = useMemo(() => {
    const map = new Map<string, SwayamvarParticipant>();
    for (const p of participants) {
      map.set(p.uid, p);
    }
    return map;
  }, [participants]);

  // --- Handlers ---
  const handleHostSwayamvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !myProfile) return;
    if (!eligibility.eligible) {
      onNotify(eligibility.reason || 'Complete National ID verification first.', 'error');
      return;
    }
    if (myActiveHostedEvent) {
      onNotify('You already have an active Swayamvar running.', 'info');
      setSelectedEventId(myActiveHostedEvent.id);
      return;
    }

    setIsHosting(true);
    try {
      const id = await hostSwayamvarEvent(
        user,
        myProfile,
        myIdentity?.phone || '',
        hostTitle || `${myProfile.name}'s Sacred Swayamvar`,
        hostDescription
      );
      setHostTitle('');
      setHostDescription('');
      setSelectedEventId(id);
      soundEngine.playChime(880, 'triangle', 0.3);
      onNotify('Your 24-hour Swayamvar is now live!', 'success');
    } catch (err) {
      onNotify(extractReadableError(err, 'Unable to host Swayamvar.'), 'error');
    } finally {
      setIsHosting(false);
    }
  };

  const handleRequestJoin = async (event: SwayamvarEvent) => {
    if (!user || !myProfile) return;
    if (!eligibility.eligible) {
      onNotify(eligibility.reason || 'Only National ID-verified seekers can join a Swayamvar.', 'error');
      return;
    }
    const hostSeeker = sharedSeekers.find(
      (s) => s.id === event.hostSeekerId || s.ownerUid === event.hostUid
    );
    if (!hostSeeker) {
      onNotify('Host astrological profile is still loading. Please try again in a moment.', 'info');
      return;
    }

    setBusyAction(`join_${event.id}`);
    try {
      const score = await requestJoinSwayamvar(
        user,
        myProfile,
        myIdentity?.phone || '',
        event,
        hostSeeker
      );
      soundEngine.playChime(760, 'sine', 0.25);
      onNotify(
        `Join request sent to ${event.hostName}! Compatibility score (${score}%) shared with host.`,
        'success'
      );
    } catch (err) {
      onNotify(extractReadableError(err, 'Unable to send Swayamvar join request.'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRespondJoinRequest = async (
    eventId: string,
    participant: SwayamvarParticipant,
    decision: 'approved' | 'declined'
  ) => {
    setBusyAction(`req_${participant.uid}`);
    try {
      await respondToSwayamvarJoinRequest(eventId, participant.uid, decision);
      soundEngine.playChime(decision === 'approved' ? 880 : 440, 'triangle', 0.2);
      onNotify(
        decision === 'approved'
          ? `${participant.name} added to the Swayamvar main chat.`
          : `Declined join request from ${participant.name}.`,
        decision === 'approved' ? 'success' : 'info'
      );
    } catch (err) {
      onNotify(extractReadableError(err, 'Failed to update join request.'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !myProfile || !selectedEvent || !chatText.trim()) return;
    setIsSendingChat(true);
    try {
      await sendSwayamvarChatMessage(
        selectedEvent.id,
        selectedEvent.hostUid,
        user,
        myProfile,
        chatText
      );
      setChatText('');
    } catch (err) {
      onNotify(extractReadableError(err, 'Unable to send message.'), 'error');
    } finally {
      setIsSendingChat(false);
    }
  };

  const handleSendVarmala = async (participant: SwayamvarParticipant) => {
    if (!user || !myProfile || !selectedEvent) return;
    setBusyAction(`varmala_${participant.uid}`);
    try {
      await sendSingleVarmala(
        user,
        myProfile,
        myIdentity?.phone || '',
        selectedEvent.id,
        participant
      );
      setConfirmVarmalaTarget(null);
      setInspectedParticipant(null);
      soundEngine.playChime(980, 'triangle', 0.35);
      onNotify(
        `Your single Varmala has been offered to ${participant.name}! Waiting for their acceptance.`,
        'success'
      );
    } catch (err) {
      onNotify(extractReadableError(err, 'Unable to send Varmala.'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleAcceptVarmala = async (event: SwayamvarEvent) => {
    if (!user || !myProfile) return;
    setBusyAction(`accept_varmala_${event.id}`);
    try {
      const emailResult = await acceptVarmalaAndSealMarriage(
        user,
        myProfile,
        myIdentity?.phone || '',
        event
      );
      soundEngine.playChime(1046, 'triangle', 0.45);
      onNotify(
        emailResult.emailed
          ? `Varmala accepted! Marriage sealed & contact details emailed to both you and ${event.hostName}.`
          : `Varmala accepted & marriage sealed! ${emailResult.message}`,
        'success'
      );
    } catch (err) {
      onNotify(extractReadableError(err, 'Unable to accept Varmala and seal marriage.'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleEndSwayamvar = async (eventId: string) => {
    setBusyAction(`end_${eventId}`);
    try {
      await endSwayamvarEvent(eventId);
      setConfirmEndEventId(null);
      onNotify('Swayamvar event ended.', 'info');
    } catch (err) {
      onNotify(extractReadableError(err, 'Unable to end Swayamvar event.'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelMarriage = async (seal: SwayamvarMarriageSeal) => {
    if (!user) return;
    setBusyAction(`cancel_seal_${seal.id}`);
    try {
      await cancelMarriageWithin48h(user, seal);
      setConfirmCancelMarriageId(null);
      soundEngine.playChime(440, 'sine', 0.25);
      onNotify('Swayamvar marriage cancelled within 48h. Both profiles restored to Single.', 'info');
    } catch (err) {
      onNotify(extractReadableError(err, 'Unable to cancel marriage seal.'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const handleKeepMarriage = async (seal: SwayamvarMarriageSeal) => {
    if (!user) return;
    setBusyAction(`keep_seal_${seal.id}`);
    try {
      const res = await confirmKeepMarriageOrFinalizeLock(user, seal);
      soundEngine.playChime(960, 'triangle', 0.35);
      onNotify(
        res.lockedNow
          ? 'Marriage permanently locked! Both profiles are now sealed as Married.'
          : 'Your decision to keep this marriage is recorded. Permanent lock triggers once both confirm or after 48 hours.',
        'success'
      );
    } catch (err) {
      onNotify(extractReadableError(err, 'Unable to confirm marriage lock.'), 'error');
    } finally {
      setBusyAction(null);
    }
  };

  const openSeekerBirthChart = (uid: string) => {
    const rec = sharedSeekers.find((s) => s.id === uid || s.ownerUid === uid);
    if (!rec) {
      onNotify('Birth chart is unavailable right now.', 'info');
      return;
    }
    setChartInspectRecord(rec);
  };

  const handlePhotoClickForVarmala = (participantUid: string) => {
    const participant = participantByUid.get(participantUid);
    if (!participant) return;
    setInspectedParticipant(participant);
  };

  const coolingRemainingMs = activeMarriageSeal
    ? Math.max(0, activeMarriageSeal.cancellableUntilMs - nowMs)
    : 0;
  const isUserHostInSeal = Boolean(user && activeMarriageSeal && activeMarriageSeal.hostUid === user.uid);
  const myKeepConfirmed = activeMarriageSeal
    ? isUserHostInSeal
      ? activeMarriageSeal.hostKeepConfirmed
      : activeMarriageSeal.partnerKeepConfirmed
    : false;
  const partnerKeepConfirmed = activeMarriageSeal
    ? isUserHostInSeal
      ? activeMarriageSeal.partnerKeepConfirmed
      : activeMarriageSeal.hostKeepConfirmed
    : false;
  const partnerNameInSeal = activeMarriageSeal
    ? isUserHostInSeal
      ? activeMarriageSeal.partnerName
      : activeMarriageSeal.hostName
    : '';

  return (
    <div className="space-y-5">
      {/* Section Heading */}
      <div className="rounded-2xl bg-gradient-to-r from-amber-950/50 via-rose-950/40 to-slate-900/90 border border-amber-400/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Crown className="w-5 h-5 text-amber-300 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-amber-100 tracking-wide">
              1. Swayamvar
            </h3>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300">
              ID VERIFIED ONLY
            </span>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Host a 24-hour live Swayamvar chamber, review join requests ranked by Vedic compatibility %, converse in the common room, and offer one single sacred Varmala.
          </p>
        </div>

        {eligibility.eligible ? (
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-mono text-[11px] font-bold self-start sm:self-center shrink-0">
            <BadgeCheck className="w-4 h-4 text-emerald-400" />
            <span>Swayamvar Eligible</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={onGoToProfileTab}
            className="px-3.5 py-2.5 min-h-[44px] rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-100 font-mono text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            {myProfile?.isIdVerified ? 'Check Profile Status' : 'Verify National ID'}
          </button>
        )}
      </div>

      {/* ACTIVE OR LOCKED MARRIAGE SEAL BANNER (48h Cancellation Window / Permanent Lock) */}
      {activeMarriageSeal && (
        <section
          className={`rounded-2xl border p-4 sm:p-5 space-y-4 shadow-xl ${
            activeMarriageSeal.status === 'locked'
              ? 'bg-gradient-to-br from-emerald-950/70 via-slate-900/95 to-amber-950/50 border-emerald-400/50'
              : 'bg-gradient-to-br from-rose-950/70 via-amber-950/50 to-slate-900/95 border-amber-400/50'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-3">
              <div
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
                  activeMarriageSeal.status === 'locked'
                    ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                    : 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                }`}
              >
                {activeMarriageSeal.status === 'locked' ? (
                  <Lock className="w-5 h-5" />
                ) : (
                  <HeartHandshake className="w-5 h-5" />
                )}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-sm sm:text-base font-bold text-white">
                    {activeMarriageSeal.status === 'locked'
                      ? 'Sacred Marriage Permanently Locked'
                      : 'Swayamvar Marriage Sealed · 48-Hour Review Period'}
                  </h4>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${
                      activeMarriageSeal.status === 'locked'
                        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                        : 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                    }`}
                  >
                    STATUS: MARRIED
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  Spouse: <strong className="text-amber-200">{partnerNameInSeal}</strong> · Both partners&apos; contact details are dispatched via email.
                </p>
              </div>
            </div>

            {activeMarriageSeal.status === 'cooling_off' && (
              <div className="px-3 py-1.5 rounded-xl bg-black/40 border border-amber-400/30 font-mono text-xs text-amber-200 flex items-center gap-1.5 self-start sm:self-center shrink-0">
                <Clock className="w-4 h-4 text-amber-300" />
                <span>
                  {coolingRemainingMs > 0
                    ? `${formatDurationMs(coolingRemainingMs)} left to decide`
                    : '48h window elapsed · Ready to lock'}
                </span>
              </div>
            )}
          </div>

          {activeMarriageSeal.status === 'cooling_off' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
                <div className="px-3 py-2 rounded-xl bg-black/30 border border-white/10 flex items-center justify-between">
                  <span className="text-slate-300">Your Keep Confirmation:</span>
                  <span className={myKeepConfirmed ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
                    {myKeepConfirmed ? 'Confirmed' : 'Pending'}
                  </span>
                </div>
                <div className="px-3 py-2 rounded-xl bg-black/30 border border-white/10 flex items-center justify-between">
                  <span className="text-slate-300">{partnerNameInSeal}&apos;s Confirmation:</span>
                  <span className={partnerKeepConfirmed ? 'text-emerald-300 font-bold' : 'text-amber-300'}>
                    {partnerKeepConfirmed ? 'Confirmed' : 'Pending'}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5">
                {(!myKeepConfirmed || coolingRemainingMs === 0) && (
                  <button
                    type="button"
                    disabled={busyAction === `keep_seal_${activeMarriageSeal.id}`}
                    onClick={() => void handleKeepMarriage(activeMarriageSeal)}
                    className="px-4 py-2.5 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {busyAction === `keep_seal_${activeMarriageSeal.id}` ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Lock className="w-4 h-4" />
                    )}
                    <span>
                      {coolingRemainingMs === 0
                        ? 'Finalize Permanent Marriage Lock'
                        : partnerKeepConfirmed
                        ? 'Keep Marriage & Lock Permanently Now'
                        : 'Confirm Keep Marriage'}
                    </span>
                  </button>
                )}

                {coolingRemainingMs > 0 && (
                  confirmCancelMarriageId === activeMarriageSeal.id ? (
                    <div className="flex items-center gap-2 bg-rose-950/90 border border-rose-400/50 rounded-xl px-3 py-1.5">
                      <span className="text-xs font-mono text-rose-200">
                        Cancel union &amp; restore Single?
                      </span>
                      <button
                        type="button"
                        disabled={busyAction === `cancel_seal_${activeMarriageSeal.id}`}
                        onClick={() => void handleCancelMarriage(activeMarriageSeal)}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-mono text-xs font-bold cursor-pointer"
                      >
                        Yes, Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCancelMarriageId(null)}
                        className="px-2.5 py-1.5 text-slate-300 hover:text-white font-mono text-xs cursor-pointer"
                      >
                        Keep
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmCancelMarriageId(activeMarriageSeal.id)}
                      className="px-4 py-2.5 min-h-[44px] rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/15 hover:border-rose-400/50 text-rose-200 font-mono text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Cancel Marriage (Within 48h)</span>
                    </button>
                  )
                )}
              </div>
            </div>
          ) : (
            <p className="text-xs font-mono text-emerald-200/90 bg-emerald-950/50 border border-emerald-500/30 rounded-xl px-3.5 py-2.5">
              Both profiles are permanently locked as <strong>Married</strong> to each other. Status changes and profile deletion are permanently disabled.
            </p>
          )}
        </section>
      )}

      {/* VERIFIED-ONLY GATE NOTICE */}
      {!eligibility.eligible && !activeMarriageSeal && (
        <div className="rounded-2xl bg-amber-950/35 border border-amber-400/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="text-xs font-mono font-bold uppercase text-amber-200">
                National ID Verification Required for Swayamvar
              </div>
              <p className="text-xs text-slate-300">{eligibility.reason}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToProfileTab}
            className="px-4 py-2.5 min-h-[44px] rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-100 font-mono text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Go to My Profile &amp; ID
          </button>
        </div>
      )}

      {/* HOST A 24H SWAYAMVAR CARD */}
      {eligibility.eligible && !myActiveHostedEvent && (
        <form
          onSubmit={handleHostSwayamvar}
          className="rounded-2xl bg-slate-900/85 border border-amber-400/30 p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-300" />
              <h4 className="text-sm font-bold text-white font-mono uppercase">
                Host Your Own 24-Hour Swayamvar
              </h4>
            </div>
            <span className="text-[11px] font-mono text-amber-300">Whole-Day Live Event</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              maxLength={120}
              placeholder={`${myProfile?.name}'s Sacred Swayamvar`}
              value={hostTitle}
              onChange={(e) => setHostTitle(e.target.value)}
              className="px-3.5 py-2.5 min-h-[44px] rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 placeholder:text-slate-500 text-xs focus:outline-none focus:border-amber-400"
            />
            <input
              type="text"
              maxLength={500}
              placeholder="Optional greeting / what values you seek in a life partner..."
              value={hostDescription}
              onChange={(e) => setHostDescription(e.target.value)}
              className="md:col-span-2 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 placeholder:text-slate-500 text-xs focus:outline-none focus:border-amber-400"
            />
          </div>

          <button
            type="submit"
            disabled={isHosting}
            className="w-full sm:w-auto px-5 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-amber-600 to-rose-600 hover:from-amber-500 hover:to-rose-500 disabled:opacity-50 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 shadow-lg cursor-pointer"
          >
            {isHosting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Crown className="w-4 h-4" />}
            <span>{isHosting ? 'Launching Swayamvar...' : 'Host 24-Hour Swayamvar'}</span>
          </button>
        </form>
      )}

      {/* MAIN LAYOUT: ACTIVE SWAYAMVARS LIST + SELECTED LIVE SWAYAMVAR CHAMBER */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Sidebar: Active Swayamvar Events Directory */}
        <aside className="lg:col-span-4 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h4 className="text-xs font-mono uppercase tracking-wider text-cyan-300 font-bold">
              Ongoing Swayamvars ({activeSwayamvars.length})
            </h4>
          </div>

          {activeSwayamvars.length === 0 ? (
            <div className="rounded-2xl bg-slate-900/75 border border-white/10 p-6 text-center space-y-2">
              <Flower2 className="w-8 h-8 text-amber-400/60 mx-auto" />
              <p className="text-xs font-mono font-semibold text-slate-300">
                No Ongoing Swayamvars Right Now
              </p>
              <p className="text-[11px] text-slate-400">
                Verified seekers can host a whole-day Swayamvar above to open the live chamber.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {activeSwayamvars.map((ev) => {
                const isSelected = ev.id === selectedEvent?.id;
                const isMine = ev.hostUid === user?.uid;
                const remainingMs = Math.max(0, ev.expiresAtMs - nowMs);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => setSelectedEventId(ev.id)}
                    className={`w-full text-left rounded-2xl p-3.5 border transition-all cursor-pointer space-y-2 ${
                      isSelected
                        ? 'bg-amber-500/15 border-amber-400/60 shadow-[0_0_20px_rgba(245,158,11,0.18)]'
                        : 'bg-slate-900/80 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-11 h-11 rounded-xl overflow-hidden border border-amber-400/40 bg-slate-950 flex items-center justify-center shrink-0">
                        {ev.hostPhoto ? (
                          <img src={ev.hostPhoto} alt={ev.hostName} className="w-full h-full object-cover" />
                        ) : (
                          <User className="w-5 h-5 text-amber-300" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-white truncate">{ev.title}</span>
                          {isMine && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 text-[9px] font-mono font-bold">
                              YOURS
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-300 truncate mt-0.5">
                          {ev.hostName} · {ev.hostAge}y · {ev.hostGender} · {ev.hostCity}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-white/10">
                      <span className="text-amber-300 flex items-center gap-1">
                        <CalendarClock className="w-3 h-3" />
                        <span>{formatDurationMs(remainingMs)} left</span>
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold ${
                          ev.status === 'varmala_accepted'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : ev.status === 'varmala_sent'
                            ? 'bg-rose-500/20 text-rose-200'
                            : 'bg-cyan-500/15 text-cyan-200'
                        }`}
                      >
                        {ev.status === 'varmala_accepted'
                          ? 'Sealed'
                          : ev.status === 'varmala_sent'
                          ? 'Varmala Sent'
                          : 'Live Chamber'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Main Area: Selected Swayamvar Hall */}
        <section className="lg:col-span-8">
          {!selectedEvent ? (
            <div className="rounded-2xl bg-slate-900/70 border border-white/10 p-10 text-center space-y-2">
              <MessageCircle className="w-10 h-10 text-slate-500 mx-auto" />
              <p className="text-sm font-mono font-semibold text-slate-300">
                Select or Host a Swayamvar
              </p>
              <p className="text-xs text-slate-400">
                Choose an ongoing Swayamvar on the left or host your own 24-hour event to enter the common chat chamber.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-900/90 border border-white/15 overflow-hidden shadow-2xl space-y-0">
              {/* Chamber Header */}
              <div className="p-4 sm:p-5 bg-gradient-to-r from-slate-900 via-amber-950/30 to-slate-900 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl overflow-hidden border-2 border-amber-400/50 bg-slate-950 flex items-center justify-center shrink-0">
                    {selectedEvent.hostPhoto ? (
                      <img
                        src={selectedEvent.hostPhoto}
                        alt={selectedEvent.hostName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="w-6 h-6 text-amber-300" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-sm sm:text-base font-bold text-white truncate">
                        {selectedEvent.title}
                      </h4>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[10px] font-mono font-bold text-emerald-300">
                        <BadgeCheck className="w-3 h-3" /> Verified Host
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-slate-300 flex items-center gap-2 flex-wrap mt-0.5">
                      <span>{selectedEvent.hostName}</span>
                      <span>· {selectedEvent.hostAge} Yrs · {selectedEvent.hostGender}</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-cyan-400" /> {selectedEvent.hostCity}
                      </span>
                    </div>
                    {selectedEvent.description && (
                      <p className="text-xs text-slate-400 mt-1">{selectedEvent.description}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  <button
                    type="button"
                    onClick={() => openSeekerBirthChart(selectedEvent.hostUid)}
                    className="px-3 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-blue-500/20 border border-white/15 text-blue-200 font-mono text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5 text-blue-400" />
                    <span>Host Chart</span>
                  </button>

                  {isHostOfSelected && selectedEvent.status === 'active' && (
                    confirmEndEventId === selectedEvent.id ? (
                      <div className="flex items-center gap-1.5 bg-rose-950/90 border border-rose-400/50 rounded-xl px-2.5 py-1">
                        <button
                          type="button"
                          onClick={() => void handleEndSwayamvar(selectedEvent.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-mono text-[11px] font-bold cursor-pointer"
                        >
                          Confirm End
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmEndEventId(null)}
                          className="px-2 py-1 text-slate-300 font-mono text-[11px] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmEndEventId(selectedEvent.id)}
                        className="px-3 py-2 min-h-[40px] rounded-xl bg-white/5 hover:bg-rose-500/20 border border-white/15 text-slate-300 hover:text-rose-200 font-mono text-[11px] font-semibold cursor-pointer"
                      >
                        End Event
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* VARMALA BANNER */}
              {selectedEvent.status === 'varmala_sent' && (
                <div className="p-4 bg-gradient-to-r from-rose-950/80 via-amber-950/60 to-rose-950/80 border-b border-amber-400/40">
                  {selectedEvent.varmalaTargetUid === user?.uid ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-amber-200 font-mono text-xs font-bold uppercase">
                          <Flower2 className="w-4 h-4 text-rose-300" />
                          <span>You Received {selectedEvent.hostName}&apos;s Single Varmala!</span>
                        </div>
                        <p className="text-xs text-slate-200 leading-relaxed">
                          Accepting seals marriage for both of you, shares verified contact details via email, and starts the 48-hour review period before permanent profile lock.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={busyAction === `accept_varmala_${selectedEvent.id}`}
                        onClick={() => void handleAcceptVarmala(selectedEvent)}
                        className="px-5 py-3 min-h-[44px] rounded-xl bg-gradient-to-r from-emerald-600 to-amber-600 hover:from-emerald-500 hover:to-amber-500 disabled:opacity-50 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 shadow-lg cursor-pointer"
                      >
                        {busyAction === `accept_varmala_${selectedEvent.id}` ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <HeartHandshake className="w-4 h-4" />
                        )}
                        <span>Accept Varmala &amp; Seal Marriage</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2.5 text-xs font-mono text-amber-200">
                      <Flower2 className="w-4 h-4 text-rose-300 shrink-0" />
                      <span>
                        Single Varmala offered to <strong>{selectedEvent.varmalaTargetName}</strong> — awaiting their response. (Only 1 Varmala is permitted per Swayamvar.)
                      </span>
                    </div>
                  )}
                </div>
              )}

              {selectedEvent.status === 'varmala_accepted' && (
                <div className="p-3.5 bg-emerald-950/60 border-b border-emerald-400/40 flex items-center gap-2.5 text-xs font-mono text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>
                    Varmala accepted by <strong>{selectedEvent.varmalaTargetName}</strong>! Marriage is sealed and contact details have been shared via email.
                  </span>
                </div>
              )}

              {/* HOST ONLY: JOIN REQUESTS QUEUE (With Compatibility % Only) */}
              {isHostOfSelected && (
                <div className="p-4 border-b border-white/10 bg-slate-950/50 space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="text-xs font-mono uppercase tracking-wider text-amber-300 font-bold flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5" />
                      <span>Join Requests ({pendingJoinRequests.length})</span>
                    </h5>
                    <span className="text-[10px] font-mono text-slate-400">
                      Compatibility % scored automatically against your Kundali
                    </span>
                  </div>

                  {pendingJoinRequests.length === 0 ? (
                    <p className="text-xs text-slate-400 font-mono">
                      No pending join requests yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {pendingJoinRequests.map((req) => {
                        const isBusy = busyAction === `req_${req.uid}`;
                        return (
                          <div
                            key={req.uid}
                            className="rounded-xl bg-slate-900/90 border border-white/10 p-3 flex items-center justify-between gap-2.5"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-10 h-10 rounded-xl overflow-hidden border border-white/20 bg-slate-950 flex items-center justify-center shrink-0">
                                {req.profilePhoto ? (
                                  <img src={req.profilePhoto} alt={req.name} className="w-full h-full object-cover" />
                                ) : (
                                  <User className="w-5 h-5 text-slate-400" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate">{req.name}</div>
                                <div className="text-[10px] font-mono text-slate-400 truncate">
                                  {req.age}y · {req.gender} · {req.city}
                                </div>
                                <div className="text-[11px] font-mono font-bold text-amber-300 mt-0.5">
                                  {req.compatibilityScore}% Compatibility
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRespondJoinRequest(selectedEvent.id, req, 'approved')}
                                className="p-2 min-w-[38px] min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
                                title="Accept into common chat"
                              >
                                <Check className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleRespondJoinRequest(selectedEvent.id, req, 'declined')}
                                className="p-2 min-w-[38px] min-h-[38px] rounded-xl bg-white/5 hover:bg-rose-500/25 border border-white/15 text-slate-300 hover:text-rose-200 flex items-center justify-center cursor-pointer disabled:opacity-50"
                                title="Decline request"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* NON-APPROVED PARTICIPANT GATE */}
              {!isApprovedInSelected ? (
                <div className="p-8 text-center space-y-4">
                  {myParticipantRecord?.status === 'pending' ? (
                    <>
                      <Clock className="w-10 h-10 text-amber-300 mx-auto" />
                      <div className="space-y-1">
                        <h5 className="text-sm font-bold text-white font-mono">
                          Join Request Sent ({myParticipantRecord.compatibilityScore}% Match)
                        </h5>
                        <p className="text-xs text-slate-400">
                          Waiting for {selectedEvent.hostName} to accept you into the main Swayamvar chat chamber.
                        </p>
                      </div>
                    </>
                  ) : myParticipantRecord?.status === 'declined' ? (
                    <>
                      <ShieldCheck className="w-10 h-10 text-slate-500 mx-auto" />
                      <p className="text-xs font-mono text-slate-400">
                        Your request to join this Swayamvar was declined by the host.
                      </p>
                    </>
                  ) : (
                    <>
                      <MessageCircle className="w-10 h-10 text-cyan-400/70 mx-auto" />
                      <div className="space-y-1 max-w-md mx-auto">
                        <h5 className="text-sm font-bold text-white font-mono">
                          Request Entry to Common Swayamvar Chat
                        </h5>
                        <p className="text-xs text-slate-400">
                          Only National ID-verified seekers can request entry. Your compatibility percentage with {selectedEvent.hostName} will be shared with your request.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!eligibility.eligible || busyAction === `join_${selectedEvent.id}`}
                        onClick={() => void handleRequestJoin(selectedEvent)}
                        className="px-5 py-2.5 min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 text-white font-mono text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
                      >
                        {busyAction === `join_${selectedEvent.id}` ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <UserCheck className="w-4 h-4" />
                        )}
                        <span>
                          {eligibility.eligible ? 'Send Request to Join Swayamvar' : 'Verify National ID First'}
                        </span>
                      </button>
                    </>
                  )}
                </div>
              ) : (
                /* COMMON CHAT CHAMBER */
                <div className="flex flex-col">
                  {/* Approved Seekers Strip (Host clicks a profile photo to inspect / send single Varmala) */}
                  <div className="px-4 py-3 border-b border-white/10 bg-slate-950/60 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-mono uppercase font-bold text-cyan-300">
                        In Common Chamber ({approvedParticipants.length + 1})
                      </span>
                      {isHostOfSelected && selectedEvent.status === 'active' && (
                        <span className="text-[10px] font-mono text-amber-300">
                          Tap any participant&apos;s photo to offer your single Varmala
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
                      {/* Host Chip */}
                      <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/40 shrink-0">
                        <div className="w-7 h-7 rounded-full overflow-hidden border border-amber-300 bg-slate-900 flex items-center justify-center">
                          {selectedEvent.hostPhoto ? (
                            <img src={selectedEvent.hostPhoto} alt={selectedEvent.hostName} className="w-full h-full object-cover" />
                          ) : (
                            <User className="w-3.5 h-3.5 text-amber-300" />
                          )}
                        </div>
                        <span className="text-[11px] font-mono font-bold text-amber-100">
                          {selectedEvent.hostName} (Host)
                        </span>
                      </div>

                      {approvedParticipants.map((p) => {
                        const isTarget = selectedEvent.varmalaTargetUid === p.uid;
                        return (
                          <button
                            key={p.uid}
                            type="button"
                            onClick={() => setInspectedParticipant(p)}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border shrink-0 cursor-pointer transition-all ${
                              isTarget
                                ? 'bg-rose-500/25 border-rose-400/60 text-rose-100'
                                : 'bg-white/5 hover:bg-cyan-500/15 border-white/15 hover:border-cyan-400/40 text-slate-200'
                            }`}
                          >
                            <div className="w-7 h-7 rounded-full overflow-hidden border border-white/30 bg-slate-900 flex items-center justify-center">
                              {p.profilePhoto ? (
                                <img src={p.profilePhoto} alt={p.name} className="w-full h-full object-cover" />
                              ) : (
                                <User className="w-3.5 h-3.5 text-cyan-300" />
                              )}
                            </div>
                            <div className="text-left">
                              <div className="text-[11px] font-semibold leading-tight flex items-center gap-1">
                                <span>{p.name}</span>
                                {isTarget && <Flower2 className="w-3 h-3 text-rose-300" />}
                              </div>
                              {isHostOfSelected && (
                                <div className="text-[9px] font-mono text-amber-300">
                                  {p.compatibilityScore}% match
                                </div>
                              )}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Real-time Common Chat Messages */}
                  <div className="h-[340px] sm:h-[380px] overflow-y-auto p-4 space-y-3 bg-slate-950/40">
                    {messages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center text-xs text-slate-400 font-mono space-y-1.5">
                        <MessageCircle className="w-8 h-8 text-slate-600" />
                        <span>Welcome to the Swayamvar common chat area. Start conversing!</span>
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = msg.senderUid === user?.uid;
                        const canHostClickPhoto =
                          isHostOfSelected && msg.senderUid !== selectedEvent.hostUid;
                        return (
                          <div
                            key={msg.id}
                            className={`flex items-end gap-2.5 ${isMine ? 'justify-end' : 'justify-start'}`}
                          >
                            {!isMine && (
                              <button
                                type="button"
                                onClick={() =>
                                  canHostClickPhoto
                                    ? handlePhotoClickForVarmala(msg.senderUid)
                                    : openSeekerBirthChart(msg.senderUid)
                                }
                                title={
                                  canHostClickPhoto
                                    ? `Click ${msg.senderName}'s photo to view card or send single Varmala`
                                    : `View ${msg.senderName}'s birth chart`
                                }
                                className="w-9 h-9 rounded-full overflow-hidden border border-cyan-400/50 hover:border-amber-400 bg-slate-900 flex items-center justify-center shrink-0 cursor-pointer transition-transform hover:scale-105"
                              >
                                {msg.senderPhoto ? (
                                  <img src={msg.senderPhoto} alt={msg.senderName} className="w-full h-full object-cover" />
                                ) : (
                                  <User className="w-4 h-4 text-cyan-300" />
                                )}
                              </button>
                            )}

                            <div
                              className={`max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs space-y-1 ${
                                isMine
                                  ? 'bg-cyan-600/35 border border-cyan-400/40 text-white rounded-br-sm'
                                  : msg.senderRole === 'host'
                                  ? 'bg-amber-500/15 border border-amber-400/40 text-amber-50 rounded-bl-sm'
                                  : 'bg-slate-800/90 border border-white/10 text-slate-100 rounded-bl-sm'
                              }`}
                            >
                              <div className="flex items-center gap-2 text-[10px] font-mono">
                                <span className="font-bold text-cyan-200">{msg.senderName}</span>
                                {msg.senderRole === 'host' && (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-300 font-bold">
                                    HOST
                                  </span>
                                )}
                                <span className="text-slate-400">
                                  {new Date(msg.createdAtMs).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>
                              <p className="whitespace-pre-wrap break-words leading-relaxed">
                                {msg.text}
                              </p>
                            </div>
                          </div>
                        );
                      })
                    )}
                    <div ref={chatEndRef} />
                  </div>

                  {/* Message Input */}
                  {(selectedEvent.status === 'active' || selectedEvent.status === 'varmala_sent') &&
                  selectedEvent.expiresAtMs > nowMs ? (
                    <form
                      onSubmit={handleSendMessage}
                      className="p-3 border-t border-white/10 bg-slate-900/90 flex items-center gap-2"
                    >
                      <input
                        type="text"
                        maxLength={1000}
                        placeholder="Write a message in the common Swayamvar hall..."
                        value={chatText}
                        onChange={(e) => setChatText(e.target.value)}
                        className="flex-1 px-3.5 py-2.5 min-h-[44px] rounded-xl bg-slate-950/90 border border-white/15 text-slate-100 placeholder:text-slate-500 text-xs focus:outline-none focus:border-cyan-400"
                      />
                      <button
                        type="submit"
                        disabled={isSendingChat || !chatText.trim()}
                        className="px-4 py-2.5 min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 text-white font-mono text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                      >
                        {isSendingChat ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        <span className="hidden sm:inline">Send</span>
                      </button>
                    </form>
                  ) : (
                    <div className="p-3 border-t border-white/10 bg-slate-950/70 text-center text-[11px] font-mono text-slate-400">
                      Chat is closed because this Swayamvar has concluded.
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* PARTICIPANT PHOTO CLICK MODAL (View Chart + Host's Single Varmala Action) */}
      {inspectedParticipant && selectedEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-slate-950/85 backdrop-blur-xl">
          <div className="w-full max-w-md rounded-3xl bg-slate-950 border border-white/15 shadow-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-amber-400/50 bg-slate-900 flex items-center justify-center shrink-0">
                  {inspectedParticipant.profilePhoto ? (
                    <img
                      src={inspectedParticipant.profilePhoto}
                      alt={inspectedParticipant.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-7 h-7 text-slate-400" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h4 className="text-base font-bold text-white truncate">
                      {inspectedParticipant.name}
                    </h4>
                    <BadgeCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  </div>
                  <p className="text-xs font-mono text-slate-300">
                    {inspectedParticipant.age} Yrs · {inspectedParticipant.gender} · {inspectedParticipant.maritalStatus}
                  </p>
                  <p className="text-xs font-mono text-cyan-300 flex items-center gap-1 mt-0.5">
                    <MapPin className="w-3 h-3" /> {inspectedParticipant.city}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setInspectedParticipant(null);
                  setConfirmVarmalaTarget(null);
                }}
                className="p-1.5 rounded-full bg-white/5 border border-white/15 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close participant modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isHostOfSelected && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3.5 py-2.5 flex items-center justify-between font-mono text-xs">
                <span className="text-amber-200">Kundali Compatibility</span>
                <span className="text-base font-bold text-amber-300">
                  {inspectedParticipant.compatibilityScore}%
                </span>
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => {
                  openSeekerBirthChart(inspectedParticipant.uid);
                }}
                className="w-full py-2.5 min-h-[44px] rounded-xl bg-white/5 hover:bg-blue-500/20 border border-white/15 text-blue-200 font-mono text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <Compass className="w-4 h-4 text-blue-400" />
                <span>View Birth Chart</span>
              </button>

              {isHostOfSelected && selectedEvent.status === 'active' && (
                confirmVarmalaTarget?.uid === inspectedParticipant.uid ? (
                  <div className="rounded-2xl bg-rose-950/70 border border-rose-400/50 p-3.5 space-y-2.5">
                    <p className="text-xs text-rose-100 leading-relaxed">
                      <strong>Confirm Single Varmala:</strong> You can offer only <strong>one</strong> Varmala in this entire Swayamvar. Send it to <strong>{inspectedParticipant.name}</strong>?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyAction === `varmala_${inspectedParticipant.uid}`}
                        onClick={() => void handleSendVarmala(inspectedParticipant)}
                        className="flex-1 py-2.5 min-h-[44px] rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white font-mono text-xs font-bold cursor-pointer"
                      >
                        {busyAction === `varmala_${inspectedParticipant.uid}`
                          ? 'Sending Varmala...'
                          : 'Confirm & Send Varmala'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmVarmalaTarget(null)}
                        className="px-3 py-2.5 rounded-xl bg-white/10 text-slate-200 font-mono text-xs cursor-pointer"
                      >
                        Back
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmVarmalaTarget(inspectedParticipant)}
                    className="w-full py-3 min-h-[44px] rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 text-white font-mono text-xs font-bold flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                  >
                    <Flower2 className="w-4 h-4" />
                    <span>Send Single Varmala</span>
                  </button>
                )
              )}

              {isHostOfSelected && selectedEvent.status !== 'active' && (
                <div className="rounded-xl bg-slate-900 border border-white/10 p-3 text-[11px] font-mono text-slate-400 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    Your single Varmala for this Swayamvar has already been used ({selectedEvent.varmalaTargetName || 'completed'}).
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* BIRTH CHART QUICK PREVIEW MODAL */}
      {chartInspectRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-slate-950/85 backdrop-blur-xl">
          <div className="w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-3xl bg-slate-950 border border-white/15 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/10 bg-white/5">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {chartInspectRecord.name}&apos;s Birth Chart
                </h3>
                <p className="text-[11px] font-mono text-slate-400">
                  Age {chartInspectRecord.age} · {chartInspectRecord.gender} · {chartInspectRecord.maritalStatus} · {chartInspectRecord.city}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChartInspectRecord(null)}
                className="p-1.5 rounded-full bg-white/5 border border-white/15 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close chart modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1 space-y-4">
              <div className="flex items-center gap-1 bg-black/50 p-1 rounded-xl border border-white/10 text-[11px] font-mono w-fit">
                <button
                  type="button"
                  onClick={() => setChartStyle('north')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    chartStyle === 'north' ? 'bg-blue-600 text-white font-bold' : 'text-slate-400'
                  }`}
                >
                  NORTH INDIAN
                </button>
                <button
                  type="button"
                  onClick={() => setChartStyle('south')}
                  className={`px-3 py-1 rounded-lg cursor-pointer ${
                    chartStyle === 'south' ? 'bg-blue-600 text-white font-bold' : 'text-slate-400'
                  }`}
                >
                  SOUTH INDIAN
                </button>
              </div>

              <VedicKundaliChart
                planets={chartInspectRecord.planets}
                ascendantDegree={chartInspectRecord.ascendantDegree}
                chartType={chartStyle}
                userName={chartInspectRecord.name}
                profilePhoto={chartInspectRecord.profilePhoto}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
