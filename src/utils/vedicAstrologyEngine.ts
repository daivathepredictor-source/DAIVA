import { INITIAL_PLANETS } from '../data/vedicData';
import { Planet, UserNatalData } from '../types';

/**
 * Daiva 4x4 Encryption Matrix from Reference Code
 */
export function getDaivaMatrix(): number[][] {
  return [
    [16, 9, 4, 5],
    [3, 6, 14, 10],
    [13, 12, 1, 8],
    [2, 7, 14, 11],
  ];
}

/**
 * Encrypts string using Daiva Matrix algorithm
 */
export function encryptDaiva(data: string): string {
  const matrix = getDaivaMatrix();
  let encryptedText = '';
  const n = matrix.length;
  for (let i = 0; i < data.length; i++) {
    const row = i % n;
    const col = i % n;
    encryptedText += String.fromCharCode(data.charCodeAt(i) + matrix[row][col]);
  }
  return encryptedText;
}

/**
 * Decrypts string using Daiva Matrix algorithm
 */
export function decryptDaiva(encryptedData: string): string {
  const matrix = getDaivaMatrix();
  let decryptedText = '';
  const n = matrix.length;
  for (let i = 0; i < encryptedData.length; i++) {
    const row = i % n;
    const col = i % n;
    decryptedText += String.fromCharCode(encryptedData.charCodeAt(i) - matrix[row][col]);
  }
  return decryptedText;
}

/**
 * Formats decimal degree into Sign-Degree and Minutes format (deg.mm)
 */
export function formatDegMin(decimalDeg: number): string {
  const inSign = decimalDeg % 30;
  let deg = Math.floor(inSign);
  let minutes = Math.round((inSign % 1) * 60);
  if (minutes === 60) {
    deg += 1;
    minutes = 0;
  }
  return `${deg}.${minutes < 10 ? '0' : ''}${minutes}`;
}

/**
 * Calculates Julian Day Number from Date and Time (UT)
 */
function getJulianDay(year: number, month: number, day: number, hoursUT: number): number {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const a = Math.floor(y / 100);
  const b = 2 - a + Math.floor(a / 4);
  const jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + day + b - 1524.5 + hoursUT / 24;
  return jd;
}

/**
 * Calculates Lahiri Ayanamsha for Julian Day
 */
export function getLahiriAyanamsha(jd: number): number {
  const T = (jd - 2451545.0) / 36525; // Centuries since J2000.0
  // Official Chitrapaksha Lahiri Ayanamsha: 23° 51' 11.0" at J2000.0 (23.853056°)
  const ayanamsha = 23.853056 + 1.39604167 * T + 0.000308 * T * T;
  return ayanamsha;
}

/**
 * Calculates Vedic Sidereal Ascendant (Lagna) Degree (0° - 360°)
 */
export function calculateVedicAscendant(
  jd: number,
  latitude: number,
  longitude: number
): number {
  const T = (jd - 2451545.0) / 36525;
  
  // Greenwich Mean Sidereal Time in degrees at 0h UT
  const jd0 = Math.floor(jd - 0.5) + 0.5;
  const T0 = (jd0 - 2451545.0) / 36525;
  const gmst0 = (100.46061837 + 36000.770053608 * T0 + 0.000387933 * T0 * T0) % 360;
  
  // UT in hours
  const utHours = (jd - jd0) * 24;
  const gmst = (gmst0 + utHours * 15.0410686) % 360;
  
  // Local Sidereal Time in degrees
  const lst = (gmst + longitude + 360) % 360;
  const lstRad = (lst * Math.PI) / 180;
  const latRad = (latitude * Math.PI) / 180;
  const epsRad = (23.439291 * Math.PI) / 180; // Obliquity of ecliptic

  // Ascendant formula (tropical)
  const numerator = Math.cos(lstRad);
  const denominator = -Math.sin(lstRad) * Math.cos(epsRad) - Math.tan(latRad) * Math.sin(epsRad);
  
  let ascTropical = (Math.atan2(numerator, denominator) * 180) / Math.PI;
  ascTropical = (ascTropical + 360) % 360;

  // Subtract Lahiri Ayanamsha for Vedic Sidereal Lagna
  const ayanamsha = getLahiriAyanamsha(jd);
  const ascSidereal = (ascTropical - ayanamsha + 360) % 360;

  return parseFloat(ascSidereal.toFixed(6));
}

/**
 * Estimates UTC offset in hours from longitude / region
 */
function getUTCOffsetHours(lat: number, lon: number): number {
  // India (IST = UTC+5.5)
  if (lat >= 6 && lat <= 38 && lon >= 68 && lon <= 90) {
    return 5.5;
  }
  // Standard timezone estimation from longitude
  return Math.round((lon / 15) * 2) / 2;
}

/**
 * Calculates Geocentric Sidereal position and Retrograde status for a planet
 */
function calculateGeocentricPlanet(
  T: number,
  a: number,
  e0: number,
  erate: number,
  L0: number,
  Lrate: number,
  w0: number,
  wrate: number,
  ayanamsha: number
): { siderealDegree: number; isRetrograde: boolean } {
  const getGeoTropical = (tVal: number) => {
    // Earth / Sun parameters
    const L_sun = (280.46646 + 36000.76983 * tVal) % 360;
    const M_sun = (357.52911 + 35999.05029 * tVal) % 360;
    const M_sunRad = (M_sun * Math.PI) / 180;
    const C_sun = 1.9146 * Math.sin(M_sunRad) + 0.01999 * Math.sin(2 * M_sunRad);
    const tropSun = (L_sun + C_sun + 36000) % 360;

    const eE = 0.01670863 - 0.000042037 * tVal;
    const nuE = ((M_sun + C_sun) * Math.PI) / 180;
    const rE = (1.000001018 * (1 - eE * eE)) / (1 + eE * Math.cos(nuE));

    // Planet Heliocentric
    const eP = e0 + erate * tVal;
    const LP = (L0 + Lrate * tVal + 3600000) % 360;
    const wP = (w0 + wrate * tVal + 3600000) % 360;
    const MP = (LP - wP + 360000) % 360;
    const MPRad = (MP * Math.PI) / 180;

    const CP =
      (2 * eP - 0.25 * Math.pow(eP, 3)) * (180 / Math.PI) * Math.sin(MPRad) +
      1.25 * eP * eP * (180 / Math.PI) * Math.sin(2 * MPRad) +
      (13 / 12) * Math.pow(eP, 3) * (180 / Math.PI) * Math.sin(3 * MPRad);

    const lP = (LP + CP + 360000) % 360;
    const lPRad = (lP * Math.PI) / 180;
    const nuP = ((MP + CP) * Math.PI) / 180;
    const rP = (a * (1 - eP * eP)) / (1 + eP * Math.cos(nuP));

    const sunRad = (tropSun * Math.PI) / 180;

    // Geocentric vector projection
    const x = rP * Math.cos(lPRad) + rE * Math.cos(sunRad);
    const y = rP * Math.sin(lPRad) + rE * Math.sin(sunRad);

    let geoDeg = (Math.atan2(y, x) * 180) / Math.PI;
    return (geoDeg + 360) % 360;
  };

  const geoCurrent = getGeoTropical(T);
  const dT = 0.00001; // ~8.76 hours ahead for differential motion
  const geoFuture = getGeoTropical(T + dT);

  let diff = geoFuture - geoCurrent;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;

  const isRetrograde = diff < 0;
  const siderealDegree = (geoCurrent - ayanamsha + 3600) % 360;

  return {
    siderealDegree: parseFloat(siderealDegree.toFixed(6)),
    isRetrograde,
  };
}/**
 * Computes Sidereal Planetary Longitudes (0 - 360°) for all 9 Grahas for a given Julian Day
 */
export function computePlanetsForJD(
  jd: number,
  lat: number = 18.97,
  lon: number = 72.83
): {
  planets: Planet[];
  ascendantDegree: number;
  ayanamsha: number;
} {
  const T = (jd - 2451545.0) / 36525;
  const ayanamsha = getLahiriAyanamsha(jd);

  // Sidereal Lagna
  const ascendantDegree = calculateVedicAscendant(jd, lat, lon);

  // Mean & True anomaly calculations for 9 Grahas (Sidereal)
  // 1. Sun (Surya)
  const L_sun = 280.46646 + 36000.76983 * T;
  const M_sun = (357.52911 + 35999.05029 * T) % 360;
  const M_sunRad = (M_sun * Math.PI) / 180;
  const C_sun = 1.9146 * Math.sin(M_sunRad) + 0.02 * Math.sin(2 * M_sunRad);
  const tropSun = (L_sun + C_sun + 36000) % 360;
  const sidSun = (tropSun - ayanamsha + 3600) % 360;

  // 2. Moon (Chandra)
  const L_moon = 218.3165 + 481267.8813 * T;
  const M_moon = (134.9634 + 477198.8675 * T) % 360;
  const D_moon = (297.8502 + 445267.1114 * T) % 360;
  const F_moon = (93.2721 + 483202.0175 * T) % 360;
  
  const MmRad = (M_moon * Math.PI) / 180;
  const DmRad = (D_moon * Math.PI) / 180;
  const FmRad = (F_moon * Math.PI) / 180;

  const C_moon =
    6.288774 * Math.sin(MmRad) +
    1.274027 * Math.sin(((2 * D_moon - M_moon) * Math.PI) / 180) +
    0.658314 * Math.sin(2 * DmRad) +
    0.213618 * Math.sin(2 * MmRad) -
    0.185116 * Math.sin(M_sunRad) -
    0.114332 * Math.sin(2 * FmRad) +
    0.058793 * Math.sin(((2 * D_moon - 2 * M_moon) * Math.PI) / 180) +
    0.057066 * Math.sin(((2 * D_moon - M_sun - M_moon) * Math.PI) / 180) +
    0.053322 * Math.sin(((2 * D_moon + M_moon) * Math.PI) / 180) +
    0.045758 * Math.sin(((2 * D_moon - M_sun) * Math.PI) / 180) -
    0.040923 * Math.sin(((M_sun - M_moon) * Math.PI) / 180) -
    0.034720 * Math.sin(DmRad) -
    0.030383 * Math.sin(((M_moon + M_sun) * Math.PI) / 180) +
    0.015327 * Math.sin(((2 * D_moon - 2 * F_moon) * Math.PI) / 180) -
    0.012528 * Math.sin(((M_moon + 2 * F_moon) * Math.PI) / 180) +
    0.010980 * Math.sin(((M_moon - 2 * F_moon) * Math.PI) / 180) +
    0.010675 * Math.sin(((4 * D_moon - M_moon) * Math.PI) / 180) +
    0.010075 * Math.sin(3 * MmRad) +
    0.008548 * Math.sin(((4 * D_moon - 2 * M_moon) * Math.PI) / 180) -
    0.007888 * Math.sin(((2 * D_moon + M_sun - M_moon) * Math.PI) / 180) -
    0.006766 * Math.sin(((2 * D_moon + M_sun) * Math.PI) / 180) -
    0.005163 * Math.sin(((2 * D_moon - M_moon + M_sun) * Math.PI) / 180) +
    0.004987 * Math.sin(((2 * D_moon + M_moon - M_sun) * Math.PI) / 180) +
    0.004036 * Math.sin(((2 * D_moon - 2 * M_moon - M_sun) * Math.PI) / 180) +
    0.003994 * Math.sin(((2 * D_moon + 2 * M_moon) * Math.PI) / 180) +
    0.003861 * Math.sin(((4 * D_moon) * Math.PI) / 180) +
    0.003665 * Math.sin(((2 * D_moon - 3 * M_moon) * Math.PI) / 180);

  const tropMoon = (L_moon + C_moon + 360000) % 360;
  const sidMoon = (tropMoon - ayanamsha + 3600) % 360;

  // 3. Mars (Mangal)
  const marsData = calculateGeocentricPlanet(
    T,
    1.52366231,
    0.09341233,
    0.00009206,
    355.45332,
    19140.30268,
    336.04084,
    1.84105,
    ayanamsha
  );

  // 4. Mercury (Budha)
  const mercData = calculateGeocentricPlanet(
    T,
    0.38709893,
    0.20563069,
    0.00002527,
    252.25084,
    149472.67411,
    77.45645,
    1.55648,
    ayanamsha
  );

  // 5. Jupiter (Guru)
  const jupData = calculateGeocentricPlanet(
    T,
    5.20336301,
    0.04839266,
    -0.000128,
    34.40438,
    3034.74612,
    14.75385,
    1.61657,
    ayanamsha
  );

  // 6. Venus (Shukra)
  const venData = calculateGeocentricPlanet(
    T,
    0.72333199,
    0.00677323,
    -0.0000477,
    181.97973,
    58517.81538,
    131.53298,
    1.40222,
    ayanamsha
  );

  // 7. Saturn (Shani)
  const satData = calculateGeocentricPlanet(
    T,
    9.53707032,
    0.0541506,
    -0.00036762,
    49.94432,
    1222.49362,
    92.43194,
    1.96376,
    ayanamsha
  );

  // 8. Rahu (North Node)
  const omega = (125.04452 - 1934.136261 * T + 360000) % 360;
  const sidRahu = (omega - ayanamsha + 3600) % 360;

  // 9. Ketu (South Node)
  const sidKetu = (sidRahu + 180) % 360;

  const degreesMap: Record<string, number> = {
    sun: parseFloat(sidSun.toFixed(6)),
    moon: parseFloat(sidMoon.toFixed(6)),
    mars: marsData.siderealDegree,
    mercury: mercData.siderealDegree,
    jupiter: jupData.siderealDegree,
    venus: venData.siderealDegree,
    saturn: satData.siderealDegree,
    rahu: parseFloat(sidRahu.toFixed(6)),
    ketu: parseFloat(sidKetu.toFixed(6)),
  };

  const retroMap: Record<string, boolean> = {
    sun: false,
    moon: false,
    mars: marsData.isRetrograde,
    mercury: mercData.isRetrograde,
    jupiter: jupData.isRetrograde,
    venus: venData.isRetrograde,
    saturn: satData.isRetrograde,
    rahu: true,
    ketu: true,
  };

  const updatedPlanets: Planet[] = INITIAL_PLANETS.map((p) => {
    const deg = degreesMap[p.id] !== undefined ? degreesMap[p.id] : p.currentDegree;
    const retro = retroMap[p.id] !== undefined ? retroMap[p.id] : p.isRetrograde;

    return {
      ...p,
      currentDegree: deg,
      isRetrograde: retro,
    };
  });

  return {
    planets: updatedPlanets,
    ascendantDegree,
    ayanamsha: parseFloat(ayanamsha.toFixed(6)),
  };
}

/**
 * Calculates Sidereal Planetary Longitudes (0 - 360°) for all 9 Grahas for birth data
 */
export function calculateVedicPlanets(natalData: UserNatalData): {
  planets: Planet[];
  ascendantDegree: number;
  ayanamsha: number;
} {
  const [yearStr, monthStr, dayStr] = (natalData.date || '1998-05-15').split('-');
  const [hourStr, minStr] = (natalData.time || '08:30').split(':');

  const rawYear = parseInt(yearStr, 10);
  const rawMonth = parseInt(monthStr, 10);
  const rawDay = parseInt(dayStr, 10);
  const year = Number.isFinite(rawYear) && rawYear >= 1800 && rawYear <= 2200 ? rawYear : 1998;
  const month = Number.isFinite(rawMonth) && rawMonth >= 1 && rawMonth <= 12 ? rawMonth : 5;
  const day = Number.isFinite(rawDay) && rawDay >= 1 && rawDay <= 31 ? rawDay : 15;

  const parsedHour = parseInt(hourStr, 10);
  const parsedMin = parseInt(minStr, 10);
  const hour = Number.isFinite(parsedHour) && parsedHour >= 0 && parsedHour <= 23 ? parsedHour : 8;
  const minute = Number.isFinite(parsedMin) && parsedMin >= 0 && parsedMin <= 59 ? parsedMin : 30;

  const rawLat = Number(natalData.latitude);
  const rawLon = Number(natalData.longitude);
  const lat = Number.isFinite(rawLat) ? Math.max(-89.9, Math.min(89.9, rawLat)) : 18.97;
  const lon = Number.isFinite(rawLon) ? Math.max(-180, Math.min(180, rawLon)) : 72.83;

  // Convert Local Birth Time to UTC Time
  const tzOffset = getUTCOffsetHours(lat, lon);
  const localHoursFloat = hour + minute / 60;
  const utcHoursFloat = (localHoursFloat - tzOffset + 24) % 24;

  let dayOffset = 0;
  if (localHoursFloat - tzOffset < 0) dayOffset = -1;
  else if (localHoursFloat - tzOffset >= 24) dayOffset = 1;

  const jd = getJulianDay(year, month, day + dayOffset, utcHoursFloat);
  return computePlanetsForJD(jd, lat, lon);
}

/**
 * Calculates Live Current Transit planetary positions for NOW (or offset date)
 */
export function calculateLiveTransits(
  lat: number = 18.97,
  lon: number = 72.83,
  customDate: Date = new Date()
): {
  planets: Planet[];
  ascendantDegree: number;
  ayanamsha: number;
} {
  const safeDate =
    customDate instanceof Date && !Number.isNaN(customDate.getTime()) ? customDate : new Date();
  const safeLat = Number.isFinite(lat) ? Math.max(-89.9, Math.min(89.9, lat)) : 18.97;
  const safeLon = Number.isFinite(lon) ? Math.max(-180, Math.min(180, lon)) : 72.83;

  const year = safeDate.getUTCFullYear();
  const month = safeDate.getUTCMonth() + 1;
  const day = safeDate.getUTCDate();
  const utcHoursFloat =
    safeDate.getUTCHours() +
    safeDate.getUTCMinutes() / 60 +
    safeDate.getUTCSeconds() / 3600;

  const jd = getJulianDay(year, month, day, utcHoursFloat);
  return computePlanetsForJD(jd, safeLat, safeLon);
}

/**
 * Builds Daiva Raw Payload and Encrypted String matching reference Python format:
 * Format: ID#Name#Ascendant#Planets#Degrees#DAIVA
 */
export function generateDaivaPayload(
  systemUid: string,
  name: string,
  planets: Planet[],
  ascendantDegree: number
): { rawData: string; secretData: string } {
  const ascRashi = Math.floor((((ascendantDegree % 360) + 360) % 360) / 30) + 1;
  const ascDegFormatted = formatDegMin(ascendantDegree);

  // Planet order matching python reference: Sun, Moon, Mercury, Venus, Mars, Jupiter, Saturn, Rahu, Ketu
  const planetOrder = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'rahu', 'ketu'];

  const rashiHouseBundle: string[] = [];
  const degrees: string[] = [];

  planetOrder.forEach((pId) => {
    const p = planets.find((item) => item.id === pId);
    if (p) {
      const pRashi = Math.floor((((p.currentDegree % 360) + 360) % 360) / 30) + 1;
      const house = ((pRashi - ascRashi + 12) % 12) + 1;
      rashiHouseBundle.push(`${pRashi}:${house}`);
      degrees.push(formatDegMin(p.currentDegree));
    } else {
      rashiHouseBundle.push('1:1');
      degrees.push('0.00');
    }
  });

  // raw_data = f"{system_uid}#{data.name}#{positions['Ascendant']['Rashi']}/{positions['Ascendant']['Degrees']}/1#{'/'.join(rashi_house_bundle)}#{'/'.join(degrees)}#DAIVA"
  const rawData = `${systemUid}#${name}#${ascRashi}/${ascDegFormatted}/1#${rashiHouseBundle.join('/')}#${degrees.join('/')}#DAIVA`;
  const secretData = encryptDaiva(rawData);

  return { rawData, secretData };
}

/**
 * Parses and Decrypts Daiva Payload matching reference Python format
 */
export function parseDaivaPayload(encryptedOrRaw: string): {
  systemUid: string;
  name: string;
  ascRashi: number;
  ascDegStr: string;
  planets: {
    id: string;
    rashi: number;
    house: number;
    degreeStr: string;
    calculatedDegree: number;
  }[];
} | null {
  try {
    let raw = encryptedOrRaw;
    if (!raw.includes('#DAIVA')) {
      const decrypted = decryptDaiva(raw);
      if (decrypted.includes('#DAIVA')) {
        raw = decrypted;
      }
    }

    if (!raw.includes('#DAIVA')) return null;

    const parts = raw.split('#');
    if (parts.length < 6) return null;

    const [systemUid, name, ascPart, bundlePart, degreesPart] = parts;
    const [ascRashiStr, ascDegStr] = ascPart.split('/');
    const ascRashi = parseInt(ascRashiStr, 10) || 1;

    const rashiHouseList = bundlePart.split('/');
    const degreesList = degreesPart.split('/');

    const planetOrder = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'rahu', 'ketu'];

    const parsedPlanets = planetOrder.map((pId, idx) => {
      const rh = rashiHouseList[idx] || '1:1';
      const [rashiStr, houseStr] = rh.split(':');
      const rashi = parseInt(rashiStr, 10) || 1;
      const house = parseInt(houseStr, 10) || 1;
      const degStr = degreesList[idx] || '0.00';
      const [degPart, minPart] = degStr.split('.');
      const degVal = (parseInt(degPart, 10) || 0) + (parseInt(minPart, 10) || 0) / 60;

      const calculatedDegree = (rashi - 1) * 30 + degVal;

      return {
        id: pId,
        rashi,
        house,
        degreeStr: degStr,
        calculatedDegree,
      };
    });

    return {
      systemUid,
      name,
      ascRashi,
      ascDegStr,
      planets: parsedPlanets,
    };
  } catch (err) {
    console.error('Daiva payload parse error:', err);
    return null;
  }
}


