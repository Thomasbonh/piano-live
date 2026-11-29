export type AttemptEvent = { time: number; midi: number; velocity: number; down: boolean } | { time: number; pedal: boolean }

/** Times are real seconds from the start of the exercise, excluding count-in. */
export class AttemptRecorder {
  events: AttemptEvent[] = []
  elapsed = 0
  enabled = false
  reset(enabled: boolean) { this.events = []; this.elapsed = 0; this.enabled = enabled }
  note(midi: number, velocity: number, down: boolean) {
    if (this.enabled) this.events.push({ time: this.elapsed, midi, velocity, down })
  }
  pedal(down: boolean) { if (this.enabled) this.events.push({ time: this.elapsed, pedal: down }) }
}

export function rhythmAdvice(early: number, late: number): string {
  if (early + late < 3) return ''
  if (early > late * 1.5) return 'Tes notes décalées arrivent surtout en avance. Écoute une pulsation, puis joue avec elle sans la devancer. Cela ne prouve pas que tu accélères tout le morceau.'
  if (late > early * 1.5) return 'Tes notes décalées arrivent surtout en retard. Prépare les doigts de la position suivante avant de jouer ; ralentis pour garder le mouvement fluide.'
  return 'Tes notes arrivent tantôt en avance, tantôt en retard. Travaille un petit passage lentement avec une pulsation régulière, sans chercher à aller plus vite.'
}
