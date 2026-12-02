export type PlanetId =
  | 'sun'
  | 'moon'
  | 'mars'
  | 'mercury'
  | 'jupiter'
  | 'venus'
  | 'saturn'
  | 'rahu'
  | 'ketu';

export type DignityLevel =
  | 'Exalted'
  | 'Moolatrikona'
  | 'Own'
  | 'Friendly'
  | 'Neutral'
  | 'Enemy'
  | 'Debilitated';

export type GreenTier = 'Good' | 'Better' | 'Best';
export type RedTier = 'Possible' | 'Likely' | 'Able';

export interface PlacementTraitRule {
  id: string;
  planet: PlanetId;
  category: 'green' | 'red';
  trait: string;
  dignities?: DignityLevel[];
  rashis?: number[]; // 1..12
  houses?: number[]; // 1..12
  baseTier: GreenTier | RedTier;
  explanation: string;
}

export interface ConjunctionTraitRule {
  id: string;
  planets: [PlanetId, PlanetId];
  category: 'green' | 'red';
  trait: string;
  positiveRashis?: number[]; // Signs that favor green or soften red
  negativeRashis?: number[]; // Signs that weaken green or intensify red
  defaultGreenTier?: GreenTier;
  defaultRedTier?: RedTier;
  explanation: string;
}

export const RASHI_NAMES: Record<number, string> = {
  1: 'Aries',
  2: 'Taurus',
  3: 'Gemini',
  4: 'Cancer',
  5: 'Leo',
  6: 'Virgo',
  7: 'Libra',
  8: 'Scorpio',
  9: 'Sagittarius',
  10: 'Capricorn',
  11: 'Aquarius',
  12: 'Pisces',
};

export const RASHI_LORDS: Record<number, PlanetId> = {
  1: 'mars',
  2: 'venus',
  3: 'mercury',
  4: 'moon',
  5: 'sun',
  6: 'mercury',
  7: 'venus',
  8: 'mars',
  9: 'jupiter',
  10: 'saturn',
  11: 'saturn',
  12: 'jupiter',
};

export const PLANET_DISPLAY_NAMES: Record<PlanetId, string> = {
  sun: 'Sun',
  moon: 'Moon',
  mars: 'Mars',
  mercury: 'Mercury',
  jupiter: 'Jupiter',
  venus: 'Venus',
  saturn: 'Saturn',
  rahu: 'Rahu',
  ketu: 'Ketu',
};

/**
 * Classical Vedic Planetary Dignity Matrix across the 12 Rashis (1=Aries .. 12=Pisces)
 */
export const PLANET_DIGNITY_INFO: Record<
  PlanetId,
  {
    exalted: number[];
    moolatrikona: number[];
    own: number[];
    friendly: number[];
    enemy: number[];
    debilitated: number[];
    deepExaltDeg?: number; // degree in sign
  }
> = {
  sun: {
    exalted: [1],
    moolatrikona: [5],
    own: [5],
    friendly: [4, 8, 9, 12],
    enemy: [2, 7, 10, 11],
    debilitated: [7],
    deepExaltDeg: 10,
  },
  moon: {
    exalted: [2],
    moolatrikona: [2],
    own: [4],
    friendly: [3, 5, 6],
    enemy: [], // Moon has no permanent enemies in Parashari, though Scorpio is debilitated
    debilitated: [8],
    deepExaltDeg: 3,
  },
  mars: {
    exalted: [10],
    moolatrikona: [1],
    own: [1, 8],
    friendly: [5, 9, 12],
    enemy: [3, 6],
    debilitated: [4],
    deepExaltDeg: 28,
  },
  mercury: {
    exalted: [6],
    moolatrikona: [6],
    own: [3, 6],
    friendly: [2, 5, 7],
    enemy: [4],
    debilitated: [12],
    deepExaltDeg: 15,
  },
  jupiter: {
    exalted: [4],
    moolatrikona: [9],
    own: [9, 12],
    friendly: [1, 5, 8],
    enemy: [2, 3, 6, 7],
    debilitated: [10],
    deepExaltDeg: 5,
  },
  venus: {
    exalted: [12],
    moolatrikona: [7],
    own: [2, 7],
    friendly: [3, 10, 11],
    enemy: [4, 5],
    debilitated: [6],
    deepExaltDeg: 27,
  },
  saturn: {
    exalted: [7],
    moolatrikona: [11],
    own: [10, 11],
    friendly: [2, 3, 6],
    enemy: [1, 4, 5, 8],
    debilitated: [1],
    deepExaltDeg: 20,
  },
  rahu: {
    exalted: [2, 3],
    moolatrikona: [6],
    own: [11],
    friendly: [7, 10],
    enemy: [4, 5],
    debilitated: [8, 9],
  },
  ketu: {
    exalted: [8, 9],
    moolatrikona: [12],
    own: [8],
    friendly: [1, 5, 10],
    enemy: [4, 7],
    debilitated: [2, 3],
  },
};

export function getPlanetDignity(planet: PlanetId, rashi: number): DignityLevel {
  const info = PLANET_DIGNITY_INFO[planet];
  if (info.exalted.includes(rashi)) return 'Exalted';
  if (info.debilitated.includes(rashi)) return 'Debilitated';
  if (info.own.includes(rashi)) return 'Own';
  if (info.moolatrikona.includes(rashi)) return 'Moolatrikona';
  if (info.friendly.includes(rashi)) return 'Friendly';
  if (info.enemy.includes(rashi)) return 'Enemy';
  return 'Neutral';
}

export function getDignityScore(dignity: DignityLevel): number {
  switch (dignity) {
    case 'Exalted':
      return 3;
    case 'Moolatrikona':
      return 2.5;
    case 'Own':
      return 2;
    case 'Friendly':
      return 1;
    case 'Neutral':
      return 0;
    case 'Enemy':
      return -1.5;
    case 'Debilitated':
      return -3;
  }
}

/**
 * Single-Planet Sign × House Placement Silo
 * Evaluates dignity, sign placement, house strength, and degree maturity
 */
export const PLACEMENT_TRAITS_SILO: PlacementTraitRule[] = [
  // SUN (Surya)
  {
    id: 'sun-leadership-peak',
    planet: 'sun',
    category: 'green',
    trait: 'Leadership',
    dignities: ['Exalted', 'Own', 'Moolatrikona', 'Friendly'],
    houses: [1, 5, 9, 10, 11],
    baseTier: 'Best',
    explanation: 'Radiant solar dignity in an auspicious action house commands natural respect and decisive vision.',
  },
  {
    id: 'sun-vitality-good',
    planet: 'sun',
    category: 'green',
    trait: 'Self-Assurance',
    dignities: ['Exalted', 'Own', 'Friendly', 'Neutral'],
    houses: [1, 2, 3, 4, 5, 9, 10, 11],
    baseTier: 'Good',
    explanation: 'Steady solar vitality fosters clear personal values and principled direction.',
  },
  {
    id: 'sun-ego-friction',
    planet: 'sun',
    category: 'red',
    trait: 'Ego Sensitivity',
    dignities: ['Debilitated', 'Enemy'],
    houses: [1, 4, 6, 7, 8, 12],
    baseTier: 'Likely',
    explanation: 'Uncomfortable solar placement may trigger defensive pride or wavering self-validation.',
  },

  // MOON (Chandra)
  {
    id: 'moon-emotions-best',
    planet: 'moon',
    category: 'green',
    trait: 'Emotions',
    dignities: ['Exalted', 'Own', 'Moolatrikona'],
    houses: [1, 2, 4, 5, 7, 9, 10, 11],
    baseTier: 'Best',
    explanation: 'Exalted or own-sign Moon in a supportive house grants deep emotional poise, warmth, and empathy.',
  },
  {
    id: 'moon-intuition-better',
    planet: 'moon',
    category: 'green',
    trait: 'Emotional Attunement',
    dignities: ['Friendly', 'Neutral'],
    houses: [1, 2, 4, 5, 7, 9, 11],
    baseTier: 'Better',
    explanation: 'Receptive lunar placement nurtures instinctive care and soothing emotional presence.',
  },
  {
    id: 'moon-turbulence-red',
    planet: 'moon',
    category: 'red',
    trait: 'Mood Volatility',
    dignities: ['Debilitated', 'Enemy'],
    houses: [6, 8, 12],
    baseTier: 'Likely',
    explanation: 'Challenged lunar placement in a sensitive house heightens emotional reactivity and guardedness.',
  },
  {
    id: 'moon-restless-dusthana',
    planet: 'moon',
    category: 'red',
    trait: 'Emotional Restlessness',
    houses: [6, 8, 12],
    baseTier: 'Possible',
    explanation: 'Moon in a hidden house internalizes feelings and cycles through quiet anxiety.',
  },

  // MARS (Mangal)
  {
    id: 'mars-decisive-best',
    planet: 'mars',
    category: 'green',
    trait: 'Courage & Drive',
    dignities: ['Exalted', 'Own', 'Moolatrikona', 'Friendly'],
    houses: [1, 3, 6, 10, 11],
    baseTier: 'Best',
    explanation: 'Well-placed Mars delivers protective loyalty, athletic focus, and fearless follow-through.',
  },
  {
    id: 'mars-initiative-good',
    planet: 'mars',
    category: 'green',
    trait: 'Initiative',
    dignities: ['Exalted', 'Own', 'Friendly', 'Neutral'],
    houses: [2, 4, 5, 9],
    baseTier: 'Good',
    explanation: 'Constructive Martian energy fuels practical ambition and decisive problem-solving.',
  },
  {
    id: 'mars-temper-red',
    planet: 'mars',
    category: 'red',
    trait: 'Impulsive Temper',
    dignities: ['Debilitated', 'Enemy'],
    houses: [1, 2, 4, 7, 8, 12],
    baseTier: 'Likely',
    explanation: 'Irritated Mars in relationship or angular houses can spark sudden impatience or sharp reactions.',
  },

  // MERCURY (Budha)
  {
    id: 'mercury-intellect-best',
    planet: 'mercury',
    category: 'green',
    trait: 'Communication & Wit',
    dignities: ['Exalted', 'Own', 'Moolatrikona', 'Friendly'],
    houses: [1, 2, 3, 4, 5, 9, 10, 11],
    baseTier: 'Best',
    explanation: 'Dignified Mercury produces articulate diplomacy, rapid learning, and perceptive humor.',
  },
  {
    id: 'mercury-scattered-red',
    planet: 'mercury',
    category: 'red',
    trait: 'Indecisive Over-Analysis',
    dignities: ['Debilitated', 'Enemy'],
    houses: [6, 8, 12],
    baseTier: 'Possible',
    explanation: 'Diffused Mercury can struggle with mental clutter, mixed signals, or second-guessing.',
  },

  // JUPITER (Guru)
  {
    id: 'jupiter-wisdom-best',
    planet: 'jupiter',
    category: 'green',
    trait: 'Wisdom & Integrity',
    dignities: ['Exalted', 'Own', 'Moolatrikona', 'Friendly'],
    houses: [1, 2, 4, 5, 7, 9, 10, 11],
    baseTier: 'Best',
    explanation: 'Benefic Guru in dignity confers moral steadiness, generosity, and long-term perspective.',
  },
  {
    id: 'jupiter-dogma-red',
    planet: 'jupiter',
    category: 'red',
    trait: 'Moral Rigidity',
    dignities: ['Debilitated', 'Enemy'],
    houses: [3, 6, 8, 12],
    baseTier: 'Possible',
    explanation: 'Strained Jupiter may swing between over-optimism and rigid judgment.',
  },

  // VENUS (Shukra)
  {
    id: 'venus-affection-best',
    planet: 'venus',
    category: 'green',
    trait: 'Romantic Grace',
    dignities: ['Exalted', 'Own', 'Moolatrikona', 'Friendly'],
    houses: [1, 2, 4, 5, 7, 9, 11, 12],
    baseTier: 'Best',
    explanation: 'Harmonious Venus cultivates refined taste, sensual warmth, and effortless relational diplomacy.',
  },
  {
    id: 'venus-critical-red',
    planet: 'venus',
    category: 'red',
    trait: 'Hyper-Critical in Love',
    dignities: ['Debilitated', 'Enemy'],
    houses: [6, 8],
    baseTier: 'Likely',
    explanation: 'Afflicted Venus tends to over-scrutinize partners or guard true vulnerability.',
  },

  // SATURN (Shani)
  {
    id: 'saturn-endurance-best',
    planet: 'saturn',
    category: 'green',
    trait: 'Discipline & Loyalty',
    dignities: ['Exalted', 'Own', 'Moolatrikona', 'Friendly'],
    houses: [3, 6, 7, 10, 11],
    baseTier: 'Best',
    explanation: 'Dignified Saturn anchors commitments with rare reliability, patience, and quiet resilience.',
  },
  {
    id: 'saturn-guarded-red',
    planet: 'saturn',
    category: 'red',
    trait: 'Guarded Vulnerability',
    dignities: ['Debilitated', 'Enemy'],
    houses: [1, 4, 7, 8, 12],
    baseTier: 'Likely',
    explanation: 'Heavy Saturnian restraint can manifest as emotional distance, pessimism, or fear of rejection.',
  },

  // RAHU & KETU
  {
    id: 'rahu-vision-good',
    planet: 'rahu',
    category: 'green',
    trait: 'Unconventional Ambition',
    dignities: ['Exalted', 'Own', 'Moolatrikona', 'Friendly'],
    houses: [3, 6, 10, 11],
    baseTier: 'Better',
    explanation: 'Constructive Rahu drives bold innovation, magnetic charisma, and boundary-breaking growth.',
  },
  {
    id: 'rahu-restless-red',
    planet: 'rahu',
    category: 'red',
    trait: 'Restless Craving',
    dignities: ['Debilitated', 'Enemy'],
    houses: [1, 2, 4, 7, 8, 12],
    baseTier: 'Likely',
    explanation: 'Unsettled Rahu amplifies obsession, comparison, or unpredictable shifts in desire.',
  },
  {
    id: 'ketu-insight-good',
    planet: 'ketu',
    category: 'green',
    trait: 'Spiritual Perception',
    dignities: ['Exalted', 'Own', 'Moolatrikona', 'Friendly'],
    houses: [1, 5, 9, 12],
    baseTier: 'Better',
    explanation: 'Elevated Ketu brings penetrating intuition, non-attachment, and authentic depth.',
  },
  {
    id: 'ketu-detached-red',
    planet: 'ketu',
    category: 'red',
    trait: 'Sudden Detachment',
    dignities: ['Debilitated', 'Enemy'],
    houses: [2, 4, 7],
    baseTier: 'Possible',
    explanation: 'Ketu in domestic or partnership houses can create periodic emotional withdrawal.',
  },
];

/**
 * Planetary Conjunctions Database Silo (Yuti)
 * Modulated dynamically by degree orb (tight <= 5°, moderate 5°-12°, wide > 12°) & sign placement
 */
export const CONJUNCTION_TRAITS_SILO: ConjunctionTraitRule[] = [
  // MOON + SATURN (Vish Yoga)
  {
    id: 'conj-moon-saturn',
    planets: ['moon', 'saturn'],
    category: 'red',
    trait: 'Overthinker',
    positiveRashis: [2, 4, 7, 10, 11],
    negativeRashis: [1, 5, 8, 12],
    defaultRedTier: 'Likely',
    explanation: 'Moon–Saturn conjunction deepens contemplative caution into heavy rumination or pessimistic loops.',
  },
  // MOON + JUPITER (Gaja Kesari Yoga)
  {
    id: 'conj-moon-jupiter',
    planets: ['moon', 'jupiter'],
    category: 'green',
    trait: 'Emotional Wisdom',
    positiveRashis: [2, 4, 9, 12, 5, 1],
    negativeRashis: [8, 10],
    defaultGreenTier: 'Best',
    explanation: 'Gaja Kesari alignment fuses emotional intelligence with noble generosity and protective grace.',
  },
  // SUN + MERCURY (Budhaditya Yoga)
  {
    id: 'conj-sun-mercury',
    planets: ['sun', 'mercury'],
    category: 'green',
    trait: 'Strategic Intellect',
    positiveRashis: [1, 3, 5, 6, 9],
    negativeRashis: [7, 12],
    defaultGreenTier: 'Better',
    explanation: 'Budhaditya fusion sharpens analytical reasoning, clarity of speech, and executive acuity.',
  },
  // SUN + SATURN
  {
    id: 'conj-sun-saturn',
    planets: ['sun', 'saturn'],
    category: 'red',
    trait: 'Authority Friction',
    positiveRashis: [7, 10, 11],
    negativeRashis: [1, 5, 4, 8],
    defaultRedTier: 'Likely',
    explanation: 'Sun–Saturn tension generates harsh self-criticism or resistance to compromise in power dynamics.',
  },
  // SUN + MARS
  {
    id: 'conj-sun-mars',
    planets: ['sun', 'mars'],
    category: 'green',
    trait: 'Fearless Executive Energy',
    positiveRashis: [1, 5, 9, 10],
    negativeRashis: [4, 7],
    defaultGreenTier: 'Better',
    explanation: 'Dual fire alignment sparks fierce determination and direct protective action.',
  },
  {
    id: 'conj-sun-mars-red',
    planets: ['sun', 'mars'],
    category: 'red',
    trait: 'Combative Temperament',
    positiveRashis: [9, 12],
    negativeRashis: [1, 4, 5, 7, 8],
    defaultRedTier: 'Possible',
    explanation: 'Tight Sun–Mars heat can escalate disagreements rapidly when pride is provoked.',
  },
  // SUN + RAHU
  {
    id: 'conj-sun-rahu',
    planets: ['sun', 'rahu'],
    category: 'red',
    trait: 'Status Anxiety',
    positiveRashis: [3, 6, 10, 11],
    negativeRashis: [1, 5, 7, 8],
    defaultRedTier: 'Likely',
    explanation: 'Solar eclipse pairing can magnify image consciousness and restless ambition.',
  },
  // MOON + RAHU (Grahan Yoga)
  {
    id: 'conj-moon-rahu',
    planets: ['moon', 'rahu'],
    category: 'red',
    trait: 'Anxious Overthinking',
    positiveRashis: [2, 3, 4],
    negativeRashis: [8, 9, 1, 5, 12],
    defaultRedTier: 'Likely',
    explanation: 'Moon–Rahu amplifies mental projections, hyper-vigilance, and emotional turbulence.',
  },
  // MOON + KETU
  {
    id: 'conj-moon-ketu-green',
    planets: ['moon', 'ketu'],
    category: 'green',
    trait: 'Psychic Sensitivity',
    positiveRashis: [4, 8, 9, 12],
    negativeRashis: [2, 3],
    defaultGreenTier: 'Good',
    explanation: 'Moon–Ketu bestows uncanny gut instinct and quiet spiritual perceptiveness.',
  },
  {
    id: 'conj-moon-ketu-red',
    planets: ['moon', 'ketu'],
    category: 'red',
    trait: 'Emotional Withdrawal',
    positiveRashis: [4, 12],
    negativeRashis: [2, 3, 7, 10],
    defaultRedTier: 'Possible',
    explanation: 'Moon–Ketu can trigger sudden inward retreat when conversations feel overwhelming.',
  },
  // MOON + VENUS
  {
    id: 'conj-moon-venus',
    planets: ['moon', 'venus'],
    category: 'green',
    trait: 'Gentle Affection',
    positiveRashis: [2, 4, 7, 12],
    negativeRashis: [6, 8],
    defaultGreenTier: 'Best',
    explanation: 'Two soft benefics unite tenderness, aesthetic taste, and soothing domestic warmth.',
  },
  // MOON + MARS (Chandra Mangala)
  {
    id: 'conj-moon-mars-green',
    planets: ['moon', 'mars'],
    category: 'green',
    trait: 'Resourceful Grit',
    positiveRashis: [1, 2, 8, 10],
    negativeRashis: [4, 6],
    defaultGreenTier: 'Better',
    explanation: 'Chandra–Mangala drives emotional resilience and strong financial initiative.',
  },
  {
    id: 'conj-moon-mars-red',
    planets: ['moon', 'mars'],
    category: 'red',
    trait: 'Quick Emotional Flare',
    positiveRashis: [2, 12],
    negativeRashis: [1, 4, 8],
    defaultRedTier: 'Likely',
    explanation: 'Mars heating the Moon creates fast-rising emotional reactions that cool just as quickly.',
  },
  // MARS + SATURN
  {
    id: 'conj-mars-saturn',
    planets: ['mars', 'saturn'],
    category: 'red',
    trait: 'Bottled Frustration',
    positiveRashis: [10, 11],
    negativeRashis: [1, 4, 5, 8],
    defaultRedTier: 'Likely',
    explanation: 'Accelerator meets brake: immense endurance under pressure, yet prone to stubborn standoffs.',
  },
  // MARS + RAHU (Angarak)
  {
    id: 'conj-mars-rahu',
    planets: ['mars', 'rahu'],
    category: 'red',
    trait: 'Volatile Intensity',
    positiveRashis: [3, 6, 10],
    negativeRashis: [1, 4, 8, 9],
    defaultRedTier: 'Able',
    explanation: 'Angarak pairing creates high-voltage passion and sudden reactivity if boundaries are tested.',
  },
  // MARS + VENUS
  {
    id: 'conj-mars-venus',
    planets: ['mars', 'venus'],
    category: 'green',
    trait: 'Magnetic Passion',
    positiveRashis: [1, 2, 7, 10, 12],
    negativeRashis: [4, 6],
    defaultGreenTier: 'Better',
    explanation: 'Fire meets allure, generating vibrant romantic chemistry and creative vitality.',
  },
  // JUPITER + VENUS
  {
    id: 'conj-jupiter-venus',
    planets: ['jupiter', 'venus'],
    category: 'green',
    trait: 'Harmonious Generosity',
    positiveRashis: [2, 4, 7, 9, 12],
    negativeRashis: [6, 10],
    defaultGreenTier: 'Best',
    explanation: 'Dual preceptors bless relationships with refinement, goodwill, and mutual respect.',
  },
  // JUPITER + MERCURY
  {
    id: 'conj-jupiter-mercury',
    planets: ['jupiter', 'mercury'],
    category: 'green',
    trait: 'Articulate Wisdom',
    positiveRashis: [3, 4, 6, 9, 12],
    negativeRashis: [10],
    defaultGreenTier: 'Better',
    explanation: 'Merges detail-oriented logic with broad philosophical fairness in dialogue.',
  },
  // JUPITER + RAHU (Guru Chandal)
  {
    id: 'conj-jupiter-rahu',
    planets: ['jupiter', 'rahu'],
    category: 'red',
    trait: 'Unconventional Skepticism',
    positiveRashis: [3, 4, 9],
    negativeRashis: [8, 10, 6],
    defaultRedTier: 'Likely',
    explanation: 'Challenges traditional norms aggressively, risking restless doubt or contrarian debates.',
  },
  // VENUS + SATURN
  {
    id: 'conj-venus-saturn-green',
    planets: ['venus', 'saturn'],
    category: 'green',
    trait: 'Enduring Devotion',
    positiveRashis: [2, 7, 10, 11],
    negativeRashis: [1, 6],
    defaultGreenTier: 'Better',
    explanation: 'In earth/air dignity, Saturn stabilizes Venus into steadfast, long-haul loyalty.',
  },
  {
    id: 'conj-venus-saturn-red',
    planets: ['venus', 'saturn'],
    category: 'red',
    trait: 'Pessimistic in Romance',
    positiveRashis: [2, 7],
    negativeRashis: [1, 4, 5, 6, 8],
    defaultRedTier: 'Likely',
    explanation: 'When strained by sign, Saturn cools Venusian expression into caution or fear of disappointment.',
  },
  // VENUS + RAHU
  {
    id: 'conj-venus-rahu',
    planets: ['venus', 'rahu'],
    category: 'red',
    trait: 'Unrealistic Romantic Idealism',
    positiveRashis: [2, 7, 11],
    negativeRashis: [6, 8, 9],
    defaultRedTier: 'Likely',
    explanation: 'Heightens allure and craving for novelty, sometimes overlooking practical compatibility.',
  },
  // VENUS + KETU
  {
    id: 'conj-venus-ketu',
    planets: ['venus', 'ketu'],
    category: 'red',
    trait: 'Aloof Intimacy',
    positiveRashis: [12, 8],
    negativeRashis: [2, 3, 6, 7],
    defaultRedTier: 'Possible',
    explanation: 'Values soulful connection yet instinctively pulls back from overt emotional dependency.',
  },
  // MERCURY + MARS
  {
    id: 'conj-mercury-mars',
    planets: ['mercury', 'mars'],
    category: 'red',
    trait: 'Sharp-Tongued Debate',
    positiveRashis: [3, 6, 10],
    negativeRashis: [1, 4, 8, 12],
    defaultRedTier: 'Possible',
    explanation: 'Fast, incisive speech that can sound blunt or overly argumentative under stress.',
  },
  // MERCURY + RAHU
  {
    id: 'conj-mercury-rahu',
    planets: ['mercury', 'rahu'],
    category: 'red',
    trait: 'Hyper-Calculating Mind',
    positiveRashis: [3, 6, 11],
    negativeRashis: [8, 9, 12],
    defaultRedTier: 'Likely',
    explanation: 'Brilliant pattern recognition paired with a tendency to over-strategize simple intentions.',
  },
  // SATURN + RAHU (Shrapit)
  {
    id: 'conj-saturn-rahu',
    planets: ['saturn', 'rahu'],
    category: 'red',
    trait: 'Heavy Skepticism',
    positiveRashis: [7, 10, 11],
    negativeRashis: [1, 4, 5, 8],
    defaultRedTier: 'Able',
    explanation: 'Shrapit conjunction carries deep karmic caution and a persistent inner critic.',
  },
  // SATURN + KETU
  {
    id: 'conj-saturn-ketu',
    planets: ['saturn', 'ketu'],
    category: 'red',
    trait: 'Stoic Isolation',
    positiveRashis: [8, 9, 12],
    negativeRashis: [1, 2, 4],
    defaultRedTier: 'Likely',
    explanation: 'Prefers self-reliance to the point of concealing struggles from close partners.',
  },
];
