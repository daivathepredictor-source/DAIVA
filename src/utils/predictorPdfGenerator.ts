import { jsPDF } from 'jspdf';
import {
  Planet,
  PredictorOptionKey,
  PredictorReport,
  UserNatalData,
} from '../types';
import { calculateTransitInfo, formatDMS } from './astronomical';
import {
  generateVimshottariDasha,
  getActiveDashaAt,
  PLANET_FULL_NAMES,
} from './dashaEngine';

export interface PredictorPdfInput {
  natalData: UserNatalData;
  planets: Planet[];
  ascendantDegree: number;
  report: PredictorReport;
  selectedChoices: PredictorOptionKey[];
  photoUrl?: string;
  isIdVerified?: boolean;
}

function toPdfText(input: string): string {
  return (input || '')
    .replace(/[•·]/g, '|')
    .replace(/[—–]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function getPlanetHouse(planetDeg: number, ascDeg: number): number {
  const ascIdx = Math.floor((((ascDeg % 360) + 360) % 360) / 30);
  const plIdx = Math.floor((((planetDeg % 360) + 360) % 360) / 30);
  return ((plIdx - ascIdx + 12) % 12) + 1;
}

async function loadImageAsDataUrl(url: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:image/')) return url;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        const scale = Math.max(size / img.width, size / img.height);
        const w = img.width * scale;
        const h = img.height * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export async function generatePredictorPdfReport({
  natalData,
  planets,
  ascendantDegree,
  report,
  selectedChoices,
  photoUrl,
  isIdVerified = false,
}: PredictorPdfInput): Promise<string> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth(); // 595.28
  const pageHeight = doc.internal.pageSize.getHeight(); // 841.89
  const marginX = 40;
  const contentWidth = pageWidth - marginX * 2;
  let y = 0;

  const dasha = generateVimshottariDasha(
    natalData.date,
    natalData.time,
    planets.find((p) => p.id === 'moon')?.currentDegree ?? 65.5,
    natalData.name,
    natalData.latitude,
    natalData.longitude
  );
  const activeDasha = getActiveDashaAt(dasha);

  const drawPageHeaderBand = (isFirstPage: boolean) => {
    if (isFirstPage) {
      doc.setFillColor(10, 16, 36);
      doc.rect(0, 0, pageWidth, 88, 'F');

      doc.setDrawColor(245, 158, 11);
      doc.setLineWidth(1.5);
      doc.line(marginX, 74, pageWidth - marginX, 74);

      doc.setTextColor(240, 249, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(22);
      doc.text('D A I V A', marginX, 38);

      doc.setTextColor(252, 211, 77);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text('VEDIC PREDICTOR COMPLETE REPORT', marginX, 58);

      doc.setTextColor(148, 163, 184);
      doc.setFont('courier', 'bold');
      doc.setFontSize(9);
      doc.text(toPdfText(`PATRIKA ID: ${report.patrikaSerial}`), pageWidth - marginX, 36, {
        align: 'right',
      });
      doc.setFont('helvetica', 'normal');
      doc.text(
        toPdfText(`Generated: ${new Date().toLocaleDateString()} | Sidereal Lahiri`),
        pageWidth - marginX,
        54,
        { align: 'right' }
      );
      y = 108;
    } else {
      doc.setFillColor(15, 23, 42);
      doc.rect(0, 0, pageWidth, 42, 'F');
      doc.setTextColor(224, 242, 254);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.text(toPdfText(`DAIVA PREDICTOR REPORT - ${report.subjectName}`), marginX, 26);
      doc.setTextColor(148, 163, 184);
      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      doc.text(toPdfText(report.patrikaSerial), pageWidth - marginX, 26, { align: 'right' });
      y = 62;
    }
  };

  const ensureSpace = (neededPt: number) => {
    if (y + neededPt > pageHeight - 48) {
      doc.addPage();
      drawPageHeaderBand(false);
    }
  };

  const drawSectionHeading = (title: string, accentRgb: [number, number, number]) => {
    ensureSpace(34);
    doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.rect(marginX, y, 4, 15, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.text(toPdfText(title.toUpperCase()), marginX + 11, y + 12);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.75);
    doc.line(marginX, y + 20, pageWidth - marginX, y + 20);
    y += 30;
  };

  const drawKeyValueLine = (label: string, value: string) => {
    const cleanVal = toPdfText(value);
    const labelStr = toPdfText(`${label}:`);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    const labelWidth = doc.getTextWidth(labelStr) + 6;
    doc.setFont('helvetica', 'normal');
    const wrapped = doc.splitTextToSize(cleanVal, contentWidth - labelWidth - 8);
    const needed = Math.max(15, wrapped.length * 13 + 3);
    ensureSpace(needed);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(51, 65, 85);
    doc.text(labelStr, marginX + 4, y);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(15, 23, 42);
    doc.text(wrapped, marginX + 4 + labelWidth, y);
    y += wrapped.length * 13 + 3;
  };

  const drawParagraph = (text: string, indent = 4) => {
    const clean = toPdfText(text);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    const lines = doc.splitTextToSize(clean, contentWidth - indent * 2);
    const needed = lines.length * 13 + 6;
    ensureSpace(needed);
    doc.setTextColor(30, 41, 59);
    doc.text(lines, marginX + indent, y);
    y += lines.length * 13 + 5;
  };

  drawPageHeaderBand(true);

  // 1. SUBJECT PROFILE & PHOTO SUMMARY BOX
  const photoDataUrl = photoUrl ? await loadImageAsDataUrl(photoUrl) : null;
  ensureSpace(126);
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(1);
  doc.roundedRect(marginX, y, contentWidth, 108, 8, 8, 'FD');

  const boxTop = y;
  const imgSize = 78;
  const imgX = marginX + 14;
  const imgY = boxTop + 15;

  if (photoDataUrl) {
    try {
      doc.addImage(photoDataUrl, 'JPEG', imgX, imgY, imgSize, imgSize);
      doc.setDrawColor(56, 189, 248);
      doc.setLineWidth(1.2);
      doc.rect(imgX, imgY, imgSize, imgSize);
    } catch {
      doc.setFillColor(15, 23, 42);
      doc.roundedRect(imgX, imgY, imgSize, imgSize, 6, 6, 'F');
    }
  } else {
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(imgX, imgY, imgSize, imgSize, 6, 6, 'F');
    doc.setTextColor(125, 211, 252);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(28);
    doc.text(
      toPdfText((report.subjectName || 'D').slice(0, 1).toUpperCase()),
      imgX + imgSize / 2,
      imgY + imgSize / 2 + 10,
      { align: 'center' }
    );
  }

  const infoX = imgX + imgSize + 16;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(toPdfText(report.subjectName), infoX, boxTop + 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(isIdVerified ? 5 : 71, isIdVerified ? 150 : 85, isIdVerified ? 105 : 105);
  doc.text(
    isIdVerified ? 'STATUS: NATIONAL ID VERIFIED PROFILE' : 'STATUS: SIDEREAL NATAL PROFILE',
    infoX,
    boxTop + 41
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text(
    toPdfText(
      `Birth: ${natalData.date} at ${natalData.time}  |  Location: ${natalData.city}`
    ),
    infoX,
    boxTop + 58
  );
  doc.text(
    toPdfText(
      `Coordinates: ${natalData.latitude.toFixed(2)} N, ${natalData.longitude.toFixed(2)} E  |  ${natalData.gender || 'Seeker'} | ${natalData.maritalStatus || 'Single'}`
    ),
    infoX,
    boxTop + 73
  );
  doc.text(
    toPdfText(
      `Lagna: ${report.lagnaSanskrit} (${report.lagnaName})  |  Moon: ${report.moonNakshatra} (Pada ${report.moonPada})`
    ),
    infoX,
    boxTop + 88
  );

  y = boxTop + 124;

  // 2. COMPLETE ASTROLOGICAL & VIMSHOTTARI SUMMARY
  drawSectionHeading('Natal Chart & Active Vimshottari Timeline', [37, 99, 235]);
  drawKeyValueLine('Ascendant (Lagna)', `${report.lagnaSanskrit} (${report.lagnaName}) - ${ascendantDegree.toFixed(2)} deg`);
  drawKeyValueLine('Moon Sign & Nakshatra', `${report.moonRashi} | ${report.moonNakshatra} (Pada ${report.moonPada})`);
  drawKeyValueLine('Sun Sign (Rashi)', report.sunRashi);

  const mahaLabel = activeDasha?.mahadasha?.p
    ? PLANET_FULL_NAMES[activeDasha.mahadasha.p] || activeDasha.mahadasha.p
    : report.activeMahadasha;
  const antarLabel = activeDasha?.antardasha?.p
    ? PLANET_FULL_NAMES[activeDasha.antardasha.p] || activeDasha.antardasha.p
    : '-';
  const pratyLabel = activeDasha?.pratyantardasha?.p
    ? PLANET_FULL_NAMES[activeDasha.pratyantardasha.p] || activeDasha.pratyantardasha.p
    : '-';
  const sookshmaLabel = activeDasha?.sookshmadasha?.p
    ? PLANET_FULL_NAMES[activeDasha.sookshmadasha.p] || activeDasha.sookshmadasha.p
    : '-';

  drawKeyValueLine(
    'Active Dasha Hierarchy',
    `Mahadasha: ${mahaLabel} | Antardasha: ${antarLabel} | Pratyantardasha: ${pratyLabel} | Sookshmadasha: ${sookshmaLabel}`
  );

  if (dasha.dashaBalance) {
    drawKeyValueLine(
      'Birth Dasha Balance',
      `${dasha.dashaBalance.lordName} (${dasha.dashaBalance.balanceYears}Y ${dasha.dashaBalance.balanceMonths}M ${dasha.dashaBalance.balanceDays}D remaining | Ends ${dasha.dashaBalance.endDateIso})`
    );
    drawKeyValueLine(
      'Dasha Sandhi Window',
      `${dasha.dashaBalance.sandhiStartIso} to ${dasha.dashaBalance.sandhiEndIso}`
    );
  }
  y += 6;

  // 3. COMPLETE PLANETARY POSITIONS TABLE (ALL 9 GRAHAS)
  drawSectionHeading('Sidereal Planetary Longitudes & Bhavas', [14, 165, 233]);
  const cols = [
    { label: 'Graha', x: marginX + 6, w: 105 },
    { label: 'Rashi (Zodiac)', x: marginX + 115, w: 120 },
    { label: 'Degree', x: marginX + 240, w: 82 },
    { label: 'House', x: marginX + 325, w: 45 },
    { label: 'Nakshatra & Pada', x: marginX + 375, w: 110 },
    { label: 'Motion', x: marginX + 485, w: 55 },
  ];

  const drawTableHeader = () => {
    ensureSpace(26);
    doc.setFillColor(15, 23, 42);
    doc.rect(marginX, y, contentWidth, 20, 'F');
    doc.setTextColor(248, 250, 252);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    for (const c of cols) {
      doc.text(c.label, c.x, y + 13);
    }
    y += 22;
  };

  drawTableHeader();

  planets.forEach((planet, idx) => {
    if (y + 20 > pageHeight - 52) {
      doc.addPage();
      drawPageHeaderBand(false);
      drawTableHeader();
    }
    const transit = calculateTransitInfo(planet);
    const house = getPlanetHouse(planet.currentDegree, ascendantDegree);

    if (idx % 2 === 0) {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, y - 2, contentWidth, 18, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(toPdfText(`${planet.name} (${planet.vedicName})`), cols[0].x, y + 10);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(30, 41, 59);
    doc.text(toPdfText(`${transit.rashi.sanskritName} (${transit.rashi.name})`), cols[1].x, y + 10);
    doc.text(toPdfText(formatDMS(transit.degreeInSign)), cols[2].x, y + 10);
    doc.text(toPdfText(`H${house}`), cols[3].x, y + 10);
    doc.text(toPdfText(`${transit.nakshatra.name} (P${transit.pada})`), cols[4].x, y + 10);
    doc.text(planet.isRetrograde ? 'Retrograde' : 'Direct', cols[5].x, y + 10);

    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(marginX, y + 16, pageWidth - marginX, y + 16);
    y += 18;
  });

  y += 12;

  // 4. SELECTED PREDICTOR MODULES (COMPLETE DATA FOR EVERY SELECTED OPTION)
  if (selectedChoices.includes('avatar')) {
    drawSectionHeading('1. Vedic Avatar Profile', [124, 58, 237]);
    drawKeyValueLine('Avatar Title', report.avatar.title);
    drawKeyValueLine('Archetype', report.avatar.archetype);
    drawKeyValueLine('Guardian Graha', report.avatar.guardianPlanet);
    drawKeyValueLine('Presiding Deity', report.avatar.deity);
    drawKeyValueLine('Nakshatra Motto', report.avatar.motto);
    drawKeyValueLine('Dominant Element', report.avatar.element);
    drawKeyValueLine('Ascendant Rashi', report.avatar.rashiName);
    drawParagraph(report.avatar.narrative);
    y += 6;
  }

  if (selectedChoices.includes('education')) {
    drawSectionHeading('2. Education Recommendations', [2, 132, 199]);
    report.education.primaryStreams.forEach((stream, idx) => {
      drawKeyValueLine(`Recommended Stream ${idx + 1}`, stream);
    });
    drawKeyValueLine('Learning Style', report.education.learningStyle);
    drawKeyValueLine('Current Peak Window', report.education.peakFocusWindow);
    drawKeyValueLine('Astrological Basis', report.education.houseBasis);
    y += 6;
  }

  if (selectedChoices.includes('jobs')) {
    drawSectionHeading('3. Job & Career Recommendations', [217, 119, 6]);
    report.jobs.idealRoles.forEach((role, idx) => {
      drawKeyValueLine(`Aligned Role ${idx + 1}`, role);
    });
    drawKeyValueLine('Work Environment', report.jobs.workEnvironment);
    drawKeyValueLine('Leadership Path', report.jobs.leadershipPath);
    drawKeyValueLine('Karma Bhava Basis', report.jobs.houseBasis);
    y += 6;
  }

  if (selectedChoices.includes('traits')) {
    drawSectionHeading('4. Traits & Elemental Balance', [5, 150, 105]);
    drawKeyValueLine('Core Strengths', report.traits.coreStrengths.join(' | '));
    drawKeyValueLine('Dominant Element', report.traits.dominantElement);
    drawKeyValueLine('Favorable Day', report.traits.favorableDay);
    drawKeyValueLine('Temperament', report.traits.temperament);
    drawKeyValueLine('Growth Edge', report.traits.growthEdge);

    // Visual Elemental Composition Bars
    ensureSpace(88);
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Elemental Composition Breakdown:', marginX + 4, y);
    y += 14;

    const elements: { key: 'Fire' | 'Earth' | 'Air' | 'Water'; rgb: [number, number, number] }[] = [
      { key: 'Fire', rgb: [245, 158, 11] },
      { key: 'Earth', rgb: [16, 185, 129] },
      { key: 'Air', rgb: [14, 165, 233] },
      { key: 'Water', rgb: [99, 102, 241] },
    ];

    for (const el of elements) {
      const pct = report.traits.elementBalance[el.key];
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text(`${el.key} (${pct}%)`, marginX + 8, y + 8);

      const barX = marginX + 90;
      const barW = contentWidth - 104;
      doc.setFillColor(226, 232, 240);
      doc.roundedRect(barX, y + 1, barW, 8, 3, 3, 'F');
      if (pct > 0) {
        doc.setFillColor(el.rgb[0], el.rgb[1], el.rgb[2]);
        doc.roundedRect(barX, y + 1, Math.max(6, (barW * pct) / 100), 8, 3, 3, 'F');
      }
      y += 15;
    }
  }

  // Page numbers footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 34, pageWidth - marginX, pageHeight - 34);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('DAIVA Sidereal Astrology & Predictor System', marginX, pageHeight - 20);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 20, {
      align: 'right',
    });
  }

  const safeSlug = (report.subjectName || 'seeker')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .toLowerCase() || 'seeker';
  const filename = `daiva_predictor_report_${safeSlug}.pdf`;
  doc.save(filename);
  return filename;
}
