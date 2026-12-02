import { Planet } from '../types';
import {
  DASHA_LORDS_ORDER,
  DASHA_YEARS,
  PlanetCode,
  VimshottariDashaStructure,
  generateVimshottariDasha,
  getActiveDashaAt,
} from './dashaEngine';

export type BhavaKey =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'h7'
  | 'h8'
  | 'h9'
  | 'h10'
  | 'h11'
  | 'h12';

export type ClassicalPlanetId = Planet['id'];

export interface BhavaDefinition {
  house: number;
  key: BhavaKey;
  code: string;
  sanskrit: string;
  domain: string;
  color: string;
}

export const BHAVA_DEFINITIONS: BhavaDefinition[] = [
  { house: 1, key: 'h1', code: 'H1', sanskrit: 'Tanu', domain: 'Self & Vitality', color: '#38BDF8' },
  { house: 2, key: 'h2', code: 'H2', sanskrit: 'Dhana', domain: 'Wealth & Speech', color: '#F59E0B' },
  { house: 3, key: 'h3', code: 'H3', sanskrit: 'Sahaja', domain: 'Courage & Effort', color: '#34D399' },
  { house: 4, key: 'h4', code: 'H4', sanskrit: 'Sukha', domain: 'Home & Peace', color: '#818CF8' },
  { house: 5, key: 'h5', code: 'H5', sanskrit: 'Putra', domain: 'Intellect & Legacy', color: '#F472B6' },
  { house: 6, key: 'h6', code: 'H6', sanskrit: 'Ari', domain: 'Health & Victory', color: '#FB7185' },
  { house: 7, key: 'h7', code: 'H7', sanskrit: 'Yuvati', domain: 'Partnership', color: '#2DD4BF' },
  { house: 8, key: 'h8', code: 'H8', sanskrit: 'Randhra', domain: 'Transformation', color: '#A78BFA' },
  { house: 9, key: 'h9', code: 'H9', sanskrit: 'Dharma', domain: 'Fortune & Grace', color: '#FBBF24' },
  { house: 10, key: 'h10', code: 'H10', sanskrit: 'Karma', domain: 'Career & Status', color: '#60A5FA' },
  { house: 11, key: 'h11', code: 'H11', sanskrit: 'Labha', domain: 'Gains & Networks', color: '#4ADE80' },
  { house: 12, key: 'h12', code: 'H12', sanskrit: 'Vyaya', domain: 'Moksha & Foreign', color: '#C084FC' },
];

export interface ShadbalaSummary {
  planet: ClassicalPlanetId;
  label: string;
  sthanaBala: number;
  digBala: number;
  kalaBala: number;
  cheshtaBala: number;
  naisargikaBala: number;
  drikBala: number;
  actualVirupas: number;
  actualRupas: number;
  bphsRequiredVirupas: number;
  bphsRequiredRupas: number;
  normalizedRatio: number;
}

export interface HouseTrajectoryPoint {
  timestamp: number;
  isoDate: string;
  yearLabel: string;
  ageYears: number;
  md: PlanetCode;
  ad: PlanetCode;
  pd: PlanetCode;
  jupiterRashi: number;
  jupiterHouse: number;
  saturnRashi: number;
  saturnHouse: number;
  doubleTransitHouses: number[];
  baseline: number;
  h1: number;
  h2: number;
  h3: number;
  h4: number;
  h5: number;
  h6: number;
  h7: number;
  h8: number;
  h9: number;
  h10: number;
  h11: number;
  h12: number;
}

export interface TransitEventMarker {
  id: string;
  timestamp: number;
  isoDate: string;
  ageYears: number;
  house: number;
  houseKey: BhavaKey;
  houseLabel: string;
  peakRatio: number;
  crossingFrom: number;
  dashaLabel: string;
  transitTrigger: string;
  isDoubleTransit: boolean;
  summary: string;
}

export interface MahadashaBand {
  planetCode: PlanetCode;
  planetId: ClassicalPlanetId;
  startAge: number;
  endAge: number;
  startIso: string;
  endIso: string;
  color: string;
}

export interface BhagyarekhaPayload {
  seekerName: string;
  birthTimestamp: number;
  baselineThreshold: number;
  windowStartYear: number;
  windowEndYear: number;
  granularity: 'macro' | 'meso' | 'micro';
  shadbala: ShadbalaSummary[];
  mahadashaBands: MahadashaBand[];
  series: HouseTrajectoryPoint[];
  eventMarkers: TransitEventMarker[];
}

export interface BhagyarekhaRequest {
  seekerName: string;
  birthDate: string;
  birthTime: string;
  latitude: number;
  longitude: number;
  ascendantDegree: number;
  planets: Planet[];
  dashaStructure?: VimshottariDashaStructure;
  windowStartYear?: number;
  windowEndYear?: number;
  sampleCount?: number;
}

const SECONDS_PER_YEAR = 365.25 * 86400;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const OBLIQUITY_DEG = 23.439291;

type SevenPlanetId = 'sun' | 'moon' | 'mars' | 'mercury' | 'jupiter' | 'venus' | 'saturn';
const SEVEN_GRAHAS: SevenPlanetId[] = ['sun', 'moon', 'mars', 'mercury', 'jupiter', 'venus', 'saturn'];

const CODE_TO_PLANET: Record<PlanetCode, ClassicalPlanetId> = {
  Ke: 'ketu',
  Ve: 'venus',
  Su: 'sun',
  Mo: 'moon',
  Ma: 'mars',
  Ra: 'rahu',
  Ju: 'jupiter',
  Sa: 'saturn',
  Me: 'mercury',
};

const PLANET_DISPLAY_LABELS: Record<ClassicalPlanetId, string> = {
  sun: 'Surya (Sun)',
  moon: 'Chandra (Moon)',
  mars: 'Mangal (Mars)',
  mercury: 'Budh (Mercury)',
  jupiter: 'Guru (Jupiter)',
  venus: 'Shukra (Venus)',
  saturn: 'Shani (Saturn)',
  rahu: 'Rahu (Node)',
  ketu: 'Ketu (Node)',
};

const MAHADASHA_COLORS: Record<PlanetCode, string> = {
  Ke: '#F472B6',
  Ve: '#38BDF8',
  Su: '#F59E0B',
  Mo: '#E2E8F0',
  Ma: '#FB7185',
  Ra: '#A78BFA',
  Ju: '#FBBF24',
  Sa: '#60A5FA',
  Me: '#34D399',
};

// BPHS Chapter 27 Standard Minimum Required Shadbala in Virupas (1 Rupa = 60 Virupas)
const BPHS_MIN_VIRUPAS: Record<ClassicalPlanetId, number> = {
  sun: 390,      // 6.5 Rupas
  moon: 360,     // 6.0 Rupas
  mars: 300,     // 5.0 Rupas
  mercury: 420,  // 7.0 Rupas
  jupiter: 390,  // 6.5 Rupas
  venus: 330,    // 5.5 Rupas
  saturn: 300,   // 5.0 Rupas
  rahu: 330,
  ketu: 330,
};

// Exact BPHS Naisargika Bala = (60 / 7) * k for k = 7..1
const NAISARGIKA_BALA: Record<SevenPlanetId, number> = {
  sun: 60.0,
  moon: 51.4286,
  venus: 42.8571,
  jupiter: 34.2857,
  mercury: 25.7143,
  mars: 17.1429,
  saturn: 8.5714,
};

// Deep Exaltation Sidereal Degrees (BPHS)
const EXALTATION_DEG: Record<ClassicalPlanetId, number> = {
  sun: 10,      // Mesha 10
  moon: 33,     // Vrishabha 3
  mars: 298,    // Makara 28
  mercury: 165, // Kanya 15
  jupiter: 95,  // Karka 5
  venus: 357,   // Meena 27
  saturn: 200,  // Tula 20
  rahu: 45,     // Vrishabha 15
  ketu: 225,    // Vrishchika 15
};

// Moolatrikona Sign & Degree Span (0-indexed sign 0..11, degree in sign [start, end])
const MOOLATRIKONA_SPAN: Record<SevenPlanetId, { sign: number; start: number; end: number }> = {
  sun: { sign: 4, start: 0, end: 20 },       // Leo 0-20
  moon: { sign: 1, start: 3, end: 30 },      // Taurus 3-30 (above exaltation)
  mars: { sign: 0, start: 0, end: 12 },      // Aries 0-12
  mercury: { sign: 5, start: 15, end: 20 },  // Virgo 15-20
  jupiter: { sign: 8, start: 0, end: 10 },   // Sagittarius 0-10
  venus: { sign: 6, start: 0, end: 15 },     // Libra 0-15
  saturn: { sign: 10, start: 0, end: 20 },   // Aquarius 0-20
};

// Own Signs (0-indexed 0..11)
const OWN_SIGNS: Record<SevenPlanetId, number[]> = {
  sun: [4],
  moon: [3],
  mars: [0, 7],
  mercury: [2, 5],
  jupiter: [8, 11],
  venus: [1, 6],
  saturn: [9, 10],
};

// Sign Lords (0 = Aries ... 11 = Pisces)
const SIGN_LORDS_ZERO: SevenPlanetId[] = [
  'mars',    // 0 Aries
  'venus',   // 1 Taurus
  'mercury', // 2 Gemini
  'moon',    // 3 Cancer
  'sun',     // 4 Leo
  'mercury', // 5 Virgo
  'venus',   // 6 Libra
  'mars',    // 7 Scorpio
  'jupiter', // 8 Sagittarius
  'saturn',  // 9 Capricorn
  'saturn',  // 10 Aquarius
  'jupiter', // 11 Pisces
];

// BPHS Naisargika Maitri (Permanent Relationship): 1 = Friend, 0 = Neutral, -1 = Enemy
const NAISARGIKA_MAITRI: Record<SevenPlanetId, Record<SevenPlanetId, number>> = {
  sun: { sun: 1, moon: 1, mars: 1, mercury: 0, jupiter: 1, venus: -1, saturn: -1 },
  moon: { sun: 1, moon: 1, mars: 0, mercury: 1, jupiter: 0, venus: 0, saturn: 0 },
  mars: { sun: 1, moon: 1, mars: 1, mercury: -1, jupiter: 1, venus: 0, saturn: 0 },
  mercury: { sun: 1, moon: -1, mars: 0, mercury: 1, jupiter: 0, venus: 1, saturn: 0 },
  jupiter: { sun: 1, moon: 1, mars: 1, mercury: -1, jupiter: 1, venus: -1, saturn: 0 },
  venus: { sun: -1, moon: -1, mars: 0, mercury: 1, jupiter: 0, venus: 1, saturn: 1 },
  saturn: { sun: -1, moon: -1, mars: -1, mercury: 1, jupiter: 0, venus: 1, saturn: 1 },
};

// Chaldean Weekday Order starting Sunday = 0
const WEEKDAY_LORDS: SevenPlanetId[] = ['sun', 'moon', 'mars', 'mercury', 'jupiter', 'venus', 'saturn'];
// Hora order starting from sunrise lord cycles: Su -> Ve -> Me -> Mo -> Sa -> Ju -> Ma
const HORA_CYCLE: SevenPlanetId[] = ['sun', 'venus', 'mercury', 'moon', 'saturn', 'jupiter', 'mars'];

const RASHI_SHORT_NAMES = [
  'Mesha',
  'Vrishabha',
  'Mithuna',
  'Karka',
  'Simha',
  'Kanya',
  'Tula',
  'Vrishchika',
  'Dhanu',
  'Makara',
  'Kumbha',
  'Meena',
];

const KARAKA_HOUSES: Record<ClassicalPlanetId, number[]> = {
  sun: [1, 9, 10],
  moon: [4, 2],
  mars: [3, 6, 10],
  mercury: [2, 4, 10],
  jupiter: [2, 5, 9, 11],
  venus: [7, 4, 12],
  saturn: [8, 10, 11],
  rahu: [11, 8, 6],
  ketu: [12, 9, 8],
};

function norm360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function angularDist(a: number, b: number): number {
  const diff = Math.abs(norm360(a - b));
  return diff > 180 ? 360 - diff : diff;
}

function getRashi(deg: number): number {
  return Math.floor(norm360(deg) / 30) + 1;
}

function getSignZero(deg: number): number {
  return Math.floor(norm360(deg) / 30);
}

function getHouse(planetDeg: number, ascDeg: number): number {
  return ((getSignZero(planetDeg) - getSignZero(ascDeg) + 12) % 12) + 1;
}

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function getUTCOffsetHours(lat: number, lon: number): number {
  if (lat >= 6 && lat <= 38 && lon >= 68 && lon <= 90) {
    return 5.5;
  }
  return Math.round((lon / 15) * 2) / 2;
}

function getJulianDayFromUtc(year: number, month: number, day: number, hoursUT: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  return Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5 + hoursUT / 24;
}

function getJulianDayForBirth(birthDate: string, birthTime: string, lat: number, lon: number): {
  jd: number;
  tzOffset: number;
  localHours: number;
} {
  const [yStr, mStr, dStr] = (birthDate || '1998-05-15').split('-');
  const [hStr, minStr] = (birthTime || '08:30').split(':');
  const y = parseInt(yStr, 10) || 1998;
  const m = parseInt(mStr, 10) || 5;
  const d = parseInt(dStr, 10) || 15;
  const h = Number.isFinite(parseInt(hStr, 10)) ? parseInt(hStr, 10) : 8;
  const min = Number.isFinite(parseInt(minStr, 10)) ? parseInt(minStr, 10) : 30;

  const tzOffset = getUTCOffsetHours(lat, lon);
  const localHours = h + min / 60;
  const utcHoursRaw = localHours - tzOffset;
  let dayOffset = 0;
  let utcHours = utcHoursRaw;
  if (utcHoursRaw < 0) {
    dayOffset = -1;
    utcHours = utcHoursRaw + 24;
  } else if (utcHoursRaw >= 24) {
    dayOffset = 1;
    utcHours = utcHoursRaw - 24;
  }

  return {
    jd: getJulianDayFromUtc(y, m, d + dayOffset, utcHours),
    tzOffset,
    localHours,
  };
}

function getLahiriAyanamsha(jd: number): number {
  const T = (jd - 2451545.0) / 36525;
  return 23.853056 + 1.39604167 * T + 0.000308 * T * T;
}

function getSiderealSunAtJD(jd: number): { sidSun: number; tropSun: number } {
  const T = (jd - 2451545.0) / 36525;
  const L_sun = 280.46646 + 36000.76983 * T;
  const M_sun = norm360(357.52911 + 35999.05029 * T) * DEG2RAD;
  const C_sun = 1.9146 * Math.sin(M_sun) + 0.02 * Math.sin(2 * M_sun);
  const tropSun = norm360(L_sun + C_sun);
  const sidSun = norm360(tropSun - getLahiriAyanamsha(jd));
  return { sidSun, tropSun };
}

/**
 * Computes exact sidereal Midheaven (MC / 10th Bhava Madhya) from Julian Day & Longitude.
 */
function calculateSiderealMC(jd: number, longitude: number): number {
  const jd0 = Math.floor(jd - 0.5) + 0.5;
  const T0 = (jd0 - 2451545.0) / 36525;
  const gmst0 = norm360(100.46061837 + 36000.770053608 * T0 + 0.000387933 * T0 * T0);
  const utHours = (jd - jd0) * 24;
  const gmst = norm360(gmst0 + utHours * 15.0410686);
  const lstRad = norm360(gmst + longitude) * DEG2RAD;
  const epsRad = OBLIQUITY_DEG * DEG2RAD;

  const mcTrop = norm360(Math.atan2(Math.sin(lstRad), Math.cos(lstRad) * Math.cos(epsRad)) * RAD2DEG);
  return norm360(mcTrop - getLahiriAyanamsha(jd));
}

/**
 * Finds the previous Julian Day when sidereal Sun crossed targetDeg (Sankranti).
 */
function findPreviousSunCrossingJD(jdRef: number, targetDeg: number): number {
  const { sidSun } = getSiderealSunAtJD(jdRef);
  let deltaDeg = norm360(sidSun - targetDeg);
  if (deltaDeg < 0.05) deltaDeg = 0;
  let jdEst = jdRef - deltaDeg / 0.985647;
  for (let i = 0; i < 4; i++) {
    const cur = getSiderealSunAtJD(jdEst).sidSun;
    let diff = cur - targetDeg;
    if (diff > 180) diff -= 360;
    if (diff < -180) diff += 360;
    jdEst -= diff / 0.985647;
  }
  return jdEst;
}

/**
 * Computes local Sunrise, Sunset, Noon, and Midnight hours (in local clock hours) for a JD & location.
 */
function computeSolarDayCycle(jd: number, lat: number, lon: number, tzOffset: number): {
  sunriseLocal: number;
  sunsetLocal: number;
  solarNoonLocal: number;
  dayDurationHours: number;
  nightDurationHours: number;
} {
  const { tropSun } = getSiderealSunAtJD(jd);
  const T = (jd - 2451545.0) / 36525;
  const L0 = norm360(280.46646 + 36000.76983 * T) * DEG2RAD;
  const e = 0.016708634 - 0.000042037 * T;
  const M = norm360(357.52911 + 35999.05029 * T) * DEG2RAD;
  const y = Math.tan((OBLIQUITY_DEG * DEG2RAD) / 2) ** 2;
  const eqTimeRad =
    y * Math.sin(2 * L0) -
    2 * e * Math.sin(M) +
    4 * e * y * Math.sin(M) * Math.cos(2 * L0) -
    0.5 * y * y * Math.sin(4 * L0) -
    1.25 * e * e * Math.sin(2 * M);
  const eqTimeMin = 4 * eqTimeRad * RAD2DEG;

  const solarNoonLocal = 12 + (tzOffset * 15 - lon) / 15 - eqTimeMin / 60;

  const sinDecl = Math.sin(OBLIQUITY_DEG * DEG2RAD) * Math.sin(tropSun * DEG2RAD);
  const declRad = Math.asin(Math.max(-1, Math.min(1, sinDecl)));
  const latRad = Math.max(-65, Math.min(65, lat)) * DEG2RAD;

  // Standard solar zenith 90.833 deg (refraction + solar radius)
  const cosH0 =
    (Math.cos(90.833 * DEG2RAD) - Math.sin(latRad) * Math.sin(declRad)) /
    (Math.cos(latRad) * Math.cos(declRad));
  const clampedCos = Math.max(-0.98, Math.min(0.98, cosH0));
  const halfDayHours = (Math.acos(clampedCos) * RAD2DEG) / 15;

  const sunriseLocal = solarNoonLocal - halfDayHours;
  const sunsetLocal = solarNoonLocal + halfDayHours;
  const dayDurationHours = sunsetLocal - sunriseLocal;
  const nightDurationHours = 24 - dayDurationHours;

  return { sunriseLocal, sunsetLocal, solarNoonLocal, dayDurationHours, nightDurationHours };
}

/**
 * Returns Vedic Weekday index (0=Sun..6=Sat) at the Sunrise preceding jd.
 */
function getVedicWeekdayIndex(jd: number, lat: number, lon: number, tzOffset: number): {
  weekdayIdx: number;
  hoursSinceSunrise: number;
  dayDurationHours: number;
  nightDurationHours: number;
  isDaytime: boolean;
  sunriseLocal: number;
  sunsetLocal: number;
  solarNoonLocal: number;
} {
  // Local Julian Day integer at midnight
  const localJD = jd + tzOffset / 24;
  const localDayFloor = Math.floor(localJD + 0.5); // JDN at local date
  const localHour = (localJD + 0.5 - localDayFloor) * 24;

  const cycle = computeSolarDayCycle(jd, lat, lon, tzOffset);
  // Gregorian/Julian weekday: JD 0.5 (Jan 1, -4712) was Monday (1). Formula: (floor(jd+0.5)+1) % 7 -> 0=Sun
  let weekdayIdx = (localDayFloor + 1) % 7;
  let hoursSinceSunrise = localHour - cycle.sunriseLocal;
  if (hoursSinceSunrise < 0) {
    weekdayIdx = (weekdayIdx + 6) % 7;
    hoursSinceSunrise += 24;
  }

  const isDaytime = localHour >= cycle.sunriseLocal && localHour < cycle.sunsetLocal;
  return {
    weekdayIdx,
    hoursSinceSunrise,
    dayDurationHours: cycle.dayDurationHours,
    nightDurationHours: cycle.nightDurationHours,
    isDaytime,
    sunriseLocal: cycle.sunriseLocal,
    sunsetLocal: cycle.sunsetLocal,
    solarNoonLocal: cycle.solarNoonLocal,
  };
}

/**
 * Exact 7 Divisional Chart (Saptavarga) sign index [0..11] computations per BPHS.
 */
function getVargaSign(deg: number, varga: 1 | 2 | 3 | 7 | 9 | 12 | 30): number {
  const d = norm360(deg);
  const sign = Math.floor(d / 30);
  const inSign = d % 30;
  const isOdd = sign % 2 === 0; // 0=Aries is odd sign (1st)

  switch (varga) {
    case 1:
      return sign;
    case 2: // Parashari Hora: Sun (Leo=4), Moon (Cancer=3)
      return isOdd ? (inSign < 15 ? 4 : 3) : inSign < 15 ? 3 : 4;
    case 3: // Drekkana: 1st, 5th, 9th
      return (sign + Math.floor(inSign / 10) * 4) % 12;
    case 7: {
      // Saptamsha: Odd starts from same sign, Even starts from 7th sign
      const part = Math.floor(inSign / (30 / 7));
      const start = isOdd ? sign : (sign + 6) % 12;
      return (start + part) % 12;
    }
    case 9: // Navamsha
      return Math.floor(d / (30 / 9)) % 12;
    case 12: // Dwadasamsha
      return (sign + Math.floor(inSign / 2.5)) % 12;
    case 30: {
      // Parashari Trimshamsha
      if (isOdd) {
        if (inSign < 5) return 0; // Mars (Aries)
        if (inSign < 10) return 10; // Saturn (Aquarius)
        if (inSign < 18) return 8; // Jupiter (Sagittarius)
        if (inSign < 25) return 2; // Mercury (Gemini)
        return 6; // Venus (Libra)
      }
      if (inSign < 5) return 1; // Venus (Taurus)
      if (inSign < 12) return 5; // Mercury (Virgo)
      if (inSign < 20) return 11; // Jupiter (Pisces)
      if (inSign < 25) return 9; // Saturn (Capricorn)
      return 7; // Mars (Scorpio)
    }
  }
}

/**
 * BPHS Saptavargaja Bala using Panchadha Maitri (Naisargika + Tatkalika friendship).
 */
function computeSaptavargajaBala(
  pid: SevenPlanetId,
  degMap: Record<SevenPlanetId, number>
): number {
  const planetDeg = degMap[pid];
  const rashiSign = getSignZero(planetDeg);
  const inSign = norm360(planetDeg) % 30;

  // Tatkalika Maitri (D1 sign distance 2,3,4,10,11,12 = Friend +1; else Enemy -1)
  const getCombinedMaitri = (other: SevenPlanetId): number => {
    if (other === pid) return 2;
    const otherSign = getSignZero(degMap[other]);
    const dist = ((otherSign - rashiSign + 12) % 12) + 1;
    const tatkalika = [2, 3, 4, 10, 11, 12].includes(dist) ? 1 : -1;
    return NAISARGIKA_MAITRI[pid][other] + tatkalika; // range -2..+2
  };

  const scoreForVarga = (varga: 1 | 2 | 3 | 7 | 9 | 12 | 30): number => {
    const vSign = getVargaSign(planetDeg, varga);

    // Moolatrikona applies strictly in Rashi (D1)
    if (varga === 1) {
      const mt = MOOLATRIKONA_SPAN[pid];
      if (vSign === mt.sign && inSign >= mt.start && inSign <= mt.end) {
        return 45.0;
      }
    }

    if (OWN_SIGNS[pid].includes(vSign)) {
      return 30.0;
    }

    const lord = SIGN_LORDS_ZERO[vSign];
    const rel = getCombinedMaitri(lord);
    if (rel >= 2) return 22.5;   // Adhi Mitra
    if (rel === 1) return 15.0;  // Mitra
    if (rel === 0) return 7.5;   // Sama
    if (rel === -1) return 3.75; // Shatru
    return 1.875;                // Adhi Shatru
  };

  return (
    scoreForVarga(1) +
    scoreForVarga(2) +
    scoreForVarga(3) +
    scoreForVarga(7) +
    scoreForVarga(9) +
    scoreForVarga(12) +
    scoreForVarga(30)
  );
}

/**
 * Exact BPHS Drik Bala Aspect Function V(angle) in [0..60] Virupas + Special Aspects.
 */
function computeAspectVirupas(aspecter: SevenPlanetId, diffDeg: number): number {
  const d = norm360(diffDeg);
  let base = 0;
  if (d >= 30 && d < 60) base = (d - 30) / 2;
  else if (d >= 60 && d < 90) base = 15 + (d - 60);
  else if (d >= 90 && d < 120) base = 45 - (d - 90) / 2;
  else if (d >= 120 && d < 150) base = 30 - (d - 120);
  else if (d >= 150 && d < 180) base = (d - 150) * 2;
  else if (d >= 180 && d < 300) base = (300 - d) / 2;

  // Special BPHS Drishti additions (Saturn 3/10, Jupiter 5/9, Mars 4/8)
  let special = 0;
  if (aspecter === 'saturn' && ((d >= 60 && d < 90) || (d >= 270 && d < 300))) {
    special = 45;
  } else if (aspecter === 'jupiter' && ((d >= 120 && d < 150) || (d >= 240 && d < 270))) {
    special = 30;
  } else if (aspecter === 'mars' && ((d >= 90 && d < 120) || (d >= 210 && d < 240))) {
    special = 15;
  }

  return Math.min(60, base + special);
}

/**
 * Computes Mean Planetary Longitudes for J2000 T to calculate accurate BPHS Chesta Kendra.
 */
function getMeanLongitudes(jd: number): Record<SevenPlanetId, number> {
  const T = (jd - 2451545.0) / 36525;
  const ayan = getLahiriAyanamsha(jd);
  return {
    sun: norm360(280.46646 + 36000.76983 * T - ayan),
    moon: norm360(218.3165 + 481267.8813 * T - ayan),
    mars: norm360(355.45332 + 19140.30268 * T - ayan),
    mercury: norm360(252.25084 + 149472.67411 * T - ayan),
    jupiter: norm360(34.40438 + 3034.74612 * T - ayan),
    venus: norm360(181.97973 + 58517.81538 * T - ayan),
    saturn: norm360(49.94432 + 1222.49362 * T - ayan),
  };
}

/**
 * Full BPHS Chapter 27 Six-Fold Planetary Strength (Shadbala) Calculator.
 */
export function computeBphsShadbala(
  planets: Planet[],
  ascendantDegree: number,
  birthTimeStr: string = '08:30',
  birthDateStr: string = '1998-05-15',
  latitude: number = 18.97,
  longitude: number = 72.83
): Record<ClassicalPlanetId, ShadbalaSummary> {
  const degMap = {} as Record<SevenPlanetId, number>;
  let rahuDeg = 326.1;
  let ketuDeg = 146.1;

  for (const p of planets) {
    if (p.id === 'rahu') rahuDeg = norm360(p.currentDegree);
    else if (p.id === 'ketu') ketuDeg = norm360(p.currentDegree);
    else degMap[p.id] = norm360(p.currentDegree);
  }
  for (const gid of SEVEN_GRAHAS) {
    if (degMap[gid] === undefined) degMap[gid] = 0;
  }

  const { jd, tzOffset, localHours } = getJulianDayForBirth(
    birthDateStr,
    birthTimeStr,
    latitude,
    longitude
  );
  const ayanamsha = getLahiriAyanamsha(jd);
  const mcDeg = calculateSiderealMC(jd, longitude);
  const cusp1 = norm360(ascendantDegree);
  const cusp7 = norm360(cusp1 + 180);
  const cusp10 = norm360(mcDeg);
  const cusp4 = norm360(cusp10 + 180);

  const solarCtx = getVedicWeekdayIndex(jd, latitude, longitude, tzOffset);
  const varaLord = WEEKDAY_LORDS[solarCtx.weekdayIdx];

  // Hora Lord (24 equal or seasonal hours starting at sunrise)
  const horaDuration = solarCtx.isDaytime
    ? solarCtx.dayDurationHours / 12
    : solarCtx.nightDurationHours / 12;
  const elapsedInHalf = solarCtx.isDaytime
    ? solarCtx.hoursSinceSunrise
    : solarCtx.hoursSinceSunrise - solarCtx.dayDurationHours;
  const horaIndexOffset =
    (solarCtx.isDaytime ? 0 : 12) + Math.max(0, Math.min(11, Math.floor(elapsedInHalf / horaDuration)));
  const startHoraIdx = HORA_CYCLE.indexOf(varaLord);
  const horaLord = HORA_CYCLE[(startHoraIdx + horaIndexOffset) % 7];

  // Tribhaga Bala active lord
  let tribhagaLord: SevenPlanetId;
  if (solarCtx.isDaytime) {
    const frac = solarCtx.hoursSinceSunrise / solarCtx.dayDurationHours;
    tribhagaLord = frac < 1 / 3 ? 'mercury' : frac < 2 / 3 ? 'sun' : 'saturn';
  } else {
    const frac = (solarCtx.hoursSinceSunrise - solarCtx.dayDurationHours) / solarCtx.nightDurationHours;
    tribhagaLord = frac < 1 / 3 ? 'moon' : frac < 2 / 3 ? 'venus' : 'mars';
  }

  // Abda (Mesha Sankranti) & Masa (Current Solar Month Sankranti) Lords
  const { sidSun } = getSiderealSunAtJD(jd);
  const currentMonthStartDeg = Math.floor(sidSun / 30) * 30;
  const abdaJD = findPreviousSunCrossingJD(jd, 0);
  const masaJD = findPreviousSunCrossingJD(jd, currentMonthStartDeg);
  const abdaLord = WEEKDAY_LORDS[getVedicWeekdayIndex(abdaJD, latitude, longitude, tzOffset).weekdayIdx];
  const masaLord = WEEKDAY_LORDS[getVedicWeekdayIndex(masaJD, latitude, longitude, tzOffset).weekdayIdx];

  // Paksha Angle (0..180)
  const sunDeg = degMap.sun;
  const moonDeg = degMap.moon;
  const moonSunDiff = norm360(moonDeg - sunDeg);
  const pakshaAngle = moonSunDiff <= 180 ? moonSunDiff : 360 - moonSunDiff;

  // Natonnata (distance from local solar noon)
  const diffFromNoon = Math.abs(((localHours - solarCtx.solarNoonLocal + 36) % 24) - 12);
  const diurnalRatio = Math.max(0, Math.min(1, 1 - diffFromNoon / 12)); // 1 at noon, 0 at midnight

  // Determine natural benefic/malefic status of Moon (Paksha > 60) & Mercury (non-malefic association)
  const isMoonBenefic = pakshaAngle >= 60;
  const isMercuryAfflicted = (['sun', 'mars', 'saturn'] as SevenPlanetId[]).some(
    (m) => angularDist(degMap.mercury, degMap[m]) <= 12
  );
  const isMercuryBenefic = !isMercuryAfflicted;

  const meanLongs = getMeanLongitudes(jd);

  // Raw component accumulators before Yuddha Bala adjustment
  const rawComponents = {} as Record<
    SevenPlanetId,
    {
      sthana: number;
      dig: number;
      kala: number;
      cheshta: number;
      naisargika: number;
      drik: number;
    }
  >;

  for (const pid of SEVEN_GRAHAS) {
    const deg = degMap[pid];
    const rashiZero = getSignZero(deg);
    const navZero = getVargaSign(deg, 9);
    const inSign = deg % 30;
    const house = getHouse(deg, ascendantDegree);

    // -----------------------------------------------------------------------
    // 1. STHANA BALA = Uchcha + Saptavargaja + Ojayugma + Kendradi + Drekkana
    // -----------------------------------------------------------------------
    const debilDeg = norm360(EXALTATION_DEG[pid] + 180);
    const uchchaBala = (angularDist(deg, debilDeg) / 180) * 60;

    const saptavargajaBala = computeSaptavargajaBala(pid, degMap);

    const isFemale = pid === 'moon' || pid === 'venus';
    const rashiMatches = isFemale ? rashiZero % 2 === 1 : rashiZero % 2 === 0;
    const navMatches = isFemale ? navZero % 2 === 1 : navZero % 2 === 0;
    const ojayugmaBala = (rashiMatches ? 15 : 0) + (navMatches ? 15 : 0);

    const kendradiBala = [1, 4, 7, 10].includes(house)
      ? 60
      : [2, 5, 8, 11].includes(house)
        ? 30
        : 15;

    const decan = Math.floor(inSign / 10); // 0, 1, 2
    let drekkanaBala = 0;
    if ((pid === 'sun' || pid === 'mars' || pid === 'jupiter') && decan === 0) drekkanaBala = 15;
    else if ((pid === 'mercury' || pid === 'saturn') && decan === 1) drekkanaBala = 15;
    else if ((pid === 'moon' || pid === 'venus') && decan === 2) drekkanaBala = 15;

    const sthanaBala = uchchaBala + saptavargajaBala + ojayugmaBala + kendradiBala + drekkanaBala;

    // -----------------------------------------------------------------------
    // 2. DIG BALA (exact distance from zero-strength Bhava cusp)
    // -----------------------------------------------------------------------
    let zeroCusp = cusp4;
    if (pid === 'sun' || pid === 'mars') zeroCusp = cusp4;
    else if (pid === 'moon' || pid === 'venus') zeroCusp = cusp10;
    else if (pid === 'mercury' || pid === 'jupiter') zeroCusp = cusp7;
    else if (pid === 'saturn') zeroCusp = cusp1;

    const digBala = (angularDist(deg, zeroCusp) / 180) * 60;

    // -----------------------------------------------------------------------
    // 3. KALA BALA = Natonnata + Paksha + Tribhaga + Abda/Masa/Vara/Hora + Ayana
    // -----------------------------------------------------------------------
    let natonnataBala = 60;
    if (pid === 'sun' || pid === 'jupiter' || pid === 'venus') {
      natonnataBala = 60 * diurnalRatio;
    } else if (pid === 'moon' || pid === 'mars' || pid === 'saturn') {
      natonnataBala = 60 * (1 - diurnalRatio);
    }

    const isNaturalBeneficForPaksha =
      pid === 'jupiter' || pid === 'venus' || pid === 'moon' || (pid === 'mercury' && isMercuryBenefic);
    const pakshaBase = isNaturalBeneficForPaksha
      ? (pakshaAngle / 180) * 60
      : ((180 - pakshaAngle) / 180) * 60;

    const tribhagaBala = pid === 'jupiter' || pid === tribhagaLord ? 60 : 0;
    const abdaBala = pid === abdaLord ? 15 : 0;
    const masaBala = pid === masaLord ? 30 : 0;
    const varaBala = pid === varaLord ? 45 : 0;
    const horaBala = pid === horaLord ? 60 : 0;

    // Ayana Bala from Tropical Declination (Kranti)
    const tropDeg = norm360(deg + ayanamsha);
    const sinDecl = Math.sin(OBLIQUITY_DEG * DEG2RAD) * Math.sin(tropDeg * DEG2RAD);
    const declDeg = Math.asin(Math.max(-1, Math.min(1, sinDecl))) * RAD2DEG;
    let ayanaBase = 30;
    if (pid === 'sun' || pid === 'mars' || pid === 'jupiter' || pid === 'venus') {
      ayanaBase = ((OBLIQUITY_DEG + declDeg) / (2 * OBLIQUITY_DEG)) * 60;
    } else if (pid === 'moon' || pid === 'saturn') {
      ayanaBase = ((OBLIQUITY_DEG - declDeg) / (2 * OBLIQUITY_DEG)) * 60;
    } else {
      // Mercury strong in both northern & southern declination
      ayanaBase = ((OBLIQUITY_DEG + Math.abs(declDeg)) / (2 * OBLIQUITY_DEG)) * 60;
    }

    const kalaBala =
      natonnataBala +
      pakshaBase +
      tribhagaBala +
      abdaBala +
      masaBala +
      varaBala +
      horaBala +
      ayanaBase;

    // -----------------------------------------------------------------------
    // 4. CHESHTA BALA (BPHS / Surya Siddhanta Chesta Kendra)
    //    Sun = Ayana Bala (completing Sun's doubled Ayana); Moon = Paksha Bala (completing doubled Paksha)
    // -----------------------------------------------------------------------
    let cheshtaBala = 30;
    if (pid === 'sun') {
      cheshtaBala = ayanaBase;
    } else if (pid === 'moon') {
      cheshtaBala = pakshaBase;
    } else {
      const seeghrocca = pid === 'mercury' || pid === 'venus' ? meanLongs[pid] : meanLongs.sun;
      const madhya = pid === 'mercury' || pid === 'venus' ? meanLongs.sun : meanLongs[pid];
      // Circular midpoint between Madhya (mean) & Sphuta (true)
      let halfArc = norm360(deg - madhya);
      if (halfArc > 180) halfArc -= 360;
      const avgLong = norm360(madhya + halfArc / 2);
      const chestaKendra = angularDist(seeghrocca, avgLong);
      cheshtaBala = (chestaKendra / 180) * 60;
    }

    // -----------------------------------------------------------------------
    // 5. NAISARGIKA BALA
    // -----------------------------------------------------------------------
    const naisargikaBala = NAISARGIKA_BALA[pid];

    // -----------------------------------------------------------------------
    // 6. DRIK BALA (Quarter of net benefic minus malefic aspects received)
    // -----------------------------------------------------------------------
    let netAspect = 0;
    for (const aspecter of SEVEN_GRAHAS) {
      if (aspecter === pid) continue;
      const diff = norm360(deg - degMap[aspecter]);
      const aspVal = computeAspectVirupas(aspecter, diff);
      const isAspBenefic =
        aspecter === 'jupiter' ||
        aspecter === 'venus' ||
        (aspecter === 'moon' && isMoonBenefic) ||
        (aspecter === 'mercury' && isMercuryBenefic);
      netAspect += isAspBenefic ? aspVal : -aspVal;
    }
    const drikBala = netAspect / 4;

    rawComponents[pid] = {
      sthana: sthanaBala,
      dig: digBala,
      kala: kalaBala,
      cheshta: cheshtaBala,
      naisargika: naisargikaBala,
      drik: drikBala,
    };
  }

  // Yuddha Bala (Planetary War between Mars, Mercury, Jupiter, Venus, Saturn within 1 deg)
  const warPlanets: SevenPlanetId[] = ['mars', 'mercury', 'jupiter', 'venus', 'saturn'];
  for (let i = 0; i < warPlanets.length; i++) {
    for (let j = i + 1; j < warPlanets.length; j++) {
      const p1 = warPlanets[i];
      const p2 = warPlanets[j];
      if (angularDist(degMap[p1], degMap[p2]) <= 1.0) {
        const s1 = rawComponents[p1].sthana + rawComponents[p1].dig + rawComponents[p1].kala;
        const s2 = rawComponents[p2].sthana + rawComponents[p2].dig + rawComponents[p2].kala;
        const diffWar = Math.abs(s1 - s2);
        // Winner (higher sidereal longitude / northernmost approximation when exact beta unavailable -> lower deg in zodiac retrograde or higher brightness)
        if (degMap[p1] >= degMap[p2]) {
          rawComponents[p1].kala += diffWar / 2;
          rawComponents[p2].kala -= diffWar / 2;
        } else {
          rawComponents[p2].kala += diffWar / 2;
          rawComponents[p1].kala -= diffWar / 2;
        }
      }
    }
  }

  const summaries = {} as Record<ClassicalPlanetId, ShadbalaSummary>;
  for (const pid of SEVEN_GRAHAS) {
    const c = rawComponents[pid];
    const totalVirupas = Math.max(60, c.sthana + c.dig + c.kala + c.cheshta + c.naisargika + c.drik);
    const req = BPHS_MIN_VIRUPAS[pid];
    summaries[pid] = {
      planet: pid,
      label: PLANET_DISPLAY_LABELS[pid],
      sthanaBala: roundTo(c.sthana, 1),
      digBala: roundTo(c.dig, 1),
      kalaBala: roundTo(c.kala, 1),
      cheshtaBala: roundTo(c.cheshta, 1),
      naisargikaBala: roundTo(c.naisargika, 1),
      drikBala: roundTo(c.drik, 1),
      actualVirupas: roundTo(totalVirupas, 2),
      actualRupas: roundTo(totalVirupas / 60, 2),
      bphsRequiredVirupas: req,
      bphsRequiredRupas: roundTo(req / 60, 2),
      normalizedRatio: roundTo(totalVirupas / req, 4),
    };
  }

  // Rahu & Ketu derived from sign dispositor Shadbala + nodal placement (Kendra/Upachaya/Exaltation)
  for (const nodeId of ['rahu', 'ketu'] as const) {
    const deg = nodeId === 'rahu' ? rahuDeg : ketuDeg;
    const signZero = getSignZero(deg);
    const house = getHouse(deg, ascendantDegree);
    const dispositor = SIGN_LORDS_ZERO[signZero];
    const disp = summaries[dispositor];

    const uchchaNode = (angularDist(deg, norm360(EXALTATION_DEG[nodeId] + 180)) / 180) * 60;
    const kendraNode = [1, 4, 7, 10].includes(house) ? 60 : [3, 6, 11].includes(house) ? 45 : 22.5;
    const sthanaNode = disp.sthanaBala * 0.55 + uchchaNode + kendraNode;
    const digNode = disp.digBala;
    const kalaNode = disp.kalaBala * 0.8;
    const cheshtaNode = 45; // Nodes are always retrograde/swift
    const naisargikaNode = 17.14;
    const drikNode = disp.drikBala;

    const req = BPHS_MIN_VIRUPAS[nodeId];
    const totalNode = Math.max(120, sthanaNode + digNode + kalaNode + cheshtaNode + naisargikaNode + drikNode);

    summaries[nodeId] = {
      planet: nodeId,
      label: PLANET_DISPLAY_LABELS[nodeId],
      sthanaBala: roundTo(sthanaNode, 1),
      digBala: roundTo(digNode, 1),
      kalaBala: roundTo(kalaNode, 1),
      cheshtaBala: roundTo(cheshtaNode, 1),
      naisargikaBala: roundTo(naisargikaNode, 1),
      drikBala: roundTo(drikNode, 1),
      actualVirupas: roundTo(totalNode, 2),
      actualRupas: roundTo(totalNode / 60, 2),
      bphsRequiredVirupas: req,
      bphsRequiredRupas: roundTo(req / 60, 2),
      normalizedRatio: roundTo(totalNode / req, 4),
    };
  }

  return summaries;
}

function buildHouseInfluenceMatrix(
  planets: Planet[],
  ascendantDegree: number
): {
  matrix: Record<ClassicalPlanetId, Record<number, number>>;
  houseLords: Record<number, ClassicalPlanetId>;
} {
  const ascSignZero = getSignZero(ascendantDegree);
  const houseLords: Record<number, ClassicalPlanetId> = {};
  for (let h = 1; h <= 12; h++) {
    houseLords[h] = SIGN_LORDS_ZERO[(ascSignZero + h - 1) % 12];
  }

  const posMap: Partial<Record<ClassicalPlanetId, number>> = {};
  for (const p of planets) {
    posMap[p.id] = getHouse(p.currentDegree, ascendantDegree);
  }

  const matrix = {} as Record<ClassicalPlanetId, Record<number, number>>;

  for (const pid of Object.values(CODE_TO_PLANET)) {
    const weights: Record<number, number> = {};
    for (let h = 1; h <= 12; h++) {
      weights[h] = 0.08;
      if (houseLords[h] === pid) {
        weights[h] += 0.65;
      }
    }

    const occ = posMap[pid] ?? 1;
    weights[occ] += 0.55;
    weights[((occ - 1 + 6) % 12) + 1] += 0.35; // 7th aspect

    if (pid === 'mars') {
      weights[((occ - 1 + 3) % 12) + 1] += 0.32;
      weights[((occ - 1 + 7) % 12) + 1] += 0.32;
    } else if (pid === 'jupiter' || pid === 'rahu' || pid === 'ketu') {
      weights[((occ - 1 + 4) % 12) + 1] += 0.38;
      weights[((occ - 1 + 8) % 12) + 1] += 0.38;
    } else if (pid === 'saturn') {
      weights[((occ - 1 + 2) % 12) + 1] += 0.30;
      weights[((occ - 1 + 9) % 12) + 1] += 0.32;
    }

    for (const kh of KARAKA_HOUSES[pid] ?? []) {
      weights[kh] += 0.22;
    }

    for (let h = 1; h <= 12; h++) {
      weights[h] = Math.min(1.35, weights[h]);
    }

    matrix[pid] = weights;
  }

  return { matrix, houseLords };
}

function computeSlowTransitRashi(baseDeg: number, birthTs: number, ts: number, orbitalYears: number): number {
  const elapsedYears = (ts - birthTs) / SECONDS_PER_YEAR;
  const retroHarmonic = 4.2 * Math.sin(2 * Math.PI * elapsedYears);
  const deg = norm360(baseDeg + (elapsedYears / orbitalYears) * 360 + retroHarmonic);
  return getRashi(deg);
}

/**
 * Builds the complete 120-year (or zoomed window) Bhagyarekha time-series JSON payload.
 */
export function computeBhagyarekhaTrajectory(req: BhagyarekhaRequest): BhagyarekhaPayload {
  const windowStartYear = Math.max(0, Math.min(119.5, req.windowStartYear ?? 0));
  const windowEndYear = Math.max(windowStartYear + 0.5, Math.min(120, req.windowEndYear ?? 120));
  const sampleCount = Math.max(60, Math.min(600, req.sampleCount ?? 300));

  const moonPlanet = req.planets.find((p) => p.id === 'moon');
  const moonDeg = moonPlanet?.currentDegree ?? 65.5;
  const jupBirthDeg = req.planets.find((p) => p.id === 'jupiter')?.currentDegree ?? 72.4;
  const satBirthDeg = req.planets.find((p) => p.id === 'saturn')?.currentDegree ?? 342.6;

  const dasha =
    req.dashaStructure ??
    generateVimshottariDasha(
      req.birthDate,
      req.birthTime,
      moonDeg,
      req.seekerName,
      req.latitude,
      req.longitude
    );

  const birthTs = dasha.b;
  const shadbalaMap = computeBphsShadbala(
    req.planets,
    req.ascendantDegree,
    req.birthTime,
    req.birthDate,
    req.latitude,
    req.longitude
  );
  const { matrix: influenceMatrix, houseLords } = buildHouseInfluenceMatrix(req.planets, req.ascendantDegree);

  const ascRashi = getRashi(req.ascendantDegree);
  const moonRashi = getRashi(moonDeg);

  const mahadashaBands: MahadashaBand[] = dasha.m.map((m) => {
    const startAge = roundTo(Math.max(0, (m.s - birthTs) / SECONDS_PER_YEAR), 2);
    const endAge = roundTo(Math.min(120, (m.e - birthTs) / SECONDS_PER_YEAR), 2);
    return {
      planetCode: m.p,
      planetId: CODE_TO_PLANET[m.p],
      startAge,
      endAge,
      startIso: new Date(Math.max(birthTs, m.s) * 1000).toISOString().split('T')[0],
      endIso: new Date(Math.min(birthTs + 120 * SECONDS_PER_YEAR, m.e) * 1000).toISOString().split('T')[0],
      color: MAHADASHA_COLORS[m.p] ?? '#94A3B8',
    };
  });

  const spanYears = windowEndYear - windowStartYear;
  const granularity: 'macro' | 'meso' | 'micro' =
    spanYears > 40 ? 'macro' : spanYears > 8 ? 'meso' : 'micro';

  const startTs = birthTs + windowStartYear * SECONDS_PER_YEAR;
  const endTs = birthTs + windowEndYear * SECONDS_PER_YEAR;
  const stepSec = (endTs - startTs) / (sampleCount - 1);

  const series: HouseTrajectoryPoint[] = [];
  const rawEvents: TransitEventMarker[] = [];
  let prevHouses: Record<number, number> | null = null;
  const lastEventAgeByHouse: Record<number, number> = {};

  for (let i = 0; i < sampleCount; i++) {
    const ts = startTs + i * stepSec;
    const ageYears = roundTo((ts - birthTs) / SECONDS_PER_YEAR, 3);
    const dateObj = new Date(ts * 1000);
    const isoDate = dateObj.toISOString().split('T')[0];
    const yearLabel =
      spanYears <= 3
        ? `${dateObj.getUTCFullYear()}-${String(dateObj.getUTCMonth() + 1).padStart(2, '0')}`
        : `${dateObj.getUTCFullYear()}`;

    const active = getActiveDashaAt(dasha, ts);
    const mdCode: PlanetCode = active.mahadasha?.p ?? 'Su';
    const adCode: PlanetCode = active.antardasha?.p ?? mdCode;
    const pdCode: PlanetCode = active.pratyantardasha?.p ?? adCode;

    const mdPid = CODE_TO_PLANET[mdCode];
    const adPid = CODE_TO_PLANET[adCode];
    const pdPid = CODE_TO_PLANET[pdCode];

    const jupRashi = computeSlowTransitRashi(jupBirthDeg, birthTs, ts, 11.862);
    const satRashi = computeSlowTransitRashi(satBirthDeg, birthTs, ts, 29.457);

    const jupHouse = ((jupRashi - ascRashi + 12) % 12) + 1;
    const satHouse = ((satRashi - ascRashi + 12) % 12) + 1;
    const jupFromMoon = ((jupRashi - moonRashi + 12) % 12) + 1;
    const satFromMoon = ((satRashi - moonRashi + 12) % 12) + 1;

    const jupAspectSet = new Set<number>([
      jupHouse,
      ((jupHouse - 1 + 4) % 12) + 1,
      ((jupHouse - 1 + 6) % 12) + 1,
      ((jupHouse - 1 + 8) % 12) + 1,
    ]);
    const satAspectSet = new Set<number>([
      satHouse,
      ((satHouse - 1 + 2) % 12) + 1,
      ((satHouse - 1 + 6) % 12) + 1,
      ((satHouse - 1 + 9) % 12) + 1,
    ]);

    const doubleTransitHouses: number[] = [];
    for (let h = 1; h <= 12; h++) {
      if (jupAspectSet.has(h) && satAspectSet.has(h)) {
        doubleTransitHouses.push(h);
      }
    }

    const hVals: Record<number, number> = {};
    for (let h = 1; h <= 12; h++) {
      const lordRatio = shadbalaMap[houseLords[h]].normalizedRatio;

      const mdTerm = shadbalaMap[mdPid].normalizedRatio * (0.62 + 0.48 * influenceMatrix[mdPid][h]);
      const adTerm = shadbalaMap[adPid].normalizedRatio * (0.62 + 0.48 * influenceMatrix[adPid][h]);
      const pdTerm = shadbalaMap[pdPid].normalizedRatio * (0.62 + 0.48 * influenceMatrix[pdPid][h]);
      const dashaComposite = 0.50 * mdTerm + 0.30 * adTerm + 0.20 * pdTerm;

      let transitMod = 0;
      if (jupAspectSet.has(h)) {
        transitMod += [2, 5, 7, 9, 11].includes(jupFromMoon) ? 0.14 : 0.08;
      }
      if (satAspectSet.has(h)) {
        transitMod += [3, 6, 11].includes(satFromMoon) ? 0.09 : -0.06;
      }
      if (doubleTransitHouses.includes(h)) {
        transitMod += 0.12;
      }

      const rawVal = 0.34 * lordRatio + 0.66 * dashaComposite + transitMod;
      hVals[h] = roundTo(Math.max(0.25, Math.min(2.4, rawVal)), 4);
    }

    series.push({
      timestamp: Math.floor(ts),
      isoDate,
      yearLabel,
      ageYears,
      md: mdCode,
      ad: adCode,
      pd: pdCode,
      jupiterRashi: jupRashi,
      jupiterHouse: jupHouse,
      saturnRashi: satRashi,
      saturnHouse: satHouse,
      doubleTransitHouses,
      baseline: 1.0,
      h1: hVals[1],
      h2: hVals[2],
      h3: hVals[3],
      h4: hVals[4],
      h5: hVals[5],
      h6: hVals[6],
      h7: hVals[7],
      h8: hVals[8],
      h9: hVals[9],
      h10: hVals[10],
      h11: hVals[11],
      h12: hVals[12],
    });

    if (prevHouses !== null) {
      for (let h = 1; h <= 12; h++) {
        const crossedUp = prevHouses[h] < 1.0 && hVals[h] >= 1.0;
        const transitTriggered = jupAspectSet.has(h) || satAspectSet.has(h);
        const lastAge = lastEventAgeByHouse[h] ?? -99;
        const minGap = spanYears > 20 ? 1.5 : 0.25;

        if (crossedUp && transitTriggered && ageYears - lastAge >= minGap) {
          const def = BHAVA_DEFINITIONS[h - 1];
          const isDt = doubleTransitHouses.includes(h);
          const triggerParts: string[] = [];
          if (jupAspectSet.has(h)) {
            triggerParts.push(`Jupiter in ${RASHI_SHORT_NAMES[jupRashi - 1]} (H${jupHouse})`);
          }
          if (satAspectSet.has(h)) {
            triggerParts.push(`Saturn in ${RASHI_SHORT_NAMES[satRashi - 1]} (H${satHouse})`);
          }
          const triggerText = triggerParts.join(' + ');
          lastEventAgeByHouse[h] = ageYears;

          rawEvents.push({
            id: `evt-h${h}-${Math.floor(ts)}`,
            timestamp: Math.floor(ts),
            isoDate,
            ageYears,
            house: h,
            houseKey: def.key,
            houseLabel: `${def.code} ${def.sanskrit} (${def.domain})`,
            peakRatio: hVals[h],
            crossingFrom: prevHouses[h],
            dashaLabel: `${mdCode}/${adCode}/${pdCode}`,
            transitTrigger: triggerText,
            isDoubleTransit: isDt,
            summary: `${def.code} crossed 1.00x threshold (${prevHouses[h].toFixed(2)}x to ${hVals[h].toFixed(2)}x) under ${mdCode}-${adCode}-${pdCode} with ${triggerText}.`,
          });
        }
      }
    }

    prevHouses = hVals;
  }

  rawEvents.sort((a, b) => {
    if (a.isDoubleTransit !== b.isDoubleTransit) return a.isDoubleTransit ? -1 : 1;
    return b.peakRatio - a.peakRatio;
  });
  const eventMarkers = rawEvents.slice(0, 24).sort((a, b) => a.timestamp - b.timestamp);

  return {
    seekerName: req.seekerName,
    birthTimestamp: birthTs,
    baselineThreshold: 1.0,
    windowStartYear,
    windowEndYear,
    granularity,
    shadbala: Object.values(shadbalaMap),
    mahadashaBands,
    series,
    eventMarkers,
  };
}

export function getDashaOrderSummary(): { code: PlanetCode; years: number }[] {
  return DASHA_LORDS_ORDER.map((code) => ({ code, years: DASHA_YEARS[code] }));
}
