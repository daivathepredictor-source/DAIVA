import { SeekerConnectionRecord, UserNatalData } from '../types';
import { calculateVedicPlanets } from './vedicAstrologyEngine';
import { generateVimshottariDasha } from './dashaEngine';

const STORAGE_KEY = 'vedic_seeker_connections_v2';

/**
 * Calculates age in whole years based on birth date string (YYYY-MM-DD)
 */
export function calculateAge(birthDateStr: string): number {
  if (!birthDateStr) return 0;
  const birthDate = new Date(birthDateStr);
  if (isNaN(birthDate.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDiff = today.getMonth() - birthDate.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  return Math.max(0, age);
}

/**
 * Helper to build a complete SeekerConnectionRecord with all calculated data
 */
export function createConnectionRecordFromNatal(natal: UserNatalData): SeekerConnectionRecord {
  const chart = calculateVedicPlanets(natal);
  const moonDegree = chart.planets.find((p) => p.id === 'moon')?.currentDegree || 65.5;
  const dashaStructure = generateVimshottariDasha(
    natal.date,
    natal.time,
    moonDegree,
    natal.name,
    natal.latitude,
    natal.longitude
  );

  return {
    id: `seeker_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    name: natal.name || 'Anonymous Seeker',
    date: natal.date,
    time: natal.time,
    city: natal.city,
    latitude: natal.latitude,
    longitude: natal.longitude,
    gender: natal.gender || 'Male',
    maritalStatus: natal.maritalStatus || 'Single',
    phone: natal.phone || '',
    email: natal.email || '',
    profilePhoto: natal.profilePhoto || '',
    age: calculateAge(natal.date),
    createdAt: new Date().toISOString(),
    planets: chart.planets,
    ascendantDegree: chart.ascendantDegree,
    dashaStructure,
    connected: false,
  };
}

/**
 * Initial seed connections for realistic Vedic demo
 */
const SEED_PROFILES_RAW: UserNatalData[] = [
  {
    name: 'Devika Sharma',
    date: '1998-11-14',
    time: '06:30',
    city: 'Varanasi, Uttar Pradesh',
    latitude: 25.3176,
    longitude: 82.9739,
    gender: 'Female',
    maritalStatus: 'Single',
    phone: '+91 98234 11098',
    email: 'devika.sharma@example.com',
    profilePhoto: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80',
  },
  {
    name: 'Vikramaditya Iyer',
    date: '1992-04-22',
    time: '14:15',
    city: 'Bengaluru, Karnataka',
    latitude: 12.9716,
    longitude: 77.5946,
    gender: 'Male',
    maritalStatus: 'Married',
    phone: '+91 97412 88301',
    email: 'vikram.iyer@example.com',
    profilePhoto: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80',
  },
  {
    name: 'Dr. Ananya Ray',
    date: '1995-08-09',
    time: '09:45',
    city: 'Kolkata, West Bengal',
    latitude: 22.5726,
    longitude: 88.3639,
    gender: 'Female',
    maritalStatus: 'Engaged',
    phone: '+91 98301 54720',
    email: 'ananya.ray@example.com',
    profilePhoto: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80',
  },
  {
    name: 'Rohan Malhotra',
    date: '1989-12-03',
    time: '18:50',
    city: 'New Delhi, Delhi',
    latitude: 28.6139,
    longitude: 77.2090,
    gender: 'Male',
    maritalStatus: 'Married',
    phone: '+91 98110 33491',
    email: 'rohan.malhotra@example.com',
    profilePhoto: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=80',
  },
  {
    name: 'Pooja Bhattacharya',
    date: '2001-03-19',
    time: '05:20',
    city: 'Pune, Maharashtra',
    latitude: 18.5204,
    longitude: 73.8567,
    gender: 'Female',
    maritalStatus: 'Single',
    phone: '+91 99220 77123',
    email: 'pooja.b@example.com',
    profilePhoto: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=300&q=80',
  }
];

export function getInitialSeedConnections(): SeekerConnectionRecord[] {
  return SEED_PROFILES_RAW.map((raw, idx) => {
    const rec = createConnectionRecordFromNatal(raw);
    rec.id = `seed_seeker_${idx + 1}`;
    rec.connected = idx % 2 === 0; // some connected for rich UI
    return rec;
  });
}

/**
 * Loads connections from localStorage or falls back to seed data
 */
export function loadConnections(): SeekerConnectionRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.error('Failed to load connections from localStorage:', err);
  }

  const initial = getInitialSeedConnections();
  saveAllConnections(initial);
  return initial;
}

/**
 * Persists full connections array to localStorage
 */
export function saveAllConnections(records: SeekerConnectionRecord[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
  } catch (err) {
    console.error('Failed to save connections to localStorage:', err);
  }
}

/**
 * Adds or updates a seeker connection record
 */
export function upsertConnectionRecord(
  record: SeekerConnectionRecord,
  currentList: SeekerConnectionRecord[]
): SeekerConnectionRecord[] {
  const existingIdx = currentList.findIndex(
    (c) => c.id === record.id || (c.name.toLowerCase() === record.name.toLowerCase() && c.date === record.date)
  );

  let updated: SeekerConnectionRecord[];
  if (existingIdx >= 0) {
    updated = [...currentList];
    updated[existingIdx] = { ...record, id: currentList[existingIdx].id };
  } else {
    updated = [record, ...currentList];
  }

  saveAllConnections(updated);
  return updated;
}

/**
 * Toggle connection status
 */
export function toggleConnectionStatus(
  id: string,
  currentList: SeekerConnectionRecord[]
): SeekerConnectionRecord[] {
  const updated = currentList.map((c) => {
    if (c.id === id) {
      return { ...c, connected: !c.connected };
    }
    return c;
  });
  saveAllConnections(updated);
  return updated;
}

/**
 * Deletes a connection by ID
 */
export function deleteConnectionRecord(
  id: string,
  currentList: SeekerConnectionRecord[]
): SeekerConnectionRecord[] {
  const updated = currentList.filter((c) => c.id !== id);
  saveAllConnections(updated);
  return updated;
}
