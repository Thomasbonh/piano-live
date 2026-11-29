/**
 * Primitives de dessin de la notation musicale, partagees entre la partition
 * qui defile ([SheetMusic]) et les illustrations des cours ([Staff]).
 * Notation simplifiee : pas de ligatures, pas d'armure, pas de silences.
 */

export const LINE_GAP = 9
export const HALF = LINE_GAP / 2
/** Ligne du bas de la portee en cle de sol = Mi3 (E4, midi 64). */
export const TREBLE_BOTTOM_DN = 30
/** Ligne du bas de la portee en cle de fa = Sol1 (G2, midi 43). */
export const BASS_BOTTOM_DN = 18

export const INK = '#232a33'
export const PAPER = '#f7f4ea'
export const ACTIVE = '#e07b2c'
export const PAST = '#b3aea1'

export const TREBLE_CLEF = '\u{1D11E}'
export const BASS_CLEF = '\u{1D122}'
export const CLEF_FONT = '"Segoe UI Symbol", "Noto Music", "Apple Symbols", serif'

/** [degre dans la gamme (Do=0..Si=6), diese ?] pour chaque hauteur. */
const PITCH_CLASS: [number, boolean][] = [
  [0, false], [0, true], [1, false], [1, true], [2, false], [3, false],
  [3, true], [4, false], [4, true], [5, false], [5, true], [6, false],
]

/** Numero diatonique : compte les degres Do-Re-Mi... depuis Do-1. */
export function diatonic(midi: number): { dn: number; sharp: boolean } {
  const [step, sharp] = PITCH_CLASS[midi % 12]
  const octave = Math.floor(midi / 12) - 1
  return { dn: octave * 7 + step, sharp }
}

/** Ordonnee de la note sur la portee choisie. */
export function noteY(midi: number, treble: boolean, bottomY: number): number {
  const { dn } = diatonic(midi)
  return bottomY - (dn - (treble ? TREBLE_BOTTOM_DN : BASS_BOTTOM_DN)) * HALF
}

export function staffLines(ctx: CanvasRenderingContext2D, x0: number, x1: number, bottomY: number, color = INK) {
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  for (let i = 0; i < 5; i++) {
    const y = Math.round(bottomY - i * LINE_GAP) + 0.5
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.lineTo(x1, y)
    ctx.stroke()
  }
}

export function drawClef(ctx: CanvasRenderingContext2D, x: number, bottomY: number, treble: boolean) {
  ctx.fillStyle = INK
  ctx.textAlign = 'center'
  if (treble) {
    ctx.font = `44px ${CLEF_FONT}`
    ctx.fillText(TREBLE_CLEF, x, bottomY + 6)
  } else {
    ctx.font = `30px ${CLEF_FONT}`
    ctx.fillText(BASS_CLEF, x, bottomY - 16)
  }
}

export interface NoteStyle {
  color?: string
  /** Tete vide (blanche, ronde) plutot que pleine. */
  hollow?: boolean
  /** Hampe (absente pour une ronde). */
  stem?: boolean
  /** Crochet de croche. */
  flag?: boolean
}

/** Dessine une note (lignes supplementaires + alteration + tete + hampe). */
export function drawNoteHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  midi: number,
  treble: boolean,
  bottomY: number,
  style: NoteStyle = {},
) {
  const { dn, sharp } = diatonic(midi)
  const bottomDn = treble ? TREBLE_BOTTOM_DN : BASS_BOTTOM_DN
  const y = bottomY - (dn - bottomDn) * HALF
  const color = style.color ?? INK
  const stem = style.stem ?? true

  // Lignes supplementaires, au-dessous puis au-dessus de la portee
  ctx.strokeStyle = color
  ctx.lineWidth = 1
  for (let d = bottomDn - 2; d >= dn; d -= 2) {
    const ly = Math.round(bottomY - (d - bottomDn) * HALF) + 0.5
    ctx.beginPath()
    ctx.moveTo(x - 9, ly)
    ctx.lineTo(x + 9, ly)
    ctx.stroke()
  }
  for (let d = bottomDn + 10; d <= dn; d += 2) {
    const ly = Math.round(bottomY - (d - bottomDn) * HALF) + 0.5
    ctx.beginPath()
    ctx.moveTo(x - 9, ly)
    ctx.lineTo(x + 9, ly)
    ctx.stroke()
  }

  if (sharp) {
    ctx.fillStyle = color
    ctx.textAlign = 'center'
    ctx.font = '600 14px "Segoe UI Symbol", serif'
    ctx.fillText('♯', x - 13, y + 4)
  }

  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(-0.32)
  ctx.beginPath()
  ctx.ellipse(0, 0, 6.2, 4.6, 0, 0, Math.PI * 2)
  if (style.hollow) {
    ctx.strokeStyle = color
    ctx.lineWidth = 1.8
    ctx.stroke()
  } else {
    ctx.fillStyle = color
    ctx.fill()
  }
  ctx.restore()

  if (stem) {
    const up = dn < bottomDn + 4
    const sx = up ? x + 5.8 : x - 5.8
    const sy = up ? y - 26 : y + 26
    ctx.strokeStyle = color
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(sx, up ? y - 1 : y + 1)
    ctx.lineTo(sx, sy)
    ctx.stroke()
    if (style.flag) {
      ctx.beginPath()
      ctx.moveTo(sx, sy)
      ctx.quadraticCurveTo(sx + 9, sy + (up ? 6 : -6), sx + 6, sy + (up ? 15 : -15))
      ctx.lineWidth = 2
      ctx.stroke()
    }
  }
}
