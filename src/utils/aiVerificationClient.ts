import { User } from 'firebase/auth';
import { IdDocumentType, SeekerConnectionRecord } from '../types';

export interface FaceDetectionResult {
  hasFace: boolean;
  faceCount: number;
  qualityOk: boolean;
  accepted: boolean;
  reason: string;
}

export interface AadhaarAiVerificationResult {
  verified: boolean;
  isIdCard: boolean;
  photoSectionDetected: boolean;
  faceMatchesAvatar: boolean;
  faceMatchConfidence: number;
  extractedName: string;
  nameMatches: boolean;
  extractedDob: string;
  dobMatches: boolean;
  reason: string;
}

export interface MemberPhotoMatchResult {
  queryHasFace: boolean;
  matchedMemberId: string | null;
  confidence: number;
  reason: string;
}

async function loadImageElement(source: File | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let objectUrl: string | null = null;

    img.onload = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file.'));
    };

    if (typeof source === 'string') {
      img.src = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      img.src = objectUrl;
    }
  });
}

export async function prepareJpegForAi(
  source: File | string,
  maxDim = 1000,
  quality = 0.86
): Promise<{ base64: string; mimeType: 'image/jpeg'; dataUrl: string }> {
  const img = await loadImageElement(source);
  const w = img.naturalWidth || img.width || 1;
  const h = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Image processing canvas is unavailable.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, 0, 0, outW, outH);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1] || '';
  return { base64, mimeType: 'image/jpeg', dataUrl };
}

async function postAuthenticatedAi<T>(user: User, path: string, body: Record<string, unknown>): Promise<T> {
  const token = await user.getIdToken();
  const res = await fetch(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload?.success === false) {
    throw new Error(payload?.error || `AI request failed (${res.status}).`);
  }
  return payload as T;
}

export async function detectProfileFace(
  user: User,
  imageSource: File | string
): Promise<FaceDetectionResult> {
  const prepared = await prepareJpegForAi(imageSource, 820, 0.85);
  return postAuthenticatedAi<FaceDetectionResult>(user, '/api/ai/detect-face', {
    imageBase64: prepared.base64,
    mimeType: prepared.mimeType,
  });
}

export async function verifyAadhaarIdWithAi(params: {
  user: User;
  idImageSource: File | string;
  avatarImageSource: string;
  expectedName: string;
  expectedDob: string;
  docType: IdDocumentType;
}): Promise<AadhaarAiVerificationResult> {
  const [idPrepared, avatarPrepared] = await Promise.all([
    prepareJpegForAi(params.idImageSource, 1360, 0.9),
    prepareJpegForAi(params.avatarImageSource, 640, 0.88),
  ]);

  return postAuthenticatedAi<AadhaarAiVerificationResult>(params.user, '/api/ai/verify-aadhaar-id', {
    idImageBase64: idPrepared.base64,
    idMimeType: idPrepared.mimeType,
    avatarImageBase64: avatarPrepared.base64,
    avatarMimeType: avatarPrepared.mimeType,
    expectedName: params.expectedName.trim(),
    expectedDob: params.expectedDob.trim(),
    docType: params.docType,
  });
}

export async function matchRohiniMemberByPhoto(params: {
  user: User;
  capturedSource: File | string;
  candidates: SeekerConnectionRecord[];
}): Promise<MemberPhotoMatchResult> {
  const capturedPrepared = await prepareJpegForAi(params.capturedSource, 820, 0.86);

  const candidatesWithPhotos = params.candidates.filter(
    (c) => typeof c.profilePhoto === 'string' && c.profilePhoto.trim().length >= 20
  );

  if (candidatesWithPhotos.length === 0) {
    throw new Error('No Rohini members with profile pictures are available to match yet.');
  }

  const encodedCandidates: { id: string; name: string; photoBase64: string; mimeType: string }[] = [];
  for (const member of candidatesWithPhotos.slice(0, 40)) {
    const raw = member.profilePhoto!.trim();
    if (raw.startsWith('data:image/')) {
      const m = raw.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/s);
      if (m) {
        encodedCandidates.push({
          id: member.id,
          name: member.name,
          mimeType: m[1],
          photoBase64: m[2],
        });
        continue;
      }
    }
    try {
      const prepared = await prepareJpegForAi(raw, 220, 0.78);
      encodedCandidates.push({
        id: member.id,
        name: member.name,
        mimeType: prepared.mimeType,
        photoBase64: prepared.base64,
      });
    } catch {
      // Skip unreadable candidate URL
    }
  }

  if (encodedCandidates.length === 0) {
    throw new Error('Could not prepare any Rohini member photos for matching.');
  }

  return postAuthenticatedAi<MemberPhotoMatchResult>(params.user, '/api/ai/match-member-photo', {
    capturedImageBase64: capturedPrepared.base64,
    capturedMimeType: capturedPrepared.mimeType,
    candidates: encodedCandidates,
  });
}
