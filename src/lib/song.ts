import * as toneMidi from '@tonejs/midi'

// @tonejs/midi expose un build ESM (utilise par Vite) et un build CJS (utilise
// par Node) : on resout la classe dans les deux cas.
const ns = toneMidi as unknown as { Midi?: typeof toneMidi.Midi; default?: { Midi: typeof toneMidi.Midi } }
const Midi = (ns.Midi ?? ns.default?.Midi)!

export type Hand = 'right' | 'left'

export interface Note {
  midi: number
  /** seconds from start of song */
  time: number
  duration: number
  hand: Hand
  velocity: number
  /** Doigt suggere (1 = pouce ... 5 = auriculaire), voir [fingering]. */
  finger?: number
}

export interface Song {
  title: string
  bpm: number
  notes: Note[]
  duration: number
}

/** Groupe de notes a jouer simultanement (accord ou note seule). */
export interface Chord {
  time: number
  notes: Note[]
  midis: number[]
}

const NOTE_NAMES = ['Do', 'Do#', 'Re', 'Re#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si']

export function noteName(midi: number): string {
  return NOTE_NAMES[midi % 12] + (Math.floor(midi / 12) - 1)
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(midi % 12)
}

/**
 * Regroupe les notes d'une main en accords : deux notes distantes de moins de
 * `tolerance` secondes sont considerees comme jouees ensemble.
 */
export function buildChords(notes: Note[], tolerance = 0.06): Chord[] {
  const sorted = [...notes].sort((a, b) => a.time - b.time)
  const chords: Chord[] = []
  for (const note of sorted) {
    const last = chords[chords.length - 1]
    if (last && note.time - last.time <= tolerance) {
      if (!last.midis.includes(note.midi)) {
        last.notes.push(note)
        last.midis.push(note.midi)
      }
    } else {
      chords.push({ time: note.time, notes: [note], midis: [note.midi] })
    }
  }
  return chords
}

export function songRange(song: Song): [number, number] {
  let min = 127
  let max = 0
  for (const n of song.notes) {
    if (n.midi < min) min = n.midi
    if (n.midi > max) max = n.midi
  }
  if (min > max) return [60, 72]
  // On elargit jusqu'aux Do voisins pour un clavier lisible.
  const lo = Math.max(21, Math.floor((min - 2) / 12) * 12)
  const hi = Math.min(108, Math.ceil((max + 3) / 12) * 12)
  return [lo, hi]
}

/**
 * Convertit un fichier MIDI en Song.
 * Attribution des mains : s'il y a >= 2 pistes avec des notes, la piste la plus
 * aigue (en moyenne) devient la main droite. Sinon on coupe au Do central.
 */
export function songFromMidiFile(buffer: ArrayBuffer, fallbackTitle: string): Song {
  const midi = new Midi(buffer)
  const tracks = midi.tracks.filter((t) => t.notes.length > 0)
  if (tracks.length === 0) throw new Error('Ce fichier MIDI ne contient aucune note.')

  const avg = (i: number) =>
    tracks[i].notes.reduce((s, n) => s + n.midi, 0) / tracks[i].notes.length

  let handOf: (trackIndex: number, midiNote: number) => Hand
  if (tracks.length >= 2) {
    const order = tracks.map((_, i) => i).sort((a, b) => avg(b) - avg(a))
    const rightTracks = new Set([order[0]])
    handOf = (ti) => (rightTracks.has(ti) ? 'right' : 'left')
  } else {
    handOf = (_ti, m) => (m >= 60 ? 'right' : 'left')
  }

  const notes: Note[] = []
  tracks.forEach((track, ti) => {
    for (const n of track.notes) {
      notes.push({
        midi: n.midi,
        time: n.time,
        duration: Math.max(0.08, n.duration),
        hand: handOf(ti, n.midi),
        velocity: n.velocity,
      })
    }
  })
  notes.sort((a, b) => a.time - b.time || a.midi - b.midi)

  const duration = notes.reduce((m, n) => Math.max(m, n.time + n.duration), 0)
  return {
    title: midi.header.name?.trim() || fallbackTitle,
    bpm: Math.round(midi.header.tempos[0]?.bpm ?? 100),
    notes,
    duration: duration + 1,
  }
}
