import type { HandFilter, PlayMode } from './engine'

/**
 * Reglages de travail, conserves d'une session a l'autre : rien n'est plus
 * agaçant que de reregler la vitesse, la main et l'affichage a chaque
 * ouverture.
 */

const KEY = 'piano_live_prefs_v1'

export interface Prefs {
  mode: PlayMode
  hand: HandFilter
  speed: number
  lookahead: number
  volume: number
  showNames: boolean
  showFingers: boolean
  showSheet: boolean
  metronome: boolean
  countIn: boolean
  selfSound: boolean
  /** Pedale de lecture : laisse sonner les notes jouees par l'application. */
  pedal: boolean
  /** L'accueil n'est propose qu'a la premiere ouverture. */
  welcomed: boolean
}

export const DEFAULT_PREFS: Prefs = {
  mode: 'wait',
  hand: 'right',
  speed: 1,
  lookahead: 4,
  volume: 0.5,
  showNames: true,
  showFingers: true,
  showSheet: false,
  metronome: false,
  countIn: true,
  selfSound: true,
  pedal: true,
  welcomed: false,
}

const MODES: PlayMode[] = ['wait', 'flow', 'listen']
const HANDS: HandFilter[] = ['right', 'left', 'both']

const clamp = (value: number, min: number, max: number, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback

/**
 * Relit les reglages en se mefiant du contenu du stockage : une valeur
 * corrompue ne doit pas empecher l'application de demarrer.
 */
export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_PREFS }
    const saved = JSON.parse(raw) as Partial<Prefs>
    const bool = (value: unknown, fallback: boolean) => (typeof value === 'boolean' ? value : fallback)
    return {
      mode: MODES.includes(saved.mode as PlayMode) ? (saved.mode as PlayMode) : DEFAULT_PREFS.mode,
      hand: HANDS.includes(saved.hand as HandFilter) ? (saved.hand as HandFilter) : DEFAULT_PREFS.hand,
      speed: clamp(saved.speed as number, 0.25, 1.5, DEFAULT_PREFS.speed),
      lookahead: clamp(saved.lookahead as number, 2, 8, DEFAULT_PREFS.lookahead),
      volume: clamp(saved.volume as number, 0, 1, DEFAULT_PREFS.volume),
      showNames: bool(saved.showNames, DEFAULT_PREFS.showNames),
      showFingers: bool(saved.showFingers, DEFAULT_PREFS.showFingers),
      showSheet: bool(saved.showSheet, DEFAULT_PREFS.showSheet),
      metronome: bool(saved.metronome, DEFAULT_PREFS.metronome),
      countIn: bool(saved.countIn, DEFAULT_PREFS.countIn),
      selfSound: bool(saved.selfSound, DEFAULT_PREFS.selfSound),
      pedal: bool(saved.pedal, DEFAULT_PREFS.pedal),
      welcomed: bool(saved.welcomed, DEFAULT_PREFS.welcomed),
    }
  } catch {
    return { ...DEFAULT_PREFS }
  }
}

export function savePrefs(prefs: Prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    /* stockage indisponible : les reglages ne survivront pas a la session */
  }
}
