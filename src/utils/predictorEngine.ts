import { NAKSHATRAS, RASHIS } from '../data/vedicData';
import { Planet, PredictorReport, UserNatalData } from '../types';
import { generateVimshottariDasha, getActiveDashaAt, PLANET_FULL_NAMES, PlanetCode } from './dashaEngine';

function getRashiFromDegree(deg: number) {
  const norm = ((deg % 360) + 360) % 360;
  return RASHIS[Math.min(11, Math.floor(norm / 30))] || RASHIS[0];
}

function getNakshatraFromDegree(deg: number) {
  const norm = ((deg % 360) + 360) % 360;
  const span = 360 / 27;
  return NAKSHATRAS[Math.min(26, Math.floor(norm / span))] || NAKSHATRAS[0];
}

function getPadaFromDegree(deg: number): number {
  const norm = ((deg % 360) + 360) % 360;
  const span = 360 / 27;
  return Math.min(4, Math.floor((norm % span) / (span / 4)) + 1);
}

type GrahaDomainProfile = {
  avatarPrefix: string;
  auraPrimary: string;
  auraSecondary: string;
  eduStreams: string[];
  studyRhythm: string;
  jobRoles: string[];
  workEnv: string;
  leadershipNote: string;
  strengths: string[];
  growthEdge: string;
  favorableDay: string;
};

const GRAHA_PROFILES: Record<string, GrahaDomainProfile> = {
  Sun: {
    avatarPrefix: 'Surya-Tejas Sovereign',
    auraPrimary: '#f59e0b',
    auraSecondary: '#fb7185',
    eduStreams: [
      'Public Policy & Governance',
      'Executive Leadership & Management',
      'Astrophysics & Applied Sciences',
      'Constitutional Law & Diplomacy',
    ],
    studyRhythm: 'Structured morning deep-work blocks with clear milestone targets.',
    jobRoles: [
      'Executive Director / Founder',
      'Policy & Strategy Lead',
      'Principal Systems Architect',
      'Institutional Program Head',
    ],
    workEnv: 'High-autonomy leadership environments with visible decision ownership.',
    leadershipNote: 'Leads best by articulating clear vision and holding long-term accountability.',
    strengths: ['Decisive Authority', 'Visionary Clarity', 'Courageous Initiative', 'Self-Reliance'],
    growthEdge: 'Balance self-reliance with collaborative delegation so teams share ownership.',
    favorableDay: 'Sunday',
  },
  Moon: {
    avatarPrefix: 'Soma-Kala Navigator',
    auraPrimary: '#38bdf8',
    auraSecondary: '#e2e8f0',
    eduStreams: [
      'Behavioral Psychology & Cognitive Science',
      'Healthcare & Clinical Nutrition',
      'Marine & Environmental Studies',
      'Narrative Media & Cultural Studies',
    ],
    studyRhythm: 'Reflective, story-driven learning reinforced through dialogue and visual notes.',
    jobRoles: [
      'UX Research & Product Strategist',
      'Clinical Counselor / Health Specialist',
      'Hospitality & Experience Director',
      'Community & Brand Storyteller',
    ],
    workEnv: 'Human-centered collaborative teams with creative rhythm and emotional trust.',
    leadershipNote: 'Builds loyalty through empathy, intuition, and steady emotional poise.',
    strengths: ['Emotional Intelligence', 'Adaptive Intuition', 'Nurturing Diplomacy', 'Memory Depth'],
    growthEdge: 'Anchor decisions in written criteria during high-stress cycles rather than mood shifts.',
    favorableDay: 'Monday',
  },
  Mars: {
    avatarPrefix: 'Mangala-Shakti Vanguard',
    auraPrimary: '#ef4444',
    auraSecondary: '#f97316',
    eduStreams: [
      'Mechanical, Robotics & Aerospace Engineering',
      'Cybersecurity & Defense Systems',
      'Sports Medicine & Kinesiology',
      'Surgical & Emergency Sciences',
    ],
    studyRhythm: 'Hands-on labs, rapid prototyping sprints, and competitive problem drills.',
    jobRoles: [
      'Robotics & Hardware Engineer',
      'Operations & Turnaround Lead',
      'Security Architect / Crisis Lead',
      'Venture Builder & Performance Coach',
    ],
    workEnv: 'Fast-moving execution teams tackling tangible technical or operational challenges.',
    leadershipNote: 'Drives momentum in ambiguity by turning complex blockers into concrete action.',
    strengths: ['Fearless Execution', 'Tactical Precision', 'High Stamina', 'Protective Loyalty'],
    growthEdge: 'Pair rapid instinct with strategic pauses before committing irreversible resources.',
    favorableDay: 'Tuesday',
  },
  Mercury: {
    avatarPrefix: 'Budha-Vayu Polymath',
    auraPrimary: '#10b981',
    auraSecondary: '#22d3ee',
    eduStreams: [
      'Computer Science & AI Engineering',
      'Quantitative Economics & FinTech',
      'Computational Linguistics & Journalism',
      'Applied Mathematics & Data Analytics',
    ],
    studyRhythm: 'Cross-disciplinary synthesis, coding sandboxes, and rapid concept mapping.',
    jobRoles: [
      'Software & AI Systems Engineer',
      'Quantitative / Data Strategist',
      'Product Manager & Technical Writer',
      'FinTech & Market Analyst',
    ],
    workEnv: 'Information-rich, agile workspaces rewarding analytical speed and versatility.',
    leadershipNote: 'Excels as a connective bridge translating complex technical systems into clarity.',
    strengths: ['Analytical Agility', 'Articulate Wit', 'Pattern Recognition', 'Rapid Skill Acquisition'],
    growthEdge: 'Limit context-switching across parallel projects to finish flagship work deeper.',
    favorableDay: 'Wednesday',
  },
  Jupiter: {
    avatarPrefix: 'Brihaspati-Jnana Sage',
    auraPrimary: '#eab308',
    auraSecondary: '#fde047',
    eduStreams: [
      'Philosophy, Ethics & Jurisprudence',
      'Higher Education & Academic Research',
      'Macroeconomics & Institutional Finance',
      'Theology, Sanskrit & Vedic Studies',
    ],
    studyRhythm: 'Conceptual mastery from first principles, mentoring peers, and long-form reading.',
    jobRoles: [
      'Principal Advisor / Legal Counsel',
      'Professor & Research Fellow',
      'Wealth & Impact Portfolio Lead',
      'Ethics & Governance Architect',
    ],
    workEnv: 'Mission-driven institutions valuing wisdom, mentorship, and principled stewardship.',
    leadershipNote: 'Inspires broad consensus through fairness, foresight, and big-picture coherence.',
    strengths: ['Principled Wisdom', 'Generous Mentorship', 'Long-Horizon Optimism', 'Ethical Integrity'],
    growthEdge: 'Translate expansive ideals into tight, measurable weekly execution habits.',
    favorableDay: 'Thursday',
  },
  Venus: {
    avatarPrefix: 'Shukra-Rasa Artisan',
    auraPrimary: '#ec4899',
    auraSecondary: '#c084fc',
    eduStreams: [
      'Architecture, Industrial & Spatial Design',
      'Fine Arts, Music & Film Direction',
      'Luxury Brand Strategy & Diplomatic Studies',
      'Human-Computer Interaction & Aesthetic Tech',
    ],
    studyRhythm: 'Studio critique cycles, sensory curation, and balanced aesthetic immersion.',
    jobRoles: [
      'Creative Director / Lead Product Designer',
      'Principal Architect / Spatial Artist',
      'Partnerships & Diplomatic Liaison',
      'Curator & Cultural Producer',
    ],
    workEnv: 'Design-forward studios or refined client-facing roles celebrating craft and harmony.',
    leadershipNote: 'Elevates standards effortlessly through taste, diplomacy, and cohesive collaboration.',
    strengths: ['Refined Aesthetic Sense', 'Magnetic Diplomacy', 'Creative Harmony', 'Resilient Charm'],
    growthEdge: 'Protect firm personal boundaries when navigating high-conflict negotiations.',
    favorableDay: 'Friday',
  },
  Saturn: {
    avatarPrefix: 'Shani-Dharma Architect',
    auraPrimary: '#6366f1',
    auraSecondary: '#94a3b8',
    eduStreams: [
      'Civil & Infrastructure Engineering',
      'Systems Law, Compliance & Actuarial Science',
      'History, Archaeology & Earth Sciences',
      'Operations Research & Supply Chain',
    ],
    studyRhythm: 'Disciplined daily repetition, structured archives, and mastery over endurance.',
    jobRoles: [
      'Infrastructure & Systems Principal',
      'Chief Risk / Compliance Officer',
      'Distinguished Operations Engineer',
      'Long-Horizon Policy Researcher',
    ],
    workEnv: 'High-trust engineering or institutional environments rewarding patience and rigor.',
    leadershipNote: 'Earns unshakable authority through consistency, fairness, and calm under pressure.',
    strengths: ['Iron Discipline', 'Structural Patience', 'Unflinching Integrity', 'Enduring Craft'],
    growthEdge: 'Allow room for playful experimentation without demanding instant perfection.',
    favorableDay: 'Saturday',
  },
};

function getHouseNumber(planetDeg: number, ascDeg: number): number {
  const ascRashiIdx = Math.floor((((ascDeg % 360) + 360) % 360) / 30);
  const planetRashiIdx = Math.floor((((planetDeg % 360) + 360) % 360) / 30);
  return ((planetRashiIdx - ascRashiIdx + 12) % 12) + 1;
}

function getHouseRashi(ascDeg: number, houseNumber: number) {
  const ascRashiIdx = Math.floor((((ascDeg % 360) + 360) % 360) / 30);
  const targetIdx = (ascRashiIdx + houseNumber - 1) % 12;
  return RASHIS[targetIdx] || RASHIS[0];
}

export function generatePredictorReport(
  natalData: UserNatalData,
  planets: Planet[],
  ascendantDegree: number
): PredictorReport {
  const lagnaRashi = getRashiFromDegree(ascendantDegree);
  const moon = planets.find((p) => p.id === 'moon');
  const sun = planets.find((p) => p.id === 'sun');
  const mercury = planets.find((p) => p.id === 'mercury');
  const jupiter = planets.find((p) => p.id === 'jupiter');
  const saturn = planets.find((p) => p.id === 'saturn');

  const moonDeg = moon?.currentDegree ?? 65.5;
  const sunDeg = sun?.currentDegree ?? 124.5;
  const moonRashi = getRashiFromDegree(moonDeg);
  const sunRashi = getRashiFromDegree(sunDeg);
  const moonNak = getNakshatraFromDegree(moonDeg);
  const moonPada = getPadaFromDegree(moonDeg);

  // Houses 4 (Foundation), 5 (Vidya/Intellect), 9 (Higher Wisdom), 10 (Karma/Career)
  const house4 = getHouseRashi(ascendantDegree, 4);
  const house5 = getHouseRashi(ascendantDegree, 5);
  const house9 = getHouseRashi(ascendantDegree, 9);
  const house10 = getHouseRashi(ascendantDegree, 10);

  const dasha = generateVimshottariDasha(
    natalData.date,
    natalData.time,
    moonDeg,
    natalData.name,
    natalData.latitude,
    natalData.longitude
  );
  const activeDasha = getActiveDashaAt(dasha);
  const activeMahaKey: PlanetCode = activeDasha.mahadasha?.p || 'Su';
  const activeMahadasha = PLANET_FULL_NAMES[activeMahaKey] || activeMahaKey;

  // Element distribution across 9 planets + Lagna
  const counts: Record<'Fire' | 'Earth' | 'Air' | 'Water', number> = {
    Fire: 0,
    Earth: 0,
    Air: 0,
    Water: 0,
  };
  const points = [...planets.map((p) => p.currentDegree), ascendantDegree];
  for (const deg of points) {
    const el = getRashiFromDegree(deg).element;
    counts[el] += 1;
  }
  const totalPts = Math.max(1, points.length);
  const elementBalance: Record<'Fire' | 'Earth' | 'Air' | 'Water', number> = {
    Fire: Math.round((counts.Fire / totalPts) * 100),
    Earth: Math.round((counts.Earth / totalPts) * 100),
    Air: Math.round((counts.Air / totalPts) * 100),
    Water: Math.round((counts.Water / totalPts) * 100),
  };

  const dominantElement = (Object.entries(elementBalance).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    lagnaRashi.element) as 'Fire' | 'Earth' | 'Air' | 'Water';

  const lagnaProfile = GRAHA_PROFILES[lagnaRashi.ruler] || GRAHA_PROFILES.Sun;
  const fifthProfile = GRAHA_PROFILES[house5.ruler] || GRAHA_PROFILES.Mercury;
  const ninthProfile = GRAHA_PROFILES[house9.ruler] || GRAHA_PROFILES.Jupiter;
  const tenthProfile = GRAHA_PROFILES[house10.ruler] || GRAHA_PROFILES.Saturn;
  const moonProfile = GRAHA_PROFILES[moonRashi.ruler] || GRAHA_PROFILES.Moon;

  const mercRashi = getRashiFromDegree(mercury?.currentDegree ?? 110);
  const jupRashi = getRashiFromDegree(jupiter?.currentDegree ?? 210);
  const satRashi = getRashiFromDegree(saturn?.currentDegree ?? 290);
  const sunHouse = getHouseNumber(sunDeg, ascendantDegree);

  const uniqueMerge = (a: string[], b: string[], limit = 4): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of [...a, ...b]) {
      if (!seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
      if (out.length >= limit) break;
    }
    return out;
  };

  const cleanTag =
    (natalData.name || 'SEEKER')
      .replace(/[^a-zA-Z0-9]/g, '')
      .slice(0, 4)
      .toUpperCase() || 'SEEK';
  const patrikaSerial = `DAIVA-${lagnaRashi.sanskritName.slice(0, 3).toUpperCase()}${moonNak.id
    .toString()
    .padStart(2, '0')}-${cleanTag}`;

  return {
    subjectName: natalData.name || 'Vedic Seeker',
    lagnaName: lagnaRashi.name,
    lagnaSanskrit: lagnaRashi.sanskritName,
    lagnaSymbol: lagnaRashi.symbol,
    moonNakshatra: moonNak.name,
    moonPada,
    moonRashi: moonRashi.name,
    sunRashi: sunRashi.name,
    activeMahadasha,
    patrikaSerial,
    avatar: {
      title: `${lagnaProfile.avatarPrefix} · ${moonNak.name}`,
      archetype: `${lagnaRashi.sanskritName} (${lagnaRashi.element} ${lagnaRashi.quality}) Ascendant guided by ${moonNak.deity}`,
      guardianPlanet: lagnaRashi.ruler,
      deity: moonNak.deity,
      motto: moonNak.motto,
      element: dominantElement,
      nakshatraName: moonNak.name,
      nakshatraSymbolSvg: moonNak.symbolSvg,
      rashiName: `${lagnaRashi.name} (${lagnaRashi.sanskritName})`,
      rashiSymbol: lagnaRashi.symbol,
      auraPrimary: lagnaProfile.auraPrimary,
      auraSecondary: lagnaProfile.auraSecondary,
      narrative: `Born under ${lagnaRashi.sanskritName} Lagna ruled by ${lagnaRashi.ruler} with Moon anchored in ${moonNak.name} (Pada ${moonPada}), your Vedic avatar embodies "${moonNak.motto}" infused with ${dominantElement} elemental clarity.`,
    },
    education: {
      primaryStreams: uniqueMerge(fifthProfile.eduStreams, ninthProfile.eduStreams, 4),
      learningStyle: `${fifthProfile.studyRhythm} Mercury in ${mercRashi.sanskritName} supports ${mercRashi.element.toLowerCase()}-driven synthesis while Jupiter in ${jupRashi.sanskritName} anchors conceptual depth.`,
      peakFocusWindow: `Active ${activeMahadasha} Mahadasha amplifies ${house5.sanskritName} (5th Vidya Bhava) and ${house9.sanskritName} (9th Higher Learning) pursuits.`,
      houseBasis: `4th Bhava ${house4.sanskritName} · 5th Bhava ${house5.sanskritName} (${house5.ruler}) · 9th Bhava ${house9.sanskritName} (${house9.ruler})`,
    },
    jobs: {
      idealRoles: uniqueMerge(tenthProfile.jobRoles, lagnaProfile.jobRoles, 4),
      workEnvironment: `${tenthProfile.workEnv} (${house10.quality} ${house10.element} Karma Bhava).`,
      leadershipPath: `${tenthProfile.leadershipNote} With Sun placed in House ${sunHouse} and Saturn in ${satRashi.sanskritName}, durable recognition grows through consistent stewardship.`,
      houseBasis: `10th Karma Bhava ${house10.sanskritName} (${house10.ruler}) · Sun in House ${sunHouse} · Saturn in ${satRashi.sanskritName}`,
    },
    traits: {
      coreStrengths: uniqueMerge(lagnaProfile.strengths, moonProfile.strengths, 4),
      temperament: `${lagnaRashi.quality} ${lagnaRashi.element} temperament balanced by ${moonNak.name} Moon (${moonRashi.sanskritName}). Predominantly ${dominantElement} (${elementBalance[dominantElement]}%) energy fuels instinctive drive and presence.`,
      growthEdge: lagnaProfile.growthEdge,
      favorableDay: lagnaProfile.favorableDay,
      dominantElement,
      elementBalance,
    },
  };
}
