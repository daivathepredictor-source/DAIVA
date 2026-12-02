// Vimshottari Dasha Engine
// Calculates Mahadasha, Antardasha, Pratyantardasha, and Sookshmadasha intervals

export type PlanetCode = 'Ke' | 'Ve' | 'Su' | 'Mo' | 'Ma' | 'Ra' | 'Ju' | 'Sa' | 'Me';

export interface DashaPeriod {
  p: PlanetCode; // Planet code
  s: number;     // Start Unix timestamp (seconds)
  e: number;     // End Unix timestamp (seconds)
}

export interface SookshmadashaNode extends DashaPeriod {}

export interface PratyantardashaNode extends DashaPeriod {
  so?: SookshmadashaNode[];
}

export interface AntardashaNode extends DashaPeriod {
  pr?: PratyantardashaNode[];
}

export interface MahadashaNode extends DashaPeriod {
  a?: AntardashaNode[];
}

export interface DashaBalanceInfo {
  lord: PlanetCode;
  lordName: string;
  totalYears: number;
  fractionElapsed: number;
  fractionRemaining: number;
  elapsedYears: number;
  elapsedMonths: number;
  elapsedDays: number;
  balanceYears: number;
  balanceMonths: number;
  balanceDays: number;
  retroactiveStartIso: string;
  endDateIso: string;
  formattedBalance: string;
  formattedElapsed: string;
  sandhiStartIso: string;
  sandhiEndIso: string;
}

export interface VimshottariDashaStructure {
  u: string; // UID / Seeker Name Hash
  b: number; // Birth Unix Timestamp
  dashaBalance: DashaBalanceInfo; // Calculated balance of Dasha at birth
  m: MahadashaNode[];
}

export const DASHA_LORDS_ORDER: PlanetCode[] = ['Ke', 'Ve', 'Su', 'Mo', 'Ma', 'Ra', 'Ju', 'Sa', 'Me'];

export const DASHA_YEARS: Record<PlanetCode, number> = {
  Ke: 7,
  Ve: 20,
  Su: 6,
  Mo: 10,
  Ma: 7,
  Ra: 18,
  Ju: 16,
  Sa: 19,
  Me: 17,
};

export const TOTAL_DASHA_CYCLE_YEARS = 120;

export const PLANET_FULL_NAMES: Record<PlanetCode, string> = {
  Ke: 'Ketu',
  Ve: 'Venus (Shukra)',
  Su: 'Sun (Surya)',
  Mo: 'Moon (Chandra)',
  Ma: 'Mars (Mangal)',
  Ra: 'Rahu',
  Ju: 'Jupiter (Guru)',
  Sa: 'Saturn (Shani)',
  Me: 'Mercury (Budh)',
};

// Calculate birth Moon Nakshatra details
export function getMoonNakshatraInfo(moonDegree: number) {
  const safeDeg = typeof moonDegree === 'number' && Number.isFinite(moonDegree) ? moonDegree : 0;
  const normDeg = ((safeDeg % 360) + 360) % 360;
  const nakDegreeSpan = 13.333333333333334; // 13° 20'
  const nakIndex = Math.floor(normDeg / nakDegreeSpan) % 27;
  const degreeInNak = normDeg - nakIndex * nakDegreeSpan;
  const fractionElapsed = Math.min(1, Math.max(0, degreeInNak / nakDegreeSpan));
  const fractionRemaining = 1 - fractionElapsed;

  const lordIndex = ((nakIndex % 9) + 9) % 9;
  const startingLord = DASHA_LORDS_ORDER[lordIndex];

  return {
    nakIndex: nakIndex + 1,
    degreeInNak,
    fractionElapsed,
    fractionRemaining,
    startingLord,
    lordIndex,
  };
}

// Calculate precise Dasha Balance at birth
export function calculateDashaBalance(moonDegree: number, birthTimeSec?: number): DashaBalanceInfo {
  const moonInfo = getMoonNakshatraInfo(moonDegree);
  const lord = moonInfo.startingLord;
  const totalYears = DASHA_YEARS[lord];
  const fractionElapsed = moonInfo.fractionElapsed;
  const fractionRemaining = moonInfo.fractionRemaining;

  // Elapsed
  const elapsedYearsDecimal = totalYears * fractionElapsed;
  const elapsedYears = Math.floor(elapsedYearsDecimal);
  const remElapsedMonthsDecimal = (elapsedYearsDecimal - elapsedYears) * 12;
  const elapsedMonths = Math.floor(remElapsedMonthsDecimal);
  let elapsedDays = Math.round((remElapsedMonthsDecimal - elapsedMonths) * 30);
  let adjElapsedMonths = elapsedMonths;
  let adjElapsedYears = elapsedYears;
  if (elapsedDays >= 30) {
    elapsedDays -= 30;
    adjElapsedMonths += 1;
  }
  if (adjElapsedMonths >= 12) {
    adjElapsedMonths -= 12;
    adjElapsedYears += 1;
  }

  // Remaining Balance
  const balanceYearsDecimal = totalYears * fractionRemaining;
  const balanceYears = Math.floor(balanceYearsDecimal);
  const remBalanceMonthsDecimal = (balanceYearsDecimal - balanceYears) * 12;
  const balanceMonths = Math.floor(remBalanceMonthsDecimal);
  let balanceDays = Math.round((remBalanceMonthsDecimal - balanceMonths) * 30);
  let adjBalanceMonths = balanceMonths;
  let adjBalanceYears = balanceYears;
  if (balanceDays >= 30) {
    balanceDays -= 30;
    adjBalanceMonths += 1;
  }
  if (adjBalanceMonths >= 12) {
    adjBalanceMonths -= 12;
    adjBalanceYears += 1;
  }

  const SECONDS_PER_YEAR = 365.25 * 24 * 3600;
  const bSec = typeof birthTimeSec === 'number' && Number.isFinite(birthTimeSec)
    ? birthTimeSec
    : Math.floor(Date.now() / 1000);
  const elapsedSec = elapsedYearsDecimal * SECONDS_PER_YEAR;
  const balanceSec = balanceYearsDecimal * SECONDS_PER_YEAR;

  const startSec = Math.floor(bSec - elapsedSec);
  const endSec = Math.floor(bSec + balanceSec);

  const safeIsoDate = (sec: number): string => {
    const dt = new Date(sec * 1000);
    return Number.isNaN(dt.getTime()) ? '1998-05-15' : dt.toISOString().split('T')[0];
  };

  const retroactiveStartIso = safeIsoDate(startSec);
  const endDateIso = safeIsoDate(endSec);

  // Dasha Sandhi is 6 months (15,778,800 seconds) around transition
  const HALF_YEAR_SEC = 182.62 * 24 * 3600;
  const sandhiStartIso = safeIsoDate(endSec - HALF_YEAR_SEC);
  const sandhiEndIso = safeIsoDate(endSec + HALF_YEAR_SEC);

  const lordName = PLANET_FULL_NAMES[lord] || lord;
  const formattedBalance = `${lordName} Dasha Balance at Birth: ${adjBalanceYears}Y ${adjBalanceMonths}M ${balanceDays}D (${(fractionRemaining * 100).toFixed(1)}% remaining)`;
  const formattedElapsed = `${lordName} Dasha Elapsed Before Birth: ${adjElapsedYears}Y ${adjElapsedMonths}M ${elapsedDays}D (${(fractionElapsed * 100).toFixed(1)}% completed)`;

  return {
    lord,
    lordName,
    totalYears,
    fractionElapsed,
    fractionRemaining,
    elapsedYears: adjElapsedYears,
    elapsedMonths: adjElapsedMonths,
    elapsedDays,
    balanceYears: adjBalanceYears,
    balanceMonths: adjBalanceMonths,
    balanceDays,
    retroactiveStartIso,
    endDateIso,
    formattedBalance,
    formattedElapsed,
    sandhiStartIso,
    sandhiEndIso,
  };
}

// Generate complete Vimshottari Dasha structure down to Sookshmadasha level
export function generateVimshottariDasha(
  birthDateIso: string,
  birthTimeStr: string,
  moonDegree: number,
  seekerName: string = 'Seeker',
  lat: number = 18.97,
  lon: number = 72.83
): VimshottariDashaStructure {
  const [yStr, mStr, dStr] = (birthDateIso || '1998-05-15').split('-');
  const [hStr, minStr] = (birthTimeStr || '08:30').split(':');

  const y = parseInt(yStr, 10) || 1998;
  const m = (parseInt(mStr, 10) || 5) - 1;
  const d = parseInt(dStr, 10) || 15;
  const pH = parseInt(hStr, 10);
  const pM = parseInt(minStr, 10);
  const h = isNaN(pH) ? 8 : pH;
  const min = isNaN(pM) ? 30 : pM;

  // Convert local birth time to UTC timestamp matching Moon calculation
  const tzOffset = (lat >= 6 && lat <= 38 && lon >= 68 && lon <= 90) ? 5.5 : Math.round((lon / 15) * 2) / 2;
  const localHoursFloat = h + min / 60;
  const utcHoursFloat = localHoursFloat - tzOffset;

  const birthDateTimeMs = Date.UTC(y, m, d, 0, 0, 0) + utcHoursFloat * 3600 * 1000;
  const birthTimeSec = Math.floor(birthDateTimeMs / 1000);

  const moonInfo = getMoonNakshatraInfo(moonDegree);
  const dashaBalance = calculateDashaBalance(moonDegree, birthTimeSec);

  const SECONDS_PER_YEAR = 365.25 * 24 * 3600;

  const mahadashas: MahadashaNode[] = [];
  
  // First Mahadasha starts BEFORE birth by elapsedSec
  const firstLord = moonInfo.startingLord;
  const firstLordTotalYears = DASHA_YEARS[firstLord];
  const firstLordTotalSec = firstLordTotalYears * SECONDS_PER_YEAR;
  const firstLordElapsedSec = firstLordTotalSec * moonInfo.fractionElapsed;
  
  let currentStartSec = birthTimeSec - firstLordElapsedSec;
  let planetIdx = moonInfo.lordIndex;

  // Build 120 years of Mahadashas (9 sequential major lords)
  for (let i = 0; i < 9; i++) {
    const lord = DASHA_LORDS_ORDER[(planetIdx + i) % 9];
    const mDurationSec = DASHA_YEARS[lord] * SECONDS_PER_YEAR;
    const mEndSec = Math.floor(currentStartSec + mDurationSec);

    // Build Antardashas (Bhuktis) based on full Mahadasha duration
    const antardashas: AntardashaNode[] = [];
    let aStartSec = currentStartSec;
    const aLordStartIdx = DASHA_LORDS_ORDER.indexOf(lord);

    for (let j = 0; j < 9; j++) {
      const aLord = DASHA_LORDS_ORDER[(aLordStartIdx + j) % 9];
      const aFraction = DASHA_YEARS[aLord] / TOTAL_DASHA_CYCLE_YEARS;
      const aDurationSec = mDurationSec * aFraction;
      const aEndSec = Math.floor(aStartSec + aDurationSec);

      // Build Pratyantardashas
      const pratyantardashas: PratyantardashaNode[] = [];
      let prStartSec = aStartSec;
      const prLordStartIdx = DASHA_LORDS_ORDER.indexOf(aLord);

      for (let k = 0; k < 9; k++) {
        const prLord = DASHA_LORDS_ORDER[(prLordStartIdx + k) % 9];
        const prFraction = DASHA_YEARS[prLord] / TOTAL_DASHA_CYCLE_YEARS;
        const prDurationSec = aDurationSec * prFraction;
        const prEndSec = Math.floor(prStartSec + prDurationSec);

        // Build Sookshmadashas
        const sookshmadashas: SookshmadashaNode[] = [];
        let soStartSec = prStartSec;
        const soLordStartIdx = DASHA_LORDS_ORDER.indexOf(prLord);

        for (let l = 0; l < 9; l++) {
          const soLord = DASHA_LORDS_ORDER[(soLordStartIdx + l) % 9];
          const soFraction = DASHA_YEARS[soLord] / TOTAL_DASHA_CYCLE_YEARS;
          const soDurationSec = prDurationSec * soFraction;
          const soEndSec = Math.floor(soStartSec + soDurationSec);

          sookshmadashas.push({
            p: soLord,
            s: Math.floor(soStartSec),
            e: Math.floor(soEndSec),
          });

          soStartSec = soEndSec;
        }

        pratyantardashas.push({
          p: prLord,
          s: Math.floor(prStartSec),
          e: Math.floor(prEndSec),
          so: sookshmadashas,
        });

        prStartSec = prEndSec;
      }

      antardashas.push({
        p: aLord,
        s: Math.floor(aStartSec),
        e: Math.floor(aEndSec),
        pr: pratyantardashas,
      });

      aStartSec = aEndSec;
    }

    mahadashas.push({
      p: lord,
      s: Math.floor(currentStartSec),
      e: Math.floor(mEndSec),
      a: antardashas,
    });

    currentStartSec = mEndSec;
  }

  // Create a clean hash UID
  const uid = `ROHINI-${Math.abs(crc32(seekerName + birthDateIso)).toString(16).toUpperCase()}`;

  return {
    u: uid,
    b: birthTimeSec,
    dashaBalance,
    m: mahadashas,
  };
}

// Simple fast string hashing for UID
function crc32(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

// Helper to find active Dasha hierarchy for any given timestamp (Date or seconds/ms number)
export function getActiveDashaAt(
  dasha: VimshottariDashaStructure,
  targetTimeInput: Date | number = Math.floor(Date.now() / 1000)
) {
  let targetTimeSec = 0;
  if (targetTimeInput instanceof Date) {
    targetTimeSec = Math.floor(targetTimeInput.getTime() / 1000);
  } else if (typeof targetTimeInput === 'number') {
    targetTimeSec = targetTimeInput > 1e11 ? Math.floor(targetTimeInput / 1000) : Math.floor(targetTimeInput);
  } else {
    targetTimeSec = Math.floor(Date.now() / 1000);
  }

  if (!dasha || !dasha.m || dasha.m.length === 0) {
    const fallbackM: MahadashaNode = { p: 'Su', s: 0, e: 2000000000 };
    return { mahadasha: fallbackM };
  }

  for (const m of dasha.m) {
    if (targetTimeSec >= m.s && targetTimeSec <= m.e) {
      if (!m.a || m.a.length === 0) return { mahadasha: m };
      for (const a of m.a) {
        if (targetTimeSec >= a.s && targetTimeSec <= a.e) {
          if (!a.pr || a.pr.length === 0) return { mahadasha: m, antardasha: a };
          for (const pr of a.pr) {
            if (targetTimeSec >= pr.s && targetTimeSec <= pr.e) {
              if (!pr.so || pr.so.length === 0) return { mahadasha: m, antardasha: a, pratyantardasha: pr };
              for (const so of pr.so) {
                if (targetTimeSec >= so.s && targetTimeSec <= so.e) {
                  return {
                    mahadasha: m,
                    antardasha: a,
                    pratyantardasha: pr,
                    sookshmadasha: so,
                  };
                }
              }
              return { mahadasha: m, antardasha: a, pratyantardasha: pr };
            }
          }
          return { mahadasha: m, antardasha: a };
        }
      }
      return { mahadasha: m };
    }
  }

  // Fallback if targetTimeSec is outside generated bounds
  const fallbackM = dasha.m[0] || { p: 'Su', s: 0, e: 2000000000 };
  const fallbackA = fallbackM.a ? fallbackM.a[0] : undefined;
  const fallbackPr = fallbackA?.pr ? fallbackA.pr[0] : undefined;
  const fallbackSo = fallbackPr?.so ? fallbackPr.so[0] : undefined;
  return {
    mahadasha: fallbackM,
    antardasha: fallbackA,
    pratyantardasha: fallbackPr,
    sookshmadasha: fallbackSo,
  };
}
