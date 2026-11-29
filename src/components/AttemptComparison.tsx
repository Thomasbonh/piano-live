import { useEffect, useRef, useState } from 'react'
import { Synth } from '../lib/synth'
import type { AttemptEvent } from '../lib/attempt'

export type Comparison = { events: AttemptEvent[]; model: AttemptEvent[]; duration: number; speed: number }

export function AttemptComparison({ take, playing }: { take: Comparison; playing: boolean }) {
  const audio = useRef<Synth | null>(null)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  const [active, setActive] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const [ready, setReady] = useState(false)
  function stop() {
    timers.current.forEach(clearTimeout)
    timers.current = []
    audio.current?.allOff()
    audio.current?.setSustain(false)
    setActive(null)
  }
  useEffect(() => {
    let mounted = true
    const piano = audio.current ?? (audio.current = new Synth())
    piano.loadPiano(state => { if (mounted) { setReady(state === 'ready'); setError(state === 'error') } })
    setReady(piano.pianoState === 'ready')
    const hide = () => { if (document.hidden) stop() }
    document.addEventListener('visibilitychange', hide)
    return () => { mounted = false; stop(); piano.dispose(); audio.current = null; document.removeEventListener('visibilitychange', hide) }
  }, [take])
  useEffect(() => { if (playing) stop() }, [playing])
  function play(model: boolean) {
    stop()
    setError(false)
    try {
      const piano = audio.current ?? (audio.current = new Synth())
      piano.resume()
      piano.loadPiano()
      setActive(model ? 'Modèle' : 'Mon essai')
      for (const e of model ? take.model : take.events) {
        timers.current.push(setTimeout(() => {
          if ('pedal' in e) piano.setSustain(e.pedal)
          else if (e.down) piano.noteOn(e.midi, e.velocity)
          else piano.noteOff(e.midi)
        }, e.time * 1000))
      }
      timers.current.push(setTimeout(stop, (take.duration + 0.3) * 1000))
    } catch { stop(); setError(true) }
  }
  return <div className="guided-advice">
    <strong>Comparer à l’oreille · même extrait à {Math.round(take.speed * 100)} %</strong>
    <p>Écoute le modèle, puis ton essai. Repère d’abord les espaces entre les notes : sont-ils aussi réguliers ?</p>
    <div className="guided-actions">
      <button disabled={playing || !ready} onClick={() => play(true)}>▶ Écouter le modèle</button>
      <button disabled={playing || !ready || !take.events.some(e => 'down' in e && e.down)} onClick={() => play(false)}>▶ Écouter mon essai</button>
      {active && <button onClick={stop}>■ Arrêter l’écoute</button>}
    </div>
    <p role="status">{error ? 'Le piano n’a pas pu être chargé. Vérifie ta connexion et relance cet exercice.' : !ready ? 'Chargement du piano…' : active ? `Écoute : ${active}` : 'Comparaison facultative, sans effet sur ton score.'}</p>
    <small>Relecture MIDI au piano de l’application, sans micro. Ton essai conserve tes attaques, relâchements, intensités et événements de pédale reçus pendant le test. Le modèle suit le fichier, sans pédale ajoutée. Dernier essai gardé uniquement pendant cette étape.</small>
  </div>
}
