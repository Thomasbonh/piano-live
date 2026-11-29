/**
 * Piano echantillonne : Salamander Grand Piano (Alexander Holm, CC-BY 3.0),
 * telecharge en local par `npm run piano` dans public/piano/.
 *
 * Un echantillon tous les 3 demi-tons ; les hauteurs intermediaires sont
 * obtenues en transposant a la lecture (playbackRate). C'est ce que fait aussi
 * la plupart des pianos virtuels legers.
 */

export type PianoState = 'idle' | 'loading' | 'ready' | 'error'

const SAMPLE_NAMES = (() => {
  const names = ['A0']
  for (let octave = 1; octave <= 6; octave++) names.push(`C${octave}`, `Ds${octave}`, `Fs${octave}`, `A${octave}`)
  names.push('C7', 'Ds7', 'Fs7', 'A7', 'C8')
  return names
})()

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

export function sampleMidi(name: string): number {
  const match = /^([A-G])(s?)(\d)$/.exec(name)
  if (!match) throw new Error(`Nom d'echantillon invalide : ${name}`)
  const [, letter, sharp, octave] = match
  return 12 * (Number(octave) + 1) + LETTERS[letter] + (sharp ? 1 : 0)
}

interface Voice {
  source: AudioBufferSourceNode
  gain: GainNode
  stop: (release: number) => void
}

export class SampledPiano {
  state: PianoState = 'idle'
  private buffers = new Map<number, AudioBuffer>()
  private voices = new Map<number, Voice>()

  constructor(
    private ctx: AudioContext,
    private out: AudioNode,
  ) {}

  async load(): Promise<void> {
    if (this.state === 'loading' || this.state === 'ready') return
    this.state = 'loading'
    try {
      await Promise.all(
        SAMPLE_NAMES.map(async (name) => {
          const res = await fetch(`piano/${name}.mp3`)
          if (!res.ok) throw new Error(`${name}.mp3 : HTTP ${res.status}`)
          const buffer = await this.ctx.decodeAudioData(await res.arrayBuffer())
          this.buffers.set(sampleMidi(name), buffer)
        }),
      )
      this.state = 'ready'
    } catch {
      // Pas d'echantillons (fichiers absents, hors ligne) : l'appelant garde
      // son synthetiseur de secours.
      this.state = 'error'
    }
  }

  private nearest(midi: number): number | null {
    let best: number | null = null
    let bestDistance = Infinity
    for (const sample of this.buffers.keys()) {
      const distance = Math.abs(sample - midi)
      if (distance < bestDistance) {
        bestDistance = distance
        best = sample
      }
    }
    return best
  }

  /** Les basses laissent sonner plus longtemps que les aigus, comme un vrai piano. */
  private releaseTime(midi: number): number {
    return 0.22 + Math.max(0, 72 - midi) * 0.006
  }

  private spawn(midi: number, velocity: number): Voice | null {
    const source = this.nearest(midi)
    const buffer = source === null ? undefined : this.buffers.get(source)
    if (source === null || !buffer) return null

    const node = this.ctx.createBufferSource()
    node.buffer = buffer
    node.playbackRate.value = Math.pow(2, (midi - source) / 12)
    const gain = this.ctx.createGain()
    const now = this.ctx.currentTime
    // Les echantillons sont enregistres fort : on garde de la marge.
    gain.gain.setValueAtTime(Math.max(0.02, 0.55 * (0.35 + velocity * 0.65)), now)
    node.connect(gain).connect(this.out)
    node.start(now)

    let stopped = false
    const stop = (release: number) => {
      if (stopped) return
      stopped = true
      const t = this.ctx.currentTime
      gain.gain.cancelScheduledValues(t)
      gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), t)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + release)
      node.stop(t + release + 0.02)
    }
    return { source: node, gain, stop }
  }

  noteOn(midi: number, velocity = 0.8) {
    if (this.state !== 'ready') return
    this.voices.get(midi)?.stop(0.05)
    const voice = this.spawn(midi, velocity)
    if (voice) this.voices.set(midi, voice)
  }

  noteOff(midi: number) {
    const voice = this.voices.get(midi)
    if (!voice) return
    voice.stop(this.releaseTime(midi))
    this.voices.delete(midi)
  }

  /** Note de duree fixe (accompagnement du morceau). */
  play(midi: number, duration: number, velocity = 0.8) {
    if (this.state !== 'ready') return
    const voice = this.spawn(midi, velocity)
    if (!voice) return
    window.setTimeout(() => voice.stop(this.releaseTime(midi)), Math.max(60, duration * 1000))
  }

  allOff() {
    for (const voice of this.voices.values()) voice.stop(0.12)
    this.voices.clear()
  }
}
