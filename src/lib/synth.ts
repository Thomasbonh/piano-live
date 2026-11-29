import { SampledPiano, type PianoState } from './piano'

/**
 * Sortie audio de l'application. Les notes sont jouees par le piano
 * echantillonne ([SampledPiano]) des qu'il est charge ; tant qu'il ne l'est pas
 * (ou si les fichiers manquent), on retombe sur un petit synthetiseur a
 * oscillateurs. Le metronome, lui, est toujours synthetise.
 */

interface Voice {
  stop: (when: number) => void
}

export class Synth {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private held = new Map<number, Voice>()
  private piano: SampledPiano | null = null
  /** Pedale forte : les notes relachees continuent de sonner. */
  private sustain = false
  private sustained = new Set<number>()
  volume = 0.5

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.master.gain.value = this.volume
      this.master.connect(this.ctx.destination)
    }
    return this.ctx
  }

  /** A appeler depuis un geste utilisateur (clic) pour debloquer l'audio. */
  resume() {
    const ctx = this.ensure()
    if (ctx.state === 'suspended') void ctx.resume()
  }

  /**
   * Charge les echantillons de piano. Peut etre appele des le demarrage : le
   * contexte audio se cree suspendu, le decodage n'attend pas de geste.
   */
  loadPiano(onChange?: (state: PianoState) => void) {
    const ctx = this.ensure()
    if (!this.piano) this.piano = new SampledPiano(ctx, this.master!)
    if (this.piano.state !== 'idle') return
    onChange?.('loading')
    void this.piano.load().then(() => onChange?.(this.piano!.state))
  }

  get pianoState(): PianoState {
    return this.piano?.state ?? 'idle'
  }

  private get sampled(): SampledPiano | null {
    return this.piano?.state === 'ready' ? this.piano : null
  }

  setSustain(on: boolean) {
    this.sustain = on
    if (on) return
    // Pedale relachee : on etouffe ce qui n'est plus tenu par les doigts.
    for (const midi of this.sustained) this.stopNote(midi)
    this.sustained.clear()
  }

  setVolume(v: number) {
    this.volume = v
    if (this.master) this.master.gain.value = v
  }

  private freq(midi: number) {
    return 440 * Math.pow(2, (midi - 69) / 12)
  }

  private spawn(midi: number, velocity: number, sustain: number | null): Voice {
    const ctx = this.ensure()
    const now = ctx.currentTime
    const f = this.freq(midi)
    const gain = ctx.createGain()
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = Math.min(9000, f * 8 + 800)
    filter.Q.value = 0.6

    const oscs: OscillatorNode[] = []
    for (const [type, detune, mix] of [
      ['triangle', 0, 1],
      ['sine', 7, 0.6],
      ['sine', -7, 0.4],
    ] as const) {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = f
      o.detune.value = detune
      const g = ctx.createGain()
      g.gain.value = mix
      o.connect(g).connect(filter)
      o.start(now)
      oscs.push(o)
    }
    filter.connect(gain).connect(this.master!)

    const peak = 0.28 * (0.4 + velocity * 0.6)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(peak, now + 0.008)
    gain.gain.exponentialRampToValueAtTime(peak * 0.35, now + 0.35)

    let stopped = false
    const stop = (when: number) => {
      if (stopped) return
      stopped = true
      const t = Math.max(when, ctx.currentTime)
      gain.gain.cancelScheduledValues(t)
      gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), t)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
      for (const o of oscs) o.stop(t + 0.3)
    }

    if (sustain !== null) stop(now + sustain)
    return { stop }
  }

  /** Note tenue (relachee par noteOff) — utilisee pour le retour au jeu. */
  noteOn(midi: number, velocity = 0.8) {
    this.sustained.delete(midi)
    const piano = this.sampled
    if (piano) {
      piano.noteOn(midi, velocity)
      return
    }
    this.held.get(midi)?.stop(0)
    this.held.set(midi, this.spawn(midi, velocity, null))
  }

  noteOff(midi: number) {
    // Pedale enfoncee : la note continue de sonner jusqu'a son relachement.
    if (this.sustain) {
      this.sustained.add(midi)
      return
    }
    this.stopNote(midi)
  }

  private stopNote(midi: number) {
    this.piano?.noteOff(midi)
    const v = this.held.get(midi)
    if (v) {
      v.stop(0)
      this.held.delete(midi)
    }
  }

  /** Note de duree fixe — utilisee pour l'accompagnement. */
  play(midi: number, duration: number, velocity = 0.8) {
    const piano = this.sampled
    if (piano) {
      piano.play(midi, duration, velocity)
      return
    }
    this.spawn(midi, velocity, Math.max(0.1, duration))
  }

  /** Clic du metronome / du decompte. Accentue sur le premier temps. */
  click(accent = false) {
    const ctx = this.ensure()
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'square'
    osc.frequency.value = accent ? 1800 : 1200
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(accent ? 0.22 : 0.12, now + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045)
    osc.connect(gain).connect(this.master!)
    osc.start(now)
    osc.stop(now + 0.06)
  }

  allOff() {
    this.piano?.allOff()
    for (const v of this.held.values()) v.stop(0)
    this.held.clear()
    this.sustained.clear()
  }

  dispose() {
    this.allOff()
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close()
  }
}

export const synth = new Synth()
