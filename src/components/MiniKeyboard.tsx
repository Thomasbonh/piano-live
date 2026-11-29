import { useEffect, useRef, useState } from 'react'
import { buildLayout, keyAt } from '../lib/layout'
import type { Tone } from '../lib/lessons'

/**
 * Clavier compact pour les illustrations et les exercices des cours :
 * met en evidence des touches, affiche les touches enfoncees, et se joue
 * aussi a la souris pour ceux qui n'ont pas encore branche leur piano.
 */

const HEIGHT = 116
/** Au-dela, les touches d'une illustration d'une octave deviennent enormes. */
const MAX_WHITE_WIDTH = 46

export interface KeyHighlight {
  midi: number
  label?: string
  tone?: Tone
}

interface Props {
  range: [number, number]
  highlight?: KeyHighlight[]
  pressed?: number[]
  /** Touches jouees a tort (affichees en rouge). */
  wrong?: number[]
  onPress?: (midi: number) => void
  onRelease?: (midi: number) => void
  /**
   * Mode accord : un clic enfonce la touche et la laisse enfoncee (impossible
   * de cliquer 3 touches a la fois a la souris). Un 2e clic la relache.
   */
  latch?: boolean
  /** Changer cette valeur relache les touches verrouillees (etape suivante). */
  stepKey?: string | number
}

const COLORS = {
  primary: '#e8a15c',
  secondary: '#9ec9dd',
  pressed: '#4ade80',
  wrong: '#f87171',
}

export function MiniKeyboard({
  range,
  highlight = [],
  pressed = [],
  wrong = [],
  onPress,
  onRelease,
  latch = false,
  stepKey,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [available, setAvailable] = useState(0)
  const heldRef = useRef<number | null>(null)
  const latchedRef = useRef(new Set<number>())
  const releaseRef = useRef(onRelease)
  releaseRef.current = onRelease

  // Changement d'etape (ou sortie du mode accord) : on relache tout.
  useEffect(() => {
    if (latchedRef.current.size === 0) return
    for (const m of latchedRef.current) releaseRef.current?.(m)
    latchedRef.current.clear()
  }, [stepKey, latch])

  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const measure = () => setAvailable(wrap.getBoundingClientRect().width)
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  // Un clavier d'une seule octave ne doit pas s'etaler sur toute la largeur.
  let whiteCount = 0
  for (let m = range[0]; m <= range[1]; m++) if (![1, 3, 6, 8, 10].includes(m % 12)) whiteCount++
  const width = Math.min(available, whiteCount * MAX_WHITE_WIDTH)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || width === 0) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(width * dpr)
    canvas.height = Math.round(HEIGHT * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const layout = buildLayout(range[0], range[1], width)
    const marks = new Map(highlight.map((h) => [h.midi, h]))
    const held = new Set(pressed)
    const bad = new Set(wrong)
    const blackH = HEIGHT * 0.62

    ctx.clearRect(0, 0, width, HEIGHT)

    for (const key of layout.keys) {
      if (key.black) continue
      const mark = marks.get(key.midi)
      let fill = '#f6f4ef'
      if (bad.has(key.midi)) fill = COLORS.wrong
      else if (held.has(key.midi)) fill = COLORS.pressed
      else if (mark) fill = mark.tone === 'secondary' ? COLORS.secondary : COLORS.primary
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.roundRect(key.x + 1, 1, key.w - 2, HEIGHT - 2, 4)
      ctx.fill()
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'
      ctx.lineWidth = 1
      ctx.stroke()
      if (mark?.label) {
        ctx.fillStyle = '#1f2937'
        ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(mark.label, key.x + key.w / 2, HEIGHT - 10)
      }
    }

    for (const key of layout.keys) {
      if (!key.black) continue
      const mark = marks.get(key.midi)
      let fill = '#20242c'
      if (bad.has(key.midi)) fill = COLORS.wrong
      else if (held.has(key.midi)) fill = COLORS.pressed
      else if (mark) fill = mark.tone === 'secondary' ? '#5b8ea3' : '#b0762f'
      ctx.fillStyle = fill
      ctx.beginPath()
      ctx.roundRect(key.x, 1, key.w, blackH, 3)
      ctx.fill()
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'
      ctx.stroke()
      if (mark?.label) {
        ctx.fillStyle = '#f8fafc'
        ctx.font = '600 9px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(mark.label, key.x + key.w / 2, blackH - 8)
      }
    }
  }, [width, range, highlight, pressed, wrong])

  const midiAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas || width === 0) return null
    const rect = canvas.getBoundingClientRect()
    const layout = buildLayout(range[0], range[1], width)
    return keyAt(layout, clientX - rect.left, clientY - rect.top, 0, HEIGHT)
  }

  return (
    <div className="mini-keyboard-wrap" ref={wrapRef}>
    <canvas
      ref={canvasRef}
      className="mini-keyboard"
      style={{ height: HEIGHT, width: width || undefined }}
      onPointerDown={(e) => {
        const midi = midiAt(e.clientX, e.clientY)
        if (midi == null) return
        if (latch) {
          if (latchedRef.current.delete(midi)) onRelease?.(midi)
          else {
            latchedRef.current.add(midi)
            onPress?.(midi)
          }
          return
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          /* pointeur deja relache : sans importance */
        }
        heldRef.current = midi
        onPress?.(midi)
      }}
      onPointerUp={() => {
        if (heldRef.current != null) onRelease?.(heldRef.current)
        heldRef.current = null
      }}
      onPointerCancel={() => {
        if (heldRef.current != null) onRelease?.(heldRef.current)
        heldRef.current = null
      }}
    />
    </div>
  )
}
