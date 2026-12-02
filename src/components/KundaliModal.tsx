import React, { useEffect, useMemo, useState } from 'react';
import { X, Calendar, Clock, MapPin, Compass, Sparkles, ChevronDown, ChevronRight, CheckCircle2, User, Heart, Phone, Mail, Upload, Camera, AlertTriangle, ShieldCheck } from 'lucide-react';
import { UserNatalData, Planet, SeekerConnectionRecord } from '../types';

const EMPTY_SEEKERS: SeekerConnectionRecord[] = [];
import { INITIAL_PLANETS } from '../data/vedicData';
import { soundEngine } from '../utils/soundEngine';
import { generateVimshottariDasha, getActiveDashaAt, PLANET_FULL_NAMES, VimshottariDashaStructure } from '../utils/dashaEngine';
import { SingleVedicQRCode } from './SingleVedicQRCode';
import { VedicKundaliChart } from './VedicKundaliChart';
import { BhagyarekhaDashboard } from './BhagyarekhaDashboard';
import { calculateVedicPlanets } from '../utils/vedicAstrologyEngine';
import { useFirebase } from './FirebaseProvider';
import {
  publishMyLinkedProfile,
  upsertUserPrivateProfile,
} from '../utils/firestoreConnections';

function extractReadableError(err: any, fallback: string): string {
  const raw = err?.message ? String(err.message) : '';
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        return parsed.error;
      }
    } catch {
      // Plain error string
    }
    return raw;
  }
  return fallback;
}

interface KundaliModalProps {
  isOpen: boolean;
  onClose: () => void;
  userNatal: UserNatalData;
  onUpdateNatal: (data: UserNatalData) => void;
  planets: Planet[];
  ascendantDegree?: number;
  embedded?: boolean;
  focusAlignSignal?: number;
}

export const KundaliModal: React.FC<KundaliModalProps> = ({
  isOpen,
  onClose,
  userNatal,
  onUpdateNatal,
  planets: propPlanets,
  ascendantDegree: propAscendant = 45,
  embedded = false,
  focusAlignSignal = 0,
}) => {
  const [formData, setFormData] = useState<UserNatalData>({ ...userNatal });
  const [activeTab, setActiveTab] = useState<'align' | 'singleqr' | 'dashatable' | 'bhagyarekha'>('align');
  const [expandedMaha, setExpandedMaha] = useState<string | null>(null);
  const [expandedBhukti, setExpandedBhukti] = useState<string | null>(null);
  const [chartStyle, setChartStyle] = useState<'north' | 'south'>('north');
  const [modalError, setModalError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const { user, isVerified, sharedSeekers, myProfile, signInWithGoogle } = useFirebase();

  const connections = isVerified ? sharedSeekers : EMPTY_SEEKERS;

  useEffect(() => {
    setFormData({ ...userNatal });
    if (!isOpen && !embedded) {
      setModalError(null);
      setSaveSuccess(null);
    }
  }, [isOpen, embedded, userNatal]);

  useEffect(() => {
    if (focusAlignSignal > 0) {
      setActiveTab('align');
    }
  }, [focusAlignSignal]);

  // Calculate strict Natal Birth Chart from Seeker's birth data (independent of transit offset)
  const natalChart = useMemo(() => {
    try {
      return calculateVedicPlanets(formData);
    } catch (err) {
      console.error('Natal chart calculation fallback triggered:', err);
      return { planets: INITIAL_PLANETS, ascendantDegree: 45, ayanamsha: 23.85 };
    }
  }, [formData]);

  const moonPlanet = natalChart.planets.find((p) => p.id === 'moon');
  const moonDegree = moonPlanet && Number.isFinite(moonPlanet.currentDegree) ? moonPlanet.currentDegree : 65.5;

  const dashaStructure: VimshottariDashaStructure = useMemo(() => {
    try {
      return generateVimshottariDasha(
        formData.date,
        formData.time,
        moonDegree,
        formData.name,
        formData.latitude,
        formData.longitude
      );
    } catch (err) {
      console.error('Dasha generation fallback triggered:', err);
      return generateVimshottariDasha('1998-05-15', '08:30', 65.5, formData.name || 'Vedic Seeker', 18.97, 72.83);
    }
  }, [formData.date, formData.time, moonDegree, formData.name, formData.latitude, formData.longitude]);

  const activeDasha = useMemo(() => {
    try {
      return getActiveDashaAt(dashaStructure);
    } catch {
      return {};
    }
  }, [dashaStructure]);

  if (!isOpen && !embedded) return null;

  const handleImageFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = (e) => {
      if (e.target?.result) {
        setFormData((prev) => ({ ...prev, profilePhoto: e.target!.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleImageFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleImageFile(file);
    }
  };

  // Preview chart on Sudarshan and update the single Google-linked ROHINI profile when signed in
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSaveSuccess(null);
    soundEngine.playChime(600, 'sine', 0.3);

    onUpdateNatal(formData);

    if (!isVerified || !user) {
      setSaveSuccess('Preview updated in Kundali. Sign in with Google to save your linked ROHINI profile.');
      return;
    }

    if (!formData.profilePhoto || formData.profilePhoto.length < 20) {
      setSaveSuccess('Chart applied in Kundali. Upload a face-verified profile picture in ROHINI → My Profile & ID to publish publicly.');
      return;
    }

    setIsSavingProfile(true);
    try {
      await publishMyLinkedProfile(user, formData);
      await upsertUserPrivateProfile(user, {
        displayName: formData.name,
        phone: formData.phone,
        email: formData.email,
      });
      setSaveSuccess('Chart applied and synced to your single Google-linked ROHINI profile.');
    } catch (err) {
      setModalError(extractReadableError(err, 'Failed to save your linked profile to ROHINI.'));
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleLoadMyLinkedProfile = () => {
    if (!myProfile) return;
    const loaded: UserNatalData = {
      name: myProfile.name,
      date: myProfile.date,
      time: myProfile.time,
      city: myProfile.city,
      latitude: myProfile.latitude,
      longitude: myProfile.longitude,
      gender: myProfile.gender,
      maritalStatus: myProfile.maritalStatus,
      phone: formData.phone || '',
      email: formData.email || user?.email || '',
      profilePhoto: myProfile.profilePhoto || '',
    };
    setFormData(loaded);
    onUpdateNatal(loaded);
    setSaveSuccess('Loaded your Google-linked ROHINI profile.');
  };

  const modalInnerContent = (
    <div
      className={
        embedded
          ? 'relative w-full h-full flex flex-col bg-slate-950/60 backdrop-blur-xl border-t border-white/10 overflow-hidden'
          : `relative w-full ${
              activeTab === 'bhagyarekha' ? 'max-w-6xl' : 'max-w-4xl'
            } h-dvh sm:h-auto sm:max-h-[92vh] flex flex-col rounded-none sm:rounded-3xl bg-slate-950/85 backdrop-blur-3xl border-0 sm:border border-white/15 shadow-[0_0_80px_rgba(37,99,235,0.3)] overflow-hidden transition-all`
      }
    >
      {/* Header (Modal mode only; embedded mobile slide uses top DAIVA + KUNDALI header) */}
      {!embedded && (
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3 sm:py-4 border-b border-white/10 bg-white/5 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-blue-600/20 border border-blue-400/50 flex items-center justify-center text-blue-300 shrink-0">
              <Compass className="w-4 h-4 sm:w-4.5 sm:h-4.5 text-blue-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold tracking-wider text-blue-100 font-mono uppercase truncate">
                DAIVA SYSTEM
              </h2>
              <p className="text-[10px] text-blue-300/80 font-mono truncate">
                Sidereal Lahiri Birth Chart • Single Layer QR • 120Y Dasha &amp; Bhagyarekha
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/5 border border-white/15 text-slate-400 hover:text-white transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

        {/* View Mode Navigation Tabs */}
        <div className="flex items-center justify-start sm:justify-center gap-1.5 sm:gap-2 px-3 sm:px-6 py-2 border-b border-white/10 bg-white/5 font-mono text-[11px] sm:text-xs overflow-x-auto no-scrollbar shrink-0">
          <button
            onClick={() => setActiveTab('align')}
            className={`px-3 sm:px-4 py-1.5 rounded-full transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'align'
                ? 'bg-blue-600/50 text-white font-bold border border-blue-400/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            1. BIRTH CHART ALIGN
          </button>
          <button
            onClick={() => setActiveTab('singleqr')}
            className={`px-3 sm:px-4 py-1.5 rounded-full transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'singleqr'
                ? 'bg-blue-600/50 text-white font-bold border border-blue-400/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            2. VEDIC KUNDALI QR
          </button>
          <button
            onClick={() => setActiveTab('dashatable')}
            className={`px-3 sm:px-4 py-1.5 rounded-full transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'dashatable'
                ? 'bg-blue-600/50 text-white font-bold border border-blue-400/40'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            3. DASHA TABLE (120 YRS)
          </button>
          <button
            onClick={() => setActiveTab('bhagyarekha')}
            className={`px-3 sm:px-4 py-1.5 rounded-full transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'bhagyarekha'
                ? 'bg-amber-600/50 text-white font-bold border border-amber-400/50'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            4. BHAGYAREKHA
          </button>
        </div>

        {/* Inline Error & Save Notices */}
        {modalError && (
          <div className="mx-3.5 sm:mx-6 mt-3 px-3.5 py-2.5 rounded-xl bg-rose-950/80 border border-rose-500/40 text-rose-200 text-xs flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="break-words">{modalError}</span>
            </div>
            <button
              type="button"
              onClick={() => setModalError(null)}
              className="p-1 text-rose-300 hover:text-white shrink-0 cursor-pointer"
              aria-label="Dismiss modal error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {saveSuccess && (
          <div className="mx-3.5 sm:mx-6 mt-3 px-3.5 py-2.5 rounded-xl bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 text-xs flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="break-words">{saveSuccess}</span>
            </div>
            <button
              type="button"
              onClick={() => setSaveSuccess(null)}
              className="p-1 text-emerald-300 hover:text-white shrink-0 cursor-pointer"
              aria-label="Dismiss save notice"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Tab 1: Birth Chart Parameters Form & Visual Chart */}
        {activeTab === 'align' && (
          <div className="p-3.5 sm:p-6 overflow-y-auto flex-1 text-xs font-sans space-y-4 sm:space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-start">
              
              {/* Form Column */}
              <form onSubmit={handleSubmit} className="space-y-4 bg-white/5 p-4 rounded-2xl border border-white/10">
                <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                  <span className="font-mono text-xs font-bold text-blue-300 uppercase">SEEKER BIRTH PARAMETERS</span>
                  {isVerified && myProfile ? (
                    <button
                      type="button"
                      onClick={handleLoadMyLinkedProfile}
                      className="text-[10px] font-mono text-cyan-300 hover:text-white underline cursor-pointer"
                    >
                      Load My Linked Profile
                    </button>
                  ) : (
                    <span className="text-[10px] font-mono text-emerald-400">SIDEREAL LAHIRI</span>
                  )}
                </div>

                <div>
                  <label className="block text-blue-200 mb-1 font-semibold flex items-center gap-1.5 font-mono">
                    <User className="w-3.5 h-3.5 text-blue-400" />
                    <span>Seeker Name / Label</span>
                  </label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    className="w-full px-3.5 sm:px-4 py-2 rounded-xl bg-slate-950/80 border border-white/15 text-blue-100 focus:outline-none focus:border-blue-400 font-sans text-sm sm:text-xs"
                    required
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-blue-200 mb-1 font-semibold flex items-center gap-1.5 font-mono">
                      <Mail className="w-3.5 h-3.5 text-blue-400" />
                      <span>Email / Mail</span>
                    </label>
                    <input
                      type="email"
                      value={formData.email || ''}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      placeholder="seeker@example.com"
                      className="w-full px-3.5 sm:px-4 py-2 rounded-xl bg-slate-950/80 border border-white/15 text-blue-100 focus:outline-none focus:border-blue-400 font-mono text-sm sm:text-xs placeholder:text-slate-600"
                    />
                  </div>

                  <div>
                    <label className="block text-blue-200 mb-1 font-semibold flex items-center gap-1.5 font-mono">
                      <Phone className="w-3.5 h-3.5 text-blue-400" />
                      <span>Phone Number</span>
                    </label>
                    <input
                      type="tel"
                      value={formData.phone || ''}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="+1 (555) 000-0000"
                      className="w-full px-3.5 sm:px-4 py-2 rounded-xl bg-slate-950/80 border border-white/15 text-blue-100 focus:outline-none focus:border-blue-400 font-mono text-sm sm:text-xs placeholder:text-slate-600"
                    />
                  </div>
                </div>

                {/* Upload Profile Photo Section */}
                <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-amber-500/30 space-y-2.5">
                  <div className="flex items-center justify-between border-b border-amber-500/20 pb-2">
                    <span className="font-mono text-xs font-bold text-amber-300 uppercase flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-amber-400" />
                      <span>UPLOAD PROFILE PHOTO</span>
                    </span>
                    {formData.profilePhoto && (
                      <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Photo Added
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    {/* Avatar Preview */}
                    <div className="relative shrink-0">
                      <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-amber-400/50 bg-slate-900 flex items-center justify-center shadow-[0_0_15px_rgba(245,158,11,0.2)]">
                        {formData.profilePhoto ? (
                          <img
                            src={formData.profilePhoto}
                            alt={formData.name || 'Seeker'}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <User className="w-8 h-8 text-slate-500" />
                        )}
                      </div>
                      {formData.profilePhoto && (
                        <button
                          type="button"
                          onClick={() => setFormData({ ...formData, profilePhoto: '' })}
                          className="absolute -top-1.5 -right-1.5 p-1 rounded-full bg-rose-600 text-white hover:bg-rose-500 transition-all shadow cursor-pointer"
                          title="Remove photo"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>

                    {/* Dropzone */}
                    <label
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={handleDrop}
                      className="flex-1 flex flex-col items-center justify-center p-2.5 rounded-xl border border-dashed border-amber-400/30 hover:border-amber-400 bg-amber-500/5 hover:bg-amber-500/10 transition-all cursor-pointer text-center group"
                    >
                      <Upload className="w-4 h-4 text-amber-400 group-hover:scale-110 transition-transform mb-1" />
                      <span className="text-xs font-semibold text-amber-200 font-mono">
                        {formData.profilePhoto ? 'Change Profile Photo' : 'Upload Profile Photo'}
                      </span>
                      <span className="text-[9px] text-slate-400 font-mono mt-0.5">
                        Drag & drop or click to select image
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={handlePhotoUpload}
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-blue-200 mb-1 font-semibold flex items-center gap-1 font-mono">
                      <Calendar className="w-3.5 h-3.5 text-blue-400" />
                      <span>Birth Date</span>
                    </label>
                    <input
                      type="date"
                      value={formData.date}
                      onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950/80 border border-white/15 text-blue-100 focus:outline-none focus:border-blue-400 font-mono text-sm sm:text-xs"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-blue-200 mb-1 font-semibold flex items-center gap-1 font-mono">
                      <Clock className="w-3.5 h-3.5 text-blue-400" />
                      <span>Exact Time</span>
                    </label>
                    <input
                      type="time"
                      value={formData.time}
                      onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950/80 border border-white/15 text-blue-100 focus:outline-none focus:border-blue-400 font-mono text-sm sm:text-xs"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-blue-200 mb-1 font-semibold flex items-center gap-1 font-mono">
                    <MapPin className="w-3.5 h-3.5 text-blue-400" />
                    <span>Birth City / Location</span>
                  </label>
                  <input
                    type="text"
                    value={formData.city}
                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                    className="w-full px-3.5 sm:px-4 py-2 rounded-xl bg-slate-950/80 border border-white/15 text-blue-100 focus:outline-none focus:border-blue-400 font-sans text-sm sm:text-xs"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-blue-300/80 mb-1 text-[10px] font-mono">Latitude (°N/S)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="-89.9"
                      max="89.9"
                      value={formData.latitude}
                      onChange={(e) => setFormData({ ...formData, latitude: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950/80 border border-white/15 text-blue-100 focus:outline-none focus:border-blue-400 font-mono text-sm sm:text-xs"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-blue-300/80 mb-1 text-[10px] font-mono">Longitude (°E/W)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="-180"
                      max="180"
                      value={formData.longitude}
                      onChange={(e) => setFormData({ ...formData, longitude: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950/80 border border-white/15 text-blue-100 focus:outline-none focus:border-blue-400 font-mono text-sm sm:text-xs"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-blue-200 mb-1 font-semibold flex items-center gap-1 font-mono">
                      <User className="w-3.5 h-3.5 text-blue-400" />
                      <span>Gender</span>
                    </label>
                    <select
                      value={formData.gender || 'Male'}
                      onChange={(e) => setFormData({ ...formData, gender: e.target.value as any })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950/80 border border-white/15 text-blue-100 focus:outline-none focus:border-blue-400 font-mono text-sm sm:text-xs"
                    >
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-blue-200 mb-1 font-semibold flex items-center gap-1 font-mono">
                      <Heart className="w-3.5 h-3.5 text-pink-400" />
                      <span>Marital Status</span>
                      {(myProfile?.marriageLocked || Boolean(myProfile?.marriageSealId)) && (
                        <span className="text-[9px] text-emerald-300 ml-1">(Locked)</span>
                      )}
                    </label>
                    <select
                      value={
                        myProfile?.marriageLocked || Boolean(myProfile?.marriageSealId)
                          ? myProfile?.maritalStatus || 'Married'
                          : formData.maritalStatus || 'Single'
                      }
                      disabled={Boolean(myProfile?.marriageLocked || myProfile?.marriageSealId)}
                      onChange={(e) => setFormData({ ...formData, maritalStatus: e.target.value as any })}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950/80 border border-white/15 disabled:opacity-60 text-blue-100 focus:outline-none focus:border-blue-400 font-mono text-sm sm:text-xs"
                    >
                      <option value="Single">Single</option>
                      <option value="Married">Married</option>
                      <option value="Engaged">Engaged</option>
                      <option value="Divorced">Divorced</option>
                      <option value="Widowed">Widowed</option>
                    </select>
                  </div>
                </div>

                {!isVerified && (
                  <p className="text-[11px] font-mono text-amber-300/90 bg-amber-500/10 border border-amber-400/25 rounded-xl px-3 py-2">
                    Each Google account holds one single profile in ROHINI. Sign in with Google to link and save your profile.
                  </p>
                )}

                <div className="flex flex-col sm:flex-row gap-2 mt-3">
                  <button
                    type="submit"
                    disabled={isSavingProfile}
                    className="flex-1 py-2.5 rounded-xl bg-blue-600/60 hover:bg-blue-600/80 disabled:opacity-60 border border-blue-400/50 text-white font-bold font-mono text-xs flex items-center justify-center gap-1.5 shadow-[0_0_20px_rgba(59,130,246,0.3)] transition-all cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4 text-blue-200" />
                    <span>
                      {isSavingProfile
                        ? 'SYNCING LINKED PROFILE...'
                        : isVerified
                        ? 'APPLY & SAVE MY LINKED PROFILE'
                        : 'PREVIEW CHART ON SUDARSHAN'}
                    </span>
                  </button>

                  {!isVerified && (
                    <button
                      type="button"
                      onClick={() => void signInWithGoogle().catch((err) => setModalError(extractReadableError(err, 'Google sign-in failed.')))}
                      className="py-2.5 px-3 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-mono text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                      <span>SIGN IN WITH GOOGLE</span>
                    </button>
                  )}
                </div>
              </form>

              {/* Visual Birth Chart Column */}
              <div className="flex flex-col items-center space-y-3 bg-white/5 p-4 rounded-2xl border border-white/10">
                <div className="flex items-center justify-between w-full">
                  <span className="font-mono text-xs font-bold text-blue-300 uppercase">NATAL VEDIC KUNDALI</span>
                  
                  {/* Style Toggle */}
                  <div className="flex items-center gap-1 bg-black/40 p-1 rounded-xl border border-white/10 text-[10px] font-mono">
                    <button
                      type="button"
                      onClick={() => setChartStyle('north')}
                      className={`px-2 py-0.5 rounded-lg transition-all cursor-pointer ${
                        chartStyle === 'north' ? 'bg-blue-600 text-white font-bold' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      NORTH
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartStyle('south')}
                      className={`px-2 py-0.5 rounded-lg transition-all cursor-pointer ${
                        chartStyle === 'south' ? 'bg-blue-600 text-white font-bold' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      SOUTH
                    </button>
                  </div>
                </div>

                <VedicKundaliChart
                  planets={natalChart.planets}
                  ascendantDegree={natalChart.ascendantDegree}
                  chartType={chartStyle}
                  userName={formData.name}
                  profilePhoto={formData.profilePhoto}
                />
              </div>

            </div>
          </div>
        )}

        {/* Tab 2: Single Layer Vedic QR Code Renderer */}
        {activeTab === 'singleqr' && (
          <div className="p-3.5 sm:p-6 overflow-y-auto flex-1">
            <SingleVedicQRCode
              natalData={formData}
              planets={natalChart.planets}
              ascendantDegree={natalChart.ascendantDegree}
              dashaData={dashaStructure}
              scannerChart={{
                name: userNatal.name,
                ascendantDegree: propAscendant,
                planets: propPlanets,
                gender: userNatal.gender,
              }}
              availableSeekers={connections}
            />
          </div>
        )}

        {/* Tab 3: Complete Vimshottari Dasha Hierarchy Table with Balance, Bhukti & Pratyantardasha */}
        {activeTab === 'dashatable' && (
          <div className="p-3.5 sm:p-6 overflow-y-auto flex-1 space-y-4 font-mono text-xs">
            
            {/* 1. Dasha Balance & Sandhi at Birth Card */}
            {dashaStructure.dashaBalance && (
              <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-950/40 via-purple-950/30 to-blue-950/40 border border-amber-500/40 space-y-3 shadow-lg font-mono">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[10px] text-amber-300 uppercase block font-bold tracking-wider">
                    CALCULATED DASHA BALANCE & SANDHI AT BIRTH
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-400/40">
                    MOON NAKSHATRA BALANCE
                  </span>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-black/30 p-3 rounded-xl border border-white/10 text-[11px]">
                  <div>
                    <span className="text-xs font-extrabold text-amber-100 block">
                      {dashaStructure.dashaBalance.lordName} Mahadasha ({dashaStructure.dashaBalance.totalYears}Y Full Duration)
                    </span>
                    <span className="text-slate-300 block mt-1">
                      Elapsed Before Birth: <strong className="text-rose-300">{dashaStructure.dashaBalance.elapsedYears}Y {dashaStructure.dashaBalance.elapsedMonths}M {dashaStructure.dashaBalance.elapsedDays}D</strong>
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      ({(dashaStructure.dashaBalance.fractionElapsed * 100).toFixed(1)}% completed prior to birth)
                    </span>
                    <span className="text-[10px] text-sky-300 block mt-1 font-semibold">
                      Retroactive Start: {dashaStructure.dashaBalance.retroactiveStartIso}
                    </span>
                  </div>

                  <div>
                    <span className="text-xs font-extrabold text-emerald-300 block">
                      Remaining Balance at Birth
                    </span>
                    <span className="text-slate-300 block mt-1">
                      Balance: <strong className="text-amber-300">{dashaStructure.dashaBalance.balanceYears}Y {dashaStructure.dashaBalance.balanceMonths}M {dashaStructure.dashaBalance.balanceDays}D</strong>
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      ({(dashaStructure.dashaBalance.fractionRemaining * 100).toFixed(1)}% remaining)
                    </span>
                    <span className="text-[10px] text-emerald-400 block mt-1 font-semibold">
                      First Dasha End Date: {dashaStructure.dashaBalance.endDateIso}
                    </span>
                  </div>
                </div>

                {/* Progress bar showing elapsed vs remaining */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[10px] text-slate-400">
                    <span>Elapsed: {(dashaStructure.dashaBalance.fractionElapsed * 100).toFixed(1)}%</span>
                    <span>Remaining: {(dashaStructure.dashaBalance.fractionRemaining * 100).toFixed(1)}%</span>
                  </div>
                  <div className="w-full bg-slate-900/80 rounded-full h-2 border border-white/10 overflow-hidden flex">
                    <div 
                      className="bg-rose-500/80 h-full"
                      style={{ width: `${(dashaStructure.dashaBalance.fractionElapsed * 100).toFixed(1)}%` }}
                      title="Elapsed before birth"
                    />
                    <div 
                      className="bg-emerald-400 h-full"
                      style={{ width: `${(dashaStructure.dashaBalance.fractionRemaining * 100).toFixed(1)}%` }}
                      title="Remaining balance at birth"
                    />
                  </div>
                </div>

                {/* Dasha Sandhi Info */}
                <div className="p-2.5 rounded-xl bg-purple-900/30 border border-purple-400/30 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[10px] text-purple-200">
                  <div>
                    <strong className="text-amber-200 uppercase tracking-wider block">DASHA SANDHI (JUNCTION WINDOW)</strong>
                    <span>Mahadasha Transition Phase: <span className="text-white font-bold">{dashaStructure.dashaBalance.sandhiStartIso}</span> to <span className="text-white font-bold">{dashaStructure.dashaBalance.sandhiEndIso}</span></span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[9px] self-start sm:self-center shrink-0">±6 Months Window</span>
                </div>

                <p className="text-[10px] text-slate-400 italic">
                  * Dasha balance is calculated from the Moon's exact birth degree in its Nakshatra, negating elapsed time to establish the retroactive start date and Dasha Sandhi transition.
                </p>
              </div>
            )}

            {/* 2. Current Active Vimshottari Hierarchy Card */}
            <div className="p-4 rounded-2xl bg-blue-900/20 border border-blue-400/30 space-y-2">
              <span className="text-[10px] text-blue-300 uppercase block font-semibold tracking-wider">
                CURRENT ACTIVE VIMSHOTTARI TIMELINE PHASE
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[11px]">
                <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-[9px] text-slate-400 block uppercase">1. MAHADASHA</span>
                  <span className="font-bold text-amber-300">
                    {activeDasha?.mahadasha?.p ? (PLANET_FULL_NAMES[activeDasha.mahadasha.p] || activeDasha.mahadasha.p) : 'Sun'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-[9px] text-slate-400 block uppercase">2. BHUKTI (ANTARDASHA)</span>
                  <span className="font-bold text-purple-300">
                    {activeDasha?.antardasha?.p ? (PLANET_FULL_NAMES[activeDasha.antardasha.p] || activeDasha.antardasha.p) : '-'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-[9px] text-slate-400 block uppercase">3. PRATYANTARDASHA</span>
                  <span className="font-bold text-blue-300">
                    {activeDasha?.pratyantardasha?.p ? (PLANET_FULL_NAMES[activeDasha.pratyantardasha.p] || activeDasha.pratyantardasha.p) : '-'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-white/5 border border-white/10">
                  <span className="text-[9px] text-slate-400 block uppercase">4. SOOKSHMADASHA</span>
                  <span className="font-bold text-emerald-300">
                    {activeDasha?.sookshmadasha?.p ? (PLANET_FULL_NAMES[activeDasha.sookshmadasha.p] || activeDasha.sookshmadasha.p) : '-'}
                  </span>
                </div>
              </div>
            </div>

            {/* 3. Mahadasha, Bhukti & Pratyantardasha Timeline Drilldown */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-blue-200 uppercase tracking-wider">
                MAHADASHA, BHUKTI (ANTARDASHA) & PRATYANTARDASHA TIMELINE
              </h4>
              
              <div className="space-y-2">
                {dashaStructure.m.map((m, idx) => {
                  const isMahaActive = activeDasha?.mahadasha?.p === m.p;
                  const startDate = new Date(m.s * 1000).toLocaleDateString();
                  const endDate = new Date(m.e * 1000).toLocaleDateString();
                  const isMahaExpanded = expandedMaha === m.p;

                  return (
                    <div
                      key={idx}
                      className={`rounded-2xl border transition-all overflow-hidden ${
                        isMahaActive
                          ? 'bg-blue-600/10 border-blue-400/50 shadow-md'
                          : 'bg-white/5 border-white/10 hover:border-white/20'
                      }`}
                    >
                      {/* Mahadasha Row */}
                      <div
                        onClick={() => setExpandedMaha(isMahaExpanded ? null : m.p)}
                        className="p-3.5 flex items-center justify-between cursor-pointer"
                      >
                        <div className="flex items-center gap-3">
                          <span className="w-8 h-8 rounded-full bg-slate-900 border border-white/20 flex items-center justify-center font-bold text-amber-300">
                            {m.p}
                          </span>
                          <div>
                            <span className="font-bold text-white text-sm">
                              {PLANET_FULL_NAMES[m.p]} Mahadasha
                            </span>
                            <span className="text-[10px] text-slate-400 block">
                              {startDate} — {endDate}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          {isMahaActive && (
                            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-[9px] font-bold">
                              CURRENT
                            </span>
                          )}
                          {isMahaExpanded ? <ChevronDown className="w-4 h-4 text-slate-400" /> : <ChevronRight className="w-4 h-4 text-slate-400" />}
                        </div>
                      </div>

                      {/* Expanded Level 2: Bhuktis (Antardashas) */}
                      {isMahaExpanded && m.a && (
                        <div className="p-3 border-t border-white/10 bg-slate-950/90 space-y-2.5 pl-4 sm:pl-6">
                          <span className="text-[10px] text-purple-300 uppercase block font-semibold tracking-wider">
                            BHUKTI (ANTARDASHA) SUB-PERIODS
                          </span>
                          <div className="space-y-2">
                            {m.a.map((a, aIdx) => {
                              const aStart = new Date(a.s * 1000).toLocaleDateString();
                              const aEnd = new Date(a.e * 1000).toLocaleDateString();
                              const bhuktiKey = `${m.p}-${a.p}-${aIdx}`;
                              const isBhuktiExpanded = expandedBhukti === bhuktiKey;
                              const isBhuktiActive = activeDasha?.mahadasha?.p === m.p && activeDasha?.antardasha?.p === a.p;

                              return (
                                <div 
                                  key={aIdx} 
                                  className={`rounded-xl border overflow-hidden transition-all ${
                                    isBhuktiActive
                                      ? 'bg-purple-900/30 border-purple-400/50'
                                      : 'bg-white/5 border-white/10'
                                  }`}
                                >
                                  {/* Bhukti Header Row */}
                                  <div
                                    onClick={() => setExpandedBhukti(isBhuktiExpanded ? null : bhuktiKey)}
                                    className="p-2.5 flex flex-wrap justify-between items-center gap-2 cursor-pointer hover:bg-white/5"
                                  >
                                    <div className="flex items-center gap-2">
                                      <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 font-bold text-[10px]">
                                        Bhukti: {a.p}
                                      </span>
                                      <span className="text-white font-semibold">
                                        {PLANET_FULL_NAMES[a.p]}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 text-[10px]">
                                      {isBhuktiActive && (
                                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400 text-emerald-300 text-[8px] font-bold">
                                          ACTIVE BHUKTI
                                        </span>
                                      )}
                                      <span className="text-slate-400">
                                        {aStart} — {aEnd}
                                      </span>
                                      {isBhuktiExpanded ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                                    </div>
                                  </div>

                                  {/* Expanded Level 3: Pratyantardashas */}
                                  {isBhuktiExpanded && a.pr && (
                                    <div className="p-2.5 border-t border-white/10 bg-black/40 space-y-1.5 pl-4">
                                      <span className="text-[9px] text-blue-300 uppercase block font-semibold tracking-wider">
                                        PRATYANTARDASHA SUB-SUB-PERIODS
                                      </span>
                                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                        {a.pr.map((pr, prIdx) => {
                                          const prStart = new Date(pr.s * 1000).toLocaleDateString();
                                          const prEnd = new Date(pr.e * 1000).toLocaleDateString();
                                          const isPrActive =
                                            isBhuktiActive && activeDasha?.pratyantardasha?.p === pr.p;

                                          return (
                                            <div
                                              key={prIdx}
                                              className={`p-1.5 rounded-lg border text-[10px] flex justify-between items-center ${
                                                isPrActive
                                                  ? 'bg-blue-600/30 border-blue-400/60 text-white font-bold'
                                                  : 'bg-white/5 border-white/5 text-slate-300'
                                              }`}
                                            >
                                              <span className="flex items-center gap-1.5">
                                                <span className="font-bold text-blue-300">{pr.p}</span>
                                                <span className="text-slate-400">({PLANET_FULL_NAMES[pr.p]})</span>
                                              </span>
                                              <span className="text-[9px] text-slate-400">
                                                {prStart} - {prEnd}
                                              </span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Tab 4: Bhagyarekha 120-Year Trajectory */}
        {activeTab === 'bhagyarekha' && (
          <BhagyarekhaDashboard
            embedded
            userNatal={formData}
            natalPlanets={natalChart.planets}
            ascendantDegree={natalChart.ascendantDegree}
          />
        )}
    </div>
  );

  if (embedded) {
    return modalInnerContent;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-slate-950/85 backdrop-blur-2xl animate-fade-in font-sans">
      {modalInnerContent}
    </div>
  );
};
