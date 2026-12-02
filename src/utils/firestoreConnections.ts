import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  ConnectionLinkEdge,
  IdDocumentType,
  SeekerConnectionRecord,
  UserNatalData,
} from '../types';
import { calculateVedicPlanets } from './vedicAstrologyEngine';
import { generateVimshottariDasha } from './dashaEngine';
import { calculateAge } from './connectionsStorage';
import {
  AadhaarAiVerificationResult,
  verifyAadhaarIdWithAi,
} from './aiVerificationClient';

const LEGACY_LOCAL_STORAGE_KEY = 'vedic_seeker_connections_v2';
const MIGRATED_FLAG_KEY = 'daiva_local_migrated_v2';

const VALID_GENDERS = ['Male', 'Female', 'Other'] as const;
const VALID_MARITAL = ['Single', 'Married', 'Engaged', 'Divorced', 'Widowed'] as const;
export const VALID_ID_TYPES: IdDocumentType[] = [
  'National ID Card',
  'Passport',
  'Aadhaar Card',
  'Voter ID',
  'Driver License',
  'Government ID',
];

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 128);
  return cleaned || `id_${Date.now()}`;
}

function clampString(val: string | undefined, maxLen: number, fallback = ''): string {
  const trimmed = (val ?? '').trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function normalizeDate(val: string | undefined): string {
  const trimmed = (val ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '1998-05-15';
}

function normalizeTime(val: string | undefined): string {
  const trimmed = (val ?? '').trim();
  return /^\d{2}:\d{2}$/.test(trimmed) ? trimmed : '08:30';
}

function clampNumber(val: number | undefined, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export interface UserPrivateIdentityState {
  displayName: string;
  phone?: string;
  email?: string;
  idVerificationStatus: 'unverified' | 'verified';
  idDocumentType?: IdDocumentType;
  idVerifiedAt?: string;
  verifiedAvatarPhoto?: string;
  verifiedName?: string;
  verifiedDob?: string;
}

/**
 * Downscales large data-URI photos so they remain compact (<= 24KB) for Firestore free tier.
 */
export async function compressPhotoForFirestore(photo?: string): Promise<string> {
  if (!photo) return '';
  if (photo.startsWith('http://') || photo.startsWith('https://')) {
    return photo.slice(0, 25000);
  }
  if (!photo.startsWith('data:image/')) {
    return '';
  }
  if (photo.length <= 24000) {
    return photo;
  }

  if (typeof document === 'undefined') {
    return '';
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = 140;
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('');
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const compressed = canvas.toDataURL('image/jpeg', 0.65);
        resolve(compressed.length <= 25000 ? compressed : '');
      } catch {
        resolve('');
      }
    };
    img.onerror = () => resolve('');
    img.src = photo;
  });
}

/**
 * Stores or updates the signed-in Google user's strictly private PII (/users/{uid}).
 */
export async function upsertUserPrivateProfile(
  user: User,
  overrides?: { displayName?: string; phone?: string; email?: string }
): Promise<void> {
  const uid = sanitizeDocId(user.uid);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  const displayName = clampString(
    overrides?.displayName || user.displayName || user.email || 'Vedic Seeker',
    80,
    'Vedic Seeker'
  );
  const phone = clampString(overrides?.phone ?? user.phoneNumber ?? '', 30);
  const email = clampString(overrides?.email ?? user.email ?? '', 120);

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        uid,
        displayName,
        phone,
        email,
        verifiedMethod: 'google',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName,
        phone,
        email,
        verifiedMethod: 'google',
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Subscribes strictly to the owner's private identity verification state (/users/{uid}).
 */
export function subscribeToUserPrivateIdentity(
  uid: string,
  onData: (state: UserPrivateIdentityState | null) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeUid = sanitizeDocId(uid);
  const path = `users/${safeUid}`;
  return onSnapshot(
    doc(db, 'users', safeUid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      const status = data.idVerificationStatus === 'verified' ? 'verified' : 'unverified';
      const docType = VALID_ID_TYPES.includes(data.idDocumentType)
        ? (data.idDocumentType as IdDocumentType)
        : undefined;
      const verifiedAt =
        data.idVerifiedAt instanceof Timestamp ? data.idVerifiedAt.toDate().toISOString() : undefined;
      onData({
        displayName: String(data.displayName || 'Vedic Seeker'),
        phone: typeof data.phone === 'string' ? data.phone : '',
        email: typeof data.email === 'string' ? data.email : '',
        idVerificationStatus: status,
        idDocumentType: docType,
        idVerifiedAt: verifiedAt,
        verifiedAvatarPhoto:
          typeof data.verifiedAvatarPhoto === 'string' ? data.verifiedAvatarPhoto : undefined,
        verifiedName: typeof data.verifiedName === 'string' ? data.verifiedName : undefined,
        verifiedDob: typeof data.verifiedDob === 'string' ? data.verifiedDob : undefined,
      });
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }
  );
}

/**
 * Stores the user's face-verified avatar photo alongside their Name and DOB in owner-only /users/{uid}.
 */
export async function saveVerifiedAvatarReference(
  user: User,
  params: { avatarPhoto: string; name: string; dob: string }
): Promise<string> {
  const uid = sanitizeDocId(user.uid);
  const path = `users/${uid}`;
  const compressedAvatar = await compressPhotoForFirestore(params.avatarPhoto);
  if (!compressedAvatar || compressedAvatar.length < 20) {
    throw new Error('A valid profile picture with a detected face is required.');
  }
  const safeName = clampString(params.name, 80, 'Vedic Seeker');
  const safeDob = normalizeDate(params.dob);

  await upsertUserPrivateProfile(user, { displayName: safeName });
  try {
    await updateDoc(doc(db, 'users', uid), {
      verifiedAvatarPhoto: compressedAvatar,
      verifiedName: safeName,
      verifiedDob: safeDob,
      updatedAt: serverTimestamp(),
    });
    return compressedAvatar;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Publishes or updates the single ROHINI profile linked to this Google account (/seekers/{uid}).
 * Requires a non-empty compressed profile picture and syncs the avatar + name + DOB reference to /users/{uid}.
 */
export async function publishMyLinkedProfile(
  user: User,
  natal: UserNatalData
): Promise<string> {
  const uid = sanitizeDocId(user.uid);
  const path = `seekers/${uid}`;
  const ref = doc(db, 'seekers', uid);

  const compressedPhoto = await compressPhotoForFirestore(natal.profilePhoto);
  if (!compressedPhoto || compressedPhoto.length < 20) {
    throw new Error('A clear profile picture with a detected human face is mandatory for ROHINI.');
  }

  const gender = VALID_GENDERS.includes(natal.gender as any)
    ? (natal.gender as UserNatalData['gender'])
    : 'Male';
  const maritalStatus = VALID_MARITAL.includes(natal.maritalStatus as any)
    ? (natal.maritalStatus as UserNatalData['maritalStatus'])
    : 'Single';

  const basePayload = {
    name: clampString(natal.name, 80, 'Vedic Seeker'),
    date: normalizeDate(natal.date),
    time: normalizeTime(natal.time),
    city: clampString(natal.city, 120, 'Mumbai, India'),
    latitude: clampNumber(natal.latitude, -89.9, 89.9, 18.97),
    longitude: clampNumber(natal.longitude, -180, 180, 72.83),
    gender: gender || 'Male',
    maritalStatus: maritalStatus || 'Single',
    profilePhoto: compressedPhoto,
    visibility: 'public' as const,
  };

  try {
    await saveVerifiedAvatarReference(user, {
      avatarPhoto: compressedPhoto,
      name: basePayload.name,
      dob: basePayload.date,
    });

    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        ...basePayload,
        ownerUid: uid,
        isIdVerified: false,
        isOnline: true,
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingData = snap.data();
      const isMarriedOrLocked =
        Boolean(existingData.marriageLocked) ||
        (typeof existingData.marriageSealId === 'string' && existingData.marriageSealId !== '');
      const preservedMarital = isMarriedOrLocked
        ? existingData.maritalStatus || 'Married'
        : basePayload.maritalStatus;

      await updateDoc(ref, {
        ...basePayload,
        maritalStatus: preservedMarital,
        updatedAt: serverTimestamp(),
      });
    }
    return uid;
  } catch (error) {
    if (error instanceof Error && error.message.includes('profile picture')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface IdentityVerificationOutcome {
  verified: boolean;
  hash?: string;
  docType: IdDocumentType;
  aiResult: AadhaarAiVerificationResult;
}

/**
 * Verifies a National Identity / Aadhaar Card via server-side Gemini Vision:
 * 1) Detects the photo section on the scanned ID card
 * 2) Matches the ID photo face against the stored avatar face reference
 * 3) Matches extracted Name and DOB against the profile Name and DOB
 * Only on full pass does it store the proof & avatar reference in /users/{uid} and enable the badge on /seekers/{uid}.
 */
export async function verifyNationalIdentityCard(params: {
  user: User;
  idImageSource: File | string;
  docType: IdDocumentType;
  avatarPhoto: string;
  expectedName: string;
  expectedDob: string;
}): Promise<IdentityVerificationOutcome> {
  const { user, idImageSource, docType, avatarPhoto, expectedName, expectedDob } = params;
  const safeDocType: IdDocumentType = VALID_ID_TYPES.includes(docType) ? docType : 'Aadhaar Card';
  const safeName = clampString(expectedName, 80);
  const safeDob = normalizeDate(expectedDob);

  if (!safeName) {
    throw new Error('Enter your Name in your ROHINI profile before verifying your ID.');
  }
  const compressedAvatar = await compressPhotoForFirestore(avatarPhoto);
  if (!compressedAvatar || compressedAvatar.length < 20) {
    throw new Error('Upload a face-verified profile picture first before verifying your ID.');
  }

  if (typeof idImageSource !== 'string') {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(idImageSource.type)) {
      throw new Error('Please upload or capture a clear JPG, PNG, or WebP image of your ID Card.');
    }
    if (idImageSource.size < 6 * 1024) {
      throw new Error('Captured/uploaded image is too small to be a readable ID Card.');
    }
    if (idImageSource.size > 10 * 1024 * 1024) {
      throw new Error('Uploaded ID Card file exceeds the 10 MB limit.');
    }
  }

  // Persist avatar + name + dob reference in /users/{uid} before verifying
  await saveVerifiedAvatarReference(user, {
    avatarPhoto: compressedAvatar,
    name: safeName,
    dob: safeDob,
  });

  // Run server-side Gemini Vision verification comparing ID photo section + Name + DOB against stored avatar/name/DOB
  const aiResult = await verifyAadhaarIdWithAi({
    user,
    idImageSource,
    avatarImageSource: compressedAvatar,
    expectedName: safeName,
    expectedDob: safeDob,
    docType: safeDocType,
  });

  if (!aiResult.verified) {
    return {
      verified: false,
      docType: safeDocType,
      aiResult,
    };
  }

  // Compute cryptographic SHA-256 digest (raw ID card image is never persisted)
  let rawBytes: Uint8Array;
  if (typeof idImageSource === 'string') {
    rawBytes = new TextEncoder().encode(idImageSource.slice(0, 200000));
  } else {
    rawBytes = new Uint8Array(await idImageSource.arrayBuffer());
  }
  const uidBytes = new TextEncoder().encode(`|${user.uid}|${safeDocType}|${safeName}|${safeDob}`);
  const combined = new Uint8Array(rawBytes.byteLength + uidBytes.byteLength);
  combined.set(rawBytes, 0);
  combined.set(uidBytes, rawBytes.byteLength);

  if (!crypto?.subtle?.digest) {
    throw new Error('Secure cryptographic hashing is unavailable in this browser context.');
  }
  const digest = await crypto.subtle.digest('SHA-256', combined);
  const hashHex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const uid = sanitizeDocId(user.uid);
  const userPath = `users/${uid}`;
  const seekerPath = `seekers/${uid}`;

  try {
    await updateDoc(doc(db, 'users', uid), {
      idVerificationStatus: 'verified',
      idDocumentType: safeDocType,
      idVerificationHash: hashHex,
      idVerifiedAt: serverTimestamp(),
      verifiedAvatarPhoto: compressedAvatar,
      verifiedName: safeName,
      verifiedDob: safeDob,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }

  try {
    const seekerRef = doc(db, 'seekers', uid);
    const seekerSnap = await getDoc(seekerRef);
    if (seekerSnap.exists()) {
      await updateDoc(seekerRef, {
        isIdVerified: true,
        verifiedIdType: safeDocType,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, seekerPath);
  }

  return {
    verified: true,
    hash: hashHex,
    docType: safeDocType,
    aiResult,
  };
}

export async function deleteSeekerProfile(seekerId: string): Promise<void> {
  const safeId = sanitizeDocId(seekerId);
  const path = `seekers/${safeId}`;
  try {
    await deleteDoc(doc(db, 'seekers', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Sends a connection request strictly from the authenticated Google user's single linked profile (/seekers/{uid}).
 * Security rules block any attempt to mimic another profile or forge fromSeekerId.
 */
export async function sendLinkedConnectionRequest(
  user: User,
  targetSeeker: SeekerConnectionRecord
): Promise<void> {
  const safeUid = sanitizeDocId(user.uid);
  const safeTargetId = sanitizeDocId(targetSeeker.id);
  const safeTargetOwner = sanitizeDocId(targetSeeker.ownerUid || safeTargetId);

  if (safeUid === safeTargetId || safeUid === safeTargetOwner) {
    throw new Error('You cannot send a connection request to your own profile.');
  }

  const connectionId = sanitizeDocId(`${safeUid}__${safeTargetId}`);
  const path = `connections/${connectionId}`;
  const ref = doc(db, 'connections', connectionId);

  try {
    const myProfileSnap = await getDoc(doc(db, 'seekers', safeUid));
    if (!myProfileSnap.exists()) {
      throw new Error('Create your single linked ROHINI profile first before sending connection requests.');
    }

    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return;
    }

    await setDoc(ref, {
      fromUid: safeUid,
      fromSeekerId: safeUid,
      toSeekerId: safeTargetId,
      toOwnerUid: safeTargetOwner,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('linked ROHINI profile')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Accepts a pending incoming connection request (only allowed by target ownerUid).
 */
export async function acceptConnectionRequest(connectionId: string): Promise<void> {
  const safeId = sanitizeDocId(connectionId);
  const path = `connections/${safeId}`;
  try {
    await updateDoc(doc(db, 'connections', safeId), {
      status: 'connected',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Cancels a sent request, declines an incoming request, or disconnects an existing link.
 */
export async function removeConnectionEdge(connectionId: string): Promise<void> {
  const safeId = sanitizeDocId(connectionId);
  const path = `connections/${safeId}`;
  try {
    await deleteDoc(doc(db, 'connections', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function readLegacyLocalRecords(): SeekerConnectionRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LEGACY_LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore invalid local storage JSON
  }
  return [];
}

export function getPendingLocalTransferCount(): number {
  if (typeof window === 'undefined') return 0;
  try {
    if (localStorage.getItem(MIGRATED_FLAG_KEY) === 'true') return 0;
    const legacy = readLegacyLocalRecords();
    return legacy.length > 0 ? 1 : 0;
  } catch {
    return 0;
  }
}

let migrationInFlight: Promise<number> | null = null;

/**
 * Enforces 1 single profile per Google account:
 * - If legacy multi-profile docs (seeker_*) exist under this user's UID, preserves at most 1 at /seekers/{uid}
 *   and removes duplicate legacy docs owned by this user.
 * - Retires legacy multi-profile localStorage without seeding multiple dummy profiles under the user's account.
 */
export async function ensureSingleProfileMigration(
  user: User,
  allSharedDocs: SeekerConnectionRecord[]
): Promise<number> {
  if (typeof window === 'undefined') return 0;
  if (migrationInFlight) return migrationInFlight;

  const uid = sanitizeDocId(user.uid);

  migrationInFlight = (async () => {
    try {
      const myDocs = allSharedDocs.filter((d) => d.ownerUid === uid || d.id === uid);
      const canonicalDoc = myDocs.find((d) => d.id === uid);
      const legacyDocs = myDocs.filter((d) => d.id !== uid);

      let migrated = 0;

      // If user has legacy docs from prior multi-profile version and no canonical /seekers/{uid} yet, promote one
      if (!canonicalDoc && legacyDocs.length > 0) {
        const primary = legacyDocs[0];
        if (primary.profilePhoto && primary.profilePhoto.length >= 20) {
          await publishMyLinkedProfile(user, {
            name: primary.name,
            date: primary.date,
            time: primary.time,
            city: primary.city,
            latitude: primary.latitude,
            longitude: primary.longitude,
            gender: primary.gender,
            maritalStatus: primary.maritalStatus,
            profilePhoto: primary.profilePhoto,
          });
          migrated = 1;
        }
      }

      // Clean up any duplicate legacy docs owned by this same Google UID
      for (const extra of legacyDocs) {
        try {
          await deleteSeekerProfile(extra.id);
        } catch {
          // Best-effort legacy cleanup
        }
      }

      // Migrate at most 1 legacy local profile if not already migrated and no canonical cloud profile exists
      let alreadyDone = false;
      try {
        alreadyDone = localStorage.getItem(MIGRATED_FLAG_KEY) === 'true';
      } catch {
        alreadyDone = true;
      }

      if (!alreadyDone && !canonicalDoc && legacyDocs.length === 0) {
        const legacyLocal = readLegacyLocalRecords();
        if (legacyLocal.length > 0) {
          const first = legacyLocal[0];
          if (first.profilePhoto && first.profilePhoto.length >= 20) {
            await publishMyLinkedProfile(user, {
              name: first.name,
              date: first.date,
              time: first.time,
              city: first.city,
              latitude: first.latitude,
              longitude: first.longitude,
              gender: first.gender,
              maritalStatus: first.maritalStatus,
              profilePhoto: first.profilePhoto,
            });
            migrated = 1;
          }
        }
      }

      try {
        localStorage.setItem(MIGRATED_FLAG_KEY, 'true');
        localStorage.removeItem(LEGACY_LOCAL_STORAGE_KEY);
      } catch {
        // Ignore storage errors in restricted WebViews
      }

      return migrated;
    } finally {
      migrationInFlight = null;
    }
  })();

  return migrationInFlight;
}

function hydrateSeekerDoc(
  id: string,
  data: Record<string, any>
): SeekerConnectionRecord {
  const gender = VALID_GENDERS.includes(data.gender)
    ? (data.gender as UserNatalData['gender'])
    : 'Male';
  const maritalStatus = VALID_MARITAL.includes(data.maritalStatus)
    ? (data.maritalStatus as UserNatalData['maritalStatus'])
    : 'Single';

  const natal: UserNatalData = {
    name: clampString(typeof data.name === 'string' ? data.name : '', 80, 'Vedic Seeker'),
    date: normalizeDate(typeof data.date === 'string' ? data.date : ''),
    time: normalizeTime(typeof data.time === 'string' ? data.time : ''),
    city: clampString(typeof data.city === 'string' ? data.city : '', 120, 'Mumbai, India'),
    latitude: clampNumber(data.latitude, -89.9, 89.9, 18.97),
    longitude: clampNumber(data.longitude, -180, 180, 72.83),
    gender,
    maritalStatus,
    profilePhoto: typeof data.profilePhoto === 'string' ? data.profilePhoto : '',
  };

  const chart = calculateVedicPlanets(natal);
  const moonDeg = chart.planets.find((p) => p.id === 'moon')?.currentDegree ?? 65.5;
  const dashaStructure = generateVimshottariDasha(
    natal.date,
    natal.time,
    moonDeg,
    natal.name,
    natal.latitude,
    natal.longitude
  );

  const createdTs = data.createdAt instanceof Timestamp
    ? data.createdAt.toDate().toISOString()
    : new Date().toISOString();

  const verifiedIdType = VALID_ID_TYPES.includes(data.verifiedIdType)
    ? (data.verifiedIdType as IdDocumentType)
    : undefined;

  const lastSeenAtMs =
    data.lastSeenAt instanceof Timestamp ? data.lastSeenAt.toMillis() : undefined;

  return {
    id,
    ownerUid: String(data.ownerUid || id),
    name: natal.name,
    date: natal.date,
    time: natal.time,
    city: natal.city,
    latitude: natal.latitude,
    longitude: natal.longitude,
    gender: natal.gender || 'Male',
    maritalStatus: natal.maritalStatus || 'Single',
    profilePhoto: natal.profilePhoto,
    age: calculateAge(natal.date),
    createdAt: createdTs,
    planets: chart.planets,
    ascendantDegree: chart.ascendantDegree,
    dashaStructure,
    connected: false,
    isIdVerified: Boolean(data.isIdVerified),
    verifiedIdType,
    marriageLocked: Boolean(data.marriageLocked),
    marriageSealId: typeof data.marriageSealId === 'string' ? data.marriageSealId : '',
    marriedPartnerUid: typeof data.marriedPartnerUid === 'string' ? data.marriedPartnerUid : '',
    marriedPartnerName: typeof data.marriedPartnerName === 'string' ? data.marriedPartnerName : '',
    isOnline: Boolean(data.isOnline),
    lastSeenAtMs,
  };
}

export const ONLINE_PRESENCE_TTL_MS = 120_000;

export function isSeekerOnline(
  record: Pick<SeekerConnectionRecord, 'isOnline' | 'lastSeenAtMs'>,
  nowMs: number = Date.now()
): boolean {
  if (!record.isOnline || typeof record.lastSeenAtMs !== 'number') {
    return false;
  }
  return nowMs - record.lastSeenAtMs <= ONLINE_PRESENCE_TTL_MS;
}

export async function updateMySeekerPresence(uid: string, isOnline: boolean): Promise<void> {
  const safeUid = sanitizeDocId(uid);
  const path = `seekers/${safeUid}`;
  try {
    await updateDoc(doc(db, 'seekers', safeUid), {
      isOnline,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error: any) {
    if (error?.code === 'not-found') {
      return;
    }
    if (
      error?.code === 'permission-denied' ||
      (error instanceof Error && error.message.toLowerCase().includes('missing or insufficient permissions'))
    ) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  }
}

export function checkSwayamvarEligibility(
  myProfile: SeekerConnectionRecord | null,
  myIdentity: UserPrivateIdentityState | null
): { eligible: boolean; reason?: string } {
  if (!myProfile) {
    return {
      eligible: false,
      reason: 'Create your linked ROHINI profile first under "My Profile & ID".',
    };
  }
  const verified = Boolean(myIdentity?.idVerificationStatus === 'verified' && myProfile.isIdVerified);
  if (!verified) {
    return {
      eligible: false,
      reason: 'Swayamvar is strictly for National ID-verified seekers. Verify your ID under "My Profile & ID".',
    };
  }
  if (myProfile.marriageLocked || (myProfile.marriageSealId && myProfile.marriageSealId !== '')) {
    return {
      eligible: false,
      reason: 'Your profile already has an active or permanently locked Swayamvar marriage.',
    };
  }
  if (myProfile.maritalStatus === 'Married') {
    return {
      eligible: false,
      reason: 'Married profiles cannot host or join a Swayamvar event.',
    };
  }
  return { eligible: true };
}

/**
 * Real-time listener on shared public ROHINI profiles.
 * Deduplicates strictly to 1 profile per ownerUid (preferring canonical id === ownerUid).
 */
export function subscribeToSharedSeekers(
  onData: (records: SeekerConnectionRecord[]) => void,
  onError?: (err: unknown) => void,
  onRawDocs?: (rawRecords: SeekerConnectionRecord[]) => void
): () => void {
  const path = 'seekers';
  const q = query(
    collection(db, 'seekers'),
    where('visibility', '==', 'public'),
    limit(150)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const hydrated: { record: SeekerConnectionRecord; updatedMs: number }[] = [];
      for (const docSnap of snapshot.docs) {
        try {
          const data = docSnap.data();
          hydrated.push({
            record: hydrateSeekerDoc(docSnap.id, data),
            updatedMs:
              data.updatedAt instanceof Timestamp
                ? data.updatedAt.toMillis()
                : 0,
          });
        } catch (err) {
          console.error(`Skipped malformed seeker document ${docSnap.id}:`, err);
        }
      }

      hydrated.sort((a, b) => b.updatedMs - a.updatedMs);
      const allRecords = hydrated.map((entry) => entry.record);
      onRawDocs?.(allRecords);

      // Enforce 1 display profile per ownerUid (prefer canonical id === ownerUid)
      const byOwner = new Map<string, SeekerConnectionRecord>();
      for (const rec of allRecords) {
        const ownerKey = rec.ownerUid || rec.id;
        const existing = byOwner.get(ownerKey);
        if (!existing || (rec.id === ownerKey && existing.id !== ownerKey)) {
          byOwner.set(ownerKey, rec);
        }
      }

      onData(Array.from(byOwner.values()));
    },
    (error) => {
      if (onError) {
        onError(error);
      } else {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    }
  );
}

/**
 * Subscribes to both outgoing (fromUid == uid) and incoming (toOwnerUid == uid) connection edges.
 */
export function subscribeToMyConnectionEdges(
  uid: string,
  onData: (edges: ConnectionLinkEdge[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const safeUid = sanitizeDocId(uid);
  const path = 'connections';

  let outgoing: ConnectionLinkEdge[] = [];
  let incoming: ConnectionLinkEdge[] = [];

  const emitMerged = () => {
    const merged = new Map<string, ConnectionLinkEdge>();
    for (const edge of [...outgoing, ...incoming]) {
      merged.set(edge.id, edge);
    }
    onData(Array.from(merged.values()));
  };

  const mapSnapshot = (snapshot: any): ConnectionLinkEdge[] => {
    const list: ConnectionLinkEdge[] = [];
    for (const docSnap of snapshot.docs) {
      const d = docSnap.data();
      if (typeof d.fromUid !== 'string' || typeof d.toSeekerId !== 'string') continue;
      list.push({
        id: docSnap.id,
        fromUid: d.fromUid,
        fromSeekerId: typeof d.fromSeekerId === 'string' ? d.fromSeekerId : d.fromUid,
        toSeekerId: d.toSeekerId,
        toOwnerUid: typeof d.toOwnerUid === 'string' ? d.toOwnerUid : d.toSeekerId,
        status: d.status === 'connected' ? 'connected' : 'pending',
        createdAt: d.createdAt instanceof Timestamp ? d.createdAt.toDate().toISOString() : '',
        updatedAt: d.updatedAt instanceof Timestamp ? d.updatedAt.toDate().toISOString() : '',
      });
    }
    return list;
  };

  const unsubOut = onSnapshot(
    query(collection(db, 'connections'), where('fromUid', '==', safeUid), limit(200)),
    (snap) => {
      outgoing = mapSnapshot(snap);
      emitMerged();
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );

  const unsubIn = onSnapshot(
    query(collection(db, 'connections'), where('toOwnerUid', '==', safeUid), limit(200)),
    (snap) => {
      incoming = mapSnapshot(snap);
      emitMerged();
    },
    (error) => {
      if (onError) onError(error);
      else handleFirestoreError(error, OperationType.LIST, path);
    }
  );

  return () => {
    unsubOut();
    unsubIn();
  };
}
