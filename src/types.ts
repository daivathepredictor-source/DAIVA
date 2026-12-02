export interface Nakshatra {
  id: number; // 1 to 27
  name: string;
  ruler: string;
  deity: string;
  symbolName: string;
  symbolSvg: string; // Minimalist micro-symbol SVG path
  degreeStart: number; // e.g. 0
  degreeEnd: number; // e.g. 13.3333
  element: 'Fire' | 'Earth' | 'Air' | 'Water' | 'Ether';
  motto: string;
}

export interface Rashi {
  id: number; // 1 to 12
  name: string;
  sanskritName: string;
  symbol: string; // e.g. ♈
  symbolSvg: string; // Clean classic zodiac vector path
  ruler: string;
  element: 'Fire' | 'Earth' | 'Air' | 'Water';
  quality: 'Movable' | 'Fixed' | 'Dual';
  degreeStart: number; // e.g. 0
  degreeEnd: number; // e.g. 30
}

export interface Planet {
  id: 'sun' | 'moon' | 'mars' | 'mercury' | 'jupiter' | 'venus' | 'saturn' | 'rahu' | 'ketu';
  name: string;
  vedicName: string;
  symbol: string;
  color: string; // Hex color for sphere
  glowColor: string; // Box shadow / drop-shadow hex
  textureGradient: string; // CSS radial gradient for sphere texture
  currentDegree: number; // 0 to 360
  isRetrograde: boolean;
  speed: number; // degrees per day
  rulerOf: string;
  significance: string;
  element: string;
}

export interface TransitInfo {
  planet: Planet;
  rashi: Rashi;
  nakshatra: Nakshatra;
  degreeInSign: number; // 0 to 30
  pada: number; // 1 to 4
  house: number; // 1 to 12
  transitMeaning: string;
}

export interface UserNatalData {
  name: string;
  date: string;
  time: string;
  city: string;
  latitude: number;
  longitude: number;
  gender?: 'Male' | 'Female' | 'Other';
  maritalStatus?: 'Single' | 'Married' | 'Engaged' | 'Divorced' | 'Widowed';
  phone?: string;
  email?: string;
  profilePhoto?: string;
}

export type ViewTab = 'astrolabe' | 'rohini' | 'ephemeris' | 'kundali' | 'predictor';

export type PredictorOptionKey = 'avatar' | 'education' | 'jobs' | 'traits';

export interface PredictorAvatarSection {
  title: string;
  archetype: string;
  guardianPlanet: string;
  deity: string;
  motto: string;
  element: string;
  nakshatraName: string;
  nakshatraSymbolSvg: string;
  rashiName: string;
  rashiSymbol: string;
  auraPrimary: string;
  auraSecondary: string;
  narrative: string;
}

export interface PredictorEducationSection {
  primaryStreams: string[];
  learningStyle: string;
  peakFocusWindow: string;
  houseBasis: string;
}

export interface PredictorJobsSection {
  idealRoles: string[];
  workEnvironment: string;
  leadershipPath: string;
  houseBasis: string;
}

export interface PredictorTraitsSection {
  coreStrengths: string[];
  temperament: string;
  growthEdge: string;
  favorableDay: string;
  dominantElement: string;
  elementBalance: Record<'Fire' | 'Earth' | 'Air' | 'Water', number>;
}

export interface PredictorReport {
  subjectName: string;
  lagnaName: string;
  lagnaSanskrit: string;
  lagnaSymbol: string;
  moonNakshatra: string;
  moonPada: number;
  moonRashi: string;
  sunRashi: string;
  activeMahadasha: string;
  patrikaSerial: string;
  avatar: PredictorAvatarSection;
  education: PredictorEducationSection;
  jobs: PredictorJobsSection;
  traits: PredictorTraitsSection;
}

export type IdDocumentType =
  | 'National ID Card'
  | 'Passport'
  | 'Aadhaar Card'
  | 'Voter ID'
  | 'Driver License'
  | 'Government ID';

export interface ConnectionLinkEdge {
  id: string;
  fromUid: string;
  fromSeekerId: string;
  toSeekerId: string;
  toOwnerUid: string;
  status: 'pending' | 'connected';
  createdAt: string;
  updatedAt: string;
}

export interface SeekerConnectionRecord {
  id: string;
  name: string;
  date: string;
  time: string;
  city: string;
  latitude: number;
  longitude: number;
  gender: 'Male' | 'Female' | 'Other';
  maritalStatus: 'Single' | 'Married' | 'Engaged' | 'Divorced' | 'Widowed';
  phone?: string;
  email?: string;
  profilePhoto?: string;
  age: number;
  createdAt: string;
  planets: Planet[];
  ascendantDegree: number;
  dashaStructure?: any; // VimshottariDashaStructure
  connected?: boolean;
  connectionStatus?: 'none' | 'pending_sent' | 'pending_received' | 'connected';
  connectionEdgeId?: string;
  ownerUid?: string;
  isIdVerified?: boolean;
  verifiedIdType?: IdDocumentType;
  marriageLocked?: boolean;
  marriageSealId?: string;
  marriedPartnerUid?: string;
  marriedPartnerName?: string;
  isOnline?: boolean;
  lastSeenAtMs?: number;
}

export type SwayamvarStatus = 'active' | 'varmala_sent' | 'varmala_accepted' | 'ended';

export interface SwayamvarEvent {
  id: string;
  hostUid: string;
  hostSeekerId: string;
  hostName: string;
  hostCity: string;
  hostGender: 'Male' | 'Female' | 'Other';
  hostAge: number;
  hostPhoto?: string;
  title: string;
  description?: string;
  status: SwayamvarStatus;
  startsAtMs: number;
  expiresAtMs: number;
  varmalaTargetUid?: string;
  varmalaTargetName?: string;
  varmalaSentAtMs?: number;
  varmalaAcceptedAtMs?: number;
  visibility: 'public';
  createdAtMs: number;
}

export interface SwayamvarParticipant {
  uid: string;
  seekerId: string;
  swayamvarId: string;
  hostUid: string;
  name: string;
  city: string;
  gender: 'Male' | 'Female' | 'Other';
  age: number;
  maritalStatus: 'Single' | 'Married' | 'Engaged' | 'Divorced' | 'Widowed';
  profilePhoto?: string;
  compatibilityScore: number;
  status: 'pending' | 'approved' | 'declined';
  createdAtMs: number;
}

export interface SwayamvarMessage {
  id: string;
  swayamvarId: string;
  hostUid: string;
  senderUid: string;
  senderName: string;
  senderPhoto?: string;
  senderRole: 'host' | 'participant';
  text: string;
  createdAtMs: number;
}

export interface SwayamvarMarriageSeal {
  id: string;
  swayamvarId: string;
  hostUid: string;
  hostName: string;
  partnerUid: string;
  partnerName: string;
  status: 'cooling_off' | 'cancelled' | 'locked';
  sealedAtMs: number;
  cancellableUntilMs: number;
  hostKeepConfirmed: boolean;
  partnerKeepConfirmed: boolean;
  cancelledByUid?: string;
  cancelledAtMs?: number;
  lockedAtMs?: number;
}
