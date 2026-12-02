import { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  SeekerConnectionRecord,
  SwayamvarEvent,
  SwayamvarMarriageSeal,
  SwayamvarMessage,
  SwayamvarParticipant,
} from '../types';
import { ChartInput, calculateCompatibilityAssessment } from './compatibilityEngine';

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned || `swy_${Date.now()}`;
}

function clampString(val: string | undefined, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function tsToMs(val: unknown, fallback = 0): number {
  if (val instanceof Timestamp) {
    return val.toMillis();
  }
  return fallback;
}

export async function registerSwayamvarContact(
  user: User,
  swayamvarId: string,
  phone: string,
  displayName: string,
  city: string
): Promise<void> {
  try {
    const idToken = await user.getIdToken();
    await fetch('/api/swayamvar/register-contact', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        swayamvarId,
        phone: clampString(phone, 30),
        displayName: clampString(displayName, 80, user.displayName || 'Vedic Seeker'),
        city: clampString(city, 120, 'India'),
      }),
    });
  } catch {
    // Non-blocking registration; server dispatch retries on partner sync if needed
  }
}

export async function notifyMarriageSealEmail(
  user: User,
  sealPayload: {
    swayamvarId: string;
    hostUid: string;
    partnerUid: string;
    hostName: string;
    hostCity: string;
    partnerName: string;
    partnerCity: string;
    callerPhone: string;
    callerName: string;
    callerCity: string;
  }
): Promise<{ emailed: boolean; alreadySent?: boolean; message: string }> {
  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/swayamvar/seal-marriage', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(sealPayload),
    });
    const data = await res.json();
    return {
      emailed: Boolean(data?.emailed),
      alreadySent: Boolean(data?.alreadySent),
      message:
        typeof data?.message === 'string'
          ? data.message
          : 'Marriage sealed in ROHINI.',
    };
  } catch {
    return {
      emailed: false,
      message: 'Marriage sealed. Server email dispatch will retry when online.',
    };
  }
}

export async function hostSwayamvarEvent(
  user: User,
  myProfile: SeekerConnectionRecord,
  myPhone: string,
  title: string,
  description: string
): Promise<string> {
  const safeUid = sanitizeId(user.uid);
  const age = Math.round(myProfile.age || 0);
  if (age < 18 || age > 120) {
    throw new Error('You must be at least 18 years old to host a Swayamvar.');
  }

  const swayamvarId = sanitizeId(`swy_${safeUid.slice(0, 14)}_${Date.now()}`);
  const path = `swayamvars/${swayamvarId}`;
  const cleanDesc = clampString(description, 500);

  const payload: Record<string, any> = {
    hostUid: safeUid,
    hostSeekerId: safeUid,
    hostName: clampString(myProfile.name, 80, 'Vedic Seeker'),
    hostCity: clampString(myProfile.city, 120, 'India'),
    hostGender: myProfile.gender || 'Male',
    hostAge: age,
    hostPhoto: clampString(myProfile.profilePhoto, 25000),
    title: clampString(title, 120, `${myProfile.name}'s Sacred Swayamvar`),
    status: 'active',
    startsAt: serverTimestamp(),
    expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
    visibility: 'public',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanDesc) {
    payload.description = cleanDesc;
  }

  try {
    await setDoc(doc(db, 'swayamvars', swayamvarId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await registerSwayamvarContact(user, swayamvarId, myPhone, myProfile.name, myProfile.city);
  return swayamvarId;
}

export async function requestJoinSwayamvar(
  user: User,
  myProfile: SeekerConnectionRecord,
  myPhone: string,
  event: SwayamvarEvent,
  hostSeeker: SeekerConnectionRecord
): Promise<number> {
  const safeUid = sanitizeId(user.uid);
  if (safeUid === event.hostUid) {
    throw new Error('You are already the host of this Swayamvar.');
  }
  const age = Math.round(myProfile.age || 0);
  if (age < 18 || age > 120) {
    throw new Error('You must be at least 18 years old to participate in a Swayamvar.');
  }

  const participantRef = doc(db, 'swayamvars', event.id, 'participants', safeUid);
  const path = `swayamvars/${event.id}/participants/${safeUid}`;

  const myChart: ChartInput = {
    name: myProfile.name,
    ascendantDegree: myProfile.ascendantDegree,
    planets: myProfile.planets,
    gender: myProfile.gender,
  };
  const hostChart: ChartInput = {
    name: hostSeeker.name,
    ascendantDegree: hostSeeker.ascendantDegree,
    planets: hostSeeker.planets,
    gender: hostSeeker.gender,
  };
  const compatibilityScore = Math.max(
    1,
    Math.min(100, Math.round(calculateCompatibilityAssessment(myChart, hostChart).totalPercentage))
  );

  try {
    const existing = await getDoc(participantRef);
    if (existing.exists()) {
      const existingData = existing.data();
      return Number(existingData.compatibilityScore ?? compatibilityScore);
    }

    await setDoc(participantRef, {
      uid: safeUid,
      seekerId: safeUid,
      swayamvarId: event.id,
      hostUid: event.hostUid,
      name: clampString(myProfile.name, 80, 'Vedic Seeker'),
      city: clampString(myProfile.city, 120, 'India'),
      gender: myProfile.gender || 'Male',
      age,
      maritalStatus: myProfile.maritalStatus || 'Single',
      profilePhoto: clampString(myProfile.profilePhoto, 25000),
      compatibilityScore,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await registerSwayamvarContact(user, event.id, myPhone, myProfile.name, myProfile.city);
  return compatibilityScore;
}

export async function respondToSwayamvarJoinRequest(
  swayamvarId: string,
  participantUid: string,
  decision: 'approved' | 'declined'
): Promise<void> {
  const safeSwayamvarId = sanitizeId(swayamvarId);
  const safeUid = sanitizeId(participantUid);
  const path = `swayamvars/${safeSwayamvarId}/participants/${safeUid}`;
  try {
    await updateDoc(doc(db, 'swayamvars', safeSwayamvarId, 'participants', safeUid), {
      status: decision,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function sendSwayamvarChatMessage(
  swayamvarId: string,
  hostUid: string,
  user: User,
  myProfile: SeekerConnectionRecord,
  text: string
): Promise<void> {
  const safeSwayamvarId = sanitizeId(swayamvarId);
  const safeUid = sanitizeId(user.uid);
  const cleanText = clampString(text, 1000);
  if (!cleanText) return;

  const messageId = sanitizeId(`msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
  const path = `swayamvars/${safeSwayamvarId}/messages/${messageId}`;
  const senderRole = safeUid === hostUid ? 'host' : 'participant';

  try {
    await setDoc(doc(db, 'swayamvars', safeSwayamvarId, 'messages', messageId), {
      swayamvarId: safeSwayamvarId,
      hostUid: sanitizeId(hostUid),
      senderUid: safeUid,
      senderName: clampString(myProfile.name, 80, 'Vedic Seeker'),
      senderPhoto: clampString(myProfile.profilePhoto, 25000),
      senderRole,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function sendSingleVarmala(
  user: User,
  myProfile: SeekerConnectionRecord,
  myPhone: string,
  swayamvarId: string,
  targetParticipant: SwayamvarParticipant
): Promise<void> {
  const safeSwayamvarId = sanitizeId(swayamvarId);
  const path = `swayamvars/${safeSwayamvarId}`;

  await registerSwayamvarContact(user, safeSwayamvarId, myPhone, myProfile.name, myProfile.city);

  try {
    await updateDoc(doc(db, 'swayamvars', safeSwayamvarId), {
      status: 'varmala_sent',
      varmalaTargetUid: sanitizeId(targetParticipant.uid),
      varmalaTargetName: clampString(targetParticipant.name, 80, 'Selected Seeker'),
      varmalaSentAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function endSwayamvarEvent(swayamvarId: string): Promise<void> {
  const safeSwayamvarId = sanitizeId(swayamvarId);
  const path = `swayamvars/${safeSwayamvarId}`;
  try {
    await updateDoc(doc(db, 'swayamvars', safeSwayamvarId), {
      status: 'ended',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function acceptVarmalaAndSealMarriage(
  user: User,
  myProfile: SeekerConnectionRecord,
  myPhone: string,
  event: SwayamvarEvent
): Promise<{ emailed: boolean; message: string }> {
  const safeUid = sanitizeId(user.uid);
  const safeSwayamvarId = sanitizeId(event.id);
  const hostUid = sanitizeId(event.hostUid);
  const path = `swayamvarMarriages/${safeSwayamvarId}`;

  const batch = writeBatch(db);
  const nowServer = serverTimestamp();

  batch.update(doc(db, 'swayamvars', safeSwayamvarId), {
    status: 'varmala_accepted',
    varmalaAcceptedAt: nowServer,
    updatedAt: nowServer,
  });

  batch.set(doc(db, 'swayamvarMarriages', safeSwayamvarId), {
    swayamvarId: safeSwayamvarId,
    hostUid,
    hostName: clampString(event.hostName, 80, 'Swayamvar Host'),
    partnerUid: safeUid,
    partnerName: clampString(myProfile.name, 80, 'Selected Partner'),
    status: 'cooling_off',
    sealedAt: nowServer,
    cancellableUntil: Timestamp.fromMillis(Date.now() + 48 * 60 * 60 * 1000),
    hostKeepConfirmed: false,
    partnerKeepConfirmed: false,
    createdAt: nowServer,
    updatedAt: nowServer,
  });

  batch.update(doc(db, 'seekers', hostUid), {
    maritalStatus: 'Married',
    marriageLocked: false,
    marriageSealId: safeSwayamvarId,
    marriedPartnerUid: safeUid,
    marriedPartnerName: clampString(myProfile.name, 80, 'Selected Partner'),
    updatedAt: nowServer,
  });

  batch.update(doc(db, 'seekers', safeUid), {
    maritalStatus: 'Married',
    marriageLocked: false,
    marriageSealId: safeSwayamvarId,
    marriedPartnerUid: hostUid,
    marriedPartnerName: clampString(event.hostName, 80, 'Swayamvar Host'),
    updatedAt: nowServer,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return notifyMarriageSealEmail(user, {
    swayamvarId: safeSwayamvarId,
    hostUid,
    partnerUid: safeUid,
    hostName: event.hostName,
    hostCity: event.hostCity,
    partnerName: myProfile.name,
    partnerCity: myProfile.city,
    callerPhone: myPhone,
    callerName: myProfile.name,
    callerCity: myProfile.city,
  });
}

export async function cancelMarriageWithin48h(
  user: User,
  seal: SwayamvarMarriageSeal
): Promise<void> {
  const safeUid = sanitizeId(user.uid);
  const safeSealId = sanitizeId(seal.id);
  const path = `swayamvarMarriages/${safeSealId}`;

  const batch = writeBatch(db);
  const nowServer = serverTimestamp();

  batch.update(doc(db, 'swayamvarMarriages', safeSealId), {
    status: 'cancelled',
    cancelledByUid: safeUid,
    cancelledAt: nowServer,
    updatedAt: nowServer,
  });

  batch.update(doc(db, 'seekers', sanitizeId(seal.hostUid)), {
    maritalStatus: 'Single',
    marriageLocked: false,
    marriageSealId: '',
    marriedPartnerUid: '',
    marriedPartnerName: '',
    updatedAt: nowServer,
  });

  batch.update(doc(db, 'seekers', sanitizeId(seal.partnerUid)), {
    maritalStatus: 'Single',
    marriageLocked: false,
    marriageSealId: '',
    marriedPartnerUid: '',
    marriedPartnerName: '',
    updatedAt: nowServer,
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function confirmKeepMarriageOrFinalizeLock(
  user: User,
  seal: SwayamvarMarriageSeal
): Promise<{ lockedNow: boolean }> {
  const safeUid = sanitizeId(user.uid);
  const safeSealId = sanitizeId(seal.id);
  const path = `swayamvarMarriages/${safeSealId}`;
  const isHost = safeUid === seal.hostUid;
  const isPartner = safeUid === seal.partnerUid;

  if (!isHost && !isPartner) {
    throw new Error('Only marriage partners can confirm or lock this union.');
  }

  const windowElapsed = Date.now() >= seal.cancellableUntilMs;
  const otherConfirmed = isHost ? seal.partnerKeepConfirmed : seal.hostKeepConfirmed;
  const shouldLockNow = windowElapsed || otherConfirmed;

  const batch = writeBatch(db);
  const nowServer = serverTimestamp();

  if (windowElapsed) {
    batch.update(doc(db, 'swayamvarMarriages', safeSealId), {
      status: 'locked',
      lockedAt: nowServer,
      updatedAt: nowServer,
    });
  } else if (otherConfirmed) {
    batch.update(doc(db, 'swayamvarMarriages', safeSealId), {
      [isHost ? 'hostKeepConfirmed' : 'partnerKeepConfirmed']: true,
      status: 'locked',
      lockedAt: nowServer,
      updatedAt: nowServer,
    });
  } else {
    batch.update(doc(db, 'swayamvarMarriages', safeSealId), {
      [isHost ? 'hostKeepConfirmed' : 'partnerKeepConfirmed']: true,
      updatedAt: nowServer,
    });
  }

  if (shouldLockNow) {
    batch.update(doc(db, 'seekers', sanitizeId(seal.hostUid)), {
      maritalStatus: 'Married',
      marriageLocked: true,
      marriageSealId: safeSealId,
      marriedPartnerUid: sanitizeId(seal.partnerUid),
      marriedPartnerName: clampString(seal.partnerName, 80, 'Partner'),
      updatedAt: nowServer,
    });

    batch.update(doc(db, 'seekers', sanitizeId(seal.partnerUid)), {
      maritalStatus: 'Married',
      marriageLocked: true,
      marriageSealId: safeSealId,
      marriedPartnerUid: sanitizeId(seal.hostUid),
      marriedPartnerName: clampString(seal.hostName, 80, 'Host'),
      updatedAt: nowServer,
    });
  }

  try {
    await batch.commit();
    return { lockedNow: shouldLockNow };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeToPublicSwayamvars(
  onData: (events: SwayamvarEvent[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const path = 'swayamvars';
  const q = query(
    collection(db, 'swayamvars'),
    where('visibility', '==', 'public'),
    limit(60)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: SwayamvarEvent[] = [];
      for (const docSnap of snapshot.docs) {
        const d = docSnap.data();
        if (typeof d.hostUid !== 'string' || typeof d.title !== 'string') continue;
        list.push({
          id: docSnap.id,
          hostUid: d.hostUid,
          hostSeekerId: typeof d.hostSeekerId === 'string' ? d.hostSeekerId : d.hostUid,
          hostName: String(d.hostName || 'Vedic Seeker'),
          hostCity: String(d.hostCity || 'India'),
          hostGender: d.hostGender === 'Female' || d.hostGender === 'Other' ? d.hostGender : 'Male',
          hostAge: Number(d.hostAge || 25),
          hostPhoto: typeof d.hostPhoto === 'string' ? d.hostPhoto : '',
          title: d.title,
          description: typeof d.description === 'string' ? d.description : '',
          status:
            d.status === 'varmala_sent' || d.status === 'varmala_accepted' || d.status === 'ended'
              ? d.status
              : 'active',
          startsAtMs: tsToMs(d.startsAt, Date.now()),
          expiresAtMs: tsToMs(d.expiresAt, Date.now() + 24 * 60 * 60 * 1000),
          varmalaTargetUid: typeof d.varmalaTargetUid === 'string' ? d.varmalaTargetUid : undefined,
          varmalaTargetName: typeof d.varmalaTargetName === 'string' ? d.varmalaTargetName : undefined,
          varmalaSentAtMs: d.varmalaSentAt ? tsToMs(d.varmalaSentAt) : undefined,
          varmalaAcceptedAtMs: d.varmalaAcceptedAt ? tsToMs(d.varmalaAcceptedAt) : undefined,
          visibility: 'public',
          createdAtMs: tsToMs(d.createdAt, 0),
        });
      }
      list.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToSwayamvarParticipants(
  swayamvarId: string,
  myUid: string,
  isHost: boolean,
  onData: (participants: SwayamvarParticipant[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeSwayamvarId = sanitizeId(swayamvarId);
  const safeUid = sanitizeId(myUid);
  const path = `swayamvars/${safeSwayamvarId}/participants`;

  const mapDoc = (id: string, d: Record<string, any>): SwayamvarParticipant => ({
    uid: typeof d.uid === 'string' ? d.uid : id,
    seekerId: typeof d.seekerId === 'string' ? d.seekerId : id,
    swayamvarId: typeof d.swayamvarId === 'string' ? d.swayamvarId : safeSwayamvarId,
    hostUid: String(d.hostUid || ''),
    name: String(d.name || 'Vedic Seeker'),
    city: String(d.city || 'India'),
    gender: d.gender === 'Female' || d.gender === 'Other' ? d.gender : 'Male',
    age: Number(d.age || 25),
    maritalStatus: d.maritalStatus || 'Single',
    profilePhoto: typeof d.profilePhoto === 'string' ? d.profilePhoto : '',
    compatibilityScore: Number(d.compatibilityScore || 50),
    status: d.status === 'approved' || d.status === 'declined' ? d.status : 'pending',
    createdAtMs: tsToMs(d.createdAt, 0),
  });

  if (isHost) {
    return onSnapshot(
      query(collection(db, 'swayamvars', safeSwayamvarId, 'participants'), limit(150)),
      (snap) => {
        const list = snap.docs.map((ds) => mapDoc(ds.id, ds.data()));
        list.sort((a, b) => b.compatibilityScore - a.compatibilityScore);
        onData(list);
      },
      (error) => {
        if (onError) onError(error);
        else handleFirestoreError(error, OperationType.LIST, path);
      }
    );
  }

  let approvedList: SwayamvarParticipant[] = [];
  let myOwn: SwayamvarParticipant | null = null;

  const emitMerged = () => {
    const merged = new Map<string, SwayamvarParticipant>();
    for (const p of approvedList) {
      merged.set(p.uid, p);
    }
    if (myOwn) {
      merged.set(myOwn.uid, myOwn);
    }
    onData(Array.from(merged.values()));
  };

  const unsubApproved = onSnapshot(
    query(
      collection(db, 'swayamvars', safeSwayamvarId, 'participants'),
      where('status', '==', 'approved'),
      limit(150)
    ),
    (snap) => {
      approvedList = snap.docs.map((ds) => mapDoc(ds.id, ds.data()));
      emitMerged();
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );

  const unsubSelf = onSnapshot(
    doc(db, 'swayamvars', safeSwayamvarId, 'participants', safeUid),
    (snap) => {
      myOwn = snap.exists() ? mapDoc(snap.id, snap.data()) : null;
      emitMerged();
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.GET, `${path}/${safeUid}`);
    }
  );

  return () => {
    unsubApproved();
    unsubSelf();
  };
}

export function subscribeToSwayamvarMessages(
  swayamvarId: string,
  onData: (messages: SwayamvarMessage[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeSwayamvarId = sanitizeId(swayamvarId);
  const path = `swayamvars/${safeSwayamvarId}/messages`;
  const q = query(
    collection(db, 'swayamvars', safeSwayamvarId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(200)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const list: SwayamvarMessage[] = snapshot.docs.map((ds) => {
        const d = ds.data();
        return {
          id: ds.id,
          swayamvarId: String(d.swayamvarId || safeSwayamvarId),
          hostUid: String(d.hostUid || ''),
          senderUid: String(d.senderUid || ''),
          senderName: String(d.senderName || 'Seeker'),
          senderPhoto: typeof d.senderPhoto === 'string' ? d.senderPhoto : '',
          senderRole: d.senderRole === 'host' ? 'host' : 'participant',
          text: String(d.text || ''),
          createdAtMs: tsToMs(d.createdAt, Date.now()),
        };
      });
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeToMyMarriageSeals(
  uid: string,
  onData: (seals: SwayamvarMarriageSeal[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeUid = sanitizeId(uid);
  const path = 'swayamvarMarriages';

  let asHost: SwayamvarMarriageSeal[] = [];
  let asPartner: SwayamvarMarriageSeal[] = [];

  const mapSnap = (snap: any): SwayamvarMarriageSeal[] =>
    snap.docs.map((ds: any) => {
      const d = ds.data();
      return {
        id: ds.id,
        swayamvarId: String(d.swayamvarId || ds.id),
        hostUid: String(d.hostUid || ''),
        hostName: String(d.hostName || 'Host'),
        partnerUid: String(d.partnerUid || ''),
        partnerName: String(d.partnerName || 'Partner'),
        status: d.status === 'locked' || d.status === 'cancelled' ? d.status : 'cooling_off',
        sealedAtMs: tsToMs(d.sealedAt, Date.now()),
        cancellableUntilMs: tsToMs(d.cancellableUntil, Date.now() + 48 * 60 * 60 * 1000),
        hostKeepConfirmed: Boolean(d.hostKeepConfirmed),
        partnerKeepConfirmed: Boolean(d.partnerKeepConfirmed),
        cancelledByUid: typeof d.cancelledByUid === 'string' ? d.cancelledByUid : undefined,
        cancelledAtMs: d.cancelledAt ? tsToMs(d.cancelledAt) : undefined,
        lockedAtMs: d.lockedAt ? tsToMs(d.lockedAt) : undefined,
      };
    });

  const emit = () => {
    const merged = new Map<string, SwayamvarMarriageSeal>();
    for (const s of [...asHost, ...asPartner]) {
      merged.set(s.id, s);
    }
    const list = Array.from(merged.values()).sort((a, b) => b.sealedAtMs - a.sealedAtMs);
    onData(list);
  };

  const unsubHost = onSnapshot(
    query(collection(db, 'swayamvarMarriages'), where('hostUid', '==', safeUid), limit(20)),
    (snap) => {
      asHost = mapSnap(snap);
      emit();
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );

  const unsubPartner = onSnapshot(
    query(collection(db, 'swayamvarMarriages'), where('partnerUid', '==', safeUid), limit(20)),
    (snap) => {
      asPartner = mapSnap(snap);
      emit();
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );

  return () => {
    unsubHost();
    unsubPartner();
  };
}
