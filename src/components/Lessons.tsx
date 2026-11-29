import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { checkStep, LESSONS, type Drill, type Lesson } from '../lib/lessons'
import { noteName } from '../lib/song'
import { MiniKeyboard } from './MiniKeyboard'
import { Staff } from './Staff'

/** Ecran "Cours" : lecon expliquee puis exercice valide au piano. */

type Feedback = 'idle' | 'ok' | 'wrong' | 'done'

interface Props {
  /** S'abonne aux notes du piano ; retourne la fonction de desabonnement. */
  subscribe: (cb: (midi: number, on: boolean) => void) => () => void
  pressedRef: React.RefObject<Set<number>>
  pressed: number[]
  onPress: (midi: number) => void
  onRelease: (midi: number) => void
  done: string[]
  onLessonDone: (id: string) => void
}

function drillRange(drill: Drill): [number, number] {
  const midis = drill.steps.flatMap((s) => s.midis)
  const lo = Math.max(21, Math.floor((Math.min(...midis) - 2) / 12) * 12)
  const hi = Math.min(108, Math.ceil((Math.max(...midis) + 3) / 12) * 12)
  return [lo, hi]
}

export function Lessons({ subscribe, pressedRef, pressed, onPress, onRelease, done, onLessonDone }: Props) {
  const firstUndone = LESSONS.findIndex((l) => !done.includes(l.id))
  const [lessonId, setLessonId] = useState(LESSONS[firstUndone >= 0 ? firstUndone : 0].id)
  const lesson = LESSONS.find((l) => l.id === lessonId) as Lesson
  const [stepIndex, setStepIndex] = useState(0)
  const [feedback, setFeedback] = useState<Feedback>('idle')
  const [wrongNotes, setWrongNotes] = useState<number[]>([])
  const [errors, setErrors] = useState(0)

  const step = lesson.drill.steps[Math.min(stepIndex, lesson.drill.steps.length - 1)]
  const finished = stepIndex >= lesson.drill.steps.length

  // Etat de la machine de validation, hors rendu pour rester stable.
  const releaseRef = useRef(onRelease)
  releaseRef.current = onRelease
  const stateRef = useRef({ stepIndex: 0, armed: true, finished: false })
  stateRef.current.stepIndex = stepIndex
  stateRef.current.finished = finished

  const restart = useCallback(() => {
    setStepIndex(0)
    setFeedback('idle')
    setWrongNotes([])
    setErrors(0)
    // On repart clavier vide : une note restee coincee (touche verrouillee a la
    // souris, note MIDI jamais relachee) bloquerait sinon toute validation.
    for (const m of [...(pressedRef.current ?? [])]) releaseRef.current(m)
    stateRef.current.armed = true
  }, [pressedRef])

  useEffect(() => {
    restart()
  }, [lessonId, restart])

  const handleNote = useCallback(
    (midi: number, on: boolean) => {
      const state = stateRef.current
      const held = pressedRef.current ?? new Set<number>()

      if (!on) {
        // On se rearme des que les mains ont quitte le clavier.
        if (held.size === 0) {
          state.armed = true
          setWrongNotes([])
          setFeedback((f) => (f === 'wrong' ? 'idle' : f))
        }
        return
      }
      if (state.finished || !state.armed) return

      const current = LESSONS.find((l) => l.id === lessonId)!.drill.steps[state.stepIndex]
      if (!current) return
      const result = checkStep(current, held)

      if (result === 'ok') {
        state.armed = false
        setFeedback('ok')
        setWrongNotes([])
        const next = state.stepIndex + 1
        window.setTimeout(() => {
          setStepIndex(next)
          setFeedback(next >= LESSONS.find((l) => l.id === lessonId)!.drill.steps.length ? 'done' : 'idle')
        }, 420)
      } else if (result === 'wrong') {
        const extra = [...held].filter((m) => !current.midis.includes(m))
        setFeedback('wrong')
        setWrongNotes(extra)
        setErrors((e) => e + 1)
        // Sinon une touche fausse cliquee a la souris resterait enfoncee et
        // empecherait toute validation ensuite.
        window.setTimeout(() => {
          for (const m of extra) releaseRef.current(m)
        }, 500)
      }
    },
    [lessonId, pressedRef],
  )

  useEffect(() => subscribe(handleNote), [subscribe, handleNote])

  useEffect(() => {
    if (finished && !done.includes(lesson.id)) onLessonDone(lesson.id)
  }, [finished, lesson.id, done, onLessonDone])

  const range = useMemo(() => drillRange(lesson.drill), [lesson])
  const nextLesson = LESSONS[LESSONS.findIndex((l) => l.id === lessonId) + 1]

  const revealTargets = lesson.drill.reveal || feedback === 'ok' || feedback === 'wrong'
  const highlight = revealTargets && !finished ? step.midis.map((m) => ({ midi: m, label: noteName(m) })) : []

  return (
    <div className="lessons">
      <aside className="lesson-list">
        <h2>Cours</h2>
        <p className="lesson-list-hint">
          {done.length} / {LESSONS.length} terminees
        </p>
        <ol>
          {LESSONS.map((l) => (
            <li key={l.id}>
              <button className={l.id === lessonId ? 'active' : ''} onClick={() => setLessonId(l.id)}>
                <span className={done.includes(l.id) ? 'tick done' : 'tick'}>{done.includes(l.id) ? '✓' : ''}</span>
                {l.title}
              </button>
            </li>
          ))}
        </ol>
      </aside>

      <section className="lesson-body">
        <div className="lesson-scroll">
        <header className="lesson-head">
          <h2>{lesson.title}</h2>
          <p>{lesson.goal}</p>
        </header>

        <div className="lesson-cards">
          {lesson.cards.map((card, i) => (
            <article key={i} className="lesson-card">
              <p>{card.text}</p>
              {card.keyboard && (
                <MiniKeyboard range={card.keyboard.range} highlight={card.keyboard.highlight} pressed={pressed} />
              )}
              {card.staff && (
                <Staff
                  clef={card.staff.clef}
                  notes={card.staff.notes}
                  caption={card.staff.caption}
                  stacked={card.staff.notes.length > 1 && card.staff.notes.every((n) => !n.label)}
                />
              )}
            </article>
          ))}
        </div>
        </div>

        <div className={`drill ${feedback}`}>
          <div className="drill-head">
            <div>
              <span className="drill-tag">Exercice</span>
              <p>{lesson.drill.instruction}</p>
            </div>
            <div className="drill-progress">
              {finished ? 'termine' : `${stepIndex + 1} / ${lesson.drill.steps.length}`}
              {errors > 0 && <span className="drill-errors">{errors} erreur{errors > 1 ? 's' : ''}</span>}
            </div>
          </div>

          {finished ? (
            <div className="drill-done">
              <strong>Lecon terminee.</strong>{' '}
              {errors === 0 ? 'Aucune erreur, tu peux enchainer.' : 'Refais-la une fois pour consolider.'}
              <div className="drill-actions">
                <button onClick={restart}>Recommencer</button>
                {nextLesson && (
                  <button className="primary" onClick={() => setLessonId(nextLesson.id)}>
                    Lecon suivante →
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              <p className="drill-target">
                {lesson.drill.reveal || feedback === 'ok' ? step.label : 'Lis la note sur la portee'}
                {feedback === 'ok' && <span className="drill-ok"> ✓</span>}
                {feedback === 'wrong' && <span className="drill-bad"> — pas celle-ci, reessaie</span>}
              </p>

              {(lesson.drill.show === 'staff' || lesson.drill.show === 'both') && (
                <Staff
                  clef={lesson.drill.clef ?? 'treble'}
                  notes={step.midis.map((m) => ({ midi: m }))}
                  stacked={step.midis.length > 1}
                />
              )}
              {/* Le clavier reste affiche meme en lecture : c'est la surface de
                  saisie de ceux qui n'ont pas de piano branche. Seul le
                  surlignage de la reponse depend du mode de l'exercice. */}
              <MiniKeyboard
                range={range}
                highlight={highlight}
                pressed={pressed}
                wrong={wrongNotes}
                onPress={onPress}
                onRelease={onRelease}
                latch={step.midis.length > 1}
                stepKey={`${lesson.id}-${stepIndex}`}
              />
            </>
          )}
        </div>
      </section>
    </div>
  )
}
