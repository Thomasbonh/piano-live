import { useEffect, useMemo, useRef, useState } from 'react'
import type { Engine, EngineSnapshot, HandFilter, PlayMode } from '../lib/engine'
import { guidedPassages } from '../lib/guided'
import { synth } from '../lib/synth'
import { buildChords } from '../lib/song'
import { guideAdvice, guideKey, loadGuideProgress, saveGuideProgress } from '../lib/guideProgress'
import { rhythmAdvice, type AttemptEvent } from '../lib/attempt'
import { AttemptComparison, type Comparison } from './AttemptComparison'

type Props = { engine: Engine; snapshot: EngineSnapshot; onConfigure: (mode: PlayMode, hand: HandFilter, speed: number) => void; onClose: () => void }
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`

export function GuidedPractice({ engine, snapshot, onConfigure, onClose }: Props) {
  const song = engine.song
  const passages = useMemo(() => guidedPassages(song), [song])
  const storageKey = useMemo(() => guideKey(song), [song])
  const [savedProgress] = useState(() => loadGuideProgress(storageKey, passages.length))
  const [index, setIndex] = useState(savedProgress.index)
  const [step, setStep] = useState(savedProgress.step)
  const [result, setResult] = useState<string | null>(null)
  const [done, setDone] = useState(savedProgress.done)
  const [unlocked, setUnlocked] = useState(savedProgress.unlocked)
  const [saveFailed, setSaveFailed] = useState(false)
  const [advice, setAdvice] = useState<string | null>(null)
  const [assessmentComplete, setAssessmentComplete] = useState(false)
  const [slow, setSlow] = useState(false)
  const [take, setTake] = useState<Comparison | null>(null)
  const previousMetronome = useRef(engine.metronome)
  const initial = useRef({ mode: engine.mode, hand: engine.hand, speed: engine.speed })
  const appliedSpeed = useRef<number | null>(null)
  const chosenSpeed = useRef<number | null>(null)
  const wasAssessment = useRef(false)
  const previousCountIn = useRef(engine.countInEnabled)
  const configure = useRef(onConfigure)
  configure.current = onConfigure
  const passage = passages[index]
  const steps = useMemo(() => {
    const notes = song.notes.filter(n => passage && n.time >= passage.start && n.time < passage.end)
    const hands = (['right', 'left'] as const).filter(h => notes.some(n => n.hand === h))
    return [{ label: 'Écouter', hand: 'both' as HandFilter, mode: 'listen' as PlayMode },
      ...hands.map(h => ({ label: h === 'right' ? 'Main droite' : 'Main gauche', hand: h as HandFilter, mode: 'wait' as PlayMode })),
      ...(hands.length === 2 ? [{ label: 'Deux mains', hand: 'both' as HandFilter, mode: 'wait' as PlayMode }] : []),
      { label: index === 0 ? 'Test au tempo original' : `Enchaîner 1 → ${index + 1}`, hand: 'both' as HandFilter, mode: 'flow' as PlayMode }]
  }, [song, passage, index])
  const current = steps[Math.min(step, steps.length - 1)]
  const assessment = current.mode === 'flow'
  const expected = useMemo(() => passage ? buildChords(song.notes).filter(c => c.time >= (slow ? passage.start : passages[0].start) && c.time < passage.end).reduce((total, c) => total + c.midis.length, 0) : 0, [song, passage, passages, slow])
  const attempted = snapshot.hits + snapshot.misses
  const accuracy = attempted ? Math.round(snapshot.hits / attempted * 100) : 0
  const rhythm = expected ? Math.round(snapshot.timing.onTime / expected * 100) : 0
  const measured = snapshot.timing.onTime + snapshot.timing.early + snapshot.timing.late

  useEffect(() => {
    setSaveFailed(!saveGuideProgress(storageKey, { index, step, unlocked, done }))
  }, [storageKey, index, step, unlocked, done])

  useEffect(() => {
    return () => {
      engine.onPassageEnd = null
      engine.attempt.reset(false)
      engine.metronome = previousMetronome.current
      engine.pause()
      engine.clearLoop()
      engine.countInEnabled = previousCountIn.current
      const prev = initial.current
      configure.current(prev.mode, prev.hand, prev.speed)
    }
  }, [engine])

  function prepare() {
    if (!passage) return
    // A slider/keyboard adjustment overrides the guide's defaults for the
    // rest of this course, including retries and changes of passage.
    if (!wasAssessment.current && appliedSpeed.current !== null && engine.speed !== appliedSpeed.current) {
      chosenSpeed.current = engine.speed
    }
    const nextSpeed = assessment ? (slow ? 0.65 : 1) : chosenSpeed.current ?? (current.mode === 'listen' ? 1 : 0.6)
    engine.pause()
    configure.current(current.mode, current.hand, nextSpeed)
    appliedSpeed.current = nextSpeed
    wasAssessment.current = assessment
    engine.countInEnabled = assessment || previousCountIn.current
    engine.metronome = slow && assessment ? true : previousMetronome.current
    engine.clearLoop()
    engine.setLoopStart(assessment && !slow ? passages[0].start : passage.start)
    engine.setLoopEnd(passage.end)
    engine.reset()
    engine.attempt.reset(assessment)
    setTake(null)
    setResult(null)
    setAdvice(null)
    setAssessmentComplete(unlocked > index)
  }

  useEffect(() => {
    if (done) { engine.pause(); engine.onPassageEnd = null; engine.clearLoop(); return }
    prepare()
    engine.onPassageEnd = () => {
      setAdvice(guideAdvice(current.mode, engine.hits, engine.misses, engine.timing.onTime, expected))
      if (assessment) {
        const start = slow ? passage.start : passages[0].start
        const duration = Math.max(engine.attempt.elapsed, (passage.end - start) / engine.speed)
        const model: AttemptEvent[] = song.notes.filter(n => n.time >= start && n.time < passage.end).flatMap(n => [
          { time: (n.time - start) / engine.speed, midi: n.midi, velocity: n.velocity, down: true },
          { time: (Math.min(passage.end, n.time + n.duration) - start) / engine.speed, midi: n.midi, velocity: 0, down: false },
        ])
        setTake({ events: [...engine.attempt.events], model: model.sort((a, b) => a.time - b.time), duration, speed: engine.speed })
        const detail = rhythmAdvice(engine.timing.early, engine.timing.late)
        if (engine.hits > 0 && detail) setAdvice(`${guideAdvice(current.mode, engine.hits, engine.misses, engine.timing.onTime, expected)} ${detail}`)
        if (slow) {
          setResult('Exercice lent terminé sur ce passage. Compare les deux écoutes, puis retente l’enchaînement à 100 % quand tu es à l’aise.')
          return
        }
        const completed = engine.hits > 0 && engine.speed === 1
        setAssessmentComplete(completed)
        if (completed) setUnlocked(prev => Math.max(prev, index + 1))
        setResult(completed
          ? 'Enchaînement terminé au tempo original. Consulte ton bilan : tu peux recommencer pour progresser ou continuer.'
          : 'Joue les notes au piano pendant le test à 100 % pour débloquer la suite. Une simple écoute ne valide pas cette étape.')
        return
      }
      const total = engine.hits + engine.misses
      setResult(current.mode === 'listen'
        ? 'Tu connais maintenant le passage à jouer. À toi !'
        : engine.hits === 0 ? 'Aucune note validée. Recommence ce passage.'
        : engine.misses === 0 ? 'Toutes les notes trouvées sans erreur ! Passe à la suite quand tu es prêt.'
        : `${engine.hits} notes justes, ${engine.misses} erreurs (${Math.round(engine.hits / total * 100)} %). Rejoue tranquillement pour consolider.`)
    }
    return () => { engine.onPassageEnd = null }
    // Configuration changes only when navigating the guided course.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, step, engine, done, slow])

  function advance() {
    setSlow(false)
    if (assessment && !assessmentComplete) return
    engine.pause()
    if (step + 1 < steps.length) setStep(step + 1)
    else if (index + 1 < passages.length) { setIndex(index + 1); setStep(0) }
    else { setDone(true); engine.onPassageEnd = null; engine.clearLoop() }
  }

  if (!passage) return <section className="guided"><p>Ce morceau ne contient pas de notes.</p><button onClick={onClose}>Fermer</button></section>
  return <section className="guided" aria-label="Apprentissage guidé">
    <div className="guided-top"><strong>{done ? 'Parcours terminé !' : `Passage ${index + 1} sur ${passages.length} · ${clock(passage.start)} – ${clock(passage.end)}`}</strong><button onClick={onClose}>Quitter le guide</button></div>
    <small role="status">{saveFailed ? 'La sauvegarde est indisponible dans ce navigateur. Garde cette page ouverte pour conserver ta position.' : 'Position et passages débloqués sauvegardés sur ce navigateur. Tu reprendras ici à la prochaine ouverture du guide.'}</small>
    {done ? <><p>Tu as travaillé chaque passage et joué le morceau entier au tempo original.</p><button onClick={() => { setIndex(0); setStep(0); setDone(false) }}>Revoir le morceau · passages débloqués conservés</button></> : <>
      <div className="guided-actions guided-play-action">
        <button className="primary" onClick={() => { prepare(); synth.resume(); engine.play() }}>{result ? assessment && !slow ? `↻ Rejouer 1 → ${index + 1} à 100 %` : '↻ Rejouer ce passage' : slow && assessment ? '▶ Jouer ce passage à 65 %' : assessment ? '▶ Jouer l’enchaînement à 100 %' : current.mode === 'listen' ? '▶ Écouter le passage' : '▶ À moi de jouer'}</button>
      </div>
      <div className="guided-steps">{steps.map((s, i) => <button key={s.label} aria-pressed={step === i} onClick={() => { setSlow(false); setStep(i) }}>{`${i + 1}. `}{s.label}</button>)}</div>
      {slow && assessment && <p><strong>Atelier rythme · passage {index + 1} seul · 65 % · {Math.round(song.bpm * 0.65)} BPM.</strong> Métronome activé. Écoute le décompte, puis garde des espaces réguliers entre les notes. Cet exercice ne débloque pas la suite.</p>}
      {!slow && <>
      <p>{assessment ? `Joue depuis le début jusqu’à la fin du passage ${index + 1}, avec les deux mains : 100 % · ${song.bpm} BPM. Après 4 temps de décompte, la musique avance sans t’attendre. Termine cet essai avant de poursuivre ; aucun score minimum n’est exigé.` : current.mode === 'listen' ? 'Écoute ce petit passage pour découvrir comment il sonne. Tu peux ralentir avec le curseur Vitesse ; ton choix sera conservé pour la suite du guide. La lecture s’arrête à la fin.' : `Joue ${current.hand === 'both' ? 'avec les deux mains' : current.hand === 'right' ? 'la main droite' : 'la main gauche'}. Le morceau attend chaque bonne note. Prends tout ton temps.`}</p>
      </>}
      {assessment && <div className="guided-metrics" aria-label={slow ? 'Comparaison au tempo de travail' : 'Comparaison au tempo original'}>
        <div><strong>{attempted ? `${accuracy} %` : '—'}</strong><span>Bonnes touches</span><small>{snapshot.hits} justes · {snapshot.misses} erreurs</small></div>
        <div><strong>{attempted ? `${rhythm} %` : '—'}</strong><span>Notes au bon moment</span><small>{snapshot.timing.onTime} sur {expected} notes attendues (±{Math.round(90 / (slow ? 0.65 : 1))} ms)</small></div>
        <div><strong>{measured ? `${Math.round(snapshot.timing.averageAbsoluteOffset * 1000 / (slow ? 0.65 : 1))} ms` : '—'}</strong><span>Écart moyen au rythme</span><small>{snapshot.timing.early} en avance · {snapshot.timing.late} en retard</small></div>
      </div>}
      {assessment && <small>Le bilan compare les notes et leur moment de départ au fichier du morceau. Il ne mesure pas encore la durée tenue, les nuances ou la pédale. Le pourcentage rythmique se remplit pendant le test.</small>}
      {result && <p className="guided-result" role="status">{result}</p>}
      {advice && <div className="guided-advice" role="status"><strong>Mon conseil</strong><p>{advice}</p><small>Repère indicatif : 90 % de précision et 75 % de notes au bon moment. Ce conseil ne bloque pas ta progression.</small></div>}
      {take && <AttemptComparison take={take} playing={snapshot.playing} />}
      {assessment && <div className="guided-actions"><button onClick={() => setSlow(!slow)}>{slow ? 'Revenir au test à 100 %' : 'Travailler le rythme de ce passage à 65 %'}</button></div>}
      <div className="guided-actions">
      <button disabled={assessment && !assessmentComplete} onClick={advance}>{step + 1 < steps.length ? 'Étape suivante →' : index + 1 < passages.length ? 'Passage suivant →' : 'Terminer le parcours'}</button>
      <label>Aller au passage <select value={index} onChange={e => { setSlow(false); setIndex(Number(e.target.value)); setStep(0) }}>{passages.map((p, i) => <option key={p.start} value={i} disabled={i > unlocked}>{i + 1} · {clock(p.start)}{i > unlocked ? ' · à débloquer' : ''}</option>)}</select></label></div>
      <small>Avant chaque nouveau passage, enchaîne tout ce que tu as appris à 100 %. Ta vitesse personnelle reste conservée pour les étapes d’apprentissage.</small>
    </>}
  </section>
}
