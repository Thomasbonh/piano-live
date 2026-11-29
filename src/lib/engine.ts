import { annotateFingering } from './fingering'
import { buildChords, type Chord, type Note, type Song } from './song'
import { synth } from './synth'
import { AttemptRecorder } from './attempt'

export type PlayMode = 'wait' | 'flow' | 'listen'
export type HandFilter = 'both' | 'right' | 'left'

export interface EngineSnapshot {
  time: number
  playing: boolean
  waiting: boolean
  /** Notes que le joueur doit enfoncer maintenant (mode wait). */
  targets: number[]
  /** Sous-ensemble deja valide dans l'accord courant. */
  satisfied: number[]
  hits: number
  misses: number
  finished: boolean
  loop: { start: number | null; end: number | null; enabled: boolean; active: boolean }
  /** Temps restant avant le depart, en pulsations (null hors decompte). */
  countdown: number | null
  timing: TimingStats
}

export interface TimingStats {
  onTime: number
  early: number
  late: number
  /** Ecart moyen en secondes (positif = en retard). */
  averageOffset: number
  averageAbsoluteOffset: number
  /** Ecart de la derniere note jouee, pour le retour immediat. */
  lastOffset: number | null
}

const sameNumbers = (a: number[], b: number[]) => a.length === b.length && a.every((x, i) => x === b[i])

/**
 * Deux instantanes identiques ? La scene en publie un toutes les 60 ms : sans
 * cette comparaison, toute l'application se redessinait en continu, meme a
 * l'arret.
 */
export function sameSnapshot(a: EngineSnapshot, b: EngineSnapshot): boolean {
  return (
    a.time === b.time &&
    a.playing === b.playing &&
    a.waiting === b.waiting &&
    a.hits === b.hits &&
    a.misses === b.misses &&
    a.finished === b.finished &&
    a.countdown === b.countdown &&
    sameNumbers(a.targets, b.targets) &&
    sameNumbers(a.satisfied, b.satisfied) &&
    a.loop.start === b.loop.start &&
    a.loop.end === b.loop.end &&
    a.loop.enabled === b.loop.enabled &&
    a.loop.active === b.loop.active &&
    a.timing.onTime === b.timing.onTime &&
    a.timing.early === b.timing.early &&
    a.timing.late === b.timing.late &&
    a.timing.lastOffset === b.timing.lastOffset
  )
}

/** En deca, une note est consideree jouee en place. */
const ON_TIME = 0.09

/**
 * Duree d'une note « avec pedale » : elle sonne jusqu'a la fin de sa mesure,
 * au lieu de s'eteindre a sa valeur ecrite.
 *
 * C'est ce que fait un pianiste dans une piece arpegee comme le Prelude en Do :
 * les doubles croches ne durent qu'un seizieme de temps sur le papier, mais la
 * pedale les laisse s'accumuler en accord jusqu'au changement d'harmonie. Sans
 * cela, l'accompagnement sonne detache et rien ne « sonne » comme au piano.
 */
export function sustainedDuration(time: number, duration: number, bpm: number, beatsPerBar = 4): number {
  const bar = (60 / bpm) * beatsPerBar
  if (!Number.isFinite(bar) || bar <= 0) return duration
  const untilBarEnd = bar - (time % bar)
  return Math.max(duration, untilBarEnd)
}

const HIT_WINDOW = 0.28 // tolerance en mode flow (secondes)

/**
 * Mode attente : une note juste jouee un peu avant que son bloc atteigne le
 * clavier est acceptee (secondes reelles). Sans cette marge, jouer un passage
 * rapide a peu pres en mesure faisait rougir une note sur deux, qu'il fallait
 * ensuite rejouer.
 */
const EARLY_WAIT = 0.3

export class Engine {
  readonly attempt = new AttemptRecorder()
  private inputPedal = false
  song: Song
  mode: PlayMode = 'wait'
  hand: HandFilter = 'right'
  speed = 1

  time = 0
  playing = false
  waiting = false
  finished = false
  hits = 0
  misses = 0

  /** Boucle A -> B : repete un passage tant qu'elle est active. */
  loopStart: number | null = null
  loopEnd: number | null = null
  loopEnabled = false
  /** Optional guided-practice boundary; invoked before rewinding. */
  onPassageEnd: (() => void) | null = null

  /**
   * Pedale de lecture : les notes jouees par l'application sonnent jusqu'au
   * changement d'harmonie (la barre de mesure) au lieu de leur valeur ecrite.
   * Ne concerne pas les notes que tu joues : celles-la suivent la vraie pedale
   * de ton piano (controleur MIDI 64).
   */
  pedal = true

  /** Metronome et decompte (sans effet en mode attente : le temps y est gele). */
  metronome = false
  countInEnabled = true
  private countdownBeats = 0
  private countdownTimer = 0
  private lastBeat = -1

  /** Secondes reellement passees a travailler, pour les statistiques. */
  practiced = 0
  /** Nombre d'erreurs par note attendue, pour reperer les passages durs. */
  missedByPitch = new Map<number, number>()

  timing: TimingStats = { onTime: 0, early: 0, late: 0, averageOffset: 0, averageAbsoluteOffset: 0, lastOffset: null }
  private offsetSum = 0
  private absoluteOffsetSum = 0

  private chords: Chord[] = []
  private index = 0
  /**
   * Notes deja jouees, par index d'accord. Plusieurs accords peuvent etre en
   * cours a la fois : en tempo reel, la note suivante d'un trait rapide peut
   * arriver avant que la fenetre de la precedente (sautee) ne soit close.
   */
  private credited = new Map<number, Set<number>>()
  private accompaniment: Note[] = []
  private accompIndex = 0

  constructor(song: Song) {
    this.song = song
    annotateFingering(song)
    this.reload()
  }

  setSong(song: Song) {
    this.song = song
    annotateFingering(song)
    this.time = 0
    this.pause()
    this.clearLoop()
    this.resetStats()
    this.reload()
    this.seek(0)
  }

  /** Duree d'une pulsation en temps reel (la vitesse de lecture compte). */
  private beatSeconds(): number {
    return 60 / this.song.bpm / this.speed
  }

  /**
   * Remet a zero les compteurs de la seance. Le temps de travail deja
   * accumule n'est PAS efface ici : l'appelant doit l'avoir recupere avec
   * consumePractice() pour ne pas le perdre en changeant de morceau.
   */
  private resetStats() {
    this.practiced = 0
    this.missedByPitch.clear()
    this.resetTiming()
  }

  private resetTiming() {
    this.timing = { onTime: 0, early: 0, late: 0, averageOffset: 0, averageAbsoluteOffset: 0, lastOffset: null }
    this.offsetSum = 0
    this.absoluteOffsetSum = 0
  }

  setHand(hand: HandFilter) {
    this.hand = hand
    this.reload()
    this.seek(this.time)
  }

  setMode(mode: PlayMode) {
    this.mode = mode
    this.waiting = false
    this.countdownBeats = 0
    this.reload()
    this.seek(this.time)
  }

  private targetNotes(): Note[] {
    if (this.mode === 'listen') return []
    if (this.hand === 'both') return this.song.notes
    return this.song.notes.filter((n) => n.hand === this.hand)
  }

  private reload() {
    this.resetTiming()
    this.chords = buildChords(this.targetNotes())
    const targetSet = new Set(this.targetNotes())
    this.accompaniment = this.song.notes.filter((n) => !targetSet.has(n))
    this.hits = 0
    this.misses = 0
    this.finished = false
    this.credited.clear()
  }

  private creditedAt(i: number): Set<number> {
    let set = this.credited.get(i)
    if (!set) this.credited.set(i, (set = new Set()))
    return set
  }

  /** Notes deja validees dans l'accord attendu. */
  satisfiedNotes(): ReadonlySet<number> {
    return this.credited.get(this.index) ?? new Set()
  }

  /** Passe aux accords suivants tant que l'accord courant est complet. */
  private advanceCompleted() {
    while (this.index < this.chords.length && this.satisfiedNotes().size >= this.chords[this.index].midis.length) {
      this.credited.delete(this.index)
      this.index++
    }
  }

  /** La boucle n'est prise en compte que si les deux bornes sont posees. */
  loopActive(): boolean {
    return (
      this.loopEnabled &&
      this.loopStart !== null &&
      this.loopEnd !== null &&
      this.loopEnd > this.loopStart + 0.2
    )
  }

  setLoopStart(t: number) {
    this.loopStart = Math.max(0, Math.min(t, this.song.duration))
    if (this.loopEnd !== null && this.loopEnd <= this.loopStart + 0.2) this.loopEnd = null
    if (this.loopStart !== null && this.loopEnd !== null) this.loopEnabled = true
  }

  setLoopEnd(t: number) {
    this.loopEnd = Math.max(0, Math.min(t, this.song.duration))
    if (this.loopStart !== null && this.loopEnd <= this.loopStart + 0.2) this.loopStart = null
    if (this.loopStart !== null && this.loopEnd !== null) this.loopEnabled = true
  }

  clearLoop() {
    this.loopStart = null
    this.loopEnd = null
    this.loopEnabled = false
  }

  reset() {
    this.attempt.reset(this.onPassageEnd !== null && this.mode === 'flow')
    this.resetTiming()
    this.seek(this.loopActive() ? this.loopStart! : 0)
    this.hits = 0
    this.misses = 0
    this.finished = false
  }

  seek(t: number) {
    this.time = Math.max(0, Math.min(t, this.song.duration))
    this.index = this.chords.findIndex((c) => c.time >= this.time - 1e-6)
    if (this.index < 0) this.index = this.chords.length
    this.accompIndex = this.accompaniment.findIndex((n) => n.time >= this.time - 1e-6)
    if (this.accompIndex < 0) this.accompIndex = this.accompaniment.length
    this.credited.clear()
    this.waiting = false
    this.finished = false
    this.lastBeat = Math.floor(this.time / (60 / this.song.bpm))
    synth.allOff()
  }

  play() {
    if (this.finished) this.reset()
    // Decompte d'une mesure : uniquement en tempo reel, la ou il faut arriver
    // en place sur la premiere note. Inutile en mode attente (le morceau
    // n'avance que quand on joue) et en ecoute (on veut entendre tout de suite).
    if (this.countInEnabled && this.mode === 'flow' && !this.playing) {
      this.countdownBeats = 4
      this.countdownTimer = 0
    }
    this.playing = true
  }

  pause() {
    this.playing = false
    this.waiting = false
    this.countdownBeats = 0
    synth.allOff()
  }

  toggle() {
    this.playing ? this.pause() : this.play()
  }

  get currentChord(): Chord | undefined {
    return this.chords[this.index]
  }

  /** Avance la lecture de `dt` secondes reelles. */
  update(dt: number) {
    if (!this.playing || this.finished) return

    // Decompte d'une mesure avant le depart : rien ne bouge, on egrene le clic.
    if (this.countdownBeats > 0) {
      const beat = this.beatSeconds()
      if (this.countdownTimer === 0) synth.click(true)
      this.countdownTimer += dt
      if (this.countdownTimer >= beat) {
        this.countdownTimer -= beat
        this.countdownBeats--
        if (this.countdownBeats > 0) synth.click(false)
        else this.lastBeat = Math.floor(this.time / (60 / this.song.bpm))
      }
      return
    }

    if (this.mode !== 'listen') this.practiced += dt
    if (this.attempt.enabled) this.attempt.elapsed += dt

    if (this.waiting) {
      // Le temps est gele : on attend les bonnes touches.
      return
    }

    const step = dt * this.speed
    const from = this.time
    let to = this.time + step

    // Boucle A -> B : on rembobine avant toute autre logique.
    const pending = this.chords[this.index]
    const guidedFlow = this.onPassageEnd !== null && this.loopActive() && this.mode === 'flow'
    const boundary = this.loopEnd! + (guidedFlow ? HIT_WINDOW : 0)
    if (this.loopActive() && to >= boundary &&
        !(this.mode === 'wait' && pending && pending.time < this.loopEnd!)) {
      this.playAccompaniment(from, this.onPassageEnd ? this.loopEnd! - 1e-7 : this.loopEnd!)
      if (this.onPassageEnd) {
        if (this.mode === 'flow') {
          // Count every remaining note inside the exercise, including those
          // close to its end, before producing the report.
          while (this.index < this.chords.length && this.chords[this.index].time < this.loopEnd!) {
            this.missPendingChord()
          }
        }
        this.time = this.loopEnd!
        this.pause()
        this.onPassageEnd()
        return
      }
      this.seek(this.loopStart!)
      this.playing = true
      return
    }

    const chord = this.chords[this.index]
    if (chord && this.mode === 'wait' && to >= chord.time) {
      to = chord.time
      // Accord deja joue en avance : on le franchit sans s'arreter.
      if (this.satisfiedNotes().size >= chord.midis.length) {
        this.advanceCompleted()
      } else {
        this.time = to
        this.playAccompaniment(from, to)
        this.waiting = true
        return
      }
    }

    this.time = to
    this.playAccompaniment(from, guidedFlow ? Math.min(to, this.loopEnd! - 1e-7) : to)
    this.tickMetronome()

    if (this.mode === 'flow') {
      // Les accords rates (fenetre depassee) sont comptes en erreur.
      while (this.index < this.chords.length && this.chords[this.index].time + HIT_WINDOW < this.time) {
        if (guidedFlow && this.chords[this.index].time >= this.loopEnd!) break
        this.missPendingChord()
      }
    }

    if (this.time >= this.song.duration && !guidedFlow) {
      this.time = this.song.duration
      this.playing = false
      this.finished = true
      synth.allOff()
    }
  }

  /** Un clic par pulsation du morceau, accentue au debut de chaque mesure. */
  private tickMetronome() {
    if (!this.metronome) return
    const beat = Math.floor(this.time / (60 / this.song.bpm))
    if (beat === this.lastBeat) return
    this.lastBeat = beat
    synth.click(beat % 4 === 0)
  }

  private playAccompaniment(from: number, to: number) {
    if (to <= from) return
    while (this.accompIndex < this.accompaniment.length) {
      const n = this.accompaniment[this.accompIndex]
      if (n.time > to) break
      if (n.time >= from - 1e-6) {
        const heard = this.pedal ? sustainedDuration(n.time, n.duration, this.song.bpm) : n.duration
        synth.play(n.midi, heard / this.speed, n.velocity * 0.7)
      }
      this.accompIndex++
    }
  }

  /**
   * Mode attente, a l'arret : jouer une note du premier accord attendu lance
   * le morceau (et la compte), sans lacher le clavier pour la barre d'espace.
   * Retourne false si la note ne declenche rien.
   */
  startOn(midi: number): boolean {
    const chord = this.chords[this.index]
    if (this.playing || this.finished || this.mode !== 'wait' || !chord?.midis.includes(midi)) return false
    this.play()
    this.creditedAt(this.index).add(midi)
    this.hits++
    return true
  }

  /** Appelee a chaque note recue du piano. Retourne true si la note est juste. */
  noteOn(midi: number, velocity = 0.8): boolean {
    if (!this.playing || this.finished || this.countdownBeats > 0) return true
    if (this.mode === 'listen') return true
    if (this.attempt.enabled && this.attempt.events.length === 0) this.attempt.pedal(this.inputPedal)
    this.attempt.note(midi, velocity, true)

    const chord = this.chords[this.index]
    if (this.onPassageEnd && this.mode === 'flow' && (!chord || chord.time >= this.loopEnd!)) {
      this.misses++
      return false
    }
    if (!chord) return false

    if (this.waiting) {
      if (chord.midis.includes(midi)) {
        const done = this.creditedAt(this.index)
        if (done.has(midi)) return true
        done.add(midi)
        this.hits++
        if (done.size >= chord.midis.length) {
          this.advanceCompleted()
          this.waiting = false
        }
        return true
      }
      this.countMiss(chord)
      return false
    }

    if (this.mode === 'wait') {
      // Note juste jouee juste avant l'arrivee du bloc : on la garde.
      const ahead = (chord.time - this.time) / this.speed
      const beyondLoop = this.loopActive() && chord.time >= this.loopEnd!
      if (ahead <= EARLY_WAIT && !beyondLoop && chord.midis.includes(midi)) {
        const done = this.creditedAt(this.index)
        if (!done.has(midi)) {
          done.add(midi)
          this.hits++
        }
        return true
      }
      return false
    }

    if (this.mode === 'flow') {
      // Premier accord de la fenetre qui attend encore cette note. Les accords
      // precedents ne sont pas declares rates pour autant : ils le seront a la
      // fermeture de leur fenetre, s'ils restent incomplets.
      const limit = this.onPassageEnd ? this.loopEnd! : Infinity
      for (let i = this.index; i < this.chords.length; i++) {
        const c = this.chords[i]
        if (c.time - this.time > HIT_WINDOW || c.time >= limit) break
        if (this.time - c.time > HIT_WINDOW || !c.midis.includes(midi)) continue
        const done = this.creditedAt(i)
        if (done.has(midi)) continue
        done.add(midi)
        this.hits++
        this.recordTiming(this.time - c.time)
        this.advanceCompleted()
        return true
      }
      this.countMiss(chord)
      return false
    }

    return false
  }

  /**
   * Retire le travail accumule depuis le dernier appel, pour l'enregistrer
   * dans le suivi. Remet les compteurs a zero afin de ne rien compter deux fois.
   */
  consumePractice(): { seconds: number; missed: [number, number][] } {
    const chunk = { seconds: this.practiced, missed: [...this.missedByPitch.entries()] }
    this.practiced = 0
    this.missedByPitch.clear()
    return chunk
  }

  noteOff(midi: number) {
    if (this.playing && this.countdownBeats === 0) this.attempt.note(midi, 0, false)
  }

  recordPedal(down: boolean) {
    this.inputPedal = down
    if (this.playing && this.countdownBeats === 0) this.attempt.pedal(down)
  }

  /** Une erreur, imputee aux notes qui etaient attendues a cet instant. */
  private countMiss(chord: Chord) {
    this.misses++
    for (const expected of chord.midis) {
      this.missedByPitch.set(expected, (this.missedByPitch.get(expected) ?? 0) + 1)
    }
  }

  private missPendingChord() {
    const done = this.satisfiedNotes()
    for (const midi of this.chords[this.index].midis) {
      if (!done.has(midi)) {
        this.misses++
        this.missedByPitch.set(midi, (this.missedByPitch.get(midi) ?? 0) + 1)
      }
    }
    this.credited.delete(this.index)
    this.index++
    // L'accord suivant a pu etre joue en entier pendant que celui-ci attendait.
    this.advanceCompleted()
  }

  /** Ecart entre la note jouee et sa place dans le morceau (+ = en retard). */
  private recordTiming(offset: number) {
    this.timing.lastOffset = offset
    this.offsetSum += offset
    this.absoluteOffsetSum += Math.abs(offset)
    if (Math.abs(offset) <= ON_TIME) this.timing.onTime++
    else if (offset < 0) this.timing.early++
    else this.timing.late++
    const total = this.timing.onTime + this.timing.early + this.timing.late
    this.timing.averageOffset = total ? this.offsetSum / total : 0
    this.timing.averageAbsoluteOffset = total ? this.absoluteOffsetSum / total : 0
  }

  snapshot(): EngineSnapshot {
    const chord = this.chords[this.index]
    return {
      time: this.time,
      playing: this.playing,
      waiting: this.waiting,
      targets: this.waiting && chord ? chord.midis : [],
      satisfied: [...this.satisfiedNotes()],
      hits: this.hits,
      misses: this.misses,
      finished: this.finished,
      loop: {
        start: this.loopStart,
        end: this.loopEnd,
        enabled: this.loopEnabled,
        active: this.loopActive(),
      },
      countdown: this.countdownBeats > 0 ? this.countdownBeats : null,
      timing: { ...this.timing },
    }
  }

  /** Notes cibles du prochain accord, meme hors attente (pour l'affichage). */
  upcomingTargets(): number[] {
    return this.chords[this.index]?.midis ?? []
  }

  progress(): number {
    return this.song.duration ? this.time / this.song.duration : 0
  }
}
