import { Planet } from '../types';
import { NAKSHATRAS, RASHIS } from '../data/vedicData';
import {
  CONJUNCTION_TRAITS_SILO,
  GreenTier,
  PLANET_DIGNITY_INFO,
  PLANET_DISPLAY_NAMES,
  PLACEMENT_TRAITS_SILO,
  PlanetId,
  RASHI_LORDS,
  RASHI_NAMES,
  RedTier,
  getDignityScore,
  getPlanetDignity,
} from '../data/vedicTraitsSilo';

export interface ChartInput {
  name: string;
  ascendantDegree: number;
  planets: Planet[];
  gender?: 'Male' | 'Female' | 'Other';
}

export interface MoonMeta {
  degree: number;
  rashiId: number; // 1..12
  rashiName: string;
  sanskritRashi: string;
  degreeInSign: number;
  nakshatraId: number; // 1..27
  nakshatraName: string;
  pada: number; // 1..4
}

export interface KootaItem {
  key: 'varna' | 'vashya' | 'tara' | 'yoni' | 'grahaMaitri' | 'gana' | 'bhakoot' | 'nadi';
  name: string;
  description: string;
  maxPoints: number;
  points: number;
  scannedValue: string;
  scannerValue: string;
  note: string;
}

export interface MangalReferenceDetail {
  reference: 'Ascendant' | 'Moon' | 'Venus';
  houseFromRef: number;
  isDoshaHouse: boolean;
  baseIntensity: number;
  adjustedIntensity: number;
}

export interface MangalDoshaChartProfile {
  marsRashi: number;
  marsRashiName: string;
  marsDignity: string;
  signEffectLabel: 'Positive (Decreased)' | 'Neutral' | 'Negative (Increased)';
  signAdjustment: number;
  references: MangalReferenceDetail[];
  averageIntensity: number; // 0..100
  intensityLabel: 'None' | 'Mild' | 'Moderate' | 'High' | 'Severe';
}

export interface PapaReferenceCounts {
  fromAscendant: number;
  fromMoon: number;
  fromVenus: number;
  totalPapas: number;
  afflictingFromAsc: string[];
  afflictingFromMoon: string[];
  afflictingFromVenus: string[];
}

export interface TraitFlag {
  id: string;
  category: 'green' | 'red';
  tier: GreenTier | RedTier;
  trait: string;
  title: string; // e.g., "Best Leadership", "Likely Overthinker"
  astroBasis: string; // e.g., "Sun · Aries · 10th House · 14°12'"
  explanation: string;
  weight: number;
}

export interface CompatibilityAssessment {
  scannedName: string;
  scannerName: string;
  totalPercentage: number; // 0..100 single compatibility percentage
  verdictLabel: string;
  gunaMilan: {
    scannedMoon: MoonMeta;
    scannerMoon: MoonMeta;
    kootas: KootaItem[];
    totalPoints: number;
    maxPoints: number;
    percentage: number;
  };
  mangalDosha: {
    scanned: MangalDoshaChartProfile;
    scanner: MangalDoshaChartProfile;
    compatibilityScore: number; // 0..100
    statusSummary: string;
  };
  papasamyam: {
    scanned: PapaReferenceCounts;
    scanner: PapaReferenceCounts;
    difference: number;
    compatibilityScore: number; // 0..100
    parityLabel: string;
  };
  greenFlags: TraitFlag[];
  redFlags: TraitFlag[];
}

function normDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function getRashiFromDeg(deg: number): number {
  return Math.floor(normDeg(deg) / 30) + 1;
}

export function getHouseFromReference(planetRashi: number, refRashi: number): number {
  return ((planetRashi - refRashi + 12) % 12) + 1;
}

export function formatDegShort(degInSign: number): string {
  const d = Math.floor(degInSign);
  const m = Math.round((degInSign % 1) * 60);
  const adjD = m === 60 ? d + 1 : d;
  const adjM = m === 60 ? 0 : m;
  return `${adjD}°${adjM < 10 ? '0' : ''}${adjM}'`;
}

export function getMoonMeta(moonDegree: number): MoonMeta {
  const deg = normDeg(moonDegree);
  const rashiIdx = Math.floor(deg / 30); // 0..11
  const rashi = RASHIS[rashiIdx] || RASHIS[0];
  const nakSpan = 360 / 27; // 13.333333...
  const padaSpan = nakSpan / 4; // 3.333333...
  const nakIdx = Math.min(26, Math.floor(deg / nakSpan));
  const nak = NAKSHATRAS[nakIdx] || NAKSHATRAS[0];
  const offsetInNak = deg - nakIdx * nakSpan;
  const pada = Math.min(4, Math.floor(offsetInNak / padaSpan) + 1);

  return {
    degree: deg,
    rashiId: rashi.id,
    rashiName: rashi.name,
    sanskritRashi: rashi.sanskritName,
    degreeInSign: deg % 30,
    nakshatraId: nak.id,
    nakshatraName: nak.name,
    pada,
  };
}

// ---------- 1. VARNA (1 pt) ----------
// 4=Brahmin, 3=Kshatriya, 2=Vaishya, 1=Shudra
function getVarnaInfo(rashiId: number): { rank: number; label: string } {
  if ([4, 8, 12].includes(rashiId)) return { rank: 4, label: 'Brahmin' };
  if ([1, 5, 9].includes(rashiId)) return { rank: 3, label: 'Kshatriya' };
  if ([2, 6, 10].includes(rashiId)) return { rank: 2, label: 'Vaishya' };
  return { rank: 1, label: 'Shudra' };
}

// ---------- 2. VASHYA (2 pts) ----------
type VashyaType = 'Chatushpada' | 'Manava' | 'Jalachara' | 'Vanachara' | 'Keeta';

function getVashyaType(rashiId: number, degInSign: number): VashyaType {
  switch (rashiId) {
    case 1: // Aries
    case 2: // Taurus
      return 'Chatushpada';
    case 3: // Gemini
    case 6: // Virgo
    case 7: // Libra
    case 11: // Aquarius
      return 'Manava';
    case 4: // Cancer
    case 12: // Pisces
      return 'Jalachara';
    case 5: // Leo
      return 'Vanachara';
    case 8: // Scorpio
      return 'Keeta';
    case 9: // Sagittarius (0-15 Manava, 15-30 Chatushpada)
      return degInSign < 15 ? 'Manava' : 'Chatushpada';
    case 10: // Capricorn (0-15 Chatushpada, 15-30 Jalachara)
      return degInSign < 15 ? 'Chatushpada' : 'Jalachara';
    default:
      return 'Manava';
  }
}

const VASHYA_MATRIX: Record<VashyaType, Record<VashyaType, number>> = {
  Chatushpada: { Chatushpada: 2, Manava: 1, Jalachara: 1, Vanachara: 0.5, Keeta: 1 },
  Manava: { Chatushpada: 1, Manava: 2, Jalachara: 0.5, Vanachara: 0, Keeta: 1 },
  Jalachara: { Chatushpada: 1, Manava: 0.5, Jalachara: 2, Vanachara: 1, Keeta: 1 },
  Vanachara: { Chatushpada: 0.5, Manava: 0, Jalachara: 1, Vanachara: 2, Keeta: 0 },
  Keeta: { Chatushpada: 1, Manava: 1, Jalachara: 1, Vanachara: 0, Keeta: 2 },
};

// ---------- 3. TARA (3 pts) ----------
const TARA_NAMES = [
  '',
  'Janma',
  'Sampat',
  'Vipat',
  'Kshema',
  'Pratyak',
  'Sadhaka',
  'Vadha',
  'Mitra',
  'Ati-Mitra',
];

function getTaraNumber(fromNak: number, toNak: number): number {
  const count = ((toNak - fromNak + 27) % 27) + 1;
  return ((count - 1) % 9) + 1;
}

function isTaraAuspicious(taraNum: number): boolean {
  // 3=Vipat, 5=Pratyak, 7=Vadha are inauspicious
  return ![3, 5, 7].includes(taraNum);
}

// ---------- 4. YONI (4 pts) ----------
type YoniAnimal =
  | 'Horse'
  | 'Elephant'
  | 'Sheep'
  | 'Serpent'
  | 'Dog'
  | 'Cat'
  | 'Rat'
  | 'Cow'
  | 'Buffalo'
  | 'Tiger'
  | 'Deer'
  | 'Monkey'
  | 'Mongoose'
  | 'Lion';

const NAKSHATRA_YONI: Record<number, YoniAnimal> = {
  1: 'Horse',
  2: 'Elephant',
  3: 'Sheep',
  4: 'Serpent',
  5: 'Serpent',
  6: 'Dog',
  7: 'Cat',
  8: 'Sheep',
  9: 'Cat',
  10: 'Rat',
  11: 'Rat',
  12: 'Cow',
  13: 'Buffalo',
  14: 'Tiger',
  15: 'Buffalo',
  16: 'Tiger',
  17: 'Deer',
  18: 'Deer',
  19: 'Dog',
  20: 'Monkey',
  21: 'Mongoose',
  22: 'Monkey',
  23: 'Lion',
  24: 'Horse',
  25: 'Lion',
  26: 'Cow',
  27: 'Elephant',
};

const YONI_SWORN_ENEMIES: [YoniAnimal, YoniAnimal][] = [
  ['Cow', 'Tiger'],
  ['Elephant', 'Lion'],
  ['Horse', 'Buffalo'],
  ['Dog', 'Deer'],
  ['Serpent', 'Mongoose'],
  ['Monkey', 'Sheep'],
  ['Cat', 'Rat'],
];

const YONI_FRIENDLY_PAIRS: [YoniAnimal, YoniAnimal][] = [
  ['Horse', 'Deer'],
  ['Elephant', 'Cow'],
  ['Elephant', 'Monkey'],
  ['Sheep', 'Cow'],
  ['Sheep', 'Deer'],
  ['Serpent', 'Cat'],
  ['Cow', 'Buffalo'],
  ['Dog', 'Rat'],
  ['Tiger', 'Lion'],
  ['Monkey', 'Mongoose'],
];

const YONI_UNFRIENDLY_PAIRS: [YoniAnimal, YoniAnimal][] = [
  ['Tiger', 'Deer'],
  ['Lion', 'Deer'],
  ['Tiger', 'Sheep'],
  ['Lion', 'Cow'],
  ['Serpent', 'Rat'],
  ['Cat', 'Dog'],
  ['Elephant', 'Tiger'],
];

function getYoniScore(a: YoniAnimal, b: YoniAnimal): number {
  if (a === b) return 4;
  const matchPair = (list: [YoniAnimal, YoniAnimal][]) =>
    list.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (matchPair(YONI_SWORN_ENEMIES)) return 0;
  if (matchPair(YONI_UNFRIENDLY_PAIRS)) return 1;
  if (matchPair(YONI_FRIENDLY_PAIRS)) return 3;
  return 2;
}

// ---------- 5. GRAHA MAITRI (5 pts) ----------
type RelStatus = 'Friend' | 'Neutral' | 'Enemy';

const PLANET_NATURAL_RELATIONS: Record<
  'sun' | 'moon' | 'mars' | 'mercury' | 'jupiter' | 'venus' | 'saturn',
  { friends: PlanetId[]; neutrals: PlanetId[]; enemies: PlanetId[] }
> = {
  sun: { friends: ['moon', 'mars', 'jupiter'], neutrals: ['mercury'], enemies: ['venus', 'saturn'] },
  moon: { friends: ['sun', 'mercury'], neutrals: ['mars', 'jupiter', 'venus', 'saturn'], enemies: [] },
  mars: { friends: ['sun', 'moon', 'jupiter'], neutrals: ['venus', 'saturn'], enemies: ['mercury'] },
  mercury: { friends: ['sun', 'venus'], neutrals: ['mars', 'jupiter', 'saturn'], enemies: ['moon'] },
  jupiter: { friends: ['sun', 'moon', 'mars'], neutrals: ['saturn'], enemies: ['mercury', 'venus'] },
  venus: { friends: ['mercury', 'saturn'], neutrals: ['mars', 'jupiter'], enemies: ['sun', 'moon'] },
  saturn: { friends: ['mercury', 'venus'], neutrals: ['jupiter'], enemies: ['sun', 'moon', 'mars'] },
};

function getLordRelation(lordA: PlanetId, lordB: PlanetId): RelStatus {
  if (lordA === lordB) return 'Friend';
  const table = PLANET_NATURAL_RELATIONS[lordA as keyof typeof PLANET_NATURAL_RELATIONS];
  if (!table) return 'Neutral';
  if (table.friends.includes(lordB)) return 'Friend';
  if (table.enemies.includes(lordB)) return 'Enemy';
  return 'Neutral';
}

function getGrahaMaitriScore(rashiA: number, rashiB: number): { score: number; lordA: string; lordB: string; note: string } {
  const lordA = RASHI_LORDS[rashiA];
  const lordB = RASHI_LORDS[rashiB];
  const nameA = PLANET_DISPLAY_NAMES[lordA];
  const nameB = PLANET_DISPLAY_NAMES[lordB];

  if (lordA === lordB) {
    return { score: 5, lordA: nameA, lordB: nameB, note: 'Same Rashi lord' };
  }

  const ab = getLordRelation(lordA, lordB);
  const ba = getLordRelation(lordB, lordA);

  if (ab === 'Friend' && ba === 'Friend') return { score: 5, lordA: nameA, lordB: nameB, note: 'Mutual friends' };
  if ((ab === 'Friend' && ba === 'Neutral') || (ab === 'Neutral' && ba === 'Friend'))
    return { score: 4, lordA: nameA, lordB: nameB, note: 'Friend & neutral' };
  if (ab === 'Neutral' && ba === 'Neutral') return { score: 3, lordA: nameA, lordB: nameB, note: 'Mutual neutrals' };
  if ((ab === 'Friend' && ba === 'Enemy') || (ab === 'Enemy' && ba === 'Friend'))
    return { score: 1, lordA: nameA, lordB: nameB, note: 'One-sided rapport' };
  if ((ab === 'Neutral' && ba === 'Enemy') || (ab === 'Enemy' && ba === 'Neutral'))
    return { score: 0.5, lordA: nameA, lordB: nameB, note: 'Neutral & enemy' };
  return { score: 0, lordA: nameA, lordB: nameB, note: 'Mutual planetary tension' };
}

// ---------- 6. GANA (6 pts) ----------
type GanaType = 'Deva' | 'Manushya' | 'Rakshasa';

const DEVA_NAKS = [1, 5, 7, 8, 13, 15, 17, 22, 27];
const MANUSHYA_NAKS = [2, 4, 6, 11, 12, 20, 21, 25, 26];

function getGanaType(nakId: number): GanaType {
  if (DEVA_NAKS.includes(nakId)) return 'Deva';
  if (MANUSHYA_NAKS.includes(nakId)) return 'Manushya';
  return 'Rakshasa';
}

function getGanaScore(gA: GanaType, gB: GanaType): number {
  if (gA === gB) return 6;
  if ((gA === 'Deva' && gB === 'Manushya') || (gA === 'Manushya' && gB === 'Deva')) return 5;
  if ((gA === 'Deva' && gB === 'Rakshasa') || (gA === 'Rakshasa' && gB === 'Deva')) return 1;
  return 0; // Manushya + Rakshasa
}

// ---------- 7. BHAKOOT (7 pts) ----------
function getBhakootScore(rashiA: number, rashiB: number): { score: number; axisLabel: string; note: string } {
  const diffAB = ((rashiB - rashiA + 12) % 12) + 1;
  const diffBA = ((rashiA - rashiB + 12) % 12) + 1;
  const minDiff = Math.min(diffAB, diffBA);
  const maxDiff = Math.max(diffAB, diffBA);
  const axisLabel = `${minDiff}/${maxDiff} Axis`;

  if ([1, 3, 4, 7].includes(minDiff)) {
    return { score: 7, axisLabel, note: 'Auspicious emotional & relational longevity axis' };
  }

  // Inauspicious 2/12, 5/9, 6/8 unless cancelled by identical or mutually friendly Moon lords
  const lordA = RASHI_LORDS[rashiA];
  const lordB = RASHI_LORDS[rashiB];
  const mutualFriends =
    lordA === lordB || (getLordRelation(lordA, lordB) === 'Friend' && getLordRelation(lordB, lordA) === 'Friend');

  if (mutualFriends) {
    return {
      score: 4,
      axisLabel,
      note: `${axisLabel} Bhakoot mitigated by friendly Rashi lords`,
    };
  }
  return { score: 0, axisLabel, note: `${axisLabel} Bhakoot challenge` };
}

// ---------- 8. NADI (8 pts) ----------
type NadiType = 'Adi' | 'Madhya' | 'Antya';

const ADI_NAKS = [1, 6, 7, 12, 13, 18, 19, 24, 25];
const MADHYA_NAKS = [2, 5, 8, 11, 14, 17, 20, 23, 26];

function getNadiType(nakId: number): NadiType {
  if (ADI_NAKS.includes(nakId)) return 'Adi';
  if (MADHYA_NAKS.includes(nakId)) return 'Madhya';
  return 'Antya';
}

// ---------- MANGAL DOSHA INTENSITY ----------
const MANGAL_DOSHA_HOUSES = [1, 2, 4, 7, 8, 12];

function getBaseMangalDoshaIntensity(house: number): number {
  switch (house) {
    case 7:
    case 8:
      return 90;
    case 1:
    case 12:
      return 75;
    case 2:
    case 4:
      return 60;
    default:
      return 0;
  }
}

export function calculateMangalDoshaProfile(chart: ChartInput): MangalDoshaChartProfile {
  const ascRashi = getRashiFromDeg(chart.ascendantDegree);
  const moonDeg = chart.planets.find((p) => p.id === 'moon')?.currentDegree ?? 0;
  const venusDeg = chart.planets.find((p) => p.id === 'venus')?.currentDegree ?? 0;
  const marsDeg = chart.planets.find((p) => p.id === 'mars')?.currentDegree ?? 0;

  const moonRashi = getRashiFromDeg(moonDeg);
  const venusRashi = getRashiFromDeg(venusDeg);
  const marsRashi = getRashiFromDeg(marsDeg);
  const marsDignity = getPlanetDignity('mars', marsRashi);

  // Positive sign placement decreases intensity; negative sign placement increases intensity
  let signAdjustment = 0;
  let signEffectLabel: MangalDoshaChartProfile['signEffectLabel'] = 'Neutral';

  if (marsDignity === 'Exalted') {
    signAdjustment = -35;
    signEffectLabel = 'Positive (Decreased)';
  } else if (marsDignity === 'Own' || marsDignity === 'Moolatrikona') {
    signAdjustment = -25;
    signEffectLabel = 'Positive (Decreased)';
  } else if (marsDignity === 'Friendly') {
    signAdjustment = -12;
    signEffectLabel = 'Positive (Decreased)';
  } else if (marsDignity === 'Enemy') {
    signAdjustment = 15;
    signEffectLabel = 'Negative (Increased)';
  } else if (marsDignity === 'Debilitated') {
    signAdjustment = 25;
    signEffectLabel = 'Negative (Increased)';
  }

  const refs: Array<{ label: 'Ascendant' | 'Moon' | 'Venus'; rashi: number }> = [
    { label: 'Ascendant', rashi: ascRashi },
    { label: 'Moon', rashi: moonRashi },
    { label: 'Venus', rashi: venusRashi },
  ];

  const references: MangalReferenceDetail[] = refs.map((ref) => {
    const house = getHouseFromReference(marsRashi, ref.rashi);
    const isDoshaHouse = MANGAL_DOSHA_HOUSES.includes(house);
    const base = getBaseMangalDoshaIntensity(house);
    const adjusted = isDoshaHouse ? Math.max(5, Math.min(100, base + signAdjustment)) : 0;

    return {
      reference: ref.label,
      houseFromRef: house,
      isDoshaHouse,
      baseIntensity: base,
      adjustedIntensity: adjusted,
    };
  });

  const averageIntensity = Math.round(
    references.reduce((acc, item) => acc + item.adjustedIntensity, 0) / 3
  );

  let intensityLabel: MangalDoshaChartProfile['intensityLabel'] = 'None';
  if (averageIntensity >= 75) intensityLabel = 'Severe';
  else if (averageIntensity >= 50) intensityLabel = 'High';
  else if (averageIntensity >= 25) intensityLabel = 'Moderate';
  else if (averageIntensity > 0) intensityLabel = 'Mild';

  return {
    marsRashi,
    marsRashiName: RASHI_NAMES[marsRashi] || 'Aries',
    marsDignity,
    signEffectLabel,
    signAdjustment,
    references,
    averageIntensity,
    intensityLabel,
  };
}

// ---------- PAPASAMYAM (AFFLICTIONS FROM ASCENDANT, MOON, VENUS) ----------
const MALEFIC_IDS: PlanetId[] = ['sun', 'mars', 'saturn', 'rahu', 'ketu'];
const PAPA_HOUSES = [1, 2, 4, 7, 8, 12];

export function calculatePapasamyam(chart: ChartInput): PapaReferenceCounts {
  const ascRashi = getRashiFromDeg(chart.ascendantDegree);
  const moonDeg = chart.planets.find((p) => p.id === 'moon')?.currentDegree ?? 0;
  const venusDeg = chart.planets.find((p) => p.id === 'venus')?.currentDegree ?? 0;

  const moonRashi = getRashiFromDeg(moonDeg);
  const venusRashi = getRashiFromDeg(venusDeg);

  const afflictingFromAsc: string[] = [];
  const afflictingFromMoon: string[] = [];
  const afflictingFromVenus: string[] = [];

  for (const p of chart.planets) {
    if (!MALEFIC_IDS.includes(p.id)) continue;
    const pRashi = getRashiFromDeg(p.currentDegree);
    const name = PLANET_DISPLAY_NAMES[p.id];

    const hAsc = getHouseFromReference(pRashi, ascRashi);
    if (PAPA_HOUSES.includes(hAsc)) afflictingFromAsc.push(`${name} (H${hAsc})`);

    const hMoon = getHouseFromReference(pRashi, moonRashi);
    if (PAPA_HOUSES.includes(hMoon)) afflictingFromMoon.push(`${name} (H${hMoon})`);

    const hVenus = getHouseFromReference(pRashi, venusRashi);
    if (PAPA_HOUSES.includes(hVenus)) afflictingFromVenus.push(`${name} (H${hVenus})`);
  }

  const fromAscendant = afflictingFromAsc.length;
  const fromMoon = afflictingFromMoon.length;
  const fromVenus = afflictingFromVenus.length;

  return {
    fromAscendant,
    fromMoon,
    fromVenus,
    totalPapas: fromAscendant + fromMoon + fromVenus,
    afflictingFromAsc,
    afflictingFromMoon,
    afflictingFromVenus,
  };
}

// ---------- TRAITS SILO EVALUATOR (GREEN & RED FLAGS) ----------
function promoteGreenTier(tier: GreenTier, delta: number): GreenTier {
  const order: GreenTier[] = ['Good', 'Better', 'Best'];
  const idx = Math.max(0, Math.min(2, order.indexOf(tier) + delta));
  return order[idx];
}

function promoteRedTier(tier: RedTier, delta: number): RedTier {
  const order: RedTier[] = ['Possible', 'Likely', 'Able'];
  const idx = Math.max(0, Math.min(2, order.indexOf(tier) + delta));
  return order[idx];
}

const GREEN_RANK: Record<GreenTier, number> = { Best: 3, Better: 2, Good: 1 };
const RED_RANK: Record<RedTier, number> = { Able: 3, Likely: 2, Possible: 1 };

export function evaluateChartFlags(chart: ChartInput): { greenFlags: TraitFlag[]; redFlags: TraitFlag[] } {
  const ascRashi = getRashiFromDeg(chart.ascendantDegree);
  const planetById = new Map<PlanetId, { planet: Planet; rashi: number; house: number; degInSign: number }>();

  for (const p of chart.planets) {
    const rashi = getRashiFromDeg(p.currentDegree);
    const house = getHouseFromReference(rashi, ascRashi);
    const degInSign = normDeg(p.currentDegree) % 30;
    planetById.set(p.id, { planet: p, rashi, house, degInSign });
  }

  const greenFlags: TraitFlag[] = [];
  const redFlags: TraitFlag[] = [];

  // 1. Evaluate Single-Planet Sign × House × Degree rules
  for (const rule of PLACEMENT_TRAITS_SILO) {
    const data = planetById.get(rule.planet);
    if (!data) continue;

    const dignity = getPlanetDignity(rule.planet, data.rashi);
    const dignityMatch = !rule.dignities || rule.dignities.includes(dignity);
    const rashiMatch = !rule.rashis || rule.rashis.includes(data.rashi);
    const houseMatch = !rule.houses || rule.houses.includes(data.house);

    if (!dignityMatch || !rashiMatch || !houseMatch) continue;

    // Degree maturity check (Baladi Avastha + Deep Exaltation + Sandhi)
    const isPrimeDegree = data.degInSign >= 10 && data.degInSign <= 20;
    const isBoundaryDegree = data.degInSign < 1.5 || data.degInSign > 28.5;
    const deepExaltDeg = PLANET_DIGNITY_INFO[rule.planet].deepExaltDeg;
    const nearDeepExalt =
      dignity === 'Exalted' && deepExaltDeg !== undefined && Math.abs(data.degInSign - deepExaltDeg) <= 5;

    const rashiName = RASHI_NAMES[data.rashi];
    const degLabel = formatDegShort(data.degInSign);
    const dignityNote = dignity !== 'Neutral' ? ` (${dignity})` : '';
    const basis = `${PLANET_DISPLAY_NAMES[rule.planet]} · ${rashiName}${dignityNote} · H${data.house} · ${degLabel}`;

    if (rule.category === 'green') {
      let tier = rule.baseTier as GreenTier;
      let delta = 0;
      if (nearDeepExalt || (dignity === 'Exalted' && isPrimeDegree)) delta += 1;
      if (isBoundaryDegree && dignity !== 'Exalted') delta -= 1;
      tier = promoteGreenTier(tier, delta);

      greenFlags.push({
        id: rule.id,
        category: 'green',
        tier,
        trait: rule.trait,
        title: `${tier} ${rule.trait}`,
        astroBasis: basis,
        explanation: rule.explanation,
        weight: GREEN_RANK[tier] * 10 + (isPrimeDegree ? 2 : 0) + Math.max(0, getDignityScore(dignity)),
      });
    } else {
      let tier = rule.baseTier as RedTier;
      let delta = 0;
      if (dignity === 'Debilitated' && isPrimeDegree) delta += 1;
      if (isBoundaryDegree) delta += 1;
      if ([6, 8, 12].includes(data.house) && dignity === 'Debilitated') delta += 1;
      tier = promoteRedTier(tier, delta);

      redFlags.push({
        id: rule.id,
        category: 'red',
        tier,
        trait: rule.trait,
        title: `${tier} ${rule.trait}`,
        astroBasis: basis,
        explanation: rule.explanation,
        weight: RED_RANK[tier] * 10 + (isBoundaryDegree ? 2 : 0) + Math.abs(Math.min(0, getDignityScore(dignity))),
      });
    }
  }

  // 2. Evaluate Planetary Conjunctions (same Rashi, weighted by degree orb & sign placement)
  for (const conj of CONJUNCTION_TRAITS_SILO) {
    const [pAId, pBId] = conj.planets;
    const pA = planetById.get(pAId);
    const pB = planetById.get(pBId);
    if (!pA || !pB) continue;

    // Must be in same sign (or within 12° cross-sign orb)
    const rawDiff = Math.abs(normDeg(pA.planet.currentDegree) - normDeg(pB.planet.currentDegree));
    const orb = Math.min(rawDiff, 360 - rawDiff);
    const sameSign = pA.rashi === pB.rashi;

    if (!sameSign && orb > 10) continue;

    const rashi = pA.rashi;
    const rashiName = RASHI_NAMES[rashi];
    const inPositiveSign = conj.positiveRashis?.includes(rashi) ?? false;
    const inNegativeSign = conj.negativeRashis?.includes(rashi) ?? false;
    const orbStr = `${orb.toFixed(1)}° Orb`;
    const basis = `${PLANET_DISPLAY_NAMES[pAId]} ☌ ${PLANET_DISPLAY_NAMES[pBId]} · ${rashiName} · H${pA.house} · ${orbStr}`;

    if (conj.category === 'green') {
      let tier: GreenTier = conj.defaultGreenTier || 'Better';
      let delta = 0;
      if (orb <= 5) delta += 1;
      else if (orb > 14) delta -= 1;
      if (inPositiveSign) delta += 1;
      if (inNegativeSign) delta -= 1;
      if ([1, 4, 5, 7, 9, 10, 11].includes(pA.house)) delta += 0; // Kendra/Trikona supportive
      if ([6, 8, 12].includes(pA.house)) delta -= 1;

      tier = promoteGreenTier(tier, delta);

      greenFlags.push({
        id: conj.id,
        category: 'green',
        tier,
        trait: conj.trait,
        title: `${tier} ${conj.trait}`,
        astroBasis: basis,
        explanation: conj.explanation,
        weight: GREEN_RANK[tier] * 12 + (orb <= 6 ? 4 : 1),
      });
    } else {
      let tier: RedTier = conj.defaultRedTier || 'Likely';
      let delta = 0;
      // Tighter orb intensifies negative conjunction; positive sign softens it; negative sign amplifies it
      if (orb <= 5) delta += 1;
      else if (orb >= 15) delta -= 1;
      if (inNegativeSign) delta += 1;
      if (inPositiveSign) delta -= 1;

      tier = promoteRedTier(tier, delta);

      redFlags.push({
        id: conj.id,
        category: 'red',
        tier,
        trait: conj.trait,
        title: `${tier} ${conj.trait}`,
        astroBasis: basis,
        explanation: conj.explanation,
        weight: RED_RANK[tier] * 12 + (orb <= 6 ? 4 : 1),
      });
    }
  }

  // 3. Evaluate Atmakaraka (Highest degree planet in sign) strength
  let highestDeg = -1;
  let atmakaraka: { id: PlanetId; rashi: number; house: number; degInSign: number } | null = null;
  for (const [id, data] of planetById.entries()) {
    if (id === 'rahu' || id === 'ketu') continue;
    if (data.degInSign > highestDeg) {
      highestDeg = data.degInSign;
      atmakaraka = { id, rashi: data.rashi, house: data.house, degInSign: data.degInSign };
    }
  }

  if (atmakaraka) {
    const akDignity = getPlanetDignity(atmakaraka.id, atmakaraka.rashi);
    const akName = PLANET_DISPLAY_NAMES[atmakaraka.id];
    const rashiName = RASHI_NAMES[atmakaraka.rashi];
    const basis = `Atmakaraka ${akName} · ${rashiName} (${akDignity}) · ${formatDegShort(atmakaraka.degInSign)}`;

    if (getDignityScore(akDignity) >= 1) {
      const tier: GreenTier = akDignity === 'Exalted' || akDignity === 'Own' ? 'Best' : 'Better';
      greenFlags.push({
        id: 'atmakaraka-strength',
        category: 'green',
        tier,
        trait: 'Authentic Purpose',
        title: `${tier} Authentic Purpose`,
        astroBasis: basis,
        explanation: `Highest-degree ${akName} in ${akDignity.toLowerCase()} dignity anchors strong core values.`,
        weight: GREEN_RANK[tier] * 10,
      });
    } else if (getDignityScore(akDignity) < 0) {
      redFlags.push({
        id: 'atmakaraka-strain',
        category: 'red',
        tier: 'Possible',
        trait: 'Inner Self-Conflict',
        title: 'Possible Inner Self-Conflict',
        astroBasis: basis,
        explanation: `Atmakaraka ${akName} in a challenging sign signals periodic tension between desire and duty.`,
        weight: RED_RANK['Possible'] * 10,
      });
    }
  }

  // Deduplicate by trait name (keeping highest weight) and sort descending by tier & weight
  const dedupAndSort = (list: TraitFlag[], limit: number) => {
    const map = new Map<string, TraitFlag>();
    for (const item of list) {
      const existing = map.get(item.trait);
      if (!existing || item.weight > existing.weight) {
        map.set(item.trait, item);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.weight - a.weight)
      .slice(0, limit);
  };

  let finalGreen = dedupAndSort(greenFlags, 6);
  let finalRed = dedupAndSort(redFlags, 6);

  // Ensure both sides always surface grounded chart observations if a chart is unusually neutral
  if (finalGreen.length === 0) {
    const moon = planetById.get('moon');
    const rashi = moon ? RASHI_NAMES[moon.rashi] : 'Taurus';
    finalGreen.push({
      id: 'baseline-moon-poise',
      category: 'green',
      tier: 'Good',
      trait: 'Adaptable Temperament',
      title: 'Good Adaptable Temperament',
      astroBasis: `Moon · ${rashi} · H${moon?.house ?? 1}`,
      explanation: 'Balanced lunar distribution supports steady day-to-day interpersonal adjustment.',
      weight: 10,
    });
  }

  if (finalRed.length === 0) {
    const saturn = planetById.get('saturn');
    const rashi = saturn ? RASHI_NAMES[saturn.rashi] : 'Aquarius';
    finalRed.push({
      id: 'baseline-saturn-caution',
      category: 'red',
      tier: 'Possible',
      trait: 'Slow to Open Up',
      title: 'Possible Slow to Open Up',
      astroBasis: `Saturn · ${rashi} · H${saturn?.house ?? 10}`,
      explanation: 'Saturnine pacing favors measured trust over spontaneous vulnerability.',
      weight: 10,
    });
  }

  return { greenFlags: finalGreen, redFlags: finalRed };
}

// ---------- FULL TWO-CHART COMPATIBILITY ASSESSMENT ----------
export function calculateCompatibilityAssessment(
  scannedChart: ChartInput,
  scannerChart: ChartInput
): CompatibilityAssessment {
  const scannedMoonDeg = scannedChart.planets.find((p) => p.id === 'moon')?.currentDegree ?? 0;
  const scannerMoonDeg = scannerChart.planets.find((p) => p.id === 'moon')?.currentDegree ?? 0;

  const scannedMoon = getMoonMeta(scannedMoonDeg);
  const scannerMoon = getMoonMeta(scannerMoonDeg);

  // 1. Guna Milan (Ashtakoota)
  // Varna (1)
  const varnaScanned = getVarnaInfo(scannedMoon.rashiId);
  const varnaScanner = getVarnaInfo(scannerMoon.rashiId);
  let varnaPts = 0;
  if (scannedChart.gender === 'Male' && scannerChart.gender === 'Female') {
    varnaPts = varnaScanned.rank >= varnaScanner.rank ? 1 : 0;
  } else if (scannedChart.gender === 'Female' && scannerChart.gender === 'Male') {
    varnaPts = varnaScanner.rank >= varnaScanned.rank ? 1 : 0;
  } else {
    varnaPts = Math.abs(varnaScanned.rank - varnaScanner.rank) <= 1 ? 1 : 0;
  }

  // Vashya (2)
  const vashyaScanned = getVashyaType(scannedMoon.rashiId, scannedMoon.degreeInSign);
  const vashyaScanner = getVashyaType(scannerMoon.rashiId, scannerMoon.degreeInSign);
  const vashyaPts = VASHYA_MATRIX[vashyaScanned][vashyaScanner] ?? 1;

  // Tara (3)
  const taraAB = getTaraNumber(scannedMoon.nakshatraId, scannerMoon.nakshatraId);
  const taraBA = getTaraNumber(scannerMoon.nakshatraId, scannedMoon.nakshatraId);
  const goodAB = isTaraAuspicious(taraAB);
  const goodBA = isTaraAuspicious(taraBA);
  const taraPts = goodAB && goodBA ? 3 : goodAB || goodBA ? 1.5 : 0;

  // Yoni (4)
  const yoniScanned = NAKSHATRA_YONI[scannedMoon.nakshatraId] || 'Horse';
  const yoniScanner = NAKSHATRA_YONI[scannerMoon.nakshatraId] || 'Horse';
  const yoniPts = getYoniScore(yoniScanned, yoniScanner);

  // Graha Maitri (5)
  const maitri = getGrahaMaitriScore(scannedMoon.rashiId, scannerMoon.rashiId);

  // Gana (6)
  const ganaScanned = getGanaType(scannedMoon.nakshatraId);
  const ganaScanner = getGanaType(scannerMoon.nakshatraId);
  const ganaPts = getGanaScore(ganaScanned, ganaScanner);

  // Bhakoot (7)
  const bhakoot = getBhakootScore(scannedMoon.rashiId, scannerMoon.rashiId);

  // Nadi (8)
  const nadiScanned = getNadiType(scannedMoon.nakshatraId);
  const nadiScanner = getNadiType(scannerMoon.nakshatraId);
  const nadiPts = nadiScanned !== nadiScanner ? 8 : 0;

  const kootas: KootaItem[] = [
    {
      key: 'varna',
      name: 'Varna',
      description: 'Spiritual & work temperament',
      maxPoints: 1,
      points: varnaPts,
      scannedValue: varnaScanned.label,
      scannerValue: varnaScanner.label,
      note: varnaPts === 1 ? 'Compatible temperament ego' : 'Distinct drive pacing',
    },
    {
      key: 'vashya',
      name: 'Vashya',
      description: 'Mutual control & magnetism',
      maxPoints: 2,
      points: vashyaPts,
      scannedValue: vashyaScanned,
      scannerValue: vashyaScanner,
      note: vashyaPts === 2 ? 'Strong mutual influence' : vashyaPts >= 1 ? 'Balanced dynamics' : 'Independent wills',
    },
    {
      key: 'tara',
      name: 'Tara',
      description: 'Health, well-being & luck exchange',
      maxPoints: 3,
      points: taraPts,
      scannedValue: TARA_NAMES[taraAB],
      scannerValue: TARA_NAMES[taraBA],
      note: taraPts === 3 ? 'Dual auspicious Nakshatra Tara' : taraPts === 1.5 ? 'Mixed Tara fortune' : 'Requires conscious care',
    },
    {
      key: 'yoni',
      name: 'Yoni',
      description: 'Physical & intimate compatibility',
      maxPoints: 4,
      points: yoniPts,
      scannedValue: yoniScanned,
      scannerValue: yoniScanner,
      note: yoniPts >= 3 ? 'Natural physical harmony' : yoniPts === 2 ? 'Neutral chemistry' : 'Contrasting instincts',
    },
    {
      key: 'grahaMaitri',
      name: 'Graha Maitri',
      description: 'Mental & intellectual rapport',
      maxPoints: 5,
      points: maitri.score,
      scannedValue: `${scannedMoon.rashiName} (${maitri.lordA})`,
      scannerValue: `${scannerMoon.rashiName} (${maitri.lordB})`,
      note: maitri.note,
    },
    {
      key: 'gana',
      name: 'Gana',
      description: 'Temperament (Deva, Manushya, Rakshasa)',
      maxPoints: 6,
      points: ganaPts,
      scannedValue: ganaScanned,
      scannerValue: ganaScanner,
      note: ganaPts >= 5 ? 'Harmonic core nature' : 'Contrasting temperament style',
    },
    {
      key: 'bhakoot',
      name: 'Bhakoot',
      description: 'Emotional & relational longevity',
      maxPoints: 7,
      points: bhakoot.score,
      scannedValue: scannedMoon.rashiName,
      scannerValue: scannerMoon.rashiName,
      note: bhakoot.note,
    },
    {
      key: 'nadi',
      name: 'Nadi',
      description: 'Health & genetic compatibility of offspring',
      maxPoints: 8,
      points: nadiPts,
      scannedValue: nadiScanned,
      scannerValue: nadiScanner,
      note: nadiPts === 8 ? 'Distinct Nadi vital energy' : 'Same Nadi Dosha present',
    },
  ];

  const totalGunaPoints = kootas.reduce((sum, k) => sum + k.points, 0);
  const gunaPercent = (totalGunaPoints / 36) * 100;

  // 2. Mangal Dosha Intensity & Compatibility
  const mangalScanned = calculateMangalDoshaProfile(scannedChart);
  const mangalScanner = calculateMangalDoshaProfile(scannerChart);
  const mangalDelta = Math.abs(mangalScanned.averageIntensity - mangalScanner.averageIntensity);

  let mangalCompatibilityScore = 100;
  let mangalSummary = '';

  if (mangalScanned.averageIntensity <= 15 && mangalScanner.averageIntensity <= 15) {
    mangalCompatibilityScore = 96;
    mangalSummary = 'Low/absent Mangal intensity in both charts';
  } else if (mangalDelta <= 15) {
    mangalCompatibilityScore = 88;
    mangalSummary = 'Balanced mutual Mangal intensity';
  } else {
    mangalCompatibilityScore = Math.max(20, Math.round(100 - mangalDelta * 0.85));
    mangalSummary = `Intensity gap of ${mangalDelta}% across Ascendant, Moon & Venus`;
  }

  // 3. Papasamyam (Malefic Afflictions from Ascendant, Moon, Venus)
  const papaScanned = calculatePapasamyam(scannedChart);
  const papaScanner = calculatePapasamyam(scannerChart);
  const papaDiff = Math.abs(papaScanned.totalPapas - papaScanner.totalPapas);

  const papaCompatibilityScore = Math.max(15, 100 - papaDiff * 16);
  let parityLabel = 'Equal Papa Count (Best)';
  if (papaDiff === 1) parityLabel = 'Unequal by 1 Dosha (Slightly Reduced)';
  else if (papaDiff > 1) parityLabel = `Unequal by ${papaDiff} Doshas (Reduced)`;

  // 4. Single Weighted Total Compatibility Assessment Percentage
  const totalPercentage = Math.max(
    1,
    Math.min(
      99,
      Math.round(gunaPercent * 0.6 + mangalCompatibilityScore * 0.2 + papaCompatibilityScore * 0.2)
    )
  );

  let verdictLabel = 'Balanced Alignment';
  if (totalPercentage >= 80) verdictLabel = 'Exceptional Harmonic Resonance';
  else if (totalPercentage >= 66) verdictLabel = 'Strong Harmonic Compatibility';
  else if (totalPercentage >= 50) verdictLabel = 'Moderate Alignment';
  else verdictLabel = 'Karmic Growth & Friction';

  // 5. Green Flags & Red Flags for the Scanned Chart
  const { greenFlags, redFlags } = evaluateChartFlags(scannedChart);

  return {
    scannedName: scannedChart.name || 'Scanned Seeker',
    scannerName: scannerChart.name || 'You',
    totalPercentage,
    verdictLabel,
    gunaMilan: {
      scannedMoon,
      scannerMoon,
      kootas,
      totalPoints: totalGunaPoints,
      maxPoints: 36,
      percentage: Math.round(gunaPercent),
    },
    mangalDosha: {
      scanned: mangalScanned,
      scanner: mangalScanner,
      compatibilityScore: mangalCompatibilityScore,
      statusSummary: mangalSummary,
    },
    papasamyam: {
      scanned: papaScanned,
      scanner: papaScanner,
      difference: papaDiff,
      compatibilityScore: papaCompatibilityScore,
      parityLabel,
    },
    greenFlags,
    redFlags,
  };
}
