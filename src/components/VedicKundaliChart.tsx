import React from 'react';
import { Planet, Rashi } from '../types';
import { RASHIS } from '../data/vedicData';
import { formatDMS } from '../utils/astronomical';

interface VedicKundaliChartProps {
  planets: Planet[];
  ascendantDegree: number; // 0 to 360
  chartType?: 'north' | 'south';
  userName?: string;
  profilePhoto?: string;
}

const HOUSE_NAMES: Record<number, string> = {
  1: '1st House (Lagna)',
  2: '2nd House (Dhana)',
  3: '3rd House (Sahaja)',
  4: '4th House (Sukha)',
  5: '5th House (Putra)',
  6: '6th House (Satru)',
  7: '7th House (Yuvati)',
  8: '8th House (Randhra)',
  9: '9th House (Dharma)',
  10: '10th House (Karma)',
  11: '11th House (Labha)',
  12: '12th House (Vyaya)',
};

const PLANET_SHORT_CODES: Record<string, string> = {
  sun: 'Su',
  moon: 'Mo',
  mars: 'Ma',
  mercury: 'Me',
  jupiter: 'Ju',
  venus: 'Ve',
  saturn: 'Sa',
  rahu: 'Ra',
  ketu: 'Ke',
};

const PLANET_COLORS: Record<string, string> = {
  sun: '#f59e0b',
  moon: '#e2e8f0',
  mars: '#ef4444',
  mercury: '#10b981',
  jupiter: '#facc15',
  venus: '#ec4899',
  saturn: '#3b82f6',
  rahu: '#8b5cf6',
  ketu: '#64748b',
};

export const VedicKundaliChart: React.FC<VedicKundaliChartProps> = ({
  planets = [],
  ascendantDegree = 0,
  chartType = 'north',
  userName = 'Birth Chart',
  profilePhoto,
}) => {
  const safeAscendant = typeof ascendantDegree === 'number' && !isNaN(ascendantDegree) ? ascendantDegree : 0;
  const normAscDeg = ((safeAscendant % 360) + 360) % 360;
  // Calculate Ascendant Rashi Index (1 to 12)
  const lagnaRashiIndex = Math.floor(normAscDeg / 30) + 1; // 1 = Aries, 2 = Taurus ... 12 = Pisces

  // Map each planet to its House number (1 to 12) relative to Lagna
  const housePlanets: Record<number, { code: string; name: string; color: string; deg: number; retro: boolean }[]> = {};
  for (let h = 1; h <= 12; h++) {
    housePlanets[h] = [];
  }

  if (Array.isArray(planets)) {
    planets.forEach((planet) => {
      if (!planet) return;
      const deg = typeof planet.currentDegree === 'number' && !isNaN(planet.currentDegree) ? planet.currentDegree : 0;
      const normPDeg = ((deg % 360) + 360) % 360;
      const pRashiIndex = Math.floor(normPDeg / 30) + 1; // 1 to 12

      // House relative to Lagna:
      let houseNo = ((pRashiIndex - lagnaRashiIndex) % 12 + 12) % 12 + 1; // Always 1..12

      if (!housePlanets[houseNo]) {
        housePlanets[houseNo] = [];
      }

      const pId = planet.id || 'planet';
      const pName = planet.name || pId;
      const code = PLANET_SHORT_CODES[pId] || pName.slice(0, 2);
      const color = PLANET_COLORS[pId] || planet.color || '#ffffff';

      housePlanets[houseNo].push({
        code,
        name: pName,
        color,
        deg: normPDeg % 30,
        retro: !!planet.isRetrograde,
      });
    });
  }

  // Helper function to get Rashi number for House H (1 to 12)
  const getRashiForHouse = (houseNo: number) => {
    let r = (lagnaRashiIndex + houseNo - 2) % 12 + 1;
    return r;
  };

  // North Indian Chart SVG coordinate calculations
  // Square 300x300. Diagonals and inner diamond.
  // Diamonds and triangles for 12 houses:
  // House 1: Top Center Diamond [(150,150), (150,0), (75,75), (225,75)] -> center (150, 65)
  // House 2: Top-Left Triangle [(0,0), (150,0), (75,75)] -> center (75, 30)
  // House 3: Left-Top Triangle [(0,0), (0,150), (75,75)] -> center (30, 75)
  // House 4: Left Center Diamond [(150,150), (0,150), (75,75), (75,225)] -> center (65, 150)
  // House 5: Left-Bottom Triangle [(0,150), (0,300), (75,225)] -> center (30, 225)
  // House 6: Bottom-Left Triangle [(0,300), (150,300), (75,225)] -> center (75, 270)
  // House 7: Bottom Center Diamond [(150,150), (150,300), (75,225), (225,225)] -> center (150, 235)
  // House 8: Bottom-Right Triangle [(150,300), (300,300), (225,225)] -> center (225, 270)
  // House 9: Right-Bottom Triangle [(300,150), (300,300), (225,225)] -> center (270, 225)
  // House 10: Right Center Diamond [(150,150), (300,150), (225,75), (225,225)] -> center (235, 150)
  // House 11: Right-Top Triangle [(300,0), (300,150), (225,75)] -> center (270, 75)
  // House 12: Top-Right Triangle [(150,0), (300,0), (225,75)] -> center (225, 30)

  const houseCentersNorth: Record<number, { x: number; y: number; rashiX: number; rashiY: number }> = {
    1: { x: 150, y: 70, rashiX: 150, rashiY: 25 },
    2: { x: 70, y: 35, rashiX: 110, rashiY: 18 },
    3: { x: 35, y: 70, rashiX: 18, rashiY: 110 },
    4: { x: 70, y: 150, rashiX: 25, rashiY: 150 },
    5: { x: 35, y: 230, rashiX: 18, rashiY: 190 },
    6: { x: 70, y: 265, rashiX: 110, rashiY: 282 },
    7: { x: 150, y: 230, rashiX: 150, rashiY: 275 },
    8: { x: 230, y: 265, rashiX: 190, rashiY: 282 },
    9: { x: 265, y: 230, rashiX: 282, rashiY: 190 },
    10: { x: 230, y: 150, rashiX: 275, rashiY: 150 },
    11: { x: 265, y: 70, rashiX: 282, rashiY: 110 },
    12: { x: 230, y: 35, rashiX: 190, rashiY: 18 },
  };

  // South Indian Fixed Rashi Positions (4x4 outer perimeter grid)
  // Rashi 1 (Aries) = (col 1, row 0), Rashi 2 (Taurus) = (col 2, row 0), Rashi 3 (Gemini) = (col 3, row 0)...
  const southRashiGrid: Record<number, { col: number; row: number }> = {
    12: { col: 0, row: 0 }, // Pisces
    1: { col: 1, row: 0 },  // Aries
    2: { col: 2, row: 0 },  // Taurus
    3: { col: 3, row: 0 },  // Gemini
    4: { col: 3, row: 1 },  // Cancer
    5: { col: 3, row: 2 },  // Leo
    6: { col: 3, row: 3 },  // Virgo
    7: { col: 2, row: 3 },  // Libra
    8: { col: 1, row: 3 },  // Scorpio
    9: { col: 0, row: 3 },  // Sagittarius
    10: { col: 0, row: 2 }, // Capricorn
    11: { col: 0, row: 1 }, // Aquarius
  };

  return (
    <div className="flex flex-col items-center w-full font-sans">
      <div className="mb-2 text-center flex flex-col items-center gap-1">
        {profilePhoto && (
          <img
            src={profilePhoto}
            alt={userName || 'Seeker'}
            className="w-10 h-10 rounded-full border border-amber-400/60 object-cover shadow-[0_0_10px_rgba(245,158,11,0.3)] mb-0.5"
          />
        )}
        <span className="text-xs font-mono font-bold tracking-widest text-blue-300 uppercase">
          VEDIC KUNDALI ({chartType === 'north' ? 'NORTH INDIAN DIAMOND' : 'SOUTH INDIAN GRID'})
        </span>
        <span className="text-[10px] text-slate-300 block font-mono">
          Lagna: <strong className="text-blue-300">{(RASHIS[lagnaRashiIndex - 1] ?? RASHIS[0]).sanskritName} ({(RASHIS[lagnaRashiIndex - 1] ?? RASHIS[0]).name})</strong>
        </span>
      </div>

      <div className="relative w-full max-w-[340px] aspect-square bg-slate-950/90 border-2 border-blue-500/40 rounded-2xl p-2 shadow-[0_0_30px_rgba(59,130,246,0.25)]">
        {chartType === 'north' ? (
          <svg viewBox="0 0 300 300" className="w-full h-full overflow-visible">
            {/* Background Grid & Lines */}
            <rect x="2" y="2" width="296" height="296" fill="none" stroke="#3b82f6" strokeWidth="1.5" opacity="0.6" />
            <rect x="6" y="6" width="288" height="288" fill="none" stroke="#1d4ed8" strokeWidth="0.8" opacity="0.4" />

            {/* Diagonals */}
            <line x1="2" y1="2" x2="298" y2="298" stroke="#3b82f6" strokeWidth="1" opacity="0.4" />
            <line x1="298" y1="2" x2="2" y2="298" stroke="#3b82f6" strokeWidth="1" opacity="0.4" />

            {/* Inner Diamond */}
            <polygon points="150,2 298,150 150,298 2,150" fill="none" stroke="#38bdf8" strokeWidth="1.2" opacity="0.7" />

            {/* Render Houses, Rashi Numbers, & Planets */}
            {Array.from({ length: 12 }).map((_, idx) => {
              const hNo = idx + 1;
              const pos = houseCentersNorth[hNo];
              const rashiVal = getRashiForHouse(hNo);
              const pList = housePlanets[hNo] || [];

              return (
                <g key={`house-${hNo}`}>
                  {/* Rashi Number */}
                  <text
                    x={pos.rashiX}
                    y={pos.rashiY}
                    fill="#93c5fd"
                    fontSize="10"
                    fontWeight="bold"
                    fontFamily="monospace"
                    textAnchor="middle"
                    dominantBaseline="central"
                    opacity="0.85"
                  >
                    {rashiVal}
                  </text>

                  {/* Lagna Badge in House 1 */}
                  {hNo === 1 && (
                    <text
                      x="150"
                      y="48"
                      fill="#38bdf8"
                      fontSize="9"
                      fontWeight="bold"
                      fontFamily="monospace"
                      textAnchor="middle"
                    >
                      Asc (Lagna)
                    </text>
                  )}

                  {/* Planet Pills/Symbols inside House */}
                  <g transform={`translate(${pos.x}, ${pos.y})`}>
                    {pList.map((p, pIdx) => {
                      const offsetY = (pIdx - (pList.length - 1) / 2) * 14;
                      return (
                        <g key={`p-${hNo}-${pIdx}`} transform={`translate(0, ${offsetY})`}>
                          <text
                            x="0"
                            y="0"
                            fill={p.color}
                            fontSize="11"
                            fontWeight="bold"
                            fontFamily="monospace"
                            textAnchor="middle"
                            dominantBaseline="central"
                            filter="drop-shadow(0px 0px 4px currentColor)"
                          >
                            {p.code}
                            {p.retro ? '*' : ''}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </g>
              );
            })}
          </svg>
        ) : (
          /* South Indian 4x4 Grid Format */
          <div className="w-full h-full grid grid-cols-4 grid-rows-4 border border-blue-500/50 rounded-xl overflow-hidden font-mono text-xs">
            {Array.from({ length: 16 }).map((_, cellIdx) => {
              const col = cellIdx % 4;
              const row = Math.floor(cellIdx / 4);

              // Center 2x2 area
              if ((row === 1 || row === 2) && (col === 1 || col === 2)) {
                if (row === 1 && col === 1) {
                  return (
                    <div
                      key={cellIdx}
                      className="col-span-2 row-span-2 bg-blue-950/60 border border-blue-500/30 flex flex-col items-center justify-center p-2 text-center"
                    >
                      <span className="text-xs font-bold text-blue-200 uppercase">{userName}</span>
                      <span className="text-[10px] text-blue-400">Vedic South Chart</span>
                      <span className="text-[9px] text-emerald-400 mt-1">Lagna: {(RASHIS[lagnaRashiIndex - 1] ?? RASHIS[0]).name}</span>
                    </div>
                  );
                }
                return null;
              }

              // Find which Rashi belongs to this outer cell
              const rashiEntry = Object.entries(southRashiGrid).find(
                ([_, pos]) => pos.col === col && pos.row === row
              );

              if (!rashiEntry) return <div key={cellIdx} className="border border-blue-500/20 bg-slate-900/40" />;

              const rashiNum = parseInt(rashiEntry[0], 10);
              const houseNo = ((rashiNum - lagnaRashiIndex + 12) % 12) + 1;
              const isLagna = rashiNum === lagnaRashiIndex;
              const pList = housePlanets[houseNo] || [];

              return (
                <div
                  key={cellIdx}
                  className={`relative p-1 border border-blue-500/30 bg-slate-900/60 flex flex-col justify-between ${
                    isLagna ? 'bg-blue-900/40 border-blue-400' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[9px] font-bold">
                    <span className="text-slate-400">{rashiNum}</span>
                    {isLagna && <span className="text-amber-300 font-extrabold px-1 rounded bg-amber-500/20">ASC</span>}
                  </div>

                  <div className="flex flex-wrap gap-1 items-center justify-center my-auto">
                    {pList.map((p, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] font-bold px-1 rounded bg-black/40"
                        style={{ color: p.color }}
                      >
                        {p.code}{p.retro ? '*' : ''}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="mt-2 text-[10px] text-slate-400 font-mono flex items-center justify-center gap-4">
        <span>* = Retrograde</span>
        <span>Numbers = Zodiac Rashi (1-12)</span>
      </div>

      {/* Graha Degrees by Respective House Table */}
      <div className="w-full mt-4 bg-slate-900/90 border border-blue-500/30 rounded-2xl p-3 text-mono text-xs shadow-inner">
        <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2">
          <span className="font-bold text-blue-200 tracking-wider text-[11px] uppercase">GRAHA DEGREES & RESPECTIVE HOUSES</span>
          <span className="text-[10px] text-blue-400 font-mono">Relative to Lagna</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px] font-mono">
            <thead>
              <tr className="text-slate-400 border-b border-white/10 text-[10px] uppercase">
                <th className="py-1 px-2">Graha (Planet)</th>
                <th className="py-1 px-2">Respective House</th>
                <th className="py-1 px-2">Degree in Sign</th>
                <th className="py-1 px-2">Zodiac Rashi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {/* Ascendant Row */}
              <tr className="hover:bg-white/5 bg-blue-950/20">
                <td className="py-1.5 px-2 font-bold text-sky-300 flex items-center gap-1.5">
                  <span>Ascendant (Lagna)</span>
                </td>
                <td className="py-1.5 px-2 text-amber-300 font-extrabold whitespace-nowrap">
                  1st House (Lagna)
                </td>
                <td className="py-1.5 px-2 text-blue-100 whitespace-nowrap font-bold">
                  {formatDMS(normAscDeg % 30)}
                </td>
                <td className="py-1.5 px-2 text-slate-300 whitespace-nowrap">
                  {RASHIS[lagnaRashiIndex - 1]?.sanskritName} ({RASHIS[lagnaRashiIndex - 1]?.name})
                </td>
              </tr>

              {/* Planets Rows */}
              {planets.map((p) => {
                const pDeg = typeof p.currentDegree === 'number' && !isNaN(p.currentDegree) ? p.currentDegree : 0;
                const normPDeg = ((pDeg % 360) + 360) % 360;
                const pRashiIdx = Math.floor(normPDeg / 30) + 1;
                const houseNo = ((pRashiIdx - lagnaRashiIndex + 12) % 12) + 1;
                const pColor = PLANET_COLORS[p.id] || p.color || '#ffffff';

                return (
                  <tr key={p.id} className="hover:bg-white/5">
                    <td className="py-1.5 px-2 font-bold flex items-center gap-1.5" style={{ color: pColor }}>
                      <span>{p.name}</span>
                      <span className="text-[9px] text-slate-400 font-normal">({p.vedicName})</span>
                      {p.isRetrograde && <span className="text-amber-400 text-[9px] font-bold">(R)</span>}
                    </td>
                    <td className="py-1.5 px-2 text-amber-300 font-extrabold whitespace-nowrap">
                      {HOUSE_NAMES[houseNo] || `${houseNo}th House`}
                    </td>
                    <td className="py-1.5 px-2 text-blue-100 whitespace-nowrap font-bold">
                      {formatDMS(normPDeg % 30)}
                    </td>
                    <td className="py-1.5 px-2 text-slate-300 whitespace-nowrap">
                      {RASHIS[pRashiIdx - 1]?.sanskritName} ({RASHIS[pRashiIdx - 1]?.name})
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
