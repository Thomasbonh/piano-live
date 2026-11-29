import { buildChords, isBlackKey, type Hand, type Note, type Song } from './song'

/**
 * Estimation automatique de la difficulte d'un morceau.
 *
 * On mesure six choses qui rendent un morceau dur pour un debutant : le nombre
 * de notes par seconde, les passages les plus denses, la taille des accords,
 * la proportion de touches noires, les grands ecarts (deplacements de la main)
 * et le fait de devoir jouer des deux mains en meme temps.
 *
 * C'est une estimation : elle ignore la nuance, la pedale ou la lisibilite du
 * rythme. Elle sert a trier un catalogue, pas a juger un pianiste.
 */

export type Level = 1 | 2 | 3 | 4 | 5

export const LEVEL_LABELS: Record<Level, string> = {
  1: 'Debutant',
  2: 'Facile',
  3: 'Intermediaire',
  4: 'Avance',
  5: 'Expert',
}

export interface DifficultyMetrics {
  /** Notes par seconde sur l'ensemble du morceau. */
  density: number
  /** Densite du passage le plus charge (fenetre d'une seconde). */
  peakDensity: number
  /** Plus grand nombre de notes jouees ensemble par une meme main. */
  maxChord: number
  /** Part de touches noires. */
  accidentals: number
  /** Part du temps ou une main doit se deplacer (plus d'une octave couverte). */
  leaps: number
  /** Densite de la main la moins active : mesure l'independance des mains. */
  independence: number
}

export interface DifficultyReport {
  level: Level
  label: string
  /** Note brute de 0 a 100, utile pour trier finement. */
  score: number
  metrics: DifficultyMetrics
  /** Ce qui rend ce morceau difficile, du plus penalisant au moins. */
  reasons: string[]
  /** Niveau de chaque main prise isolement. */
  perHand: { right: Level; left: Level }
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

function playedSpan(notes: Note[]): number {
  if (notes.length === 0) return 1
  let start = Infinity
  let end = 0
  for (const n of notes) {
    if (n.time < start) start = n.time
    if (n.time + n.duration > end) end = n.time + n.duration
  }
  return Math.max(1, end - start)
}

/** Plus grand nombre de notes contenues dans une fenetre d'une seconde. */
function peakDensity(notes: Note[]): number {
  if (notes.length === 0) return 0
  const times = notes.map((n) => n.time).sort((a, b) => a - b)
  let best = 0
  let start = 0
  for (let end = 0; end < times.length; end++) {
    while (times[end] - times[start] > 1) start++
    best = Math.max(best, end - start + 1)
  }
  return best
}

function maxChordSize(notes: Note[]): number {
  let max = 0
  for (const hand of ['right', 'left'] as Hand[]) {
    for (const chord of buildChords(notes.filter((n) => n.hand === hand))) {
      max = Math.max(max, chord.midis.length)
    }
  }
  return max
}

/**
 * Part du temps ou une main doit reellement se deplacer.
 *
 * On regarde l'etendue couverte par chaque main dans une fenetre d'une seconde :
 * un arpege tenu dans l'octave ne bouge pas (la main reste en place), alors
 * qu'un saut de plus d'une octave oblige a deplacer le bras.
 */
function leapRatio(notes: Note[]): number {
  let moving = 0
  let windows = 0
  for (const hand of ['right', 'left'] as Hand[]) {
    const handNotes = notes.filter((n) => n.hand === hand).sort((a, b) => a.time - b.time)
    if (handNotes.length < 2) continue
    let start = 0
    for (let end = 0; end < handNotes.length; end++) {
      while (handNotes[end].time - handNotes[start].time > 1) start++
      if (end === start) continue
      let low = Infinity
      let high = 0
      for (let i = start; i <= end; i++) {
        low = Math.min(low, handNotes[i].midi)
        high = Math.max(high, handNotes[i].midi)
      }
      windows++
      if (high - low > 12) moving++
    }
  }
  return windows ? moving / windows : 0
}

/**
 * Independance des mains : ce n'est pas le simple fait de jouer en meme temps
 * (tenir une basse pendant que l'autre main joue est facile), mais le fait que
 * les DEUX mains soient reellement occupees. On prend donc la densite de la
 * main la moins active.
 */
function independence(notes: Note[]): number {
  const span = playedSpan(notes)
  const densities = (['right', 'left'] as Hand[]).map((hand) => {
    const handNotes = notes.filter((n) => n.hand === hand)
    return handNotes.length / span
  })
  return Math.min(...densities)
}

function metricsOf(notes: Note[]): DifficultyMetrics {
  const span = playedSpan(notes)
  return {
    density: notes.length / span,
    peakDensity: peakDensity(notes),
    maxChord: maxChordSize(notes),
    accidentals: notes.length ? notes.filter((n) => isBlackKey(n.midi)).length / notes.length : 0,
    leaps: leapRatio(notes),
    independence: independence(notes),
  }
}

/**
 * Contribution de chaque critere, sur 100 au total. Les seuils sont cales sur
 * des reperes concrets : une gamme tenue d'une main = niveau 1, une melodie
 * avec accords plaques = niveau 2, un prelude en doubles croches aux deux
 * mains = niveau 3.
 */
function contributions(m: DifficultyMetrics) {
  return {
    density: clamp01((m.density - 1.5) / 12) * 32,
    peak: clamp01((m.peakDensity - 3) / 25) * 14,
    // Deux notes tenues ensemble ne comptent pas : la difficulte commence a 3.
    chords: clamp01((m.maxChord - 2) / 2) * 14,
    accidentals: clamp01(m.accidentals / 0.35) * 12,
    leaps: clamp01(m.leaps / 0.4) * 10,
    independence: clamp01((m.independence - 0.3) / 2.5) * 16,
  }
}

function levelOf(score: number): Level {
  if (score < 14) return 1
  if (score < 30) return 2
  if (score < 50) return 3
  if (score < 70) return 4
  return 5
}

const REASON_TEXT: Record<keyof ReturnType<typeof contributions>, (m: DifficultyMetrics) => string> = {
  density: (m) => `${m.density.toFixed(1)} notes par seconde`,
  peak: (m) => `passages denses (jusqu'a ${m.peakDensity} notes en une seconde)`,
  chords: (m) => (m.maxChord > 1 ? `accords jusqu'a ${m.maxChord} notes dans une main` : 'notes seules'),
  accidentals: (m) => `${Math.round(m.accidentals * 100)} % de touches noires`,
  leaps: (m) => `${Math.round(m.leaps * 100)} % du temps a deplacer les mains`,
  independence: (m) => `les deux mains sont occupees en meme temps (${m.independence.toFixed(1)} note/s a la moins active)`,
}

export function analyseDifficulty(song: Song): DifficultyReport {
  const metrics = metricsOf(song.notes)
  const parts = contributions(metrics)
  const score = Object.values(parts).reduce((sum, value) => sum + value, 0)

  const reasons = (Object.keys(parts) as (keyof typeof parts)[])
    .filter((key) => parts[key] >= 4)
    .sort((a, b) => parts[b] - parts[a])
    .slice(0, 3)
    .map((key) => REASON_TEXT[key](metrics))

  const handLevel = (hand: Hand): Level => {
    const notes = song.notes.filter((n) => n.hand === hand)
    if (notes.length === 0) return 1
    const handMetrics = metricsOf(notes)
    const handParts = contributions(handMetrics)
    return levelOf(Object.values(handParts).reduce((sum, value) => sum + value, 0))
  }

  return {
    level: levelOf(score),
    label: LEVEL_LABELS[levelOf(score)],
    score: Math.round(score),
    metrics,
    reasons,
    perHand: { right: handLevel('right'), left: handLevel('left') },
  }
}

/** Rendu compact du niveau, ex. "★★☆☆☆". */
export function levelStars(level: Level): string {
  return '★'.repeat(level) + '☆'.repeat(5 - level)
}
