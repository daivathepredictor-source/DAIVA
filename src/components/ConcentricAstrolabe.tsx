import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Play, Pause, X } from 'lucide-react';
import { NAKSHATRAS, RASHIS } from '../data/vedicData';
import { Planet, Nakshatra, Rashi } from '../types';
import { polarToCartesian, formatDMS, calculatePanchanga } from '../utils/astronomical';
import { soundEngine } from '../utils/soundEngine';

const formatDDMMYYYY = (date: Date) => {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${day}-${month}-${year}`;
};

const format24hTime = (date: Date) => {
  const hrs = String(date.getHours()).padStart(2, '0');
  const mins = String(date.getMinutes()).padStart(2, '0');
  const secs = String(date.getSeconds()).padStart(2, '0');
  return `${hrs}:${mins}:${secs}`;
};

interface ConcentricAstrolabeProps {
  planets: Planet[];
  onSelectPlanet: (planet: Planet) => void;
  onSelectNakshatra: (nakshatra: Nakshatra) => void;
  onSelectRashi: (rashi: Rashi) => void;
  onStepTime: (days: number) => void;
  onResetTime: () => void;
  isCustomDate: boolean;
  selectedPlanet: Planet | null;
  selectedNakshatra: Nakshatra | null;
  selectedRashi: Rashi | null;
  targetDate?: Date;
}

export const ConcentricAstrolabe: React.FC<ConcentricAstrolabeProps> = ({
  planets,
  onSelectPlanet,
  onSelectNakshatra,
  onSelectRashi,
  onStepTime,
  onResetTime,
  isCustomDate,
  selectedPlanet,
  selectedNakshatra,
  selectedRashi,
  targetDate,
}) => {
  const [isAutoOrbiting, setIsAutoOrbiting] = useState(false);
  const [hoveredElement, setHoveredElement] = useState<{ type: 'planet' | 'nakshatra' | 'rashi'; item: any } | null>(null);
  const [liveNow, setLiveNow] = useState<Date>(() => new Date());
  const [isCoreOrbOpen, setIsCoreOrbOpen] = useState(false);

  // Close maximized orb on Escape key
  useEffect(() => {
    if (!isCoreOrbOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCoreOrbOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCoreOrbOpen]);

  // Tick live clock every second when viewing live transit
  useEffect(() => {
    if (isCustomDate) return;
    const timer = setInterval(() => {
      setLiveNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, [isCustomDate]);

  // Auto-orbit loop
  useEffect(() => {
    if (!isAutoOrbiting) return;
    const interval = setInterval(() => {
      onStepTime(0.2);
    }, 100);
    return () => clearInterval(interval);
  }, [isAutoOrbiting, onStepTime]);

  const refDate = isCustomDate ? (targetDate || new Date()) : liveNow;
  const sunDeg = planets.find((p) => p.id === 'sun')?.currentDegree ?? 0;
  const moonDeg = planets.find((p) => p.id === 'moon')?.currentDegree ?? 0;
  const panchanga = calculatePanchanga(refDate, sunDeg, moonDeg);

  // Dimensions math for concentric rings
  const size = 680; // viewBox size
  const center = size / 2;

  // Radii specification:
  // Central Blue Core Circle: r = 125
  // Inner Ring (Nakshatras): rInner = 135, rOuter = 185
  // Outer Ring (Rashis): rInner = 190, rOuter = 245
  // Planet Perimeter Line: r = 250 (Where 9 planet spheres sit!)
  const rCore = 120;
  const rNakshatraInner = 132;
  const rNakshatraOuter = 182;
  const rRashiInner = 188;
  const rRashiOuter = 242;
  const rPlanetPerimeter = 252;

  return (
    <div className="relative flex flex-col items-center justify-center w-full h-full min-h-0 max-w-4xl mx-auto p-1 sm:p-2 select-none">
      
      {/* TIME & ORBIT CONTROLS FLOATING BADGE */}
      <div className="relative z-20 shrink-0 flex flex-wrap items-center justify-center gap-1 sm:gap-2 mb-1.5 sm:mb-2 px-2.5 sm:px-4 py-1.5 sm:py-2 max-w-[96vw] rounded-2xl sm:rounded-full bg-white/5 border border-white/10 backdrop-blur-md text-[10px] sm:text-[11px] font-mono shadow-xl">
        <button
          onClick={() => {
            soundEngine.playChime(400);
            onStepTime(-1);
          }}
          className="px-2 sm:px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-blue-200 hover:bg-white/15 transition-all cursor-pointer"
          title="-1 Day"
        >
          -1D
        </button>
        <button
          onClick={() => {
            soundEngine.playChime(450);
            onStepTime(-30);
          }}
          className="px-2 sm:px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-blue-200 hover:bg-white/15 transition-all cursor-pointer"
          title="-30 Days"
        >
          -1M
        </button>

        <button
          onClick={() => {
            soundEngine.playChime(500);
            onResetTime();
          }}
          className={`px-2.5 sm:px-3 py-0.5 rounded-full font-semibold transition-all border cursor-pointer ${
            !isCustomDate
              ? 'bg-blue-500/30 border-blue-400 text-blue-100 shadow-[0_0_12px_rgba(59,130,246,0.5)]'
              : 'bg-white/5 border-white/10 text-slate-400 hover:text-blue-200'
          }`}
        >
          LIVE TRANSIT
        </button>

        <button
          onClick={() => {
            soundEngine.playChime(550);
            onStepTime(1);
          }}
          className="px-2 sm:px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-blue-200 hover:bg-white/15 transition-all cursor-pointer"
          title="+1 Day"
        >
          +1D
        </button>
        <button
          onClick={() => {
            soundEngine.playChime(600);
            onStepTime(30);
          }}
          className="px-2 sm:px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-blue-200 hover:bg-white/15 transition-all cursor-pointer"
          title="+30 Days"
        >
          +1M
        </button>

        <span className="hidden sm:inline-block w-px h-3 bg-white/15 mx-1" />

        <button
          onClick={() => {
            soundEngine.playChime(isAutoOrbiting ? 350 : 700);
            setIsAutoOrbiting(!isAutoOrbiting);
          }}
          className={`flex items-center gap-1 px-2.5 sm:px-3 py-0.5 rounded-full transition-all border cursor-pointer ${
            isAutoOrbiting
              ? 'bg-blue-600/40 border-blue-400 text-blue-100 shadow-[0_0_15px_rgba(59,130,246,0.5)] animate-pulse'
              : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/30'
          }`}
        >
          {isAutoOrbiting ? <Pause className="w-3 h-3 text-blue-300" /> : <Play className="w-3 h-3 text-blue-300" />}
          <span>{isAutoOrbiting ? 'ORBITING' : 'AUTO ORBIT'}</span>
        </button>
      </div>

      {/* ASTROLABE SVG CANVAS */}
      <div className="relative w-full aspect-square max-w-[min(92vw,560px,calc(100dvh-215px))] max-h-[min(92vw,560px,calc(100dvh-215px))] flex items-center justify-center">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="w-full h-full overflow-visible drop-shadow-[0_0_30px_rgba(6,182,212,0.15)]"
        >
          <defs>
            {/* Central Core Gradient */}
            <radialGradient id="coreGradient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#0284c7" stopOpacity="0.85" />
              <stop offset="60%" stopColor="#0f172a" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#020617" stopOpacity="0.98" />
            </radialGradient>

            {/* Glowing Ring Filters */}
            <filter id="cyanGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feGaussianBlur stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id="goldGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            {/* Pattern for background Sudarshan tick marks */}
            <radialGradient id="ringGlow" cx="50%" cy="50%" r="50%">
              <stop offset="70%" stopColor="#082f49" stopOpacity="0" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.25" />
            </radialGradient>

            {/* Circular safety clip inside Sudarshan core */}
            <clipPath id="sudarshanCoreClip">
              <circle cx={center} cy={center} r={rCore - 8} />
            </clipPath>
          </defs>

          {/* BACKGROUND ASTROLABE BASE CIRCLES */}
          <circle cx={center} cy={center} r={rPlanetPerimeter + 18} fill="none" stroke="#0e7490" strokeWidth="1" strokeDasharray="3 3" opacity="0.4" />
          <circle cx={center} cy={center} r={rPlanetPerimeter} fill="none" stroke="#38bdf8" strokeWidth="1.5" opacity="0.8" filter="url(#cyanGlow)" />
          <circle cx={center} cy={center} r={rRashiOuter} fill="none" stroke="#0284c7" strokeWidth="1" opacity="0.6" />
          <circle cx={center} cy={center} r={rRashiInner} fill="none" stroke="#0369a1" strokeWidth="1" opacity="0.6" />
          <circle cx={center} cy={center} r={rNakshatraInner} fill="none" stroke="#0e7490" strokeWidth="1" opacity="0.6" />

          {/* 1. OUTER RING: 12 RASHIS (30° SEGMENTS) - CLEAN CLASSIC ZODIAC SYMBOLS ONLY */}
          {RASHIS.map((rashi) => {
            const startAngle = rashi.degreeStart;
            const endAngle = rashi.degreeEnd;
            const midAngle = (startAngle + endAngle) / 2;

            const isSelected = selectedRashi?.id === rashi.id;
            const isHovered = hoveredElement?.type === 'rashi' && hoveredElement?.item.id === rashi.id;

            // Dividers
            const pStartInner = polarToCartesian(center, center, rRashiInner, startAngle);
            const pStartOuter = polarToCartesian(center, center, rRashiOuter, startAngle);

            // Symbol position
            const pSymbol = polarToCartesian(center, center, (rRashiInner + rRashiOuter) / 2, midAngle);

            return (
              <g
                key={`rashi-${rashi.id}`}
                className="cursor-pointer transition-all duration-300"
                onClick={() => {
                  soundEngine.playChime(480, 'sine', 0.2);
                  onSelectRashi(rashi);
                }}
                onMouseEnter={() => setHoveredElement({ type: 'rashi', item: rashi })}
                onMouseLeave={() => setHoveredElement(null)}
              >
                {/* Divider Line */}
                <line
                  x1={pStartInner.x}
                  y1={pStartInner.y}
                  x2={pStartOuter.x}
                  y2={pStartOuter.y}
                  stroke={isSelected || isHovered ? '#38bdf8' : '#0284c7'}
                  strokeWidth={isSelected || isHovered ? '2' : '0.8'}
                  opacity={isSelected || isHovered ? '1' : '0.5'}
                />

                {/* Segment Background Hover Fill */}
                <path
                  d={`
                    M ${pStartInner.x} ${pStartInner.y}
                    L ${pStartOuter.x} ${pStartOuter.y}
                    A ${rRashiOuter} ${rRashiOuter} 0 0 1 ${polarToCartesian(center, center, rRashiOuter, endAngle).x} ${polarToCartesian(center, center, rRashiOuter, endAngle).y}
                    L ${polarToCartesian(center, center, rRashiInner, endAngle).x} ${polarToCartesian(center, center, rRashiInner, endAngle).y}
                    A ${rRashiInner} ${rRashiInner} 0 0 0 ${pStartInner.x} ${pStartInner.y}
                  `}
                  fill={isSelected ? '#0284c7' : isHovered ? '#0e7490' : 'transparent'}
                  opacity={isSelected ? 0.35 : isHovered ? 0.2 : 0}
                  className="transition-opacity duration-200"
                />

                {/* Classic Zodiac Micro Symbol Path */}
                <g transform={`translate(${pSymbol.x - 10}, ${pSymbol.y - 10}) scale(0.85)`}>
                  <path
                    d={rashi.symbolSvg}
                    fill="none"
                    stroke={isSelected ? '#38bdf8' : isHovered ? '#7dd3fc' : '#bae6fd'}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={isSelected || isHovered ? 1 : 0.85}
                  />
                </g>
              </g>
            );
          })}

          {/* 2. INNER RING: 27 NAKSHATRAS (13.3333° SEGMENTS) - MINIMALIST CELESTIAL MICRO-SYMBOLS ONLY */}
          {NAKSHATRAS.map((nak) => {
            const startAngle = nak.degreeStart;
            const endAngle = nak.degreeEnd;
            const midAngle = (startAngle + endAngle) / 2;

            const isSelected = selectedNakshatra?.id === nak.id;
            const isHovered = hoveredElement?.type === 'nakshatra' && hoveredElement?.item.id === nak.id;

            // Dividers
            const pStartInner = polarToCartesian(center, center, rNakshatraInner, startAngle);
            const pStartOuter = polarToCartesian(center, center, rNakshatraOuter, startAngle);

            // Symbol position
            const pSymbol = polarToCartesian(center, center, (rNakshatraInner + rNakshatraOuter) / 2, midAngle);

            return (
              <g
                key={`nak-${nak.id}`}
                className="cursor-pointer transition-all duration-300"
                onClick={() => {
                  soundEngine.playChime(520, 'sine', 0.2);
                  onSelectNakshatra(nak);
                }}
                onMouseEnter={() => setHoveredElement({ type: 'nakshatra', item: nak })}
                onMouseLeave={() => setHoveredElement(null)}
              >
                {/* Thin Segment Divider Line */}
                <line
                  x1={pStartInner.x}
                  y1={pStartInner.y}
                  x2={pStartOuter.x}
                  y2={pStartOuter.y}
                  stroke={isSelected || isHovered ? '#38bdf8' : '#0369a1'}
                  strokeWidth={isSelected || isHovered ? '1.5' : '0.5'}
                  opacity={isSelected || isHovered ? '0.9' : '0.4'}
                />

                {/* Nakshatra Micro Symbol (No text name on the ring!) */}
                <g transform={`translate(${pSymbol.x - 7}, ${pSymbol.y - 7}) scale(0.6)`}>
                  <path
                    d={nak.symbolSvg}
                    fill="none"
                    stroke={isSelected ? '#38bdf8' : isHovered ? '#a5f3fc' : '#e0f2fe'}
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={isSelected || isHovered ? 1 : 0.75}
                  />
                </g>
              </g>
            );
          })}

          {/* 3. PLANET BORDER & RADII: 9 PLANET SPHERES & CLOCK-HAND-LIKE RADIAL LINES */}
          {planets.map((planet) => {
            const planetAngle = planet.currentDegree;
            
            // Radial line starts from center core perimeter and extends out to planet sphere
            const pCenterPerimeter = polarToCartesian(center, center, rCore, planetAngle);
            const pPlanetPos = polarToCartesian(center, center, rPlanetPerimeter, planetAngle);

            const isSelected = selectedPlanet?.id === planet.id;
            const isHovered = hoveredElement?.type === 'planet' && hoveredElement?.item.id === planet.id;

            return (
              <g
                key={`planet-group-${planet.id}`}
                className="cursor-pointer group"
                onClick={() => {
                  soundEngine.playChime(650, 'triangle', 0.3);
                  onSelectPlanet(planet);
                }}
                onMouseEnter={() => setHoveredElement({ type: 'planet', item: planet })}
                onMouseLeave={() => setHoveredElement(null)}
              >
                {/* Fine Clock-Hand-Like Radial Laser Alignment Line */}
                <line
                  x1={pCenterPerimeter.x}
                  y1={pCenterPerimeter.y}
                  x2={pPlanetPos.x}
                  y2={pPlanetPos.y}
                  stroke={planet.color}
                  strokeWidth={isSelected || isHovered ? '2' : '1'}
                  strokeDasharray={planet.isRetrograde ? '4 2' : 'none'}
                  opacity={isSelected || isHovered ? '1' : '0.7'}
                  filter={isSelected || isHovered ? 'url(#cyanGlow)' : 'none'}
                />

                {/* Laser Point pulse at central core junction */}
                <circle
                  cx={pCenterPerimeter.x}
                  cy={pCenterPerimeter.y}
                  r="2.5"
                  fill={planet.color}
                  className="animate-ping"
                  style={{ animationDuration: '3s' }}
                />

                {/* Planet Sphere Outer Glow Ring */}
                <circle
                  cx={pPlanetPos.x}
                  cy={pPlanetPos.y}
                  r={isSelected ? '15' : '12'}
                  fill="none"
                  stroke={planet.color}
                  strokeWidth="1.5"
                  opacity={isSelected || isHovered ? '0.9' : '0.4'}
                  className="transition-all duration-300"
                />

                {/* Photorealistic Spherical Body */}
                <circle
                  cx={pPlanetPos.x}
                  cy={pPlanetPos.y}
                  r={isSelected ? '10' : '8'}
                  fill={`url(#planetGrad-${planet.id})`}
                  style={{
                    filter: `drop-shadow(0 0 8px ${planet.glowColor})`,
                  }}
                  className="transition-all duration-300 hover:scale-125"
                />

                {/* Define Planet Gradient Pattern dynamically */}
                <defs>
                  <radialGradient id={`planetGrad-${planet.id}`} cx="35%" cy="35%" r="65%">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="40%" stopColor={planet.color} />
                    <stop offset="100%" stopColor="#090d16" />
                  </radialGradient>
                </defs>

                {/* Planet Symbol in center of sphere */}
                <text
                  x={pPlanetPos.x}
                  y={pPlanetPos.y + 3}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="8"
                  fontWeight="bold"
                  className="pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] font-mono"
                >
                  {planet.symbol}
                </text>
              </g>
            );
          })}

          {/* 4. CENTRAL SUDARSHAN CORE DIAL */}
          <g
            role="button"
            tabIndex={0}
            aria-label="Maximize Sudarshan Panchanga Orb"
            className="cursor-pointer group focus:outline-none"
            onClick={() => {
              soundEngine.playChime(580, 'sine', 0.25);
              setIsCoreOrbOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                soundEngine.playChime(580, 'sine', 0.25);
                setIsCoreOrbOpen(true);
              }
            }}
          >
            {/* Outer Glowing Energy Ripples */}
            <circle
              cx={center}
              cy={center}
              r={rCore + 3}
              fill="none"
              stroke="#38bdf8"
              strokeWidth="1.5"
              className="animate-pulse"
              style={{ animationDuration: '2.5s' }}
              filter="url(#cyanGlow)"
            />

            {/* Central Translucent Deep Core Circle */}
            <circle
              cx={center}
              cy={center}
              r={rCore}
              fill="url(#coreGradient)"
              stroke="#0ea5e9"
              strokeOpacity="0.65"
              strokeWidth="2"
              className="shadow-2xl transition-all duration-200 group-hover:stroke-cyan-300"
            />

            {/* Inner Geometry Reticle */}
            <circle cx={center} cy={center} r={rCore - 8} fill="#020617" fillOpacity="0.72" stroke="#38bdf8" strokeWidth="0.8" strokeOpacity="0.32" strokeDasharray="6 4" />

            {/* Core Telemetry Stack (strictly inside circular chord safe margins) */}
            <g clipPath="url(#sudarshanCoreClip)" textAnchor="middle" className="font-mono select-none">
              {/* Time on top */}
              <text
                x={center}
                y={center - 68}
                fill="#f0f9ff"
                fontSize="16"
                fontWeight="700"
                letterSpacing="1"
              >
                {format24hTime(refDate)}
              </text>

              {/* Very small 24h time format label directly below Time */}
              <text
                x={center}
                y={center - 54}
                fill="#67e8f9"
                fontSize="6.8"
                fontWeight="600"
                letterSpacing="1.4"
                opacity="0.88"
              >
                24H TIME FORMAT
              </text>

              {/* Upper Hairline */}
              <line
                x1={center - 62}
                y1={center - 44}
                x2={center + 62}
                y2={center - 44}
                stroke="#38bdf8"
                strokeOpacity="0.28"
                strokeWidth="0.8"
              />

              {/* Panchanga Elements (Above the Date — wide middle chord) */}
              <text
                x={center}
                y={center - 27}
                fill="#bae6fd"
                fontSize="8.2"
                fontWeight="600"
              >
                {`${panchanga.vara} · ${panchanga.tithi}`}
              </text>

              <text
                x={center}
                y={center - 11}
                fill="#fde68a"
                fontSize="8.6"
                fontWeight="700"
              >
                {`Nak: ${panchanga.nakshatra}`}
              </text>

              <text
                x={center}
                y={center + 5}
                fill="#cbd5e1"
                fontSize="8"
                fontWeight="500"
              >
                {`Y: ${panchanga.yoga} · K: ${panchanga.karana}`}
              </text>

              {/* Lower Hairline */}
              <line
                x1={center - 62}
                y1={center + 17}
                x2={center + 62}
                y2={center + 17}
                stroke="#38bdf8"
                strokeOpacity="0.28"
                strokeWidth="0.8"
              />

              {/* Date Box cleanly inside lower chord */}
              <rect
                x={center - 54}
                y={center + 25}
                width={108}
                height={24}
                rx={12}
                fill="#082f49"
                fillOpacity="0.85"
                stroke="#22d3ee"
                strokeOpacity="0.55"
                strokeWidth="1"
              />
              <text
                x={center}
                y={center + 41}
                fill="#a5f3fc"
                fontSize="11.5"
                fontWeight="700"
                letterSpacing="0.8"
              >
                {formatDDMMYYYY(refDate)}
              </text>

              {/* Subtle Sudarshan Label below Date */}
              <text
                x={center}
                y={center + 64}
                fill="#94a3b8"
                fontSize="7"
                fontWeight="600"
                letterSpacing="1.6"
              >
                SUDARSHAN
              </text>
            </g>
          </g>
        </svg>
      </div>

      {/* HOVER / SELECTION INSPECTOR HOLOGRAM CARD */}
      {hoveredElement && (
        <div className="pointer-events-none fixed bottom-20 sm:bottom-24 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-md px-4 py-2.5 rounded-2xl bg-slate-950/85 border border-white/15 backdrop-blur-2xl shadow-[0_0_30px_rgba(37,99,235,0.25)] text-center animate-fade-in font-mono">
          {hoveredElement.type === 'planet' && (
            <div className="flex items-center justify-between text-left text-xs">
              <div>
                <span className="text-blue-200 font-bold text-sm flex items-center gap-1.5">
                  <span className="text-lg">{hoveredElement.item.symbol}</span>
                  <span>{hoveredElement.item.name} ({hoveredElement.item.vedicName})</span>
                </span>
                <p className="text-[10px] text-slate-300 mt-0.5">{hoveredElement.item.significance}</p>
              </div>
              <div className="text-right">
                <span className="text-amber-300 font-semibold">{formatDMS(hoveredElement.item.currentDegree)}</span>
                <p className="text-[9px] text-blue-400">{hoveredElement.item.isRetrograde ? 'RETROGRADE' : 'DIRECT'}</p>
              </div>
            </div>
          )}

          {hoveredElement.type === 'nakshatra' && (
            <div className="flex items-center justify-between text-left text-xs">
              <div>
                <span className="text-blue-200 font-bold text-sm">
                  #{hoveredElement.item.id} {hoveredElement.item.name} Nakshatra
                </span>
                <p className="text-[10px] text-slate-300 mt-0.5">
                  Deity: <span className="text-blue-100">{hoveredElement.item.deity}</span> • Ruler: <span className="text-amber-300">{hoveredElement.item.ruler}</span>
                </p>
              </div>
              <div className="text-right text-[10px] text-blue-400">
                <span>{hoveredElement.item.motto}</span>
              </div>
            </div>
          )}

          {hoveredElement.type === 'rashi' && (
            <div className="flex items-center justify-between text-left text-xs">
              <div>
                <span className="text-blue-200 font-bold text-sm">
                  {hoveredElement.item.symbol} {hoveredElement.item.name} ({hoveredElement.item.sanskritName})
                </span>
                <p className="text-[10px] text-slate-300 mt-0.5">
                  Element: <span className="text-amber-300">{hoveredElement.item.element}</span> • Ruler: <span className="text-blue-100">{hoveredElement.item.ruler}</span>
                </p>
              </div>
              <div className="text-right text-[10px] text-blue-400">
                <span>{hoveredElement.item.degreeStart}° - {hoveredElement.item.degreeEnd}°</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MAXIMIZED SUDARSHAN POPUP ORB */}
      {isCoreOrbOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => setIsCoreOrbOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in font-sans"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="Sudarshan Live Panchanga Orb"
              className="relative w-[min(92vw,440px)] aspect-square rounded-full bg-[radial-gradient(circle_at_50%_35%,rgba(14,116,144,0.42)_0%,rgba(15,23,42,0.96)_58%,rgba(2,6,23,0.99)_100%)] border border-cyan-400/50 shadow-[0_0_80px_rgba(6,182,212,0.32)] flex flex-col items-center justify-between py-7 sm:py-9 px-8 sm:px-10 text-center overflow-hidden"
            >
              {/* Inner Dashed Orbital Ring */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-2.5 rounded-full border border-dashed border-cyan-400/25"
              />

              {/* Close Button cleanly anchored along top-right circular rim */}
              <button
                type="button"
                onClick={() => setIsCoreOrbOpen(false)}
                aria-label="Close Sudarshan Orb"
                className="absolute top-[9%] right-[13%] z-20 p-1.5 rounded-full bg-slate-900/90 border border-white/20 text-slate-300 hover:text-white hover:border-cyan-400/60 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              {/* Top Section: 24h Time + Format + Date */}
              <div className="relative z-10 max-w-[66%] flex flex-col items-center space-y-0.5">
                <div className="text-2xl sm:text-3xl font-mono font-bold text-white tabular-nums tracking-wider">
                  {format24hTime(refDate)}
                </div>
                <div className="text-[9px] sm:text-[10px] font-mono text-cyan-300 tracking-[0.16em] uppercase">
                  24H Time Format · {isCustomDate ? 'Offset' : 'Live'}
                </div>
                <div className="mt-1.5 px-3 py-0.5 rounded-full bg-cyan-950/80 border border-cyan-400/40 text-xs sm:text-sm font-mono font-semibold text-cyan-100 tabular-nums">
                  {formatDDMMYYYY(refDate)}
                </div>
              </div>

              {/* Middle Wide Section: Complete 5-Limb Panchanga */}
              <div className="relative z-10 w-[88%] border-y border-cyan-400/20 py-2.5 sm:py-3 grid grid-cols-2 gap-x-3 gap-y-2 text-left font-mono">
                <div className="col-span-2 flex items-center justify-between px-2 py-1 rounded-lg bg-white/5 border border-white/10">
                  <span className="text-[10px] text-slate-400 uppercase">Nakshatra</span>
                  <span className="text-[11px] sm:text-xs font-bold text-amber-300 text-right">
                    {panchanga.nakshatra} (Pada {panchanga.nakshatraPada}) · {panchanga.nakshatraRuler}
                  </span>
                </div>

                <div className="px-2 py-1 rounded-lg bg-white/5 border border-white/10">
                  <span className="text-[9px] text-slate-400 uppercase block">Vara</span>
                  <span className="text-[11px] sm:text-xs font-semibold text-cyan-100 block truncate">
                    {panchanga.vara}
                  </span>
                </div>

                <div className="px-2 py-1 rounded-lg bg-white/5 border border-white/10">
                  <span className="text-[9px] text-slate-400 uppercase block">Tithi</span>
                  <span className="text-[11px] sm:text-xs font-semibold text-cyan-100 block truncate">
                    {panchanga.tithi}
                  </span>
                </div>

                <div className="px-2 py-1 rounded-lg bg-white/5 border border-white/10">
                  <span className="text-[9px] text-slate-400 uppercase block">Yoga</span>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-200 block truncate">
                    {panchanga.yoga}
                  </span>
                </div>

                <div className="px-2 py-1 rounded-lg bg-white/5 border border-white/10">
                  <span className="text-[9px] text-slate-400 uppercase block">Karana</span>
                  <span className="text-[11px] sm:text-xs font-semibold text-slate-200 block truncate">
                    {panchanga.karana}
                  </span>
                </div>
              </div>

              {/* Bottom Chord Section: Sun & Moon Sidereal Coordinates */}
              <div className="relative z-10 max-w-[70%] space-y-1 font-mono text-[10px] sm:text-[11px]">
                <div className="text-amber-200 tabular-nums">
                  ☉ {panchanga.sunRashi} {formatDMS(sunDeg)}
                </div>
                <div className="text-sky-200 tabular-nums">
                  ☽ {panchanga.moonRashi} {formatDMS(moonDeg)}
                </div>
                <div className="text-[9px] text-slate-400 tracking-[0.22em] uppercase pt-0.5">
                  Sudarshan
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
