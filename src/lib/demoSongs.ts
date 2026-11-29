import type { Hand, Note, Song } from './song'

type Ev = [pitch: number | number[] | null, beats: number]

/** Petit sequenceur : transforme une suite [notes, duree en temps] en Note[]. */
function seq(events: Ev[], hand: Hand, bpm: number, startBeat = 0): Note[] {
  const spb = 60 / bpm
  const out: Note[] = []
  let beat = startBeat
  for (const [pitch, beats] of events) {
    if (pitch !== null) {
      const pitches = Array.isArray(pitch) ? pitch : [pitch]
      for (const p of pitches) {
        out.push({
          midi: p,
          time: beat * spb,
          duration: beats * spb * 0.92,
          hand,
          velocity: 0.8,
        })
      }
    }
    beat += beats
  }
  return out
}

function assemble(title: string, bpm: number, right: Note[], left: Note[]): Song {
  const notes = [...right, ...left].sort((a, b) => a.time - b.time || a.midi - b.midi)
  const duration = notes.reduce((m, n) => Math.max(m, n.time + n.duration), 0)
  return { title, bpm, notes, duration: duration + 1 }
}

// --- Ode a la joie (Beethoven, domaine public) ---------------------------
function odeALaJoie(): Song {
  const bpm = 92
  const R: Ev[] = [
    [64, 1], [64, 1], [65, 1], [67, 1],
    [67, 1], [65, 1], [64, 1], [62, 1],
    [60, 1], [60, 1], [62, 1], [64, 1],
    [64, 1.5], [62, 0.5], [62, 2],
    [64, 1], [64, 1], [65, 1], [67, 1],
    [67, 1], [65, 1], [64, 1], [62, 1],
    [60, 1], [60, 1], [62, 1], [64, 1],
    [62, 1.5], [60, 0.5], [60, 2],
  ]
  const L: Ev[] = [
    [[48, 52, 55], 2], [[48, 52, 55], 2],
    [[48, 52, 55], 2], [[43, 47, 50], 2],
    [[48, 52, 55], 2], [[43, 47, 50], 2],
    [[43, 47, 50], 2], [[48, 52, 55], 2],
    [[48, 52, 55], 2], [[48, 52, 55], 2],
    [[48, 52, 55], 2], [[43, 47, 50], 2],
    [[48, 52, 55], 2], [[43, 47, 50], 2],
    [[43, 47, 50], 2], [[48, 52, 55], 2],
  ]
  return assemble('Ode a la joie — Beethoven', bpm, seq(R, 'right', bpm), seq(L, 'left', bpm))
}

// --- Lettre a Elise, theme d'ouverture (Beethoven, domaine public) -------
function lettreAElise(): Song {
  // Mesure a 3/8 : 0.5 temps = une double croche, 3 temps = une mesure. Les
  // La / Si / Do longs sont des croches (1 temps) : les noter plus longs
  // decalait la main droite d'une double croche par mesure sur la gauche.
  const bpm = 76
  const turn: Ev[] = [[76, 0.5], [75, 0.5], [76, 0.5], [75, 0.5], [76, 0.5], [71, 0.5], [74, 0.5], [72, 0.5]]
  const R: Ev[] = [
    ...turn,
    [69, 1], [null, 0.5], [60, 0.5], [64, 0.5], [69, 0.5],
    [71, 1], [null, 0.5], [64, 0.5], [68, 0.5], [71, 0.5],
    [72, 1], [null, 0.5], [64, 0.5],
    ...turn,
    [69, 1], [null, 0.5], [60, 0.5], [64, 0.5], [69, 0.5],
    [71, 1], [null, 0.5], [64, 0.5], [72, 0.5], [71, 0.5],
    [69, 3],
  ]
  const L: Ev[] = [
    [null, 4],
    [[45, 52, 57], 1.5], [null, 1.5],
    [[40, 52, 56], 1.5], [null, 1.5],
    [[45, 52, 57], 1.5], [null, 0.5],
    [null, 4],
    [[45, 52, 57], 1.5], [null, 1.5],
    [[40, 52, 56], 1.5], [null, 1.5],
    [[45, 52, 57], 3],
  ]
  return assemble('Lettre a Elise — Beethoven', bpm, seq(R, 'right', bpm), seq(L, 'left', bpm))
}

// --- Gamme de Do, pour verifier le branchement du piano ------------------
function gammeDeDo(): Song {
  const bpm = 80
  const up = [60, 62, 64, 65, 67, 69, 71, 72]
  const R: Ev[] = [...up.map((n) => [n, 1] as Ev), ...[...up].reverse().slice(1).map((n) => [n, 1] as Ev)]
  const L: Ev[] = [[[48, 55], 4], [[48, 55], 4], [[48, 55], 4], [[48, 55], 3]]
  return assemble('Gamme de Do (echauffement)', bpm, seq(R, 'right', bpm), seq(L, 'left', bpm))
}

// --- Prelude en Do BWV 846, 8 premieres mesures (Bach, domaine public) ---
// Figure invariable par demi-mesure : 2 notes tenues a la main gauche puis
// l'arpege de main droite joue deux fois en doubles croches.
function preludeEnDo(): Song {
  const bpm = 66
  const spb = 60 / bpm
  /** [main gauche (2 notes tenues), main droite (arpege de 3 notes)] */
  const halfBars: [number[], number[]][] = [
    [[48, 52], [55, 60, 64]], // Do majeur
    [[48, 50], [57, 62, 65]], // Re m 7 / Do
    [[47, 50], [55, 62, 65]], // Sol 7 / Si
    [[48, 52], [55, 60, 64]], // Do majeur
    [[48, 52], [57, 64, 69]], // La m / Do
    [[48, 50], [54, 57, 62]], // Re 7 / Do
    [[47, 50], [55, 62, 67]], // Sol
    [[47, 48], [52, 55, 60]], // Do / Si
  ]

  const notes: Note[] = []
  halfBars.forEach(([left, right], bar) => {
    // Chaque mesure repete la meme demi-mesure deux fois.
    for (const half of [0, 1]) {
      const start = (bar * 4 + half * 2) * spb
      left.forEach((midi, i) => {
        notes.push({ midi, time: start + i * 0.25 * spb, duration: (2 - i * 0.25) * spb, hand: 'left', velocity: 0.6 })
      })
      for (let rep = 0; rep < 2; rep++) {
        right.forEach((midi, i) => {
          notes.push({
            midi,
            time: start + (0.5 + rep * 0.75 + i * 0.25) * spb,
            duration: 0.25 * spb,
            hand: 'right',
            velocity: 0.75,
          })
        })
      }
    }
  })

  notes.sort((a, b) => a.time - b.time || a.midi - b.midi)
  const duration = notes.reduce((m, n) => Math.max(m, n.time + n.duration), 0)
  return { title: 'Prelude en Do BWV 846 — Bach (8 mesures)', bpm, notes, duration: duration + 1 }
}

export const DEMO_SONGS: Song[] = [gammeDeDo(), odeALaJoie(), preludeEnDo(), lettreAElise()]
