import { useEffect, useRef } from 'react'
import type { Engine, EngineSnapshot } from '../lib/engine'
import { buildLayout, keyAt, type Layout } from '../lib/layout'
import { noteName } from '../lib/song'
import { PointerNotes } from '../lib/pointerNotes'

const COLORS = {
  right: '#f0a35e',
  rightGlow: '#ffd7a8',
  left: '#5cc5e8',
  leftGlow: '#b9ecff',
  pressedOk: '#4ade80',
  pressedBad: '#f87171',
}

/** Le clavier occupe au plus 150 px, moins si la scene est basse. */
function keyboardHeight(stageHeight: number) {
  return Math.max(86, Math.min(150, stageHeight * 0.4))
}

interface Props {
  engine: Engine
  pressedRef: React.RefObject<Set<number>>
  wrongRef: React.RefObject<Set<number>>
  range: [number, number]
  lookahead: number
  showNames: boolean
  showFingers: boolean
  onSnapshot: (s: EngineSnapshot) => void
  onKeyDown: (midi: number) => void
  onKeyUp: (midi: number) => void
}

export function Stage({
  engine,
  pressedRef,
  wrongRef,
  range,
  lookahead,
  showNames,
  showFingers,
  onSnapshot,
  onKeyDown,
  onKeyUp,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layoutRef = useRef<Layout | null>(null)
  const sizeRef = useRef({ w: 0, h: 0 })
  const propsRef = useRef({ engine, range, lookahead, showNames, showFingers, onSnapshot })
  propsRef.current = { engine, range, lookahead, showNames, showFingers, onSnapshot }

  // Boucle principale : avance le moteur puis dessine.
  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastPublish = 0

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop)
      const dt = Math.min(0.1, (now - last) / 1000)
      last = now
      const p = propsRef.current
      p.engine.update(dt)

      const canvas = canvasRef.current
      if (canvas) {
        const rect = canvas.getBoundingClientRect()
        const dpr = window.devicePixelRatio || 1
        if (sizeRef.current.w !== rect.width || sizeRef.current.h !== rect.height) {
          sizeRef.current = { w: rect.width, h: rect.height }
          canvas.width = Math.round(rect.width * dpr)
          canvas.height = Math.round(rect.height * dpr)
          layoutRef.current = null
        }
        if (!layoutRef.current) {
          layoutRef.current = buildLayout(p.range[0], p.range[1], rect.width)
        }
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          draw(
            ctx,
            rect.width,
            rect.height,
            p.engine,
            layoutRef.current,
            pressedRef.current,
            wrongRef.current,
            p.lookahead,
            p.showNames,
            p.showFingers,
          )
        }
      }

      if (now - lastPublish > 60) {
        lastPublish = now
        p.onSnapshot(p.engine.snapshot())
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [pressedRef, wrongRef])

  // Le layout depend de l'etendue du clavier.
  useEffect(() => {
    layoutRef.current = null
  }, [range])

  const pointerNotes = useRef(new PointerNotes())
  const releaseRef = useRef(onKeyUp)
  releaseRef.current = onKeyUp
  useEffect(() => {
    const clear = () => pointerNotes.current.clear(note => releaseRef.current(note))
    window.addEventListener('blur', clear)
    return () => { window.removeEventListener('blur', clear); clear() }
  }, [])

  const localKey = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const layout = layoutRef.current
    if (!canvas || !layout) return null
    const rect = canvas.getBoundingClientRect()
    const kb = keyboardHeight(rect.height)
    return keyAt(layout, e.clientX - rect.left, e.clientY - rect.top, rect.height - kb, kb)
  }

  return (
    <canvas
      ref={canvasRef}
      className="stage"
      aria-label="Piano interactif : touche les notes pour jouer, glisse pour passer d’une touche à l’autre"
      onPointerDown={(e) => {
        const midi = localKey(e)
        if (midi == null) return
        e.currentTarget.setPointerCapture(e.pointerId)
        pointerNotes.current.move(e.pointerId, midi, onKeyDown, onKeyUp)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) pointerNotes.current.move(e.pointerId, localKey(e), onKeyDown, onKeyUp)
      }}
      onPointerUp={(e) => pointerNotes.current.move(e.pointerId, null, onKeyDown, onKeyUp)}
      onPointerCancel={(e) => pointerNotes.current.move(e.pointerId, null, onKeyDown, onKeyUp)}
      onLostPointerCapture={(e) => pointerNotes.current.move(e.pointerId, null, onKeyDown, onKeyUp)}
    />
  )
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function draw(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  engine: Engine,
  layout: Layout,
  pressed: Set<number>,
  wrong: Set<number>,
  lookahead: number,
  showNames: boolean,
  showFingers: boolean,
) {
  const kbHeight = keyboardHeight(height)
  const keyboardTop = height - kbHeight
  const pxPerSec = keyboardTop / lookahead
  const time = engine.time

  ctx.clearRect(0, 0, width, height)

  // Fond + reperes verticaux (octaves)
  ctx.fillStyle = '#0d1117'
  ctx.fillRect(0, 0, width, keyboardTop)
  for (const k of layout.keys) {
    if (k.black) continue
    if (k.midi % 12 === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.06)'
      ctx.fillRect(k.x, 0, 1, keyboardTop)
    } else {
      ctx.fillStyle = 'rgba(255,255,255,0.02)'
      ctx.fillRect(k.x, 0, 1, keyboardTop)
    }
  }

  const targets = new Set(engine.upcomingTargets())
  const satisfied = engine.satisfiedNotes()

  // Notes qui tombent
  for (const n of engine.song.notes) {
    const dtStart = n.time - time
    if (dtStart > lookahead) break
    if (n.time + n.duration < time - 0.15) continue
    const key = layout.byMidi.get(n.midi)
    if (!key) continue

    const h = Math.max(10, n.duration * pxPerSec)
    const y = keyboardTop - dtStart * pxPerSec - h
    const inset = key.black ? 2 : 3
    const x = key.x + inset
    const w = key.w - inset * 2

    const base = n.hand === 'right' ? COLORS.right : COLORS.left
    // La main jouee par l'application reste visible mais en retrait : sinon un
    // debutant ne sait pas quelles notes sont pour lui.
    const mine = engine.mode === 'listen' || engine.hand === 'both' || n.hand === engine.hand
    const isTarget = mine && engine.waiting && targets.has(n.midi) && Math.abs(dtStart) < 0.08
    const done = n.time + n.duration < time

    ctx.save()
    if (isTarget) {
      ctx.shadowColor = n.hand === 'right' ? COLORS.rightGlow : COLORS.leftGlow
      ctx.shadowBlur = 22
    }
    ctx.globalAlpha = (done ? 0.25 : 1) * (mine ? 1 : 0.3)
    // Vert des que la note est validee, y compris jouee un peu en avance.
    const credited = satisfied.has(n.midi) && targets.has(n.midi) && dtStart > -0.08 && dtStart < 0.6
    ctx.fillStyle = credited ? COLORS.pressedOk : base
    roundRect(ctx, x, y, w, h, 6)
    ctx.fill()
    ctx.globalAlpha = (done ? 0.2 : 0.5) * (mine ? 1 : 0.3)
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.restore()

    if (showNames && mine && h > 18 && w > 22) {
      ctx.fillStyle = 'rgba(20,20,20,0.75)'
      ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(noteName(n.midi), x + w / 2, y + h - 6)
    }

    // Doigte suggere, dans une pastille en haut du bloc.
    if (showFingers && mine && n.finger && h > 14 && w > 16) {
      const cx = x + w / 2
      const cy = y + 10
      ctx.beginPath()
      ctx.arc(cx, cy, 7.5, 0, Math.PI * 2)
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      ctx.fill()
      ctx.fillStyle = '#1f2937'
      ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(String(n.finger), cx, cy + 0.5)
      ctx.textBaseline = 'alphabetic'
    }
  }

  // Ligne de frappe
  const grad = ctx.createLinearGradient(0, keyboardTop - 40, 0, keyboardTop)
  grad.addColorStop(0, 'rgba(255,255,255,0)')
  grad.addColorStop(1, 'rgba(255,255,255,0.10)')
  ctx.fillStyle = grad
  ctx.fillRect(0, keyboardTop - 40, width, 40)
  ctx.fillStyle = engine.waiting ? 'rgba(250,204,21,0.9)' : 'rgba(255,255,255,0.35)'
  ctx.fillRect(0, keyboardTop - 2, width, 2)

  drawKeyboard(ctx, width, keyboardTop, kbHeight, layout, pressed, wrong, targets, engine.waiting, showNames)
}

function drawKeyboard(
  ctx: CanvasRenderingContext2D,
  width: number,
  top: number,
  h: number,
  layout: Layout,
  pressed: Set<number>,
  wrong: Set<number>,
  targets: Set<number>,
  waiting: boolean,
  showNames: boolean,
) {
  const blackH = h * 0.62

  ctx.fillStyle = '#1a1f27'
  ctx.fillRect(0, top, width, h)

  // Blanches
  for (const k of layout.keys) {
    if (k.black) continue
    const isTarget = waiting && targets.has(k.midi)
    let fill = '#f6f4ef'
    if (pressed.has(k.midi)) fill = wrong.has(k.midi) ? COLORS.pressedBad : COLORS.pressedOk
    else if (isTarget) fill = COLORS.rightGlow
    ctx.fillStyle = fill
    roundRect(ctx, k.x + 1, top + 2, k.w - 2, h - 4, 4)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'
    ctx.lineWidth = 1
    ctx.stroke()

    if (showNames && k.midi % 12 === 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)'
      ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(noteName(k.midi), k.x + k.w / 2, top + h - 10)
    }
  }

  // Noires (par-dessus)
  for (const k of layout.keys) {
    if (!k.black) continue
    const isTarget = waiting && targets.has(k.midi)
    let fill = '#20242c'
    if (pressed.has(k.midi)) fill = wrong.has(k.midi) ? COLORS.pressedBad : COLORS.pressedOk
    else if (isTarget) fill = '#b98b4a'
    ctx.fillStyle = fill
    roundRect(ctx, k.x, top + 2, k.w, blackH, 3)
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'
    ctx.stroke()
  }
}
