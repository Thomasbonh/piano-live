import { diatonic } from './notation'
import { buildChords, type Note, type Song } from './song'

/**
 * Doigtes suggeres (1 = pouce ... 5 = auriculaire).
 *
 * Ce n'est pas un doigte d'edition : c'est une heuristique qui suit la logique
 * de base du piano — on avance d'un doigt par degre de la gamme, et quand la
 * main est a bout de course on passe le pouce (en montant) ou on croise le 3e
 * doigt (en descendant). Pour les accords, les doigts sont repartis selon
 * l'ecart entre les notes. A prendre comme une indication, pas comme une regle.
 */

/** Repartition des doigts dans un accord, de la note grave a la note aigue. */
function chordFingers(count: number, spread: number, rightHand: boolean): number[] {
  let fingers: number[]
  if (count <= 1) fingers = [rightHand ? 1 : 5]
  else if (count === 2) fingers = spread >= 6 ? [1, 5] : [1, 3]
  else if (count === 3) fingers = [1, 3, 5]
  else if (count === 4) fingers = [1, 2, 3, 5]
  else fingers = [1, 2, 3, 4, 5]
  // Main gauche : le pouce est sur la note la plus aigue, l'auriculaire sur la
  // plus grave. La liste reste ordonnee du grave vers l'aigu.
  return rightHand ? fingers : fingers.map((f) => 6 - f)
}

function nextMelodicFinger(
  previous: number,
  degrees: number,
  rightHand: boolean,
  /** Nombre de notes qui continuent dans la meme direction apres celle-ci. */
  runAhead: number,
): number {
  if (degrees === 0) return previous
  // Saut important : on repositionne la main au lieu d'etirer les doigts.
  if (Math.abs(degrees) > 5) {
    if (rightHand) return degrees > 0 ? 1 : 5
    return degrees > 0 ? 5 : 1
  }
  const candidate = rightHand ? previous + degrees : previous - degrees

  // Passage du pouce : dans un trait conjoint qui continue, on ne va pas au
  // bout des cinq doigts, on repasse le pouce apres le 3e (Do Re Mi | Do Re Mi
  // Fa Sol pour la gamme montante main droite).
  const thumbUnderDirection = rightHand ? degrees > 0 : degrees < 0
  if (thumbUnderDirection && candidate === 4 && runAhead >= 2 && Math.abs(degrees) <= 2) return 1

  if (candidate >= 1 && candidate <= 5) return candidate
  // Bout de course : croisement du 3e doigt par-dessus le pouce.
  if (rightHand) return degrees > 0 ? 1 : 3
  return degrees > 0 ? 3 : 1
}

/** Longueur du trait conjoint qui suit l'index donne, dans la meme direction. */
function runLength(degreesList: number[], from: number): number {
  const direction = Math.sign(degreesList[from] ?? 0)
  if (direction === 0) return 0
  let n = 0
  for (let i = from + 1; i < degreesList.length; i++) {
    const d = degreesList[i]
    if (Math.sign(d) !== direction || Math.abs(d) > 2) break
    n++
  }
  return n
}

/** Renseigne `finger` sur chaque note du morceau (main droite et main gauche). */
export function annotateFingering(song: Song): void {
  for (const hand of ['right', 'left'] as const) {
    const rightHand = hand === 'right'
    const chords = buildChords(song.notes.filter((n) => n.hand === hand))
    let previousFinger = rightHand ? 1 : 5
    let previousDn: number | null = null

    // Ecarts (en degres) entre accords successifs, pour reperer les traits
    // conjoints ou il faut passer le pouce.
    const anchors = chords.map((c) => diatonic(Math.min(...c.midis)).dn)
    const degreesList = anchors.map((dn, i) => (i === 0 ? 0 : dn - anchors[i - 1]))

    for (const [chordIndex, chord] of chords.entries()) {
      const notes = [...chord.notes].sort((a, b) => a.midi - b.midi)
      if (notes.length > 1) {
        const spread = notes[notes.length - 1].midi - notes[0].midi
        const fingers = chordFingers(notes.length, spread, rightHand)
        notes.forEach((note, i) => {
          note.finger = fingers[Math.min(i, fingers.length - 1)]
        })
        // Le pouce sert de reference pour la note suivante.
        const thumb = notes.find((n) => n.finger === 1) ?? notes[0]
        previousFinger = thumb.finger ?? previousFinger
        previousDn = diatonic(thumb.midi).dn
      } else {
        const note = notes[0]
        const dn = diatonic(note.midi).dn
        const finger =
          previousDn === null
            ? rightHand
              ? 1
              : 5
            : nextMelodicFinger(previousFinger, dn - previousDn, rightHand, runLength(degreesList, chordIndex))
        note.finger = finger
        previousFinger = finger
        previousDn = dn
      }
    }
  }
}

/** Doigte d'une suite de notes isolees, utilise par les exercices des cours. */
export function melodicFingers(midis: number[], rightHand = true): number[] {
  const dns = midis.map((m) => diatonic(m).dn)
  const degreesList = dns.map((dn, i) => (i === 0 ? 0 : dn - dns[i - 1]))
  const out: number[] = []
  let previousFinger = rightHand ? 1 : 5
  let previousDn: number | null = null
  dns.forEach((dn, i) => {
    const finger =
      previousDn === null
        ? rightHand
          ? 1
          : 5
        : nextMelodicFinger(previousFinger, dn - previousDn, rightHand, runLength(degreesList, i))
    out.push(finger)
    previousFinger = finger
    previousDn = dn
  })
  return out
}

export function chordFingersFor(midis: number[], rightHand = true): number[] {
  const sorted = [...midis].sort((a, b) => a - b)
  return chordFingers(sorted.length, sorted[sorted.length - 1] - sorted[0], rightHand)
}

/** Pratique pour les tests : le doigte d'une note donnee. */
export function fingerOf(note: Note): number | undefined {
  return note.finger
}
