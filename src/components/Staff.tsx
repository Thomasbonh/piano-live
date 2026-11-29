import { useEffect, useRef, useState } from 'react'
import type { NoteFigure } from '../lib/lessons'
import { ACTIVE, drawClef, drawNoteHead, INK, LINE_GAP, PAPER, staffLines } from '../lib/notation'

/** Portee statique : une suite de notes espacees regulierement, avec legendes. */

const BOTTOM_Y = 74
const HEIGHT = 140
const CLEF_WIDTH = 46

export interface StaffNote {
  midi: number
  label?: string
  figure?: NoteFigure
}

interface Props {
  clef: 'treble' | 'bass'
  notes: StaffNote[]
  caption?: string
  /** Note mise en avant (exercice en cours). */
  activeIndex?: number
  /** Empile les notes au meme endroit (accord) au lieu de les aligner. */
  stacked?: boolean
}

const FIGURE_STYLE: Record<NoteFigure, { hollow: boolean; stem: boolean; flag: boolean }> = {
  whole: { hollow: true, stem: false, flag: false },
  half: { hollow: true, stem: true, flag: false },
  quarter: { hollow: false, stem: true, flag: false },
  eighth: { hollow: false, stem: true, flag: true },
}

export function Staff({ clef, notes, caption, activeIndex, stacked }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.round(rect.width * dpr)
    canvas.height = Math.round(HEIGHT * dpr)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const width = rect.width
    ctx.fillStyle = PAPER
    ctx.fillRect(0, 0, width, HEIGHT)
    staffLines(ctx, CLEF_WIDTH, width - 8, BOTTOM_Y)
    drawClef(ctx, CLEF_WIDTH / 2 + 4, BOTTOM_Y, clef === 'treble')

    const usable = width - CLEF_WIDTH - 30
    const slots = Math.max(1, notes.length)
    notes.forEach((note, i) => {
      const x = stacked ? CLEF_WIDTH + usable / 2 : CLEF_WIDTH + 24 + (usable * (i + 0.5)) / slots - 12
      const figure = FIGURE_STYLE[note.figure ?? 'quarter']
      drawNoteHead(ctx, x, note.midi, clef === 'treble', BOTTOM_Y, {
        color: activeIndex === i ? ACTIVE : INK,
        hollow: figure.hollow,
        stem: figure.stem,
        flag: figure.flag,
      })
      if (note.label) {
        ctx.fillStyle = activeIndex === i ? ACTIVE : '#6b7280'
        ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText(note.label, x, BOTTOM_Y + 34)
      }
    })

    if (caption) {
      ctx.fillStyle = '#6b7280'
      ctx.font = '12px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(caption, width / 2, HEIGHT - 8)
    }
  }, [clef, notes, caption, activeIndex, stacked, tick])

  // Redessine au redimensionnement de la fenetre (la largeur change).
  useEffect(() => {
    const onResize = () => setTick((t) => t + 1)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return <canvas ref={canvasRef} className="staff-art" style={{ height: HEIGHT }} />
}

/** Hauteur de la portee statique, pour reserver la place dans les mises en page. */
export const STAFF_HEIGHT = HEIGHT
export const STAFF_LINE_GAP = LINE_GAP
