import express from "express";
import http from "http";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import dotenv from "dotenv";
import nodemailer from "nodemailer";
import { GoogleGenAI, Type } from "@google/genai";
import { computeBhagyarekhaTrajectory } from "./src/utils/bhagyarekhaEngine";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "15mb" }));

// --- Firebase ID Token Verifier (Zero Admin SDK / IAM required) ---
const FIREBASE_PROJECT_ID = (() => {
  try {
    const cfgPath = path.join(process.cwd(), "firebase-applet-config.json");
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      if (typeof parsed.projectId === "string" && parsed.projectId) {
        return parsed.projectId;
      }
    }
  } catch {
    // Fallback below
  }
  return "gen-lang-client-0184780253";
})();

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } = {
  certs: {},
  expiresAt: 0,
};

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < cachedGoogleCerts.expiresAt && Object.keys(cachedGoogleCerts.certs).length > 0) {
    return cachedGoogleCerts.certs;
  }

  const response = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com"
  );
  if (!response.ok) {
    throw new Error("Unable to fetch Firebase token verification certificates.");
  }
  const certs = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedGoogleCerts = {
    certs,
    expiresAt: now + Math.max(300, maxAgeSec) * 1000,
  };
  return certs;
}

function decodeBase64Url(str: string): Buffer {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  return Buffer.from(padded, "base64");
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

async function verifyFirebaseBearerToken(authHeader?: string): Promise<VerifiedFirebaseUser> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Error("Missing authentication bearer token.");
  }
  const token = authHeader.slice("Bearer ".length).trim();
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed Firebase ID token.");
  }

  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(decodeBase64Url(headerB64).toString("utf8"));
  const payload = JSON.parse(decodeBase64Url(payloadB64).toString("utf8"));

  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new Error("Unsupported token signing algorithm.");
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error("Token signing key is not recognized.");
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = decodeBase64Url(sigB64);
  if (!verifier.verify(certPem, sigBuf)) {
    throw new Error("Invalid Firebase ID token signature.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
  if (payload.aud !== FIREBASE_PROJECT_ID || payload.iss !== expectedIssuer) {
    throw new Error("Token audience or issuer mismatch.");
  }
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128) {
    throw new Error("Token subject missing.");
  }
  if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
    throw new Error("Firebase session expired. Please sign in again.");
  }
  if (typeof payload.email !== "string" || !payload.email || payload.email_verified !== true) {
    throw new Error("A verified Google email is required.");
  }

  return {
    uid: payload.sub,
    email: payload.email,
    emailVerified: Boolean(payload.email_verified),
    name: typeof payload.name === "string" ? payload.name : undefined,
  };
}

// --- Server-side Verified Contact Store (never exposed in public Firestore collections) ---
interface StoredSwayamvarContact {
  swayamvarId: string;
  uid: string;
  email: string;
  phone: string;
  displayName: string;
  city: string;
  updatedAt: string;
}

const CONTACT_STORE_PATH = "/tmp/daiva_swayamvar_contacts.json";

interface PersistedContactState {
  contacts: Record<string, StoredSwayamvarContact>;
  dispatchedSeals: Record<string, { sentAt: string }>;
}

function loadContactState(): PersistedContactState {
  try {
    if (fs.existsSync(CONTACT_STORE_PATH)) {
      const raw = fs.readFileSync(CONTACT_STORE_PATH, "utf8");
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return {
          contacts: parsed.contacts && typeof parsed.contacts === "object" ? parsed.contacts : {},
          dispatchedSeals:
            parsed.dispatchedSeals && typeof parsed.dispatchedSeals === "object"
              ? parsed.dispatchedSeals
              : {},
        };
      }
    }
  } catch {
    // Ignore corrupt cache
  }
  return { contacts: {}, dispatchedSeals: {} };
}

function saveContactState(state: PersistedContactState): void {
  try {
    fs.writeFileSync(CONTACT_STORE_PATH, JSON.stringify(state), { mode: 0o600 });
  } catch (err) {
    console.warn("Unable to persist Swayamvar contact store:", err);
  }
}

const contactState = loadContactState();
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildSmtpTransport() {
  const emailUser = process.env.EMAIL_USER?.trim();
  const emailPass = process.env.EMAIL_PASS?.trim();
  if (!emailUser || !emailPass) {
    return null;
  }

  const smtpHost = process.env.SMTP_HOST?.trim();
  const smtpPort = Number(process.env.SMTP_PORT || 587);
  if (smtpHost) {
    return {
      fromEmail: emailUser,
      transporter: nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: { user: emailUser, pass: emailPass },
      }),
    };
  }

  return {
    fromEmail: emailUser,
    transporter: nodemailer.createTransport({
      service: "gmail",
      auth: { user: emailUser, pass: emailPass },
    }),
  };
}

async function tryDispatchMarriageEmails(
  swayamvarId: string,
  hostUid: string,
  partnerUid: string,
  fallbackHostName: string,
  fallbackHostCity: string,
  fallbackPartnerName: string,
  fallbackPartnerCity: string
): Promise<{ emailed: boolean; alreadySent?: boolean; reason?: string }> {
  if (contactState.dispatchedSeals[swayamvarId]) {
    return { emailed: true, alreadySent: true };
  }

  const hostContact = contactState.contacts[`${swayamvarId}__${hostUid}`];
  const partnerContact = contactState.contacts[`${swayamvarId}__${partnerUid}`];
  if (!hostContact || !partnerContact) {
    return {
      emailed: false,
      reason: "Awaiting both partners' verified email sessions to finalize dispatch.",
    };
  }

  const smtp = buildSmtpTransport();
  if (!smtp) {
    return {
      emailed: false,
      reason:
        "Email service credentials (EMAIL_USER / EMAIL_PASS) are not configured on the server.",
    };
  }

  const hostName = hostContact.displayName || fallbackHostName || "Swayamvar Host";
  const hostCity = hostContact.city || fallbackHostCity || "India";
  const partnerName = partnerContact.displayName || fallbackPartnerName || "Selected Partner";
  const partnerCity = partnerContact.city || fallbackPartnerCity || "India";

  const makeHtml = (
    recipientName: string,
    spouseName: string,
    spouseEmail: string,
    spousePhone: string,
    spouseCity: string
  ) => `
    <div style="font-family: 'Segoe UI', Arial, sans-serif; background:#090d1a; color:#e2e8f0; padding:24px; border-radius:16px; max-width:560px; margin:0 auto;">
      <h2 style="color:#fbbf24; margin:0 0 8px;">DAIVA ROHINI · Swayamvar Union Sealed</h2>
      <p style="font-size:14px; color:#cbd5e1; line-height:1.6;">
        Namaste <strong>${escapeHtml(recipientName)}</strong>,<br/>
        The sacred Varmala in your Swayamvar has been accepted! As per ROHINI Swayamvar protocol, verified contact details for your spouse are shared below:
      </p>
      <div style="background:#111827; border:1px solid #334155; border-radius:12px; padding:16px; margin:16px 0;">
        <p style="margin:6px 0;"><strong>Partner Name:</strong> ${escapeHtml(spouseName)}</p>
        <p style="margin:6px 0;"><strong>Location:</strong> ${escapeHtml(spouseCity)}</p>
        <p style="margin:6px 0;"><strong>Verified Email:</strong> ${escapeHtml(spouseEmail)}</p>
        <p style="margin:6px 0;"><strong>Phone Number:</strong> ${escapeHtml(spousePhone || "Not provided by user")}</p>
      </div>
      <p style="font-size:12px; color:#94a3b8; line-height:1.5;">
        <strong>48-Hour Review Period:</strong> Either partner may cancel this Swayamvar union inside ROHINI within 48 hours of sealing. Once both partners choose to keep the marriage (or after 48 hours pass), both profiles permanently lock as Married.
      </p>
    </div>
  `;

  await Promise.all([
    smtp.transporter.sendMail({
      from: `"DAIVA ROHINI Swayamvar" <${smtp.fromEmail}>`,
      to: hostContact.email,
      subject: `DAIVA Swayamvar Sealed: Contact Details for ${partnerName}`,
      html: makeHtml(
        hostName,
        partnerName,
        partnerContact.email,
        partnerContact.phone,
        partnerCity
      ),
    }),
    smtp.transporter.sendMail({
      from: `"DAIVA ROHINI Swayamvar" <${smtp.fromEmail}>`,
      to: partnerContact.email,
      subject: `DAIVA Swayamvar Sealed: Contact Details for ${hostName}`,
      html: makeHtml(hostName ? partnerName : "Partner", hostName, hostContact.email, hostContact.phone, hostCity),
    }),
  ]);

  contactState.dispatchedSeals[swayamvarId] = { sentAt: new Date().toISOString() };
  saveContactState(contactState);
  return { emailed: true };
}

// API Health route
app.get("/api/health", (_req, res) => {
  res.json({ status: "online", app: "DAIVA", time: new Date().toISOString() });
});

// Register authenticated user's verified contact info for a specific Swayamvar (email sourced strictly from verified token)
app.post("/api/swayamvar/register-contact", async (req, res) => {
  try {
    const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
    const body = req.body || {};
    const swayamvarId = String(body.swayamvarId || "").trim();
    if (!SAFE_ID_REGEX.test(swayamvarId)) {
      res.status(400).json({ success: false, error: "Invalid Swayamvar identifier." });
      return;
    }

    const phone = String(body.phone || "").trim().slice(0, 30);
    const displayName = String(body.displayName || authUser.name || "Vedic Seeker")
      .trim()
      .slice(0, 80);
    const city = String(body.city || "India").trim().slice(0, 120);

    contactState.contacts[`${swayamvarId}__${authUser.uid}`] = {
      swayamvarId,
      uid: authUser.uid,
      email: authUser.email,
      phone,
      displayName,
      city,
      updatedAt: new Date().toISOString(),
    };
    saveContactState(contactState);

    res.json({ success: true });
  } catch (err: any) {
    res.status(401).json({
      success: false,
      error: err?.message || "Unauthorized Swayamvar contact registration.",
    });
  }
});

// Dispatch mutual contact-sharing emails when Varmala is accepted and marriage is sealed
app.post("/api/swayamvar/seal-marriage", async (req, res) => {
  try {
    const authUser = await verifyFirebaseBearerToken(req.headers.authorization);
    const body = req.body || {};
    const swayamvarId = String(body.swayamvarId || "").trim();
    const hostUid = String(body.hostUid || "").trim();
    const partnerUid = String(body.partnerUid || "").trim();

    if (!SAFE_ID_REGEX.test(swayamvarId) || !SAFE_ID_REGEX.test(hostUid) || !SAFE_ID_REGEX.test(partnerUid)) {
      res.status(400).json({ success: false, error: "Invalid marriage seal parameters." });
      return;
    }
    if (authUser.uid !== hostUid && authUser.uid !== partnerUid) {
      res.status(403).json({ success: false, error: "Only marriage partners can trigger seal notification." });
      return;
    }

    // Ensure caller's verified email is recorded
    const callerKey = `${swayamvarId}__${authUser.uid}`;
    const existingCaller = contactState.contacts[callerKey];
    contactState.contacts[callerKey] = {
      swayamvarId,
      uid: authUser.uid,
      email: authUser.email,
      phone: String(body.callerPhone || existingCaller?.phone || "").trim().slice(0, 30),
      displayName: String(body.callerName || existingCaller?.displayName || authUser.name || "Vedic Seeker")
        .trim()
        .slice(0, 80),
      city: String(body.callerCity || existingCaller?.city || "India").trim().slice(0, 120),
      updatedAt: new Date().toISOString(),
    };
    saveContactState(contactState);

    const dispatch = await tryDispatchMarriageEmails(
      swayamvarId,
      hostUid,
      partnerUid,
      String(body.hostName || "Host"),
      String(body.hostCity || "India"),
      String(body.partnerName || "Partner"),
      String(body.partnerCity || "India")
    );

    res.json({
      success: true,
      emailed: dispatch.emailed,
      alreadySent: Boolean(dispatch.alreadySent),
      message: dispatch.emailed
        ? "Verified contact details have been emailed to both partners."
        : dispatch.reason || "Marriage sealed; email notification pending server SMTP setup.",
    });
  } catch (err: any) {
    console.error("Marriage email dispatch error:", err);
    res.status(500).json({
      success: false,
      emailed: false,
      error: err?.message || "Failed to dispatch marriage seal contact emails.",
    });
  }
});

// Bhagyarekha 120-Year Vedic Life Trajectory API
app.post("/api/bhagyarekha/trajectory", (req, res) => {
  try {
    const body = req.body || {};
    if (!body.birthDate || !Array.isArray(body.planets) || typeof body.ascendantDegree !== "number") {
      res.status(400).json({
        success: false,
        error: "Missing required natal fields: birthDate, ascendantDegree, and planets array.",
      });
      return;
    }

    const payload = computeBhagyarekhaTrajectory({
      seekerName: body.seekerName || "Vedic Seeker",
      birthDate: body.birthDate,
      birthTime: body.birthTime || "08:30",
      latitude: typeof body.latitude === "number" ? body.latitude : 18.97,
      longitude: typeof body.longitude === "number" ? body.longitude : 72.83,
      ascendantDegree: body.ascendantDegree,
      planets: body.planets,
      windowStartYear: body.windowStartYear,
      windowEndYear: body.windowEndYear,
      sampleCount: body.sampleCount,
    });

    res.json(payload);
  } catch (error: any) {
    console.error("Bhagyarekha computation error:", error);
    res.status(500).json({
      success: false,
      error: error?.message || "Failed to compute Bhagyarekha trajectory",
    });
  }
});

// --- Server-Side Gemini Vision Identity & Face Matching API ---
const GEMINI_VISION_MODEL = "gemini-4-hydrogen";
const ALLOWED_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Gemini API key (GEMINI_API_KEY) is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function parseBase64ImageInput(
  rawInput: unknown,
  fallbackMime = "image/jpeg"
): { data: string; mimeType: string } {
  if (typeof rawInput !== "string" || !rawInput.trim()) {
    throw new Error("Image payload is missing.");
  }
  const trimmed = rawInput.trim();
  let mimeType = fallbackMime.toLowerCase();
  let base64Data = trimmed;

  const dataUrlMatch = trimmed.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/s);
  if (dataUrlMatch) {
    mimeType = dataUrlMatch[1].toLowerCase();
    base64Data = dataUrlMatch[2];
  }

  if (mimeType === "image/jpg") {
    mimeType = "image/jpeg";
  }
  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    throw new Error("Unsupported image format. Please use JPEG, PNG, or WebP.");
  }

  const cleaned = base64Data.replace(/\s+/g, "");
  if (cleaned.length < 64 || cleaned.length > 8_500_000) {
    throw new Error("Image payload size is invalid or exceeds the 6 MB encoded limit.");
  }

  return { data: cleaned, mimeType };
}

function mapGeminiError(err: any, fallbackMessage: string): { status: number; message: string } {
  const raw = String(err?.message || "");
  if (raw.includes("GEMINI_API_KEY")) {
    return { status: 500, message: raw };
  }
  if (raw.includes("Missing authentication") || raw.includes("Malformed Firebase") || raw.includes("Invalid Firebase") || raw.includes("expired") || raw.includes("verified Google email")) {
    return { status: 401, message: raw };
  }
  if (raw.includes("API_KEY_INVALID") || raw.includes("PERMISSION_DENIED") || err?.status === 403) {
    return { status: 502, message: "Gemini API key was rejected. Please verify your API key in Settings > Secrets." };
  }
  if (raw.includes("RESOURCE_EXHAUSTED") || err?.status === 429) {
    return { status: 429, message: "AI verification quota reached. Please retry in a moment." };
  }
  if (raw.includes("Image payload") || raw.includes("Unsupported image format")) {
    return { status: 400, message: raw };
  }
  return { status: 500, message: raw || fallbackMessage };
}

// 1. Mandatory Profile Picture Face Detection
app.post("/api/ai/detect-face", async (req, res) => {
  try {
    await verifyFirebaseBearerToken(req.headers.authorization);
    const body = req.body || {};
    const image = parseBase64ImageInput(body.imageBase64, typeof body.mimeType === "string" ? body.mimeType : "image/jpeg");

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_VISION_MODEL,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: image.mimeType,
              data: image.data,
            },
          },
          {
            text: [
              "Inspect this profile photo candidate for a matchmaking & identity directory.",
              "Determine whether there is ONE clear, unobstructed, real human face visible (suitable for facial verification against a government ID later).",
              "Reject photos with NO human face, landscapes/objects/animals, blank images, unreadable darkness/blur, cartoons/illustrations, or multiple prominent people.",
              "Return JSON strictly matching the schema.",
            ].join(" "),
          },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            hasFace: { type: Type.BOOLEAN, description: "True if at least one real human face is clearly visible." },
            faceCount: { type: Type.INTEGER, description: "Count of distinct human faces detected." },
            qualityOk: { type: Type.BOOLEAN, description: "True if lighting, focus, and framing show the face clearly enough for identity comparison." },
            accepted: { type: Type.BOOLEAN, description: "True ONLY when hasFace is true, faceCount == 1, and qualityOk is true." },
            reason: { type: Type.STRING, description: "Short plain-language explanation of the detection result." },
          },
          required: ["hasFace", "faceCount", "qualityOk", "accepted", "reason"],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    const hasFace = Boolean(parsed.hasFace);
    const faceCount = Number.isFinite(Number(parsed.faceCount)) ? Number(parsed.faceCount) : hasFace ? 1 : 0;
    const qualityOk = Boolean(parsed.qualityOk);
    const accepted = Boolean(hasFace && faceCount === 1 && qualityOk && parsed.accepted !== false);

    res.json({
      success: true,
      hasFace,
      faceCount,
      qualityOk,
      accepted,
      reason:
        typeof parsed.reason === "string" && parsed.reason.trim()
          ? parsed.reason.trim()
          : accepted
          ? "Clear human face detected."
          : "No clear single human face detected. Please upload a clear front-facing portrait photo.",
    });
  } catch (err: any) {
    console.error("AI detect-face error:", err);
    const mapped = mapGeminiError(err, "Unable to run AI face detection on this image.");
    res.status(mapped.status).json({ success: false, accepted: false, error: mapped.message });
  }
});

// 2. Aadhaar / National ID Card Verification (Photo section face + Name + DOB vs stored avatar/name/DOB)
app.post("/api/ai/verify-aadhaar-id", async (req, res) => {
  try {
    await verifyFirebaseBearerToken(req.headers.authorization);
    const body = req.body || {};

    const idImage = parseBase64ImageInput(body.idImageBase64, typeof body.idMimeType === "string" ? body.idMimeType : "image/jpeg");
    const avatarImage = parseBase64ImageInput(body.avatarImageBase64, typeof body.avatarMimeType === "string" ? body.avatarMimeType : "image/jpeg");
    const expectedName = String(body.expectedName || "").trim().slice(0, 80);
    const expectedDob = String(body.expectedDob || "").trim().slice(0, 20);
    const docType = String(body.docType || "Aadhaar Card").trim().slice(0, 40);

    if (!expectedName || !/^\d{4}-\d{2}-\d{2}$/.test(expectedDob)) {
      res.status(400).json({
        success: false,
        verified: false,
        error: "Profile Name and valid Date of Birth (YYYY-MM-DD) are required before ID verification.",
      });
      return;
    }

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: GEMINI_VISION_MODEL,
      contents: {
        parts: [
          {
            text: [
              `You are an identity verification inspector checking a ${docType} (such as an Indian Aadhaar card or government ID) against a user's registered ROHINI profile.`,
              "IMAGE 1 is the scanned/photographed ID Card.",
              "IMAGE 2 is the user's registered ROHINI profile avatar photo.",
              `Expected Profile Name: "${expectedName}"`,
              `Expected Date of Birth (YYYY-MM-DD): "${expectedDob}"`,
              "Perform all 4 checks carefully:",
              "1) ID & Photo Section Detection: Verify IMAGE 1 is a readable government ID / Aadhaar card and locate the printed portrait photo section on the card (photoSectionDetected).",
              "2) Facial Biometric Comparison: Compare the face inside IMAGE 1's photo section with the person in IMAGE 2. Account for print texture/aging/lighting differences on ID cards, but set faceMatchesAvatar=false if they appear to be different individuals or if the photo section face is illegible.",
              "3) Name Match: Extract the full name printed on IMAGE 1 (extractedName). Set nameMatches=true only if it clearly matches the Expected Profile Name (allow case, spacing, or minor middle-initial formatting differences; reject clearly different names).",
              "4) DOB Match: Extract the Date of Birth (or Year of Birth if legacy Aadhaar) printed on IMAGE 1 (extractedDob, normalized as YYYY-MM-DD when full date is visible, or YYYY if only year is visible). Set dobMatches=true ONLY if the full DD/MM/YYYY matches Expected Date of Birth (or if ONLY year is printed on the card, the 4-digit year matches).",
              "Return strict JSON matching the schema.",
            ].join("\n"),
          },
          { text: "IMAGE 1 (Scanned ID Card):" },
          { inlineData: { mimeType: idImage.mimeType, data: idImage.data } },
          { text: "IMAGE 2 (Registered Profile Avatar):" },
          { inlineData: { mimeType: avatarImage.mimeType, data: avatarImage.data } },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            isIdCard: { type: Type.BOOLEAN },
            photoSectionDetected: { type: Type.BOOLEAN },
            faceMatchesAvatar: { type: Type.BOOLEAN },
            faceMatchConfidence: { type: Type.INTEGER, description: "0 to 100 facial similarity confidence." },
            extractedName: { type: Type.STRING },
            nameMatches: { type: Type.BOOLEAN },
            extractedDob: { type: Type.STRING },
            dobMatches: { type: Type.BOOLEAN },
            reason: { type: Type.STRING, description: "Clear summary explaining pass or any mismatch." },
          },
          required: [
            "isIdCard",
            "photoSectionDetected",
            "faceMatchesAvatar",
            "faceMatchConfidence",
            "extractedName",
            "nameMatches",
            "extractedDob",
            "dobMatches",
            "reason",
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? "{}").trim());
    const isIdCard = Boolean(parsed.isIdCard);
    const photoSectionDetected = Boolean(parsed.photoSectionDetected);
    const faceMatchConfidence = Math.max(0, Math.min(100, Math.round(Number(parsed.faceMatchConfidence) || 0)));
    const faceMatchesAvatar = Boolean(parsed.faceMatchesAvatar) && faceMatchConfidence >= 55;
    const nameMatches = Boolean(parsed.nameMatches);
    const dobMatches = Boolean(parsed.dobMatches);
    const verified = isIdCard && photoSectionDetected && faceMatchesAvatar && nameMatches && dobMatches;

    res.json({
      success: true,
      verified,
      isIdCard,
      photoSectionDetected,
      faceMatchesAvatar,
      faceMatchConfidence,
      extractedName: typeof parsed.extractedName === "string" ? parsed.extractedName.trim().slice(0, 100) : "",
      nameMatches,
      extractedDob: typeof parsed.extractedDob === "string" ? parsed.extractedDob.trim().slice(0, 32) : "",
      dobMatches,
      reason:
        typeof parsed.reason === "string" && parsed.reason.trim()
          ? parsed.reason.trim()
          : verified
          ? "ID card photo section, Name, and DOB verified against your profile."
          : "ID verification failed because one or more checks did not match your profile.",
    });
  } catch (err: any) {
    console.error("AI verify-aadhaar-id error:", err);
    const mapped = mapGeminiError(err, "Unable to verify the ID card image.");
    res.status(mapped.status).json({ success: false, verified: false, error: mapped.message });
  }
});

// 3. Snap-to-Find Rohini Member by Captured Photo
app.post("/api/ai/match-member-photo", async (req, res) => {
  try {
    await verifyFirebaseBearerToken(req.headers.authorization);
    const body = req.body || {};
    const captured = parseBase64ImageInput(
      body.capturedImageBase64,
      typeof body.capturedMimeType === "string" ? body.capturedMimeType : "image/jpeg"
    );

    const rawCandidates = Array.isArray(body.candidates) ? body.candidates : [];
    const candidates: { id: string; name: string; image: { data: string; mimeType: string } }[] = [];

    for (const item of rawCandidates.slice(0, 48)) {
      if (!item || typeof item.id !== "string" || typeof item.photoBase64 !== "string") continue;
      if (!SAFE_ID_REGEX.test(item.id)) continue;
      try {
        const img = parseBase64ImageInput(item.photoBase64, typeof item.mimeType === "string" ? item.mimeType : "image/jpeg");
        candidates.push({
          id: item.id,
          name: String(item.name || "Member").slice(0, 80),
          image: img,
        });
      } catch {
        // Skip invalid candidate photo
      }
    }

    if (candidates.length === 0) {
      res.status(400).json({
        success: false,
        error: "No Rohini members with profile pictures are available to match.",
      });
      return;
    }

    const ai = getGeminiClient();
    const BATCH_SIZE = 10;
    let bestMatch: { id: string; confidence: number; reason: string } | null = null;
    let queryHasFace = true;

    for (let offset = 0; offset < candidates.length; offset += BATCH_SIZE) {
      const batch = candidates.slice(offset, offset + BATCH_SIZE);
      const parts: any[] = [
        {
          text: [
            "You are matching a captured query person photo against a batch of registered ROHINI member profile pictures.",
            "First verify whether QUERY PHOTO contains a recognizable human face (queryHasFace).",
            "Then compare the person in QUERY PHOTO against each candidate photo below. Look strictly at facial identity (bone structure, eyes, nose, jawline, hairline) ignoring background/clothing/lighting changes.",
            "If ONE candidate clearly depicts the same person as QUERY PHOTO, return their exact candidateId and confidence (0-100). If nobody in this batch matches, return matchedCandidateId=\"\" and confidence=0.",
          ].join(" "),
        },
        { text: "QUERY PHOTO:" },
        { inlineData: { mimeType: captured.mimeType, data: captured.data } },
      ];

      batch.forEach((cand, idx) => {
        parts.push({ text: `CANDIDATE ${idx + 1}: candidateId="${cand.id}", name="${cand.name}"` });
        parts.push({ inlineData: { mimeType: cand.image.mimeType, data: cand.image.data } });
      });

      const response = await ai.models.generateContent({
        model: GEMINI_VISION_MODEL,
        contents: { parts },
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              queryHasFace: { type: Type.BOOLEAN },
              matchedCandidateId: { type: Type.STRING, description: "Exact candidateId of the best match, or empty string if no match." },
              confidence: { type: Type.INTEGER, description: "0 to 100 confidence that matchedCandidateId is the same person." },
              reason: { type: Type.STRING },
            },
            required: ["queryHasFace", "matchedCandidateId", "confidence", "reason"],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? "{}").trim());
      if (parsed.queryHasFace === false) {
        queryHasFace = false;
        break;
      }

      const matchedId = typeof parsed.matchedCandidateId === "string" ? parsed.matchedCandidateId.trim() : "";
      const confidence = Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || 0)));
      const validCand = batch.find((c) => c.id === matchedId);

      if (validCand && confidence >= 65) {
        if (!bestMatch || confidence > bestMatch.confidence) {
          bestMatch = {
            id: validCand.id,
            confidence,
            reason:
              typeof parsed.reason === "string" && parsed.reason.trim()
                ? parsed.reason.trim()
                : `Matched with ${validCand.name}.`,
          };
        }
      }
    }

    if (!queryHasFace) {
      res.json({
        success: true,
        queryHasFace: false,
        matchedMemberId: null,
        confidence: 0,
        reason: "No clear human face was detected in the captured photo. Please try again facing the camera.",
      });
      return;
    }

    res.json({
      success: true,
      queryHasFace: true,
      matchedMemberId: bestMatch ? bestMatch.id : null,
      confidence: bestMatch ? bestMatch.confidence : 0,
      reason: bestMatch
        ? bestMatch.reason
        : "No matching Rohini member was found for that photo.",
    });
  } catch (err: any) {
    console.error("AI match-member-photo error:", err);
    const mapped = mapGeminiError(err, "Unable to search members by photo.");
    res.status(mapped.status).json({ success: false, error: mapped.message });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  // Vite middleware for development vs static production serving
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const isHmrDisabled = process.env.DISABLE_HMR === "true";

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: isHmrDisabled ? false : { server: httpServer },
      },
      appType: "spa",
    });

    // When HMR is disabled in preview environments, prevent @vite/client from opening a failing WebSocket
    if (isHmrDisabled) {
      app.get("/@vite/client", async (_req, res, next) => {
        try {
          const transformed = await vite.transformRequest("/@vite/client");
          if (transformed?.code) {
            const cleanedCode = transformed.code.replace(
              "transport.connect(createHMRHandler(handleMessage));",
              "/* HMR disabled: WebSocket connection skipped */"
            );
            res.setHeader("Content-Type", "application/javascript");
            res.send(cleanedCode);
            return;
          }
        } catch {
          // Fall back to default vite middleware on unexpected error
        }
        next();
      });
    }

    app.use(vite.middlewares);
  } else {
    // Robust search for production dist folder across container working directories
    const possiblePaths = [
      path.join(process.cwd(), "dist"),
      path.resolve(__dirname),
      path.resolve(__dirname, "dist"),
      path.resolve(__dirname, "..", "dist"),
      "/app/applet/dist",
    ];
    let distPath = possiblePaths[0];
    for (const p of possiblePaths) {
      if (fs.existsSync(path.join(p, "index.html"))) {
        distPath = p;
        break;
      }
    }
    console.log(`Serving static production assets from: ${distPath}`);
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      const indexPath = path.join(distPath, "index.html");
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send("Application assets not found. Build may be in progress.");
      }
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`DAIVA Server running on http://0.0.0.0:${PORT}`);
  });

  process.on("SIGTERM", () => {
    console.log("SIGTERM received, closing HTTP server gracefully...");
    httpServer.close(() => {
      console.log("HTTP server closed.");
      process.exit(0);
    });
  });

  return httpServer;
}

startServer().catch((err) => {
  console.error("Fatal error starting DAIVA server:", err);
  process.exit(1);
});
