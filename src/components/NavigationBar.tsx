import React from 'react';
import { ViewTab } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { useFirebase } from './FirebaseProvider';

interface NavigationBarProps {
  activeTab: ViewTab;
  onChangeTab: (tab: ViewTab) => void;
  onOpenKundali: () => void;
}

export const NavigationBar: React.FC<NavigationBarProps> = ({
  activeTab,
  onChangeTab,
  onOpenKundali,
}) => {
  const { pendingIncomingCount } = useFirebase();

  return (
    <footer className="fixed bottom-0 left-0 right-0 z-40 pb-[max(1rem,env(safe-area-inset-bottom))] sm:pb-6 pt-1 sm:pt-2 px-2 sm:px-4 hidden sm:flex justify-center pointer-events-none font-sans">
      <nav className="pointer-events-auto bg-slate-900/85 backdrop-blur-xl border border-amber-500/30 px-4 sm:px-8 py-2.5 sm:py-3 rounded-full flex gap-4 sm:gap-9 items-center shadow-[0_0_30px_rgba(245,158,11,0.15)] max-w-full overflow-x-auto no-scrollbar">
        
        {/* Sudarshan View */}
        <button
          onClick={() => {
            soundEngine.playChime(450, 'sine', 0.2);
            onChangeTab('astrolabe');
          }}
          className={`flex flex-col items-center cursor-pointer transition-opacity whitespace-nowrap shrink-0 ${
            activeTab === 'astrolabe' ? 'opacity-100' : 'opacity-45 hover:opacity-100'
          }`}
        >
          <div className={`w-1.5 h-1.5 rounded-full mb-1 ${
            activeTab === 'astrolabe' ? 'bg-blue-400 shadow-[0_0_8px_#60a5fa]' : 'bg-slate-400'
          }`} />
          <span className={`text-[10px] sm:text-xs font-bold tracking-[0.16em] sm:tracking-[0.2em] uppercase ${
            activeTab === 'astrolabe' ? 'text-white' : 'text-slate-300'
          }`}>
            SUDARSHAN
          </span>
        </button>

        {/* ROHINI Social Section */}
        <button
          onClick={() => {
            soundEngine.playChime(600, 'sine', 0.2);
            onChangeTab('rohini');
          }}
          className={`relative flex flex-col items-center cursor-pointer transition-opacity whitespace-nowrap shrink-0 ${
            activeTab === 'rohini' ? 'opacity-100' : 'opacity-45 hover:opacity-100'
          }`}
        >
          <div className={`w-1.5 h-1.5 rounded-full mb-1 ${
            activeTab === 'rohini' ? 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]' : 'bg-slate-400'
          }`} />
          <span className={`text-[10px] sm:text-xs font-bold tracking-[0.16em] sm:tracking-[0.2em] uppercase flex items-center gap-1 ${
            activeTab === 'rohini' ? 'text-white' : 'text-slate-300'
          }`}>
            <span>ROHINI</span>
            {pendingIncomingCount > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[9px] leading-tight font-mono font-bold shadow-[0_0_8px_rgba(244,63,94,0.6)]">
                {pendingIncomingCount}
              </span>
            )}
          </span>
        </button>

        {/* Kundali / Birth Chart & QR */}
        <button
          onClick={() => {
            soundEngine.playChime(680, 'sine', 0.2);
            onOpenKundali();
          }}
          className="flex flex-col items-center opacity-45 hover:opacity-100 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
        >
          <div className="w-1.5 h-1.5 rounded-full bg-blue-400 mb-1" />
          <span className="text-[10px] sm:text-xs font-bold tracking-[0.16em] sm:tracking-[0.2em] uppercase text-slate-300">
            KUNDALI
          </span>
        </button>

        {/* Predictor Module */}
        <button
          onClick={() => {
            soundEngine.playChime(760, 'sine', 0.2);
            onChangeTab('predictor');
          }}
          className={`flex flex-col items-center cursor-pointer transition-opacity whitespace-nowrap shrink-0 ${
            activeTab === 'predictor' ? 'opacity-100' : 'opacity-45 hover:opacity-100'
          }`}
        >
          <div className={`w-1.5 h-1.5 rounded-full mb-1 ${
            activeTab === 'predictor' ? 'bg-violet-400 shadow-[0_0_8px_#a78bfa]' : 'bg-slate-400'
          }`} />
          <span className={`text-[10px] sm:text-xs font-bold tracking-[0.16em] sm:tracking-[0.2em] uppercase ${
            activeTab === 'predictor' ? 'text-white' : 'text-slate-300'
          }`}>
            PREDICTOR
          </span>
        </button>
      </nav>
    </footer>
  );
};
