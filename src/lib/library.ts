import type { Note, Song } from './song'

/**
 * Bibliotheque des morceaux importes, gardee dans le localStorage.
 * Les notes sont serialisees en tableaux compacts pour tenir dans le quota
 * (~5 Mo) meme avec des fichiers MIDI fournis.
 */

const LIBRARY_KEY = 'piano_live_library_v1'
const LAST_SONG_KEY = 'piano_live_last_song'
const PROGRESS_KEY = 'piano_live_lessons_v1'

type PackedNote = [midi: number, time: number, duration: number, hand: 0 | 1, velocity: number]

interface PackedSong {
  title: string
  bpm: number
  duration: number
  notes: PackedNote[]
}

const round = (n: number) => Math.round(n * 1000) / 1000

function pack(song: Song): PackedSong {
  return {
    title: song.title,
    bpm: song.bpm,
    duration: round(song.duration),
    notes: song.notes.map((n): PackedNote => [
      n.midi,
      round(n.time),
      round(n.duration),
      n.hand === 'right' ? 0 : 1,
      round(n.velocity),
    ]),
  }
}

function unpack(packed: PackedSong): Song {
  const notes: Note[] = packed.notes.map(([midi, time, duration, hand, velocity]) => ({
    midi,
    time,
    duration,
    hand: hand === 0 ? 'right' : 'left',
    velocity,
  }))
  return { title: packed.title, bpm: packed.bpm, duration: packed.duration, notes }
}

export function decodeLibrary(raw: string): Song[] {
    const parsed = JSON.parse(raw) as PackedSong[]
    if (!Array.isArray(parsed)) return []
    return parsed.filter((s) =>
      s && typeof s.title === 'string' && s.title.trim().length > 0 &&
      Number.isFinite(s.bpm) && s.bpm > 0 &&
      Number.isFinite(s.duration) && s.duration > 0 &&
      Array.isArray(s.notes) && s.notes.length > 0 &&
      s.notes.every((n) => Array.isArray(n) && n.length === 5 &&
        Number.isInteger(n[0]) && n[0] >= 0 && n[0] <= 127 &&
        Number.isFinite(n[1]) && n[1] >= 0 &&
        Number.isFinite(n[2]) && n[2] > 0 &&
        n[1] + n[2] <= s.duration + 0.002 &&
        (n[3] === 0 || n[3] === 1) &&
        Number.isFinite(n[4]) && n[4] >= 0 && n[4] <= 1)
    ).map((s) => {
      const song = unpack(s)
      song.notes.sort((a, b) => a.time - b.time || a.midi - b.midi)
      return song
    })
}

export function loadLibrary(): Song[] {
  try {
    return decodeLibrary(localStorage.getItem(LIBRARY_KEY) ?? '[]')
  } catch {
    return []
  }
}

export function exportLibrary(songs: Song[]): string {
  return JSON.stringify({ format: 'piano-live-library', version: 1, songs: songs.map(pack) }, null, 2)
}

/** Validate the complete backup before merging; never silently lose songs. */
export function importLibrary(raw: string, existing: Song[], reserved: Song[] = []): Song[] {
  const data = JSON.parse(raw)
  if (!data || data.format !== 'piano-live-library' || data.version !== 1 || !Array.isArray(data.songs)) {
    throw new Error('Ce fichier n’est pas une sauvegarde Piano Live compatible.')
  }
  const incoming = decodeLibrary(JSON.stringify(data.songs))
  if (incoming.length !== data.songs.length) throw new Error('La sauvegarde contient un morceau invalide. Aucun morceau n’a été ajouté.')
  const merged = [...existing]
  for (const song of incoming) {
    const signature = JSON.stringify(pack(song).notes)
    if (merged.some(s => s.title === song.title && s.bpm === song.bpm && JSON.stringify(pack(s).notes) === signature)) continue
    merged.push({ ...song, title: uniqueTitle(song.title, [...reserved, ...merged]) })
  }
  return merged
}

/** Retourne null si tout s'est bien passe, un message d'erreur sinon. */
export function saveLibrary(songs: Song[]): string | null {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(songs.map(pack)))
    return null
  } catch {
    return "Impossible d'enregistrer la bibliotheque (espace de stockage du navigateur plein)."
  }
}

export function loadLastSongTitle(): string | null {
  try {
    return localStorage.getItem(LAST_SONG_KEY)
  } catch {
    return null
  }
}

export function saveLastSongTitle(title: string) {
  try {
    localStorage.setItem(LAST_SONG_KEY, title)
  } catch {
    /* stockage indisponible : sans consequence */
  }
}

/** Identifiants des lecons terminees. */
export function loadLessonProgress(): string[] {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function saveLessonProgress(done: string[]) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(done))
  } catch {
    /* stockage indisponible : la progression ne sera pas gardee */
  }
}

/** Evite deux entrees "Nocturne" indiscernables dans la liste. */
export function uniqueTitle(title: string, existing: Song[]): string {
  const taken = new Set(existing.map((s) => s.title))
  if (!taken.has(title)) return title
  let i = 2
  while (taken.has(`${title} (${i})`)) i++
  return `${title} (${i})`
}
