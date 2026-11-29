import type { Song } from './song'

export type GuideProgress = { index: number; step: number; unlocked: number; done: boolean }
const empty = (): GuideProgress => ({ index: 0, step: 0, unlocked: 0, done: false })

/** Include the arrangement, not just its title, so different MIDI versions do not share progress. */
export function guideKey(song: Song): string {
  const content = JSON.stringify([song.title, song.bpm, song.duration, song.notes.map(n => [n.midi, n.time, n.duration, n.hand])])
  let hash = 2166136261
  for (let i = 0; i < content.length; i++) hash = Math.imul(hash ^ content.charCodeAt(i), 16777619)
  return `piano_live_guide_v1_${(hash >>> 0).toString(16)}`
}

export function loadGuideProgress(key: string, count: number): GuideProgress {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!value || !Number.isInteger(value.index) || !Number.isInteger(value.step) || !Number.isInteger(value.unlocked)) return empty()
    const unlocked = Math.max(0, Math.min(count, value.unlocked))
    return {
      index: Math.max(0, Math.min(Math.max(0, count - 1), unlocked, value.index)),
      step: Math.max(0, Math.min(4, value.step)),
      unlocked,
      done: value.done === true && count > 0 && unlocked === count,
    }
  } catch { return empty() }
}

export function saveGuideProgress(key: string, progress: GuideProgress): boolean {
  try { localStorage.setItem(key, JSON.stringify(progress)); return true } catch { return false }
}

export function guideAdvice(mode: 'listen' | 'wait' | 'flow', hits: number, misses: number, onTime: number, expected: number): string {
  if (mode === 'listen') return 'Passe à l’étape suivante : essaie maintenant les notes au piano, sans te presser.'
  if (hits === 0) return 'Recommence : aucune note n’a été validée. Vérifie la connexion du piano et repère la première note.'
  const accuracy = hits / (hits + misses)
  if (accuracy < 0.9) return 'Retravaille les notes lentement : reprends ce passage main par main en mode Attente, puis retente l’enchaînement.'
  if (mode === 'wait') return 'Passe à l’étape suivante : les notes sont bien repérées. Le rythme sera évalué pendant l’enchaînement.'
  const rhythm = expected > 0 ? onTime / expected : 0
  if (rhythm < 0.75) return 'Notes acquises, rythme à consolider. Rejoue une ou deux fois avec une pulsation régulière ; active le métronome si cela t’aide. Inutile de viser la perfection.'
  return 'Tu peux passer à la suite : les notes sont bien acquises et le rythme est suffisamment régulier. Tu pourras affiner en rejouant.'
}
