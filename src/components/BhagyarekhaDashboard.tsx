import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { Planet, SeekerConnectionRecord, UserNatalData } from '../types';
import { RASHIS } from '../data/vedicData';
import {
  BHAVA_DEFINITIONS,
  BhagyarekhaPayload,
  BhavaKey,
  HouseTrajectoryPoint,
  TransitEventMarker,
  computeBhagyarekhaTrajectory,
} from '../utils/bhagyarekhaEngine';
import { calculateVedicPlanets } from '../utils/vedicAstrologyEngine';
import { useFirebase } from './FirebaseProvider';
import { PLANET_FULL_NAMES } from '../utils/dashaEngine';

interface BhagyarekhaDashboardProps {
  userNatal: UserNatalData;
  natalPlanets: Planet[];
  ascendantDegree: number;
  embedded?: boolean;
}

const EMPTY_PROFILES: SeekerConnectionRecord[] = [];
const CHART_MARGIN = { top: 16, right: 18, left: -10, bottom: 8 };
const AXIS_TICK_STYLE = { fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' };
const AXIS_LINE_STYLE = { stroke: 'rgba(148,163,184,0.25)' };
const Y_DOMAIN: [number, number] = [0.3, 2.15];
const THRESHOLD_LABEL = {
  value: '1.00x Neutral Manifestation Threshold',
  position: 'insideTopRight' as const,
  fill: '#FCD34D',
  fontSize: 10,
  fontFamily: 'JetBrains Mono, monospace',
};
const REFERENCE_DOT_STYLE = { cursor: 'pointer' } as const;
const HOUSE_ACTIVE_DOTS: Record<BhavaKey, { r: number; strokeWidth: number; fill: string }> =
  BHAVA_DEFINITIONS.reduce((acc, b) => {
    acc[b.key] = { r: 4, strokeWidth: 0, fill: b.color };
    return acc;
  }, {} as Record<BhavaKey, { r: number; strokeWidth: number; fill: string }>);

const formatYAxisRatio = (v: number) => `${v.toFixed(1)}x`;

const DEFAULT_VISIBLE_HOUSES: Record<BhavaKey, boolean> = {
  h1: true,
  h2: true,
  h3: true,
  h4: true,
  h5: true,
  h6: true,
  h7: true,
  h8: true,
  h9: true,
  h10: true,
  h11: true,
  h12: true,
};

const ALL_HOUSE_KEYS: BhavaKey[] = BHAVA_DEFINITIONS.map((b) => b.key);

export const BhagyarekhaDashboard: React.FC<BhagyarekhaDashboardProps> = ({
  userNatal,
  natalPlanets,
  ascendantDegree,
  embedded = false,
}) => {
  const { user, isVerified, sharedSeekers } = useFirebase();
  const savedProfiles = isVerified ? sharedSeekers : EMPTY_PROFILES;
  const [selectedProfileId, setSelectedProfileId] = useState<string>('active-natal');

  // Zoom / pan age window in years [0..120]
  const [windowRange, setWindowRange] = useState<[number, number]>([0, 120]);
  const [visibleHouses, setVisibleHouses] = useState<Record<BhavaKey, boolean>>(DEFAULT_VISIBLE_HOUSES);
  const [hoveredHouse, setHoveredHouse] = useState<BhavaKey | null>(null);
  const [showTransitOverlay, setShowTransitOverlay] = useState<boolean>(true);
  const [showShadbalaDrawer, setShowShadbalaDrawer] = useState<boolean>(false);
  const [selectedEvent, setSelectedEvent] = useState<TransitEventMarker | null>(null);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  // Determine active natal chart from active seeker or saved connection
  const activeSubject = useMemo(() => {
    if (selectedProfileId !== 'active-natal') {
      const found = savedProfiles.find((p) => p.id === selectedProfileId);
      if (found) {
        const isPeer = Boolean(found.ownerUid && found.ownerUid !== user?.uid);
        return {
          name: found.name,
          date: found.date,
          time: found.time,
          city: found.city,
          latitude: found.latitude,
          longitude: found.longitude,
          planets: found.planets,
          ascendantDegree: found.ascendantDegree,
          age: found.age,
          isPeer,
        };
      }
    }
    const computed =
      natalPlanets.length > 0
        ? { planets: natalPlanets, ascendantDegree }
        : calculateVedicPlanets(userNatal);
    return {
      name: userNatal.name,
      date: userNatal.date,
      time: userNatal.time,
      city: userNatal.city,
      latitude: userNatal.latitude,
      longitude: userNatal.longitude,
      planets: computed.planets,
      ascendantDegree: computed.ascendantDegree,
      age: undefined as number | undefined,
      isPeer: false,
    };
  }, [selectedProfileId, savedProfiles, user?.uid, userNatal, natalPlanets, ascendantDegree]);

  // Synchronous initial payload for zero-latency rendering + offline resilience
  const initialPayload = useMemo(
    () =>
      computeBhagyarekhaTrajectory({
        seekerName: activeSubject.name,
        birthDate: activeSubject.date,
        birthTime: activeSubject.time,
        latitude: activeSubject.latitude,
        longitude: activeSubject.longitude,
        ascendantDegree: activeSubject.ascendantDegree,
        planets: activeSubject.planets,
        windowStartYear: 0,
        windowEndYear: 120,
        sampleCount: 300,
      }),
    [activeSubject]
  );

  const [payload, setPayload] = useState<BhagyarekhaPayload>(initialPayload);
  const fetchTimerRef = useRef<number | null>(null);

  // Sync immediate local calculation when profile changes
  useEffect(() => {
    setPayload(initialPayload);
    setSelectedEvent(null);
  }, [initialPayload]);

  // Re-sample from Express backend API when zoom/pan window or subject changes (with offline fallback)
  useEffect(() => {
    let cancelled = false;
    const [startY, endY] = windowRange;
    const span = endY - startY;
    const targetSamples = span <= 4 ? 360 : span <= 25 ? 320 : 300;

    if (fetchTimerRef.current) {
      window.clearTimeout(fetchTimerRef.current);
    }

    fetchTimerRef.current = window.setTimeout(async () => {
      if (cancelled) return;
      const reqBody = {
        seekerName: activeSubject.name,
        birthDate: activeSubject.date,
        birthTime: activeSubject.time,
        latitude: activeSubject.latitude,
        longitude: activeSubject.longitude,
        ascendantDegree: activeSubject.ascendantDegree,
        planets: activeSubject.planets,
        windowStartYear: startY,
        windowEndYear: endY,
        sampleCount: targetSamples,
      };

      setIsSyncing(true);
      try {
        const res = await fetch('/api/bhagyarekha/trajectory', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(reqBody),
        });
        if (res.ok) {
          const json: BhagyarekhaPayload = await res.json();
          if (!cancelled) {
            setPayload(json);
            setIsSyncing(false);
          }
          return;
        }
      } catch {
        // Offline fallback handled directly below
      }
      if (!cancelled) {
        setPayload(computeBhagyarekhaTrajectory(reqBody));
        setIsSyncing(false);
      }
    }, 110);

    return () => {
      cancelled = true;
      if (fetchTimerRef.current) {
        window.clearTimeout(fetchTimerRef.current);
      }
    };
  }, [windowRange, activeSubject]);

  const birthYear = useMemo(() => {
    const parsed = parseInt((activeSubject.date || '1998-05-15').split('-')[0], 10);
    return Number.isFinite(parsed) ? parsed : 1998;
  }, [activeSubject.date]);

  const ascRashi = RASHIS[Math.floor((((activeSubject.ascendantDegree % 360) + 360) % 360) / 30)];

  // Peak ratios inside current visible window for the left control column
  const houseWindowPeaks = useMemo(() => {
    const peaks: Record<BhavaKey, number> = {
      h1: 0,
      h2: 0,
      h3: 0,
      h4: 0,
      h5: 0,
      h6: 0,
      h7: 0,
      h8: 0,
      h9: 0,
      h10: 0,
      h11: 0,
      h12: 0,
    };
    for (const pt of payload.series) {
      for (const k of ALL_HOUSE_KEYS) {
        if (pt[k] > peaks[k]) peaks[k] = pt[k];
      }
    }
    return peaks;
  }, [payload.series]);

  // Visible event markers matching toggled houses
  const visibleEvents = useMemo(() => {
    if (!showTransitOverlay) return [];
    return payload.eventMarkers.filter((evt) => visibleHouses[evt.houseKey]);
  }, [payload.eventMarkers, visibleHouses, showTransitOverlay]);

  const toggleHouse = (key: BhavaKey) => {
    setVisibleHouses((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyHousePreset = (preset: 'all' | 'kendra' | 'trikona' | 'artha' | 'none') => {
    const next = { ...DEFAULT_VISIBLE_HOUSES };
    const allowSet = new Set<BhavaKey>();
    if (preset === 'all') ALL_HOUSE_KEYS.forEach((k) => allowSet.add(k));
    if (preset === 'kendra') ['h1', 'h4', 'h7', 'h10'].forEach((k) => allowSet.add(k as BhavaKey));
    if (preset === 'trikona') ['h1', 'h5', 'h9'].forEach((k) => allowSet.add(k as BhavaKey));
    if (preset === 'artha') ['h2', 'h6', 'h10', 'h11'].forEach((k) => allowSet.add(k as BhavaKey));

    for (const k of ALL_HOUSE_KEYS) {
      next[k] = allowSet.has(k);
    }
    setVisibleHouses(next);
  };

  const applyWindowPreset = (spanYears: number) => {
    if (spanYears >= 120) {
      setWindowRange([0, 120]);
      return;
    }
    const currentAge = Math.max(0, Math.min(118, new Date().getFullYear() - birthYear));
    const half = spanYears / 2;
    let start = Math.max(0, Math.round((currentAge - half) * 2) / 2);
    let end = start + spanYears;
    if (end > 120) {
      end = 120;
      start = Math.max(0, 120 - spanYears);
    }
    setWindowRange([start, end]);
  };

  const handlePanWindow = (direction: -1 | 1) => {
    const [start, end] = windowRange;
    const span = end - start;
    if (span >= 120) return;
    const step = Math.max(0.5, Math.round((span * 0.25) * 2) / 2);
    let nextStart = start + direction * step;
    let nextEnd = end + direction * step;
    if (nextStart < 0) {
      nextStart = 0;
      nextEnd = span;
    }
    if (nextEnd > 120) {
      nextEnd = 120;
      nextStart = 120 - span;
    }
    setWindowRange([nextStart, nextEnd]);
  };

  const focusEventWindow = (evt: TransitEventMarker) => {
    setSelectedEvent(evt);
    setVisibleHouses((prev) => ({ ...prev, [evt.houseKey]: true }));
    const half = 2;
    let start = Math.max(0, Math.round((evt.ageYears - half) * 2) / 2);
    let end = start + 4;
    if (end > 120) {
      end = 120;
      start = Math.max(0, 120 - 4);
    }
    setWindowRange([start, end]);
  };

  const visibleCount = ALL_HOUSE_KEYS.filter((k) => visibleHouses[k]).length;
  const spanYears = windowRange[1] - windowRange[0];
  const xDomain = useMemo<[number, number]>(() => [windowRange[0], windowRange[1]], [windowRange]);

  const formatXAxisAge = useCallback(
    (age: number) => {
      const yr = Math.round(birthYear + age);
      return spanYears <= 6 ? `${age.toFixed(1)}y (${yr})` : `${yr} (${Math.round(age)}y)`;
    },
    [birthYear, spanYears]
  );

  const renderTooltip = useCallback(
    ({ active, payload: tooltipPayload }: { active?: boolean; payload?: readonly any[] }) => {
      if (!active || !tooltipPayload || tooltipPayload.length === 0) return null;
      const point = tooltipPayload[0]?.payload as HouseTrajectoryPoint | undefined;
      if (!point) return null;

      const activeEntries = BHAVA_DEFINITIONS.filter((b) => visibleHouses[b.key])
        .map((b) => ({ ...b, val: point[b.key] }))
        .sort((a, b) => b.val - a.val);

      const jupSign = RASHIS[point.jupiterRashi - 1]?.sanskritName ?? '';
      const satSign = RASHIS[point.saturnRashi - 1]?.sanskritName ?? '';

      return (
        <div className="w-64 sm:w-72 rounded-lg bg-[#070B14]/95 border border-white/15 p-3 shadow-2xl text-xs">
          <div className="flex items-center justify-between border-b border-white/10 pb-2 mb-2 font-mono tabular-nums">
            <span className="font-semibold text-slate-100">{point.isoDate}</span>
            <span className="text-amber-300">Age {point.ageYears.toFixed(1)}y</span>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-slate-300 mb-2">
            <span>
              Dasha: <strong className="text-sky-300">{point.md}/{point.ad}/{point.pd}</strong>
            </span>
            <span>
              ♃ {jupSign} (H{point.jupiterHouse}) · ♄ {satSign} (H{point.saturnHouse})
            </span>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono tabular-nums">
            {activeEntries.slice(0, 8).map((item) => (
              <div key={item.key} className="flex items-center justify-between text-[11px]">
                <span className="flex items-center gap-1.5 text-slate-300 truncate">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                  />
                  <span>{item.code} {item.sanskrit}</span>
                </span>
                <span className={item.val >= 1.0 ? 'text-emerald-400 font-semibold' : 'text-slate-400'}>
                  {item.val.toFixed(2)}x
                </span>
              </div>
            ))}
          </div>
        </div>
      );
    },
    [visibleHouses]
  );

  const granularityLabel =
    payload.granularity === 'macro'
      ? 'Macro Decade View'
      : payload.granularity === 'meso'
        ? 'Meso Antardasha View'
        : 'Micro Pratyantardasha View';

  const startDateDisplay = payload.series[0]?.isoDate ?? activeSubject.date;
  const endDateDisplay = payload.series[payload.series.length - 1]?.isoDate ?? '';

  return (
    <div
      className={
        embedded
          ? 'w-full flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-6'
          : 'relative z-10 w-full flex-1 min-h-0 overflow-y-auto px-3 sm:px-6 lg:px-8 pt-2 sm:pt-3 pb-28'
      }
      style={{ fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif" }}
    >
      <div className="max-w-[1380px] mx-auto space-y-4 sm:space-y-5">
        {/* Top Calibration & Control Header */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-white/10 pb-4">
          <div className="space-y-1.5">
            {embedded ? (
              <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-50">
                Bhagyarekha
              </h3>
            ) : (
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-50">
                Bhagyarekha
              </h1>
            )}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
              <span className="text-slate-200 font-medium">{activeSubject.name}</span>
              <span aria-hidden="true">·</span>
              <span>
                {activeSubject.isPeer
                  ? `Age ${activeSubject.age ?? '—'} · ${activeSubject.city}`
                  : `Born ${activeSubject.date}`}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {ascRashi?.sanskritName ?? 'Mesha'} Lagna ({activeSubject.ascendantDegree.toFixed(1)}°)
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-300">BPHS Threshold 1.00x</span>
              <span aria-hidden="true">·</span>
              <span>{granularityLabel}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            {/* Seeker Profile Selector */}
            <label className="sr-only" htmlFor="bhagyarekha-seeker-select">
              Select natal chart
            </label>
            <select
              id="bhagyarekha-seeker-select"
              value={selectedProfileId}
              onChange={(e) => setSelectedProfileId(e.target.value)}
              className="h-9 w-full sm:w-auto max-w-full px-3 rounded-lg bg-[#0B1120] border border-white/15 text-sm sm:text-xs text-slate-200 font-medium focus:outline-none focus:border-amber-400/60"
            >
              <option value="active-natal">{userNatal.name} (Active Natal)</option>
              {savedProfiles.map((rec) => (
                <option key={rec.id} value={rec.id}>
                  {rec.ownerUid === user?.uid
                    ? `${rec.name} (My Linked Profile)`
                    : `${rec.name} (Age ${rec.age} · ${rec.city})`}
                </option>
              ))}
            </select>

            {/* Macro -> Micro Window Presets */}
            <div className="flex items-center p-1 rounded-lg bg-[#0B1120] border border-white/10 max-w-full overflow-x-auto no-scrollbar">
              {[
                { label: '120Y Full', span: 120 },
                { label: '30Y Macro', span: 30 },
                { label: '10Y Decade', span: 10 },
                { label: '2Y Micro', span: 2 },
              ].map((preset) => {
                const isActive = Math.abs(spanYears - preset.span) < 0.6;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyWindowPreset(preset.span)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowTransitOverlay((v) => !v)}
              className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showTransitOverlay
                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                  : 'bg-[#0B1120] border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Crosshair className="w-3.5 h-3.5" />
              <span>Transit Spikes</span>
            </button>

            <button
              type="button"
              onClick={() => setShowShadbalaDrawer((v) => !v)}
              className={`h-9 px-3 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showShadbalaDrawer
                  ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                  : 'bg-[#0B1120] border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Shadbala Ratios</span>
            </button>

            {spanYears < 120 && (
              <button
                type="button"
                onClick={() => setWindowRange([0, 120])}
                className="h-9 px-3 rounded-lg bg-[#0B1120] border border-white/15 text-xs font-medium text-slate-300 hover:text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </section>

        {/* Optional Collapsible Shadbala Baseline Table */}
        {showShadbalaDrawer && (
          <section className="rounded-xl bg-[#0B1120]/90 border border-white/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100">
                  Normalized Shadbala Baseline Ratios (Actual vs. BPHS Minimum)
                </h2>
                <p className="text-xs text-slate-400">
                  Ratios above 1.00x indicate planetary strength above classical BPHS thresholds; Dasha periods multiply these ratios across houses.
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-amber-300">
                Cutoff Reference = 1.00x
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse font-mono tabular-nums">
                <thead>
                  <tr className="border-b border-white/10 text-slate-400">
                    <th className="py-2 pr-3 font-medium">Graha</th>
                    <th className="py-2 px-2 font-medium text-right">Sthana</th>
                    <th className="py-2 px-2 font-medium text-right">Dig</th>
                    <th className="py-2 px-2 font-medium text-right">Kala</th>
                    <th className="py-2 px-2 font-medium text-right">Cheshta</th>
                    <th className="py-2 px-2 font-medium text-right">Naisarg.</th>
                    <th className="py-2 px-2 font-medium text-right">Drik</th>
                    <th className="py-2 px-2 font-medium text-right">Total (V / R)</th>
                    <th className="py-2 px-2 font-medium text-right">BPHS Min</th>
                    <th className="py-2 pl-2 font-medium text-right">Ratio</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.shadbala.map((row) => {
                    const above = row.normalizedRatio >= 1.0;
                    return (
                      <tr key={row.planet} className="border-b border-white/5 hover:bg-white/[0.03]">
                        <td className="py-2 pr-3 font-sans font-medium text-slate-200 whitespace-nowrap">{row.label}</td>
                        <td className="py-2 px-2 text-right text-slate-300">{row.sthanaBala.toFixed(1)}</td>
                        <td className="py-2 px-2 text-right text-slate-300">{row.digBala.toFixed(1)}</td>
                        <td className="py-2 px-2 text-right text-slate-300">{row.kalaBala.toFixed(1)}</td>
                        <td className="py-2 px-2 text-right text-slate-300">{row.cheshtaBala.toFixed(1)}</td>
                        <td className="py-2 px-2 text-right text-slate-300">{row.naisargikaBala.toFixed(1)}</td>
                        <td className={`py-2 px-2 text-right ${row.drikBala >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                          {row.drikBala >= 0 ? '+' : ''}{row.drikBala.toFixed(1)}
                        </td>
                        <td className="py-2 px-2 text-right text-slate-100 font-medium whitespace-nowrap">
                          {row.actualVirupas.toFixed(1)} ({row.actualRupas.toFixed(2)}R)
                        </td>
                        <td className="py-2 px-2 text-right text-slate-400 whitespace-nowrap">
                          {row.bphsRequiredVirupas.toFixed(0)} ({row.bphsRequiredRupas.toFixed(1)}R)
                        </td>
                        <td
                          className={`py-2 pl-2 text-right font-semibold whitespace-nowrap ${
                            above ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {row.normalizedRatio.toFixed(2)}x
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Main Workspace Split: Left House Control Column + Primary 120Y Trajectory Stage */}
        <div className="grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] gap-5 items-start">
          {/* Left Column: 12 Bhava Toggle Checkboxes */}
          <aside className="rounded-xl bg-[#0B1120]/90 border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-100">
                12 Bhava Curves
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {visibleCount}/12 active
              </span>
            </div>

            {/* Quick Vedic Group Toggles */}
            <div className="grid grid-cols-5 gap-1">
              {[
                { id: 'all', label: 'All' },
                { id: 'kendra', label: 'Kendra' },
                { id: 'trikona', label: 'Trikona' },
                { id: 'artha', label: 'Artha' },
                { id: 'none', label: 'Clear' },
              ].map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  onClick={() => applyHousePreset(btn.id as any)}
                  className="py-1.5 px-1 rounded-md bg-white/5 hover:bg-white/10 text-[11px] font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {btn.label}
                </button>
              ))}
            </div>

            {/* 12 House Checkboxes */}
            <div className="divide-y divide-white/5">
              {BHAVA_DEFINITIONS.map((bhava) => {
                const checked = visibleHouses[bhava.key];
                const peak = houseWindowPeaks[bhava.key];
                return (
                  <label
                    key={bhava.key}
                    onMouseEnter={() => setHoveredHouse(bhava.key)}
                    onMouseLeave={() => setHoveredHouse(null)}
                    className={`flex items-center justify-between gap-2 py-2 px-1.5 rounded-md cursor-pointer transition-colors ${
                      checked ? 'hover:bg-white/[0.04]' : 'opacity-50 hover:opacity-80'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleHouse(bhava.key)}
                        className="w-3.5 h-3.5 rounded border-slate-600 bg-slate-900 accent-amber-400 shrink-0 cursor-pointer"
                      />
                      <span
                        className="w-3 h-0.5 rounded-full shrink-0"
                        style={{ backgroundColor: bhava.color }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-100 truncate">
                          <span className="font-mono text-slate-400 mr-1">{bhava.code}</span>
                          {bhava.sanskrit}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">{bhava.domain}</div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-xs font-mono tabular-nums ${
                          peak >= 1.0 ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {peak.toFixed(2)}x
                      </span>
                      {checked ? (
                        <Eye className="w-3 h-3 text-slate-500" />
                      ) : (
                        <EyeOff className="w-3 h-3 text-slate-600" />
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </aside>

          {/* Right Main Stage: Multi-Line Chart + Zoom/Pan Slider + Transit Spikes */}
          <div className="space-y-4 min-w-0">
            <section className="rounded-xl bg-[#0B1120]/90 border border-white/10 p-4 sm:p-5 space-y-4">
              {/* Stage Header Metadata */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-slate-300">
                  <span>
                    Window: {startDateDisplay} to {endDateDisplay}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span>
                    Age {windowRange[0].toFixed(1)}y – {windowRange[1].toFixed(1)}y
                  </span>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-sky-300">{visibleEvents.length} threshold spikes</span>
                </div>

                <div className="text-[11px] font-mono text-slate-400">
                  {isSyncing ? 'Recalculating curve resolution...' : `${payload.series.length} trajectory samples`}
                </div>
              </div>

              {/* Recharts 12-Line Trajectory Viewport */}
              <div className="w-full h-[320px] sm:h-[430px] cursor-crosshair">
                <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={50}>
                  <ComposedChart
                    data={payload.series}
                    margin={CHART_MARGIN}
                  >
                    <CartesianGrid stroke="rgba(148, 163, 184, 0.12)" strokeDasharray="3 3" />

                    <XAxis
                      dataKey="ageYears"
                      type="number"
                      domain={xDomain}
                      tick={AXIS_TICK_STYLE}
                      tickLine={AXIS_LINE_STYLE}
                      axisLine={AXIS_LINE_STYLE}
                      tickFormatter={formatXAxisAge}
                    />

                    <YAxis
                      domain={Y_DOMAIN}
                      tickCount={7}
                      tick={AXIS_TICK_STYLE}
                      tickLine={AXIS_LINE_STYLE}
                      axisLine={AXIS_LINE_STYLE}
                      tickFormatter={formatYAxisRatio}
                    />

                    <Tooltip content={renderTooltip} />

                    {/* Manifestation Cutoff Threshold (Dotted 1.00x Baseline) */}
                    <ReferenceLine
                      y={payload.baselineThreshold}
                      stroke="#F59E0B"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      label={THRESHOLD_LABEL}
                    />

                    {/* 12 Simultaneous House Lines */}
                    {BHAVA_DEFINITIONS.map((bhava) => {
                      if (!visibleHouses[bhava.key]) return null;
                      const isFocused = hoveredHouse === bhava.key;
                      const isDimmed = hoveredHouse !== null && hoveredHouse !== bhava.key;

                      return (
                        <Line
                          key={bhava.key}
                          type="monotone"
                          dataKey={bhava.key}
                          name={`${bhava.code} ${bhava.sanskrit}`}
                          stroke={bhava.color}
                          strokeWidth={isFocused ? 3 : 1.75}
                          strokeOpacity={isDimmed ? 0.22 : 0.92}
                          dot={false}
                          activeDot={HOUSE_ACTIVE_DOTS[bhava.key]}
                          isAnimationActive={false}
                        />
                      );
                    })}

                    {/* Transit Overlay / Threshold Crossover Event Markers */}
                    {visibleEvents.map((evt) => {
                      const def = BHAVA_DEFINITIONS[evt.house - 1];
                      const isSelected = selectedEvent?.id === evt.id;
                      return (
                        <ReferenceDot
                          key={evt.id}
                          x={evt.ageYears}
                          y={evt.peakRatio}
                          r={isSelected ? 6 : evt.isDoubleTransit ? 5 : 4}
                          fill={evt.isDoubleTransit ? '#FBBF24' : def.color}
                          stroke="#020617"
                          strokeWidth={1.5}
                          onClick={() => setSelectedEvent(evt)}
                          style={REFERENCE_DOT_STYLE}
                        />
                      );
                    })}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {/* 120-Year Mahadasha Timeline Band + Interactive Dual-Handle Zoom & Pan Controls */}
              <div className="pt-3 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-300">
                    120-Year Vimshottari Timeline Scrubber
                  </span>
                  <div className="flex items-center gap-1.5 font-mono tabular-nums text-[11px] text-slate-400">
                    <button
                      type="button"
                      onClick={() => handlePanWindow(-1)}
                      disabled={windowRange[0] <= 0}
                      className="p-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 text-slate-200 cursor-pointer"
                      aria-label="Pan earlier"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span>
                      {Math.round(birthYear + windowRange[0])} – {Math.round(birthYear + windowRange[1])}
                    </span>
                    <button
                      type="button"
                      onClick={() => handlePanWindow(1)}
                      disabled={windowRange[1] >= 120}
                      className="p-1 rounded bg-white/5 hover:bg-white/10 disabled:opacity-30 text-slate-200 cursor-pointer"
                      aria-label="Pan later"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Mahadasha Proportional Band Visualization */}
                <div className="relative h-5 rounded-md overflow-hidden flex border border-white/10 bg-slate-950">
                  {payload.mahadashaBands.map((band, idx) => {
                    const widthPct = Math.max(0, ((band.endAge - band.startAge) / 120) * 100);
                    if (widthPct <= 0.2) return null;
                    return (
                      <button
                        key={`${band.planetCode}-${idx}`}
                        type="button"
                        onClick={() =>
                          setWindowRange([
                            Math.max(0, Math.floor(band.startAge)),
                            Math.min(120, Math.max(Math.floor(band.startAge) + 1, Math.ceil(band.endAge))),
                          ])
                        }
                        title={`Zoom to ${PLANET_FULL_NAMES[band.planetCode]} Mahadasha (${band.startIso} to ${band.endIso})`}
                        style={{
                          width: `${widthPct}%`,
                          backgroundColor: `${band.color}28`,
                          borderRight: '1px solid rgba(255,255,255,0.12)',
                        }}
                        className="h-full text-[10px] font-mono text-slate-200 hover:brightness-125 flex items-center justify-center truncate cursor-pointer"
                      >
                        {widthPct > 4.5 ? band.planetCode : ''}
                      </button>
                    );
                  })}

                  {/* Active Zoom Window Highlight Overlay */}
                  <div
                    className="absolute top-0 bottom-0 border-2 border-amber-400/90 bg-amber-400/10 pointer-events-none"
                    style={{
                      left: `${(windowRange[0] / 120) * 100}%`,
                      width: `${((windowRange[1] - windowRange[0]) / 120) * 100}%`,
                    }}
                  />
                </div>

                {/* Dual Range Inputs for Start Age & End Age */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <label className="flex items-center gap-3 text-xs">
                    <span className="w-20 font-mono text-slate-400 shrink-0 tabular-nums">
                      Start {windowRange[0].toFixed(1)}y
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={119}
                      step={0.5}
                      value={windowRange[0]}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setWindowRange(([, end]) => [Math.min(val, end - 1), end]);
                      }}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center gap-3 text-xs">
                    <span className="w-20 font-mono text-slate-400 shrink-0 tabular-nums">
                      End {windowRange[1].toFixed(1)}y
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={120}
                      step={0.5}
                      value={windowRange[1]}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        setWindowRange(([start]) => [start, Math.max(val, start + 1)]);
                      }}
                      className="w-full accent-sky-400 cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </section>

            {/* Selected Event Inspector & Manifestation Spikes List */}
            <section className="rounded-xl bg-[#0B1120]/90 border border-white/10 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">
                    Threshold Crossing Transit Spikes (Above 1.00x + Jupiter/Saturn Triggers)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Click any spike below to zoom into its 4-year Pratyantardasha window. Gold markers indicate Guru–Shani Double Transit alignments.
                  </p>
                </div>
                {selectedEvent && (
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(null)}
                    className="text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    Clear Selection
                  </button>
                )}
              </div>

              {selectedEvent && (
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-400/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="font-semibold text-amber-200">
                      {selectedEvent.houseLabel} · {selectedEvent.isoDate} (Age {selectedEvent.ageYears.toFixed(1)}y)
                    </div>
                    <div className="text-slate-200">{selectedEvent.summary}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => focusEventWindow(selectedEvent)}
                    className="px-3 py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 font-medium whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Focus 4Y Window
                  </button>
                </div>
              )}

              {visibleEvents.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  No upward 1.00x threshold crossings with transit triggers found for the selected Bhavas in this window. Enable additional houses or widen the timeline range.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-400">
                        <th className="py-2 pr-3 font-medium">Date · Age</th>
                        <th className="py-2 px-3 font-medium">Bhava</th>
                        <th className="py-2 px-3 font-medium">Dasha (MD/AD/PD)</th>
                        <th className="py-2 px-3 font-medium">Slow Transit Trigger</th>
                        <th className="py-2 pl-3 font-medium text-right">Strength</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      {visibleEvents.map((evt) => {
                        const def = BHAVA_DEFINITIONS[evt.house - 1];
                        const isSelected = selectedEvent?.id === evt.id;
                        return (
                          <tr
                            key={evt.id}
                            onClick={() => focusEventWindow(evt)}
                            className={`border-b border-white/5 cursor-pointer transition-colors ${
                              isSelected ? 'bg-amber-500/10' : 'hover:bg-white/[0.04]'
                            }`}
                          >
                            <td className="py-2 pr-3 text-slate-200 whitespace-nowrap">
                              {evt.isoDate} · {evt.ageYears.toFixed(1)}y
                            </td>
                            <td className="py-2 px-3 font-sans font-medium text-slate-100 whitespace-nowrap">
                              <span
                                className="inline-block w-2 h-2 rounded-full mr-2"
                                style={{ backgroundColor: def.color }}
                              />
                              {def.code} {def.sanskrit}
                            </td>
                            <td className="py-2 px-3 text-sky-300 whitespace-nowrap">{evt.dashaLabel}</td>
                            <td className="py-2 px-3 font-sans text-slate-300">
                              {evt.isDoubleTransit ? 'Double Transit · ' : ''}
                              {evt.transitTrigger}
                            </td>
                            <td className="py-2 pl-3 text-right text-emerald-400 font-semibold whitespace-nowrap">
                              {evt.peakRatio.toFixed(2)}x
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
