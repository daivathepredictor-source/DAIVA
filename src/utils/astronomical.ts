import { NAKSHATRAS, RASHIS } from '../data/vedicData';
import { Nakshatra, Rashi, Planet, TransitInfo } from '../types';

/**
 * Converts polar coordinates (angle in degrees, radius) to Cartesian (x, y) relative to center (cx, cy)
 */
export function polarToCartesian(
  cx: number,
  cy: number,
  radius: number,
  angleInDegrees: number
) {
  // SVG standard 0 degree is usually at 3 o'clock.
  // In astrolabes, 0 degree (0° Aries) is typically at 12 o'clock or 9 o'clock.
  // Let's align 0° Aries at top (-90 degrees offset in standard SVG math).
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;

  return {
    x: cx + radius * Math.cos(angleInRadians),
    y: cy + radius * Math.sin(angleInRadians),
  };
}

/**
 * Generates an SVG arc path string between startAngle and endAngle
 */
export function describeArc(
  x: number,
  y: number,
  radius: number,
  startAngle: number,
  endAngle: number
) {
  const start = polarToCartesian(x, y, radius, endAngle);
  const end = polarToCartesian(x, y, radius, startAngle);

  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';

  const d = [
    'M',
    start.x,
    start.y,
    'A',
    radius,
    radius,
    0,
    largeArcFlag,
    0,
    end.x,
    end.y,
  ].join(' ');

  return d;
}

/**
 * Finds Rashi, Nakshatra, and Pada for a given 0-360° degree
 */
export function calculateTransitInfo(planet: Planet): TransitInfo {
  // Normalize degree to 0..360
  const normalizedDegree = ((planet.currentDegree % 360) + 360) % 360;

  // Find Rashi
  const rashiIndex = Math.floor(normalizedDegree / 30);
  const rashi = RASHIS[Math.min(rashiIndex, 11)];
  const degreeInSign = normalizedDegree % 30;

  // Find Nakshatra (360 / 27 = 13.33333 degrees per Nakshatra)
  const nakshatraLength = 360 / 27;
  const nakshatraIndex = Math.floor(normalizedDegree / nakshatraLength);
  const nakshatra = NAKSHATRAS[Math.min(nakshatraIndex, 26)];

  // Calculate Pada (1 Nakshatra = 4 Padas, so 3.3333 degrees per Pada)
  const degreeInNakshatra = normalizedDegree % nakshatraLength;
  const pada = Math.floor(degreeInNakshatra / (nakshatraLength / 4)) + 1;

  // House calculation (1-12 based on Rashi ID)
  const house = rashi.id;

  const transitMeaning = `${planet.vedicName} transits ${rashi.sanskritName} (${rashi.name}) in ${nakshatra.name} Nakshatra (Pada ${pada}).`;

  return {
    planet,
    rashi,
    nakshatra,
    degreeInSign: parseFloat(degreeInSign.toFixed(6)),
    pada,
    house,
    transitMeaning,
  };
}

/**
 * Formats degrees into 100% accurate DMS (Degrees, Minutes, Seconds) format
 */
export function formatDMS(deg: number): string {
  if (typeof deg !== 'number' || isNaN(deg)) return `0° 00' 00"`;
  const norm = ((deg % 30) + 30) % 30;
  let d = Math.floor(norm);
  let minFloat = (norm - d) * 60;
  let m = Math.floor(minFloat);
  let secFloat = (minFloat - m) * 60;
  let s = Math.round(secFloat);

  if (s >= 60) {
    s = 0;
    m += 1;
  }
  if (m >= 60) {
    m = 0;
    d += 1;
  }
  if (d >= 30) {
    d = 0;
  }

  const pad = (n: number) => (n < 10 ? `0${n}` : `${n}`);
  return `${d}° ${pad(m)}' ${pad(s)}"`;
}

export interface PanchangaInfo {
  vara: string;
  varaShort: string;
  tithi: string;
  nakshatra: string;
  nakshatraPada: number;
  nakshatraRuler: string;
  yoga: string;
  karana: string;
  sunRashi: string;
  moonRashi: string;
}

const VARA_NAMES = [
  { full: 'Ravivara', short: 'Sun' },
  { full: 'Somavara', short: 'Mon' },
  { full: 'Mangalavara', short: 'Tue' },
  { full: 'Budhavara', short: 'Wed' },
  { full: 'Guruvara', short: 'Thu' },
  { full: 'Shukravara', short: 'Fri' },
  { full: 'Shanivara', short: 'Sat' },
];

const TITHI_NAMES = [
  'Pratipada',
  'Dwitiya',
  'Tritiya',
  'Chaturthi',
  'Panchami',
  'Shashthi',
  'Saptami',
  'Ashtami',
  'Navami',
  'Dashami',
  'Ekadashi',
  'Dwadashi',
  'Trayodashi',
  'Chaturdashi',
  'Purnima',
];

const YOGA_NAMES = [
  'Vishkambha',
  'Priti',
  'Ayushman',
  'Saubhagya',
  'Shobhana',
  'Atiganda',
  'Sukarma',
  'Dhriti',
  'Shula',
  'Ganda',
  'Vriddhi',
  'Dhruva',
  'Vyaghata',
  'Harshana',
  'Vajra',
  'Siddhi',
  'Vyatipata',
  'Variyan',
  'Parigha',
  'Shiva',
  'Siddha',
  'Sadhya',
  'Shubha',
  'Shukla',
  'Brahma',
  'Indra',
  'Vaidhriti',
];

const MOVABLE_KARANAS = [
  'Bava',
  'Balava',
  'Kaulava',
  'Taitila',
  'Gara',
  'Vanija',
  'Vishti',
];

/**
 * Calculates live Panchanga (Vara, Tithi, Nakshatra, Yoga, Karana)
 * from Sidereal Sun & Moon longitudes and reference date.
 */
export function calculatePanchanga(
  date: Date,
  sunDegree: number,
  moonDegree: number
): PanchangaInfo {
  const normSun = ((sunDegree % 360) + 360) % 360;
  const normMoon = ((moonDegree % 360) + 360) % 360;

  // 1. Vara (Weekday)
  const varaObj = VARA_NAMES[date.getDay()] || VARA_NAMES[0];

  // 2. Tithi (12° Moon-Sun elongation)
  const elongation = ((normMoon - normSun) % 360 + 360) % 360;
  const tithiIdx = Math.min(29, Math.floor(elongation / 12));
  let tithiLabel: string;
  if (tithiIdx === 14) {
    tithiLabel = 'Shukla Purnima';
  } else if (tithiIdx === 29) {
    tithiLabel = 'Amavasya';
  } else if (tithiIdx < 15) {
    tithiLabel = `Shukla ${TITHI_NAMES[tithiIdx]}`;
  } else {
    tithiLabel = `Krishna ${TITHI_NAMES[tithiIdx - 15]}`;
  }

  // 3. Nakshatra (13°20' Moon longitude) & Pada (3°20')
  const nakSpan = 360 / 27;
  const nakIdx = Math.min(26, Math.floor(normMoon / nakSpan));
  const nakObj = NAKSHATRAS[nakIdx] || NAKSHATRAS[0];
  const nakshatra = nakObj.name;
  const nakshatraPada = Math.min(4, Math.floor((normMoon % nakSpan) / (nakSpan / 4)) + 1);
  const nakshatraRuler = nakObj.ruler;

  // 4. Yoga (13°20' Sun + Moon)
  const sunMoonSum = ((normSun + normMoon) % 360 + 360) % 360;
  const yogaIdx = Math.min(26, Math.floor(sunMoonSum / nakSpan));
  const yoga = YOGA_NAMES[yogaIdx] || 'Siddha';

  // 5. Karana (6° Moon-Sun elongation)
  const karanaIdx = Math.min(59, Math.floor(elongation / 6));
  let karana: string;
  if (karanaIdx === 0) karana = 'Kimstughna';
  else if (karanaIdx === 57) karana = 'Shakuni';
  else if (karanaIdx === 58) karana = 'Chatushpada';
  else if (karanaIdx === 59) karana = 'Naga';
  else karana = MOVABLE_KARANAS[(karanaIdx - 1) % 7];

  const sunRashi = RASHIS[Math.min(11, Math.floor(normSun / 30))]?.sanskritName || 'Mesha';
  const moonRashi = RASHIS[Math.min(11, Math.floor(normMoon / 30))]?.sanskritName || 'Mesha';

  return {
    vara: varaObj.full,
    varaShort: varaObj.short,
    tithi: tithiLabel,
    nakshatra,
    nakshatraPada,
    nakshatraRuler,
    yoga,
    karana,
    sunRashi,
    moonRashi,
  };
}

