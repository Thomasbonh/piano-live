import { isBlackKey } from './song'

export interface KeyRect {
  midi: number
  x: number
  w: number
  black: boolean
}

export interface Layout {
  keys: KeyRect[]
  byMidi: Map<number, KeyRect>
  whiteWidth: number
}

export function buildLayout(min: number, max: number, width: number): Layout {
  let whiteCount = 0
  for (let m = min; m <= max; m++) if (!isBlackKey(m)) whiteCount++
  const whiteWidth = width / Math.max(1, whiteCount)
  const blackWidth = whiteWidth * 0.62

  const keys: KeyRect[] = []
  let wi = 0
  for (let m = min; m <= max; m++) {
    if (isBlackKey(m)) {
      keys.push({ midi: m, x: wi * whiteWidth - blackWidth / 2, w: blackWidth, black: true })
    } else {
      keys.push({ midi: m, x: wi * whiteWidth, w: whiteWidth, black: false })
      wi++
    }
  }
  const byMidi = new Map(keys.map((k) => [k.midi, k]))
  return { keys, byMidi, whiteWidth }
}

/** Touche situee sous le point (x, y) dans la zone clavier. */
export function keyAt(layout: Layout, x: number, y: number, keyboardTop: number, keyboardHeight: number): number | null {
  if (y < keyboardTop) return null
  const blackHeight = keyboardHeight * 0.62
  if (y < keyboardTop + blackHeight) {
    for (const k of layout.keys) {
      if (k.black && x >= k.x && x <= k.x + k.w) return k.midi
    }
  }
  for (const k of layout.keys) {
    if (!k.black && x >= k.x && x <= k.x + k.w) return k.midi
  }
  return null
}
