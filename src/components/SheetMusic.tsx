import { useEffect, useRef } from 'react'
import type { Engine } from '../lib/engine'
import { ACTIVE, drawClef, drawNoteHead, INK, LINE_GAP, PAPER, PAST, staffLines } from '../lib/notation'

/**
 * Portee simplifiee (cle de sol + cle de fa) qui defile horizontalement, et sur
 * laquelle on selectionne le passage a travailler en boucle.
 * Ce n'est pas une gravure complete : pas de silences, ni de ligatures, ni
 * d'armure — des tetes de notes placees au bon degre, avec alterations,
 * lignes supplementaires, hampes et barres de mesure.
 */

const TREBLE_BOTTOM = 66 // ligne du Mi3 (E4)
const BASS_BOTTOM = 136 // ligne du Sol1 (G2)
const HEIGHT = 178
const PX_PER_BEAT = 120

interface Props {
  engine: Engine
  /** Appele quand la selection modifie la boucle (pour rafraichir les controles). */
  onLoopChange: () => void
}

/** Geometrie du dernier rendu, pour convertir un x d'ecran en temps. */
interface Geometry {
  playheadX: number
  pxPerSec: number
  clefWidth: number
  time: number
}

interface Drag {
  from: number
  to: number
  moved: boolean
  startX: number
}

export function SheetMusic({ engine, onLoopChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const engineRef = useRef(engine)
  engineRef.current = engine
  const geometryRef = useRef<Geometry | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const lastClickRef = useRef(0)

  const timeAt = (clientX: number): number | null => {
    const canvas = canvasRef.current
    const geo = geometryRef.current
    if (!canvas || !geo) return null
    const x = clientX - canvas.getBoundingClientRect().left
    if (x < geo.clefWidth) return null
    return Math.max(0, geo.time + (x - geo.playheadX) / geo.pxPerSec)
  }

  /** Aligne sur le temps (la pulsation) le plus proche. */
  const snap = (t: number) => {
    const beat = 60 / engineRef.current.song.bpm
    return Math.max(0, Math.min(Math.round(t / beat) * beat, engineRef.current.song.duration))
  }

  const commitDrag = () => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag) return
    const engine = engineRef.current
    if (!drag.moved) {
      // Le 2e clic d'un double-clic efface la boucle : il ne doit pas deplacer
      // la lecture en plus (pointerup ne renseigne pas `detail`, d'ou le delai).
      const now = performance.now()
      const isSecondClick = now - lastClickRef.current < 350
      lastClickRef.current = now
      if (isSecondClick) return
      engine.seek(snap(drag.from))
      onLoopChange()
      return
    }
    const beat = 60 / engine.song.bpm
    const start = snap(Math.min(drag.from, drag.to))
    let end = snap(Math.max(drag.from, drag.to))
    if (end - start < beat) end = Math.min(start + beat, engine.song.duration)
    engine.clearLoop()
    engine.setLoopStart(start)
    engine.setLoopEnd(end)
    engine.seek(start)
    onLoopChange()
  }

  useEffect(() => {
    let raf = 0
    let size = { w: 0, h: 0 }
    const loop = () => {
      raf = requestAnimationFrame(loop)
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const dpr = window.devicePixelRatio || 1
      if (size.w !== rect.width || size.h !== rect.height) {
        size = { w: rect.width, h: rect.height }
        canvas.width = Math.round(rect.width * dpr)
        canvas.height = Math.round(rect.height * dpr)
      }
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      geometryRef.current = draw(ctx, rect.width, rect.height, engineRef.current, dragRef.current)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="sheet"
      style={{ height: HEIGHT }}
      title="Glisse pour selectionner un passage a boucler, clique pour te deplacer, double-clique pour effacer"
      onPointerDown={(e) => {
        const t = timeAt(e.clientX)
        if (t === null) return
        e.currentTarget.setPointerCapture(e.pointerId)
        dragRef.current = { from: t, to: t, moved: false, startX: e.clientX }
      }}
      onPointerMove={(e) => {
        const drag = dragRef.current
        if (!drag) return
        const t = timeAt(e.clientX)
        if (t === null) return
        drag.to = t
        if (Math.abs(e.clientX - drag.startX) > 5) drag.moved = true
      }}
      onPointerUp={commitDrag}
      onPointerCancel={() => {
        dragRef.current = null
      }}
      onDoubleClick={() => {
        engineRef.current.clearLoop()
        onLoopChange()
      }}
    />
  )
}

function draw(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  engine: Engine,
  drag: Drag | null,
): Geometry {
  const song = engine.song
  const time = engine.time
  const pxPerSec = (PX_PER_BEAT * song.bpm) / 60
  const playheadX = Math.round(width * 0.25)
  const clefWidth = 44
  const xOf = (t: number) => playheadX + (t - time) * pxPerSec

  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, width, height)

  // Passage selectionne (selection en cours, sinon boucle posee)
  const region =
    drag && drag.moved
      ? { a: Math.min(drag.from, drag.to), b: Math.max(drag.from, drag.to), live: true }
      : engine.loopStart !== null && engine.loopEnd !== null
        ? { a: engine.loopStart, b: engine.loopEnd, live: engine.loopEnabled }
        : null

  if (region) {
    const x1 = Math.max(clefWidth, xOf(region.a))
    const x2 = Math.min(width, xOf(region.b))
    const top = 6
    const bottom = BASS_BOTTOM + 16
    if (x2 > clefWidth && x1 < width) {
      ctx.fillStyle = region.live ? 'rgba(240, 178, 44, 0.20)' : 'rgba(120, 128, 140, 0.16)'
      ctx.fillRect(x1, top, x2 - x1, bottom - top)
      ctx.strokeStyle = region.live ? '#d99327' : '#9aa1ab'
      ctx.lineWidth = 2
      for (const [t, label] of [
        [region.a, 'A'],
        [region.b, 'B'],
      ] as [number, string][]) {
        const x = xOf(t)
        if (x < clefWidth || x > width) continue
        ctx.beginPath()
        ctx.moveTo(x, top)
        ctx.lineTo(x, bottom)
        ctx.stroke()
        ctx.fillStyle = region.live ? '#d99327' : '#9aa1ab'
        ctx.fillRect(label === 'A' ? x : x - 15, top, 15, 14)
        ctx.fillStyle = PAPER
        ctx.font = '700 10px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(label, label === 'A' ? x + 7.5 : x - 7.5, top + 10.5)
      }
    }
  }

  // Barres de mesure (4/4 suppose faute d'indication dans la source).
  const barSec = (60 / song.bpm) * 4
  const firstBar = Math.floor((time - playheadX / pxPerSec) / barSec)
  const lastBar = Math.ceil((time + (width - playheadX) / pxPerSec) / barSec)
  ctx.strokeStyle = 'rgba(35,42,51,0.35)'
  ctx.lineWidth = 1
  for (let b = firstBar; b <= lastBar; b++) {
    const x = Math.round(xOf(b * barSec)) + 0.5
    if (x < clefWidth || x > width) continue
    ctx.beginPath()
    ctx.moveTo(x, TREBLE_BOTTOM - 4 * LINE_GAP)
    ctx.lineTo(x, BASS_BOTTOM)
    ctx.stroke()
  }

  staffLines(ctx, clefWidth, width, TREBLE_BOTTOM)
  staffLines(ctx, clefWidth, width, BASS_BOTTOM)

  // Notes
  ctx.save()
  ctx.beginPath()
  ctx.rect(clefWidth, 0, width - clefWidth, height)
  ctx.clip()
  for (const n of song.notes) {
    const x = xOf(n.time)
    if (x < clefWidth - 30) continue
    if (x > width + 20) break
    drawNote(ctx, x, n.midi, n.hand === 'right', n.duration, song.bpm, time - n.time, n.finger)
  }
  ctx.restore()

  // Tete de lecture
  ctx.strokeStyle = ACTIVE
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(playheadX + 0.5, TREBLE_BOTTOM - 4 * LINE_GAP - 12)
  ctx.lineTo(playheadX + 0.5, BASS_BOTTOM + 12)
  ctx.stroke()

  // Cles (bandeau opaque pour masquer les notes qui defilent dessous)
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, clefWidth, height)
  drawClef(ctx, clefWidth / 2, TREBLE_BOTTOM, true)
  drawClef(ctx, clefWidth / 2, BASS_BOTTOM, false)

  return { playheadX, pxPerSec, clefWidth, time }
}

/** Adapte une note du morceau au dessin generique de [notation]. */
function drawNote(
  ctx: CanvasRenderingContext2D,
  x: number,
  midi: number,
  treble: boolean,
  duration: number,
  bpm: number,
  elapsed: number,
  finger?: number,
) {
  const beats = duration / (60 / bpm)
  const bottom = treble ? TREBLE_BOTTOM : BASS_BOTTOM
  const color = elapsed > 0.05 ? PAST : Math.abs(elapsed) <= 0.05 ? ACTIVE : INK
  drawNoteHead(ctx, x, midi, treble, bottom, {
    color,
    hollow: beats >= 1.8,
    stem: beats < 3.8,
  })

  // Doigte : au-dessus de la portee pour la main droite, au-dessous pour la gauche.
  if (finger) {
    ctx.fillStyle = color
    ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(String(finger), x, treble ? bottom - 4 * LINE_GAP - 8 : bottom + 16)
  }
}
