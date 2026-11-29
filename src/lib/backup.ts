import { decodeLibrary } from './library'

const KEYS = ['piano_live_library_v1', 'piano_live_stats_v1', 'piano_live_lessons_v1', 'piano_live_prefs_v1', 'piano_live_last_song'] as const
type BackupData = Record<typeof KEYS[number], string | null>
const object = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const nonnegative = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0

export function createBackup(storage: Pick<Storage, 'getItem'>): string {
  return JSON.stringify({format: 'piano-live-complete', version: 1, data: Object.fromEntries(KEYS.map(key => [key, storage.getItem(key)]))}, null, 2)
}

export function validateBackup(raw: string): BackupData {
  const file = JSON.parse(raw)
  if (!object(file) || file.format !== 'piano-live-complete' || file.version !== 1 || !object(file.data)) throw new Error('Choisis une sauvegarde complète Piano Live.')
  const data = file.data
  for (const key of KEYS) {
    const value = data[key]
    if (value === null) continue
    if (typeof value !== 'string') throw new Error('Sauvegarde incomplète ou endommagée.')
    if (key === 'piano_live_last_song') continue
    const parsed = JSON.parse(value)
    if (key === 'piano_live_library_v1' && (!Array.isArray(parsed) || decodeLibrary(value).length !== parsed.length)) throw new Error('La bibliothèque contient un morceau invalide.')
    if (key === 'piano_live_lessons_v1' && (!Array.isArray(parsed) || !parsed.every(id => typeof id === 'string'))) throw new Error('La progression des cours est invalide.')
    if (key === 'piano_live_prefs_v1' && !object(parsed)) throw new Error('Les réglages sont invalides.')
    if (key === 'piano_live_stats_v1') {
      if (!object(parsed) || Object.entries(parsed).some(([title,s]) => ['__proto__','constructor','prototype'].includes(title) || !object(s) ||
        !['seconds','completions','bestAccuracy','lastPlayed'].every(k => nonnegative(s[k])) || s.bestAccuracy > 100 ||
        !object(s.missed) || Object.entries(s.missed).some(([note,count]) => !/^\d+$/.test(note) || Number(note) > 127 || !nonnegative(count)))) throw new Error('Les statistiques sont invalides.')
    }
  }
  return Object.fromEntries(KEYS.map(key => [key, data[key]])) as BackupData
}

export function restoreBackup(raw: string, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {
  const data = validateBackup(raw)
  const before = KEYS.map(key => [key, storage.getItem(key)] as const)
  try {
    for (const key of KEYS) data[key] === null ? storage.removeItem(key) : storage.setItem(key, data[key]!)
  } catch (error) {
    for (const [key, value] of before) {
      try { value === null ? storage.removeItem(key) : storage.setItem(key, value) } catch { /* Best effort when storage is unavailable. */ }
    }
    throw error
  }
}
