import React from 'react';
import { X, Globe, Sparkles, Navigation, Layers } from 'lucide-react';
import { Planet } from '../types';
import { calculateTransitInfo, formatDMS } from '../utils/astronomical';
import { soundEngine } from '../utils/soundEngine';

interface PlanetaryEphemerisDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  planets: Planet[];
  onSelectPlanet: (planet: Planet) => void;
}

export const PlanetaryEphemerisDrawer: React.FC<PlanetaryEphemerisDrawerProps> = ({
  isOpen,
  onClose,
  planets,
  onSelectPlanet,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-xl animate-fade-in">
      <div className="relative w-full max-w-3xl h-[85vh] flex flex-col rounded-3xl bg-slate-950/70 backdrop-blur-3xl border border-white/15 shadow-[0_0_80px_rgba(37,99,235,0.25)] overflow-hidden font-mono">
        
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 bg-white/5 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-400 flex items-center justify-center text-blue-300">
              <Layers className="w-4 h-4 text-blue-300" />
            </div>
            <div>
              <h2 className="text-sm font-bold tracking-wider text-blue-100 uppercase">PLANETARY EPHEMERIS & TRANSIT MATRIX</h2>
              <p className="text-[10px] text-blue-300/80">Vedic Sidereal (Nirayana) Positions</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/5 border border-white/15 text-slate-400 hover:text-white hover:border-white/30 transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Ephemeris Table */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5">
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 text-blue-300 text-[10px] uppercase tracking-wider bg-white/5">
                  <th className="p-3">GRAHA (PLANET)</th>
                  <th className="p-3">DEGREE (DMS)</th>
                  <th className="p-3">RASHI (ZODIAC)</th>
                  <th className="p-3">NAKSHATRA & PADA</th>
                  <th className="p-3">STATUS</th>
                  <th className="p-3">SIGNIFICANCE</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {planets.map((planet) => {
                  const transit = calculateTransitInfo(planet);

                  return (
                    <tr
                      key={planet.id}
                      onClick={() => {
                        soundEngine.playChime(600, 'sine', 0.2);
                        onSelectPlanet(planet);
                        onClose();
                      }}
                      className="hover:bg-white/5 cursor-pointer transition-colors"
                    >
                      {/* Name & Sphere preview */}
                      <td className="p-3 flex items-center gap-2.5">
                        <span
                          className="w-3.5 h-3.5 rounded-full inline-block shrink-0 shadow-[0_0_8px_currentColor]"
                          style={{ backgroundColor: planet.color, color: planet.color }}
                        />
                        <div>
                          <span className="font-bold text-blue-100 flex items-center gap-1">
                            <span>{planet.symbol}</span>
                            <span>{planet.name}</span>
                          </span>
                          <span className="text-[9px] text-blue-300/70 block">{planet.vedicName}</span>
                        </div>
                      </td>

                      {/* Degree DMS */}
                      <td className="p-3 text-amber-300 font-bold whitespace-nowrap">
                        {formatDMS(planet.currentDegree)}
                      </td>

                      {/* Rashi */}
                      <td className="p-3 whitespace-nowrap">
                        <span className="text-blue-100 font-semibold flex items-center gap-1">
                          <span>{transit.rashi.symbol}</span>
                          <span>{transit.rashi.sanskritName}</span>
                        </span>
                        <span className="text-[9px] text-slate-400 block">{formatDMS(transit.degreeInSign)} in Sign</span>
                      </td>

                      {/* Nakshatra & Pada */}
                      <td className="p-3 whitespace-nowrap">
                        <span className="text-blue-100 font-semibold">{transit.nakshatra.name}</span>
                        <span className="text-[9px] text-amber-400 block font-bold">Pada {transit.pada} • Deity: {transit.nakshatra.deity}</span>
                      </td>

                      {/* Motion Status */}
                      <td className="p-3 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[9px] font-bold border ${
                            planet.isRetrograde
                              ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                              : 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                          }`}
                        >
                          {planet.isRetrograde ? 'RETROGRADE (R)' : 'DIRECT (D)'}
                        </span>
                      </td>

                      {/* Significance */}
                      <td className="p-3 text-[10px] text-slate-300 max-w-xs leading-normal">
                        {planet.significance}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer info */}
        <div className="p-4 border-t border-white/10 bg-white/5 text-[10px] text-blue-300/80 flex items-center justify-between">
          <span>Click any Graha row to highlight on Concentric Sudarshan</span>
          <span className="text-amber-300 font-bold">Ayanamsha: Lahiri (Chitra Paksha)</span>
        </div>
      </div>
    </div>
  );
};
