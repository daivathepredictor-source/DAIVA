import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CelestialBackground } from './components/CelestialBackground';
import { ConcentricAstrolabe } from './components/ConcentricAstrolabe';
import { PlanetaryEphemerisDrawer } from './components/PlanetaryEphemerisDrawer';
import { KundaliModal } from './components/KundaliModal';
import { NavigationBar } from './components/NavigationBar';
import { RohiniSection } from './components/RohiniSection';
import { PredictorSection } from './components/PredictorSection';
import { useFirebase } from './components/FirebaseProvider';

import { Planet, Nakshatra, Rashi, ViewTab, UserNatalData } from './types';
import { calculateTransitInfo, formatDMS } from './utils/astronomical';
import { calculateVedicPlanets, calculateLiveTransits } from './utils/vedicAstrologyEngine';
import { soundEngine } from './utils/soundEngine';
import { X } from 'lucide-react';

const MOBILE_SLIDES: ViewTab[] = ['astrolabe', 'rohini', 'kundali', 'predictor'];

export default function App() {
  const { isVerified, myProfile } = useFirebase();
  // Seeker's Natal Birth Data (For Kundali & Vimshottari Dasha)
  const [userNatal, setUserNatal] = useState<UserNatalData>({
    name: 'Vedic Seeker',
    date: '1998-05-15',
    time: '08:30',
    city: 'Mumbai, India',
    latitude: 18.97,
    longitude: 72.83,
    gender: 'Male',
    maritalStatus: 'Single',
    phone: '+91 98765 43210',
    email: 'seeker@daiva.app',
    profilePhoto: '',
  });

  // 1. Calculate Seeker's Strict Birth Kundali Chart (Fixed to Birth Date & Time)
  const natalChart = useMemo(() => calculateVedicPlanets(userNatal), [userNatal]);

  // 2. Calculate Live Real-Time Current Transit Planets (For Astrolabe)
  const [daysOffset, setDaysOffset] = useState<number>(0);
  const liveTargetDate = new Date(Date.now() + daysOffset * 86400000);
  const liveTransitData = calculateLiveTransits(
    userNatal.latitude,
    userNatal.longitude,
    liveTargetDate
  );

  const livePlanets = liveTransitData.planets;

  const [activeTab, setActiveTab] = useState<ViewTab>('astrolabe');

  // Selected Detail Modal States
  const [selectedPlanet, setSelectedPlanet] = useState<Planet | null>(null);
  const [selectedNakshatra, setSelectedNakshatra] = useState<Nakshatra | null>(null);
  const [selectedRashi, setSelectedRashi] = useState<Rashi | null>(null);

  // Modal Visibility & Mobile Horizontal Sliding State
  const [isEphemerisOpen, setIsEphemerisOpen] = useState<boolean>(false);
  const [isKundaliOpen, setIsKundaliOpen] = useState<boolean>(false);
  const [focusAlignSignal, setFocusAlignSignal] = useState<number>(0);
  const mobileSliderRef = useRef<HTMLDivElement | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Align mobile slider immediately when entering mobile viewport, and sync tab on desktop resize
  useEffect(() => {
    if (isMobileViewport) {
      if (!mobileSliderRef.current) return;
      const idx = Math.max(0, MOBILE_SLIDES.indexOf(activeTab));
      mobileSliderRef.current.scrollTo({
        left: mobileSliderRef.current.clientWidth * idx,
        behavior: 'auto',
      });
    } else if (activeTab === 'kundali') {
      setActiveTab('astrolabe');
      setIsKundaliOpen(true);
    }
  }, [isMobileViewport]);

  const goToMobileSlide = (tab: ViewTab, focusAlign = false) => {
    const idx = MOBILE_SLIDES.indexOf(tab);
    if (idx !== -1 && mobileSliderRef.current) {
      mobileSliderRef.current.scrollTo({
        left: mobileSliderRef.current.clientWidth * idx,
        behavior: 'smooth',
      });
    }
    if (focusAlign) {
      setFocusAlignSignal((n) => n + 1);
    }
    setActiveTab(tab);
  };

  const handleMobileSliderScroll = () => {
    const el = mobileSliderRef.current;
    if (!el || el.clientWidth === 0) return;
    const idx = Math.max(0, Math.min(MOBILE_SLIDES.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
    const nextTab = MOBILE_SLIDES[idx];
    if (nextTab && nextTab !== activeTab) {
      setActiveTab(nextTab);
    }
  };

  // Time Travel Handler for Live Transit Orbit Stepper
  const handleStepTime = (days: number) => {
    setDaysOffset((prev) => prev + days);
  };

  const handleResetTime = () => {
    setDaysOffset(0);
  };

  // Handle Kundali Natal Data update (Updates Birth Kundali without overriding Live Current Transits)
  const handleUpdateNatal = (newData: UserNatalData) => {
    setUserNatal(newData);
  };

  const rohiniGenderTheme =
    activeTab === 'rohini' && isVerified && myProfile
      ? myProfile.gender === 'Male'
        ? 'male'
        : myProfile.gender === 'Female'
        ? 'female'
        : null
      : null;

  return (
    <div className="relative h-dvh w-full bg-[#020308] text-slate-100 flex flex-col justify-between overflow-hidden overflow-x-hidden selection:bg-blue-500/30 selection:text-blue-200">
      
      {/* Dynamic Photorealistic Dark Starfield Background */}
      <CelestialBackground />

      {/* ROHINI-only Gender Atmosphere Overlay above CelestialBackground */}
      {rohiniGenderTheme === 'male' && (
        <div aria-hidden="true" className="fixed inset-0 z-[1] pointer-events-none">
          <div className="absolute inset-0 bg-gradient-to-br from-sky-500/25 via-blue-700/20 to-indigo-950/35" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_15%,rgba(56,189,248,0.28),rgba(37,99,235,0.14)_55%,transparent_100%)]" />
        </div>
      )}
      {rohiniGenderTheme === 'female' && (
        <div aria-hidden="true" className="fixed inset-0 z-[1] pointer-events-none">
          <div className="absolute inset-0 bg-gradient-to-br from-pink-500/25 via-rose-500/20 to-fuchsia-950/30" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_15%,rgba(244,114,182,0.30),rgba(236,72,153,0.14)_55%,transparent_100%)]" />
        </div>
      )}

      {/* Top Glowing Modern App Title & Active Section Subtitle */}
      <header
        className={`relative z-20 shrink-0 pt-2.5 sm:pt-3 px-4 flex flex-col items-center justify-center pointer-events-none select-none ${
          activeTab === 'rohini' ? 'pb-0' : 'pb-0.5'
        }`}
      >
        <h1 className="daiva-title-glow text-2xl sm:text-3xl font-extrabold tracking-[0.35em] sm:tracking-[0.45em] pl-[0.35em] sm:pl-[0.45em] uppercase text-sky-50">
          DAIVA
        </h1>
        {activeTab === 'astrolabe' && (
          <h2 className="sudarshan-subtitle-glow mt-0.5 text-sm sm:text-base leading-none text-center uppercase select-none">
            Sudarshan
          </h2>
        )}
        {activeTab === 'kundali' && isMobileViewport && (
          <h2 className="kundali-subtitle-glow mt-0.5 text-sm sm:text-base leading-none text-center uppercase select-none">
            Kundali
          </h2>
        )}
        {activeTab === 'predictor' && (
          <h2 className="predictor-subtitle-glow mt-0.5 text-sm sm:text-base leading-none text-center uppercase select-none">
            Predictor
          </h2>
        )}
      </header>

      {/* Main Container: Horizontal Sliding Pages on Mobile, Tabbed + Modal on Desktop */}
      {isMobileViewport ? (
        <div
          ref={mobileSliderRef}
          onScroll={handleMobileSliderScroll}
          className="relative z-10 flex flex-1 min-h-0 w-full overflow-x-auto overflow-y-hidden snap-x snap-mandatory no-scrollbar overscroll-x-contain"
        >
          {/* Slide 1: Concentric Sudarshan View */}
          <section className="w-full h-full shrink-0 snap-center snap-always flex flex-col min-h-0 pb-6">
            <main className="flex-1 min-h-0 flex flex-col items-center justify-center p-1">
              <ConcentricAstrolabe
                planets={livePlanets}
                onSelectPlanet={(planet) => setSelectedPlanet(planet)}
                onSelectNakshatra={(nak) => setSelectedNakshatra(nak)}
                onSelectRashi={(rashi) => setSelectedRashi(rashi)}
                onStepTime={handleStepTime}
                onResetTime={handleResetTime}
                isCustomDate={daysOffset !== 0}
                selectedPlanet={selectedPlanet}
                selectedNakshatra={selectedNakshatra}
                selectedRashi={selectedRashi}
                targetDate={liveTargetDate}
              />
            </main>
          </section>

          {/* Slide 2: Rohini Social & Swayamvar */}
          <section className="w-full h-full shrink-0 snap-center snap-always flex flex-col min-h-0">
            <RohiniSection
              currentUserNatal={userNatal}
              onUpdateNatal={handleUpdateNatal}
              onLoadInKundali={(data) => {
                handleUpdateNatal(data);
                goToMobileSlide('kundali', true);
              }}
              onOpenKundaliModal={() => goToMobileSlide('kundali')}
            />
          </section>

          {/* Slide 3: Kundali, QR, 120Y Dasha & Bhagyarekha */}
          <section className="w-full h-full shrink-0 snap-center snap-always flex flex-col min-h-0 pb-7">
            <KundaliModal
              embedded
              isOpen={false}
              onClose={() => goToMobileSlide('astrolabe')}
              userNatal={userNatal}
              onUpdateNatal={handleUpdateNatal}
              planets={natalChart.planets}
              ascendantDegree={natalChart.ascendantDegree}
              focusAlignSignal={focusAlignSignal}
            />
          </section>

          {/* Slide 4: Predictor (ID Card & Insights Report) */}
          <section className="w-full h-full shrink-0 snap-center snap-always flex flex-col min-h-0">
            <PredictorSection
              currentUserNatal={userNatal}
              onUpdateNatal={handleUpdateNatal}
            />
          </section>
        </div>
      ) : activeTab === 'rohini' ? (
        <RohiniSection
          currentUserNatal={userNatal}
          onUpdateNatal={handleUpdateNatal}
          onLoadInKundali={(data) => {
            handleUpdateNatal(data);
            setFocusAlignSignal((n) => n + 1);
            setIsKundaliOpen(true);
          }}
          onOpenKundaliModal={() => setIsKundaliOpen(true)}
        />
      ) : activeTab === 'predictor' ? (
        <PredictorSection
          currentUserNatal={userNatal}
          onUpdateNatal={handleUpdateNatal}
        />
      ) : (
        <div className="relative z-10 flex flex-col flex-1 min-h-0 w-full max-w-5xl mx-auto pb-16 sm:pb-20">
          {/* Central Concentric Sudarshan View */}
          <main className="flex-1 min-h-0 flex flex-col items-center justify-center p-1 sm:p-2">
            <ConcentricAstrolabe
              planets={livePlanets}
              onSelectPlanet={(planet) => setSelectedPlanet(planet)}
              onSelectNakshatra={(nak) => setSelectedNakshatra(nak)}
              onSelectRashi={(rashi) => setSelectedRashi(rashi)}
              onStepTime={handleStepTime}
              onResetTime={handleResetTime}
              isCustomDate={daysOffset !== 0}
              selectedPlanet={selectedPlanet}
              selectedNakshatra={selectedNakshatra}
              selectedRashi={selectedRashi}
              targetDate={liveTargetDate}
            />
          </main>
        </div>
      )}

      {/* DETAILED PLANET INSPECTION POPUP MODAL */}
      {selectedPlanet && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in font-sans">
          <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-white/15 p-5 sm:p-6 shadow-[0_0_50px_rgba(37,99,235,0.3)]">
            <button
              onClick={() => setSelectedPlanet(null)}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-white/5 border border-white/15 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            {(() => {
              const transit = calculateTransitInfo(selectedPlanet);
              return (
                <div className="space-y-4">
                  <div className="flex items-center gap-3 border-b border-white/10 pb-3">
                    <span
                      className="w-10 h-10 rounded-full flex items-center justify-center text-xl text-white font-bold shadow-[0_0_15px_currentColor]"
                      style={{ backgroundColor: selectedPlanet.color, color: selectedPlanet.color }}
                    >
                      {selectedPlanet.symbol}
                    </span>
                    <div>
                      <h3 className="text-base font-bold text-blue-100 font-mono">
                        {selectedPlanet.name} ({selectedPlanet.vedicName})
                      </h3>
                      <p className="text-xs text-amber-300 font-semibold font-mono">{formatDMS(selectedPlanet.currentDegree)} Sidereal</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                    <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                      <span className="text-[10px] text-blue-300 block">RASHI (ZODIAC)</span>
                      <span className="font-bold text-white">{transit.rashi.symbol} {transit.rashi.sanskritName}</span>
                      <span className="text-[9px] text-slate-400 block">{formatDMS(transit.degreeInSign)} in sign</span>
                    </div>

                    <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                      <span className="text-[10px] text-blue-300 block">NAKSHATRA & PADA</span>
                      <span className="font-bold text-white">{transit.nakshatra.name}</span>
                      <span className="text-[9px] text-amber-300 block font-bold">Pada {transit.pada}</span>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 text-xs leading-relaxed text-slate-300">
                    <span className="text-blue-300 font-mono font-bold block mb-1 uppercase">PLANETARY SIGNIFICANCE:</span>
                    {selectedPlanet.significance}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* NAKSHATRA DETAIL MODAL */}
      {selectedNakshatra && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in font-sans">
          <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-white/15 p-5 sm:p-6 shadow-[0_0_50px_rgba(37,99,235,0.3)]">
            <button
              onClick={() => setSelectedNakshatra(null)}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-white/5 border border-white/15 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-4">
              <div className="flex items-center gap-3 border-b border-white/10 pb-3">
                <div className="w-10 h-10 rounded-full bg-blue-600/20 border border-blue-400 flex items-center justify-center text-blue-300 shadow-[0_0_12px_rgba(59,130,246,0.4)]">
                  <svg width="24" height="24" viewBox="0 0 24 24">
                    <path d={selectedNakshatra.symbolSvg} fill="none" stroke="#60a5fa" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div>
                  <h3 className="text-base font-bold text-white font-mono">
                    #{selectedNakshatra.id} {selectedNakshatra.name} Nakshatra
                  </h3>
                  <p className="text-xs text-amber-300 font-mono">{selectedNakshatra.degreeStart.toFixed(1)}° - {selectedNakshatra.degreeEnd.toFixed(1)}°</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-[10px] text-blue-300 block">GOVERNING DEITY</span>
                  <span className="font-bold text-white">{selectedNakshatra.deity}</span>
                </div>

                <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-[10px] text-blue-300 block">RULING PLANET</span>
                  <span className="font-bold text-amber-300">{selectedNakshatra.ruler}</span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 text-xs leading-relaxed text-slate-300">
                <span className="text-blue-300 font-mono font-bold block mb-1 uppercase">NAKSHATRA MOTTO & ELEMENT:</span>
                "{selectedNakshatra.motto}" ({selectedNakshatra.element} Element)
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RASHI DETAIL MODAL */}
      {selectedRashi && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in font-sans">
          <div className="relative w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-white/15 p-5 sm:p-6 shadow-[0_0_50px_rgba(37,99,235,0.3)]">
            <button
              onClick={() => setSelectedRashi(null)}
              className="absolute top-4 right-4 p-1.5 rounded-full bg-white/5 border border-white/15 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-4">
              <div className="flex items-center gap-3 border-b border-white/10 pb-3">
                <span className="text-3xl font-bold text-blue-300">{selectedRashi.symbol}</span>
                <div>
                  <h3 className="text-base font-bold text-white font-mono">
                    {selectedRashi.name} ({selectedRashi.sanskritName})
                  </h3>
                  <p className="text-xs text-amber-300 font-mono">{selectedRashi.degreeStart}° - {selectedRashi.degreeEnd}°</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-[10px] text-blue-300 block">RULING GRAHA</span>
                  <span className="font-bold text-amber-300">{selectedRashi.ruler}</span>
                </div>

                <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-[10px] text-blue-300 block">ELEMENT & QUALITY</span>
                  <span className="font-bold text-white">{selectedRashi.element} • {selectedRashi.quality}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DRAWERS & MODALS */}
      <PlanetaryEphemerisDrawer
        isOpen={isEphemerisOpen}
        onClose={() => setIsEphemerisOpen(false)}
        planets={livePlanets}
        onSelectPlanet={(planet) => setSelectedPlanet(planet)}
      />

      {!isMobileViewport && (
        <KundaliModal
          isOpen={isKundaliOpen}
          onClose={() => setIsKundaliOpen(false)}
          userNatal={userNatal}
          onUpdateNatal={handleUpdateNatal}
          planets={natalChart.planets}
          ascendantDegree={natalChart.ascendantDegree}
          focusAlignSignal={focusAlignSignal}
        />
      )}

      {/* Minimal Mobile Horizontal Slide Pager Indicator (Replaces Mobile Navbar) */}
      {isMobileViewport && (
        <div
          aria-label="Slide navigation indicator"
          className="fixed bottom-0 left-0 right-0 z-30 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1 flex items-center justify-center gap-2 pointer-events-none"
        >
          {MOBILE_SLIDES.map((slide) => {
            const isActive = activeTab === slide;
            const activeColor =
              slide === 'astrolabe'
                ? 'bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.7)]'
                : slide === 'rohini'
                ? 'bg-pink-300 shadow-[0_0_8px_rgba(249,168,212,0.7)]'
                : slide === 'kundali'
                ? 'bg-sky-300 shadow-[0_0_8px_rgba(125,211,252,0.7)]'
                : 'bg-violet-300 shadow-[0_0_8px_rgba(196,181,253,0.7)]';
            const slideLabel =
              slide === 'astrolabe'
                ? 'Sudarshan'
                : slide === 'rohini'
                ? 'Rohini'
                : slide === 'kundali'
                ? 'Kundali'
                : 'Predictor';
            const slideChime =
              slide === 'astrolabe'
                ? 450
                : slide === 'rohini'
                ? 600
                : slide === 'kundali'
                ? 680
                : 760;
            return (
              <button
                key={slide}
                type="button"
                aria-label={`Slide to ${slideLabel}`}
                onClick={() => {
                  soundEngine.playChime(slideChime, 'sine', 0.16);
                  goToMobileSlide(slide);
                }}
                className="pointer-events-auto p-1 cursor-pointer"
              >
                <span
                  className={`block h-1.5 rounded-full transition-all duration-300 ${
                    isActive ? `w-6 ${activeColor}` : 'w-2 bg-white/30 hover:bg-white/50'
                  }`}
                />
              </button>
            );
          })}
        </div>
      )}

      {/* Desktop Bottom Floating Navigation Bar (hidden on mobile) */}
      <NavigationBar
        activeTab={activeTab}
        onChangeTab={(tab) => setActiveTab(tab)}
        onOpenKundali={() => setIsKundaliOpen(true)}
      />
    </div>
  );
}
