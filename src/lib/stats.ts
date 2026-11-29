import { noteName } from './song'

/**
 * Suivi du travail : temps passe, nombre de passages, meilleure justesse et
 * notes les plus ratees, morceau par morceau. Sert a savoir ou on en est et,
 * surtout, quelles notes reviennent poser probleme.
 */

const KEY = 'piano_live_stats_v1'

export interface SongStats {
  /** Secondes reellement passees a jouer (hors pauses). */
  seconds: number
  /** Nombre de fois ou le morceau a ete joue jusqu'au bout. */
  completions: number
  /** Meilleure justesse obtenue sur un passage complet, en pourcentage. */
  bestAccuracy: number
  /** Derniere seance, en millisecondes epoch. */
  lastPlayed: number
  /** Nombre d'erreurs par note attendue. */
  missed: Record<number, number>
}

export type StatsStore = Record<string, SongStats>

function emptyStats(): SongStats {
  return { seconds: 0, completions: 0, bestAccuracy: 0, lastPlayed: 0, missed: {} }
}

export function loadStats(): StatsStore {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as StatsStore
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    // On ne garde que les entrees qui ont la bonne forme.
    const clean: StatsStore = {}
    for (const [title, stats] of Object.entries(parsed)) {
      if (stats && typeof stats.seconds === 'number') {
        clean[title] = { ...emptyStats(), ...stats, missed: stats.missed ?? {} }
      }
    }
    return clean
  } catch {
    return {}
  }
}

export function saveStats(store: StatsStore) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    /* stockage plein ou indisponible : le suivi n'est pas critique */
  }
}

export interface PracticeChunk {
  seconds: number
  /** Erreurs cumulees depuis le dernier enregistrement, par note attendue. */
  missed: Iterable<[number, number]>
}

/** Ajoute un bout de travail au suivi. Fonction pure : retourne un nouvel etat. */
export function addPractice(store: StatsStore, title: string, chunk: PracticeChunk): StatsStore {
  const previous = store[title] ?? emptyStats()
  const missed = { ...previous.missed }
  for (const [midi, count] of chunk.missed) missed[midi] = (missed[midi] ?? 0) + count
  return {
    ...store,
    [title]: {
      ...previous,
      seconds: previous.seconds + Math.max(0, chunk.seconds),
      missed,
      lastPlayed: Date.now(),
    },
  }
}

/** Enregistre un morceau joue jusqu'au bout, avec sa justesse. */
export function addCompletion(store: StatsStore, title: string, accuracy: number): StatsStore {
  const previous = store[title] ?? emptyStats()
  return {
    ...store,
    [title]: {
      ...previous,
      completions: previous.completions + 1,
      bestAccuracy: Math.max(previous.bestAccuracy, Math.round(accuracy)),
      lastPlayed: Date.now(),
    },
  }
}

/**
 * Un morceau termine ne compte comme « passage joue » que s'il a ete joue :
 * l'ecouter jusqu'au bout, ou le laisser defiler sans toucher une touche,
 * inscrirait sinon un faux record de justesse a 100 %.
 */
export function shouldRecordCompletion(mode: string, hits: number, misses: number): boolean {
  return mode !== 'listen' && hits + misses > 0
}

export function totalSeconds(store: StatsStore): number {
  return Object.values(store).reduce((sum, stats) => sum + stats.seconds, 0)
}

/** Les notes qui posent le plus de problemes, de la pire a la moins pire. */
export function hardestNotes(stats: SongStats | undefined, limit = 3): { midi: number; count: number; name: string }[] {
  if (!stats) return []
  return Object.entries(stats.missed)
    .map(([midi, count]) => ({ midi: Number(midi), count, name: noteName(Number(midi)) }))
    .filter((entry) => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.midi - b.midi)
    .slice(0, limit)
}

/** Duree lisible : "12 min", "1 h 05". */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds)
  if (total < 60) return `${total} s`
  const minutes = Math.round(total / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  return `${hours} h ${(minutes % 60).toString().padStart(2, '0')}`
}
