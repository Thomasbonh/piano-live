import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LibraryPanel } from './components/LibraryPanel'
import { Lessons } from './components/Lessons'
import { MidiSearch } from './components/MidiSearch'
import { StatsPanel } from './components/StatsPanel'
import { LESSONS } from './lib/lessons'
import { SheetMusic } from './components/SheetMusic'
import { Stage } from './components/Stage'
import { GuidedPractice } from './components/GuidedPractice'
import { Discover } from './components/Discover'
import { useComputerKeyboard, useMidiInput } from './hooks/useMidiInput'
import { DEMO_SONGS } from './lib/demoSongs'
import { Engine, sameSnapshot, type EngineSnapshot, type HandFilter, type PlayMode } from './lib/engine'
import {
  importLibrary,
  loadLastSongTitle,
  loadLessonProgress,
  loadLibrary,
  saveLastSongTitle,
  saveLessonProgress,
  saveLibrary,
  uniqueTitle,
} from './lib/library'
import { analyseDifficulty, LEVEL_LABELS, levelStars } from './lib/difficulty'
import type { PianoState } from './lib/piano'
import { loadPrefs, savePrefs } from './lib/prefs'
import {
  addCompletion,
  addPractice,
  formatDuration,
  hardestNotes,
  loadStats,
  saveStats,
  shouldRecordCompletion,
  type StatsStore,
} from './lib/stats'
import { songFromMidiFile, songRange, type Song } from './lib/song'
import { synth } from './lib/synth'

const MODE_LABELS: Record<PlayMode, string> = {
  wait: 'Attente',
  flow: 'Tempo réel',
  listen: 'Écoute',
}

const MODE_HELP: Record<PlayMode, string> = {
  wait: "Le morceau s'arrete sur chaque note et attend que tu joues la bonne touche. Joue la premiere note pour le lancer.",
  flow: 'Le morceau defile au tempo : joue en rythme, les notes ratees sont comptees.',
  listen: 'Lecture seule, pour ecouter le morceau avant de le jouer.',
}

function timecode(t: number) {
  const m = Math.floor(t / 60)
  const s = Math.floor(t % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

type View = 'play' | 'learn' | 'discover'

export default function App() {
  const [view, setView] = useState<View>('play')
  const viewRef = useRef<View>(view)
  viewRef.current = view

  // Bibliotheque + dernier morceau ouvert, restaures depuis le localStorage.
  const [initial] = useState(() => {
    const library = loadLibrary()
    const all = [...DEMO_SONGS, ...library]
    const last = loadLastSongTitle()
    const idx = last ? all.findIndex((s) => s.title === last) : -1
    return { library, index: idx >= 0 ? idx : 0 }
  })
  const [library, setLibrary] = useState<Song[]>(initial.library)
  const [removedSong, setRemovedSong] = useState<Song | null>(null)
  const [songIndex, setSongIndex] = useState(initial.index)
  const songs = useMemo(() => [...DEMO_SONGS, ...library], [library])
  const song = songs[Math.min(songIndex, songs.length - 1)]
  const [storageError, setStorageError] = useState<string | null>(null)
  const [libraryOpen, setLibraryOpen] = useState(false)
  const [focusMode, setFocusMode] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const closeSearch = useCallback(() => setSearchOpen(false), [])

  const engineRef = useRef<Engine | null>(null)
  if (!engineRef.current) engineRef.current = new Engine(song)
  const engine = engineRef.current

  // Prise de debogage : permet d'inspecter et de piloter le moteur depuis la
  // console pendant le developpement (absente de la version compilee).
  if (import.meta.env.DEV) (window as unknown as { pianoEngine: Engine }).pianoEngine = engine
  // Reglages restaures de la derniere session.
  const [saved] = useState(loadPrefs)
  const [mode, setMode] = useState<PlayMode>(saved.mode)
  const [hand, setHand] = useState<HandFilter>(saved.hand)
  const [speed, setSpeed] = useState(saved.speed)
  const [lookahead, setLookahead] = useState(saved.lookahead)
  const [showNames, setShowNames] = useState(saved.showNames)
  const [showFingers, setShowFingers] = useState(saved.showFingers)
  const [metronome, setMetronome] = useState(saved.metronome)
  const [countIn, setCountIn] = useState(saved.countIn)
  const [showSheet, setShowSheet] = useState(saved.showSheet)
  const [volume, setVolume] = useState(saved.volume)
  const [selfSound, setSelfSound] = useState(saved.selfSound)
  const [pedal, setPedal] = useState(saved.pedal)
  const [welcomed, setWelcomed] = useState(saved.welcomed)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [statsOpen, setStatsOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [useComputerKeys, setUseComputerKeys] = useState(false)
  const [octaveBase, setOctaveBase] = useState(60)
  const [snap, setSnap] = useState(engine.snapshot())
  const publishSnap = useCallback(
    (next: EngineSnapshot) => setSnap((prev) => (sameSnapshot(prev, next) ? prev : next)),
    [],
  )
  const [guidedSong, setGuidedSong] = useState<Song | null>(null)
  const configureGuide = useCallback((nextMode: PlayMode, nextHand: HandFilter, nextSpeed: number) => {
    engine.setMode(nextMode)
    engine.setHand(nextHand)
    engine.speed = nextSpeed
    setMode(nextMode)
    setHand(nextHand)
    setSpeed(nextSpeed)
    setSnap(engine.snapshot())
  }, [engine])

  const pressedRef = useRef(new Set<number>())
  const wrongRef = useRef(new Set<number>())
  /** Une note jouee au piano peut-elle lancer le morceau ? (voir Engine.startOn) */
  const autoStartRef = useRef(false)

  // Les notes du piano partent soit vers le moteur de jeu, soit vers les cours.
  const listenersRef = useRef(new Set<(midi: number, on: boolean) => void>())
  const subscribe = useCallback((cb: (midi: number, on: boolean) => void) => {
    listenersRef.current.add(cb)
    return () => {
      listenersRef.current.delete(cb)
    }
  }, [])

  const handleNoteOn = useCallback(
    (midi: number, velocity: number) => {
      pressedRef.current.add(midi)
      if (selfSound) {
        synth.resume()
        synth.noteOn(midi, velocity)
      }
      if (viewRef.current === 'learn') {
        for (const cb of listenersRef.current) cb(midi, true)
        return
      }
      if (autoStartRef.current && engine.startOn(midi)) {
        synth.resume()
        return
      }
      const ok = engine.noteOn(midi, velocity)
      if (!ok) wrongRef.current.add(midi)
    },
    [engine, selfSound],
  )

  const handleNoteOff = useCallback((midi: number) => {
    engine.noteOff(midi)
    pressedRef.current.delete(midi)
    wrongRef.current.delete(midi)
    synth.noteOff(midi)
    if (viewRef.current === 'learn') for (const cb of listenersRef.current) cb(midi, false)
  }, [])

  // Les reglages sont reenregistres des qu'ils changent.
  useEffect(() => {
    savePrefs({
      mode,
      hand,
      speed,
      lookahead,
      volume,
      showNames,
      showFingers,
      showSheet,
      metronome,
      countIn,
      selfSound,
      pedal,
      welcomed,
    })
  }, [
    mode,
    hand,
    speed,
    lookahead,
    volume,
    showNames,
    showFingers,
    showSheet,
    metronome,
    countIn,
    selfSound,
    pedal,
    welcomed,
  ])

  // --- Suivi du travail -------------------------------------------------
  const [stats, setStats] = useState<StatsStore>(loadStats)
  const statsRef = useRef(stats)
  statsRef.current = stats
  /** Titre auquel imputer le travail en cours (l'ancien lors d'un changement). */
  const practisedTitleRef = useRef(song.title)

  const commitStats = useCallback((next: StatsStore) => {
    statsRef.current = next
    setStats(next)
    saveStats(next)
  }, [])

  const flushPractice = useCallback(() => {
    const chunk = engine.consumePractice()
    if (chunk.seconds < 0.5 && chunk.missed.length === 0) return
    commitStats(addPractice(statsRef.current, practisedTitleRef.current, chunk))
  }, [engine, commitStats])

  // Enregistrement periodique, a la fermeture et quand on quitte l'onglet.
  useEffect(() => {
    const id = window.setInterval(flushPractice, 20000)
    const onLeave = () => flushPractice()
    const onVisibility = () => {
      // Onglet en arriere-plan : le navigateur etrangle la boucle d'animation,
      // le morceau se trainerait au lieu de suivre le tempo. On met en pause.
      if (!document.hidden) return
      engine.pause()
      setSnap(engine.snapshot())
      flushPractice()
    }
    window.addEventListener('beforeunload', onLeave)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(id)
      window.removeEventListener('beforeunload', onLeave)
      document.removeEventListener('visibilitychange', onVisibility)
      flushPractice()
    }
  }, [flushPractice, engine])

  const [lessonsDone, setLessonsDone] = useState<string[]>(() => loadLessonProgress())
  const markLessonDone = useCallback((id: string) => {
    setLessonsDone((prev) => {
      if (prev.includes(id)) return prev
      const next = [...prev, id]
      saveLessonProgress(next)
      return next
    })
  }, [])

  const [pedalDown, setPedalDown] = useState(false)
  const handleSustain = useCallback((down: boolean) => {
    engine.recordPedal(down)
    setPedalDown(down)
    synth.setSustain(down)
  }, [])

  const midi = useMidiInput({
    onNoteOn: handleNoteOn,
    onNoteOff: handleNoteOff,
    onSustain: handleSustain,
  })
  useComputerKeyboard(useComputerKeys, octaveBase, midi.press, midi.release)

  useEffect(() => {
    // Le temps travaille appartient encore au morceau precedent : on
    // l'enregistre avant que setSong ne remette les compteurs a zero.
    flushPractice()
    practisedTitleRef.current = song.title
    engine.setSong(song)
    engine.setHand(hand)
    engine.setMode(mode)
    engine.speed = speed
    setSnap(engine.snapshot())
    saveLastSongTitle(song.title)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song])

  useEffect(() => {
    engine.setMode(mode)
  }, [engine, mode])
  useEffect(() => {
    engine.setHand(hand)
  }, [engine, hand])
  useEffect(() => {
    engine.speed = speed
  }, [engine, speed])
  useEffect(() => {
    engine.metronome = metronome
  }, [engine, metronome])
  useEffect(() => {
    engine.countInEnabled = countIn
  }, [engine, countIn])
  useEffect(() => {
    engine.pedal = pedal
  }, [engine, pedal])
  useEffect(() => {
    synth.setVolume(volume)
  }, [volume])

  // Les echantillons de piano se chargent des l'ouverture (~2 Mo) ; tant qu'ils
  // ne sont pas prets, le synthetiseur de secours assure le son.
  const [pianoState, setPianoState] = useState<PianoState>('idle')
  useEffect(() => {
    synth.loadPiano(setPianoState)
  }, [])

  const range = useMemo(() => songRange(song), [song])

  // Niveau estime de chaque morceau, pour la liste et pour le badge.
  const levels = useMemo(() => songs.map((s) => analyseDifficulty(s)), [songs])
  const difficulty = levels[Math.min(songIndex, levels.length - 1)]
  const difficultyTitle =
    `Niveau estime : ${difficulty.label} (${difficulty.score}/100)\n` +
    `Main droite : ${LEVEL_LABELS[difficulty.perHand.right]} · main gauche : ${LEVEL_LABELS[difficulty.perHand.left]}` +
    (difficulty.reasons.length ? `\nCe qui pese : ${difficulty.reasons.join(', ')}` : '') +
    `\nEstimation automatique d'apres les notes du morceau.`

  const togglePlay = useCallback(() => {
    synth.resume()
    engine.toggle()
    setSnap(engine.snapshot())
  }, [engine])

  // Le morceau ne doit pas continuer a tourner pendant qu'on suit un cours.
  useEffect(() => {
    if (view !== 'play') {
      engine.pause()
      setSnap(engine.snapshot())
    }
  }, [view, engine])

  const seekBy = useCallback(
    (delta: number) => {
      engine.seek(engine.time + delta)
      setSnap(engine.snapshot())
    },
    [engine],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setFocusMode(false); setSettingsOpen(false); setHelpOpen(false); setStatsOpen(false) }
      if (libraryOpen || searchOpen || helpOpen || statsOpen || viewRef.current !== 'play' || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target && ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(target.tagName)) return
      if (guidedSong === song && ['ArrowLeft', 'ArrowRight', 'Digit1', 'Digit2', 'Digit3', 'KeyA', 'KeyB', 'KeyL', 'KeyC'].includes(e.code)) return
      if (guidedSong === song && engine.mode === 'flow' && ['ArrowUp', 'ArrowDown'].includes(e.code)) return

      // Les raccourcis a lettres sont desactives quand le clavier de
      // l'ordinateur sert de piano, sinon ils se marchent dessus.
      const letters = !useComputerKeys

      switch (e.code) {
        case 'Space':
          e.preventDefault()
          togglePlay()
          return
        case 'ArrowLeft':
          e.preventDefault()
          seekBy(-5)
          return
        case 'ArrowRight':
          e.preventDefault()
          seekBy(5)
          return
        case 'ArrowUp':
          e.preventDefault()
          setSpeed((s) => Math.min(1.5, Math.round((s + 0.05) * 100) / 100))
          return
        case 'ArrowDown':
          e.preventDefault()
          setSpeed((s) => Math.max(0.25, Math.round((s - 0.05) * 100) / 100))
          return
        case 'Digit1':
          setMode('wait')
          return
        case 'Digit2':
          setMode('flow')
          return
        case 'Digit3':
          setMode('listen')
          return
      }

      if (!letters) return
      switch (e.code) {
        case 'KeyA':
          engine.setLoopStart(engine.time)
          setSnap(engine.snapshot())
          break
        case 'KeyB':
          engine.setLoopEnd(engine.time)
          setSnap(engine.snapshot())
          break
        case 'KeyL':
          engine.loopEnabled = !engine.loopEnabled
          setSnap(engine.snapshot())
          break
        case 'KeyC':
          engine.clearLoop()
          setSnap(engine.snapshot())
          break
        case 'KeyM':
          setMetronome((m) => !m)
          break
        case 'Slash':
          setHelpOpen((h) => !h)
          break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay, seekBy, engine, useComputerKeys, libraryOpen, searchOpen, helpOpen, statsOpen, guidedSong, song])

  // Pas pendant le guide (il prepare lui-meme chaque passage) ni derriere une fenetre.
  autoStartRef.current =
    view === 'play' && welcomed && guidedSong !== song && !libraryOpen && !searchOpen && !helpOpen && !statsOpen

  const persist = (next: Song[]) => {
    setLibrary(next)
    setStorageError(saveLibrary(next))
  }

  /** Ajoute un MIDI (fichier local ou telechargement) et l'ouvre. */
  const addSong = (buffer: ArrayBuffer, name: string): string | null => {
    try {
      const parsed = songFromMidiFile(buffer, name)
      parsed.title = uniqueTitle(parsed.title, songs)
      const next = [...library, parsed]
      persist(next)
      setSongIndex(DEMO_SONGS.length + next.length - 1)
      return parsed.title
    } catch (e) {
      setStorageError(e instanceof Error ? e.message : 'Fichier MIDI illisible.')
      return null
    }
  }

  const onImport = async (file: File) => {
    try {
      addSong(await file.arrayBuffer(), file.name.replace(/\.midi?$/i, ''))
    } catch {
      setStorageError('Impossible de lire ce fichier. Vérifie qu’il est disponible sur cet ordinateur.')
    }
  }

  const accuracy = snap.hits + snap.misses > 0 ? Math.round((snap.hits / (snap.hits + snap.misses)) * 100) : 100

  // Un morceau mene a son terme est enregistre une seule fois.
  const completionRef = useRef(false)
  useEffect(() => {
    if (!snap.finished) {
      completionRef.current = false
      return
    }
    if (completionRef.current) return
    completionRef.current = true
    flushPractice()
    if (shouldRecordCompletion(mode, snap.hits, snap.misses)) {
      commitStats(addCompletion(statsRef.current, song.title, accuracy))
    }
  }, [snap.finished, snap.hits, snap.misses, accuracy, mode, song.title, flushPractice, commitStats])

  const songStats = stats[song.title]
  const troubleNotes = hardestNotes(songStats, 3)
  const loopPct = (t: number) => `${(t / song.duration) * 100}%`

  return (
    <div className={`app ${focusMode ? 'focus-mode' : ''} ${guidedSong === song && view === 'play' ? 'guided-mode' : ''}`}>
      <header className="topbar">
        <div className="brand">
          <span className="logo">♪</span>
          <div>
            <h1>Piano Live</h1>
            <p>Un peu de piano, chaque jour.</p>
          </div>
        </div>

        <div className="tabs segmented">
          <button className={view === 'play' ? 'active' : ''} onClick={() => setView('play')}>
            Jouer
          </button>
          <button className={view === 'learn' ? 'active' : ''} onClick={() => setView('learn')}>
            Cours
          </button>
          <button className={view === 'discover' ? 'active' : ''} onClick={() => { setGuidedSong(null); setFocusMode(false); setView('discover') }}>À découvrir</button>
        </div>

        <button className="library-trigger" onClick={() => { engine.pause(); flushPractice(); setLibraryOpen(true) }}>♫ Bibliothèque <span>{songs.length}</span></button>

        <button className="ghost" onClick={() => { flushPractice(); setStatsOpen(true) }} title="Ton temps de travail et tes points faibles">
          Progression
        </button>

        <div className="midi-box">
          {midi.status === 'ready' ? (
            <>
              <span className={midi.devices.length ? 'dot ok' : 'dot warn'} />
              {midi.devices.length ? (
                <select aria-label="Piano connecté" value={midi.deviceId ?? ''} onChange={(e) => midi.setDeviceId(e.target.value)}>
                  {midi.devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="midi-msg">Aucun piano detecte — branche-le en USB</span>
              )}
            </>
          ) : (
            <button className="primary" disabled={midi.status === 'requesting'} onClick={() => void midi.connect()}>
              {midi.status === 'requesting' ? 'Connexion...' : 'Connecter mon piano'}
            </button>
          )}
        </div>
      </header>

      {(midi.error || storageError) && (
        <div className="banner" onClick={() => setStorageError(null)}>
          {midi.error ?? storageError}
        </div>
      )}

      {libraryOpen && <LibraryPanel songs={songs} library={library} current={song.title}
        canUndo={removedSong !== null}
        onUndo={() => {
          if (!removedSong) return
          persist([...library, { ...removedSong, title: uniqueTitle(removedSong.title, songs) }])
          setRemovedSong(null)
        }}
        onRemove={(index) => {
          const removed = songs[index]
          if (index < DEMO_SONGS.length || !removed) return
          setRemovedSong(removed)
          persist(library.filter((_, i) => i !== index - DEMO_SONGS.length))
          setSongIndex(current => current === index ? 0 : current > index ? current - 1 : current)
        }}
        onClose={() => setLibraryOpen(false)}
        onPick={(index) => { setSongIndex(index); setView('play'); setLibraryOpen(false) }}
        onImportMidi={onImport}
        onSearch={() => { setLibraryOpen(false); setSearchOpen(true) }}
        onRestore={async (file) => {
          if (file.size > 10 * 1024 * 1024) throw new Error('Cette sauvegarde dépasse la limite de 10 Mo.')
          const next = importLibrary(await file.text(), library, DEMO_SONGS)
          const error = saveLibrary(next)
          if (error) throw new Error(error)
          setLibrary(next)
          return next.length - library.length
        }} />}

      {searchOpen && <MidiSearch initialQuery={searchQuery} onClose={closeSearch} onPick={(buffer, name) => { const title = addSong(buffer, name); if (title) setView('play'); return title }} />}
      {view === 'discover' && <Discover onPlay={index => { setSongIndex(index); setView('play') }} onSearch={query => { setSearchQuery(query); setSearchOpen(true) }} />}

      {statsOpen && (
        <StatsPanel
          stats={stats}
          songs={songs}
          lessonsDone={lessonsDone.length}
          lessonsTotal={LESSONS.length}
          onClose={() => setStatsOpen(false)}
          onPick={(title) => {
            const index = songs.findIndex((s) => s.title === title)
            if (index >= 0) setSongIndex(index)
          }}
        />
      )}

      {helpOpen && (
        <div className="modal-backdrop" onClick={() => setHelpOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <h2>Raccourcis clavier</h2>
              <button onClick={() => setHelpOpen(false)} title="Fermer">
                ✕
              </button>
            </header>
            <div className="shortcuts">
              {[
                ['Espace', 'Lecture / pause'],
                ['← →', 'Reculer / avancer de 5 secondes'],
                ['↑ ↓', 'Vitesse ± 5 %'],
                ['1 2 3', 'Attente / Tempo reel / Ecoute'],
                ['A puis B', 'Poser les bornes de la boucle'],
                ['L', 'Activer ou couper la boucle'],
                ['C', 'Effacer la boucle'],
                ['M', 'Metronome'],
                ['?', 'Cette fenetre'],
              ].map(([keys, what]) => (
                <div key={keys}>
                  <kbd>{keys}</kbd>
                  <span>{what}</span>
                </div>
              ))}
            </div>
            <p className="search-hint">
              Les raccourcis a lettres sont desactives quand « Clavier PC » est coche, puisque les lettres servent
              alors a jouer.
            </p>
          </div>
        </div>
      )}

      {!welcomed && view === 'play' && (
        <div className="modal-backdrop" onClick={() => setWelcomed(true)}>
          <div className="modal welcome" onClick={(e) => e.stopPropagation()}>
            <header className="modal-head">
              <h2>Bienvenue</h2>
              <button onClick={() => setWelcomed(true)} title="Fermer">
                ✕
              </button>
            </header>
            <ol className="welcome-steps">
              <li>
                <b>Branche ton piano</b> en USB, puis clique « Connecter mon piano » en haut a droite. Sans piano,
                coche « Clavier PC » dans Affichage, ou clique les touches a l'ecran.
              </li>
              <li>
                <b>Choisis un morceau a ta portee.</b> Les etoiles devant chaque titre donnent le niveau : commence
                par ★☆☆☆☆.
              </li>
              <li>
                <b>Reste en mode Attente</b> pour apprendre les notes : le morceau se fige et t'attend. Passe en
                Tempo reel ensuite, vitesse reduite, pour travailler le rythme.
              </li>
              <li>
                Tu debutes vraiment ? L'onglet <b>Cours</b> part de zero : les touches, les notes, la portee, les
                accords.
              </li>
            </ol>
            <div className="summary-actions">
              <button className="primary" onClick={() => setWelcomed(true)}>
                C'est parti
              </button>
              <button
                onClick={() => {
                  setWelcomed(true)
                  setView('learn')
                }}
              >
                Commencer par les cours
              </button>
            </div>
          </div>
        </div>
      )}

      {view === 'learn' && (
        <Lessons
          subscribe={subscribe}
          pressedRef={pressedRef}
          pressed={midi.pressed}
          onPress={(m) => midi.press(m, 0.8)}
          onRelease={(m) => midi.release(m)}
          done={lessonsDone}
          onLessonDone={markLessonDone}
        />
      )}

      {view === 'play' && <section className="piece-header" aria-label="Morceau en cours">
        <div className="piece-title"><span className="eyebrow">À TON RYTHME</span><h2>{song.title}</h2><div className="piece-meta"><span className={`level level-${difficulty.level}`} title={difficultyTitle}>{levelStars(difficulty.level)} {difficulty.label}</span><span>{Math.round(song.bpm * speed)} BPM</span><span>{timecode(song.duration)} min</span></div></div>
        <div className="practice-tools"><button aria-pressed={useComputerKeys} className={useComputerKeys ? 'active' : ''} onClick={() => setUseComputerKeys(v => !v)}>⌨ Clavier PC</button><button aria-pressed={showSheet} className={showSheet ? 'active' : ''} onClick={() => setShowSheet(v => !v)}>♬ Partition</button><button onClick={() => setHelpOpen(true)} aria-label="Afficher les raccourcis">?</button></div>
      </section>}

      {view === 'play' && showSheet && (
        <div className="sheet-wrap">
          <div inert={guidedSong === song} style={{ height: '100%' }}><SheetMusic engine={engine} onLoopChange={() => setSnap(engine.snapshot())} /></div>
        </div>
      )}

      {view === 'play' && (guidedSong === song ?
        <GuidedPractice engine={engine} snapshot={snap} onConfigure={configureGuide} onClose={() => setGuidedSong(null)} /> :
        <div className="guided-entry"><div><strong>Tu ne sais pas par où commencer ?</strong><span> Apprends ce morceau un petit passage à la fois.</span></div><button className="primary" onClick={() => { engine.pause(); setGuidedSong(song) }}>Apprendre pas à pas →</button></div>
      )}

      {view === 'play' && (
      <>
      <div className="stage-heading"><div className="hand-legend"><span><i className="left-dot" /> Main gauche</span><span><i className="right-dot" /> Main droite</span></div><span className="play-status">{snap.finished ? 'Session terminée' : snap.waiting ? 'À toi de jouer' : snap.playing ? 'En lecture' : 'Prêt à jouer'}</span></div>
      <main className="stage-wrap">
        <Stage
          engine={engine}
          pressedRef={pressedRef}
          wrongRef={wrongRef}
          range={range}
          lookahead={lookahead}
          showNames={showNames}
          showFingers={showFingers}
          onSnapshot={publishSnap}
          onKeyDown={(m) => midi.press(m, 0.8)}
          onKeyUp={(m) => midi.release(m)}
        />
        {snap.countdown !== null && <div className="countdown">{snap.countdown}</div>}

        {/* En « deux mains » il ne reste aucune main a accompagner : sans ce
            message, le silence passe pour une panne. */}
        {hand === 'both' && mode !== 'listen' && !snap.waiting && !snap.finished && (
          <div className="stage-note">
            Les deux mains sont à toi. <button className="link" onClick={() => setMode('listen')}>Écouter le morceau d’abord</button>
          </div>
        )}
        {snap.waiting && (
          <div className="waiting-pill">
            À toi — joue {snap.targets.length > 1 ? "l’accord" : 'la note'} en surbrillance
          </div>
        )}
        {snap.finished && (
          <div className="summary">
            <h3>Morceau termine</h3>
            <div className="summary-grid">
              <div>
                <b>{accuracy} %</b>
                <span>justesse</span>
              </div>
              <div>
                <b className="ok">{snap.hits}</b>
                <span>notes justes</span>
              </div>
              <div>
                <b className="bad">{snap.misses}</b>
                <span>erreurs</span>
              </div>
              {mode !== 'listen' && snap.timing.onTime + snap.timing.early + snap.timing.late > 0 && (
                <div>
                  <b>
                    {snap.timing.averageOffset >= 0 ? '+' : ''}
                    {Math.round(snap.timing.averageOffset * 1000)} ms
                  </b>
                  <span>{snap.timing.averageOffset >= 0 ? 'tu traines' : 'tu precipites'}</span>
                </div>
              )}
            </div>

            {troubleNotes.length > 0 && (
              <p className="summary-notes">
                A retravailler : {troubleNotes.map((n) => `${n.name} (${n.count})`).join(', ')}
              </p>
            )}

            <div className="summary-actions">
              <button
                className="primary"
                onClick={() => {
                  engine.reset()
                  engine.play()
                  setSnap(engine.snapshot())
                }}
              >
                Rejouer
              </button>
              {mode !== 'listen' && snap.hits > 0 && speed < 1.5 && accuracy >= 90 && (
                <button
                  onClick={() => {
                    setSpeed((s) => Math.min(1.5, Math.round((s + 0.1) * 100) / 100))
                    engine.reset()
                    engine.play()
                    setSnap(engine.snapshot())
                  }}
                  title="Tu es au-dessus de 90 % : monte d'un cran"
                >
                  Rejouer +10 % de vitesse
                </button>
              )}
              <button
                onClick={() => {
                  engine.reset()
                  setSnap(engine.snapshot())
                }}
              >
                Fermer
              </button>
            </div>
          </div>
        )}
      </main>

      <div
        className="progress"
        role="slider" tabIndex={0} aria-label="Position dans le morceau" aria-valuemin={0} aria-valuemax={song.duration} aria-valuenow={Math.min(snap.time, song.duration)} aria-valuetext={timecode(snap.time)}
        onKeyDown={(e) => {
          if (guidedSong === song) return
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
          e.preventDefault(); e.stopPropagation()
          engine.seek(e.key === 'Home' ? 0 : e.key === 'End' ? song.duration : engine.time + (e.key === 'ArrowLeft' ? -1 : 1))
          setSnap(engine.snapshot())
        }}
        onClick={(e) => {
          if (guidedSong === song) return
          const rect = e.currentTarget.getBoundingClientRect()
          engine.seek(((e.clientX - rect.left) / rect.width) * song.duration)
          setSnap(engine.snapshot())
        }}
      >
        {snap.loop.start !== null && snap.loop.end !== null && (
          <div
            className={snap.loop.active ? 'loop-band on' : 'loop-band'}
            style={{ left: loopPct(snap.loop.start), width: loopPct(snap.loop.end - snap.loop.start) }}
          />
        )}
        {snap.loop.start !== null && <div className="loop-mark" style={{ left: loopPct(snap.loop.start) }} />}
        {snap.loop.end !== null && <div className="loop-mark" style={{ left: loopPct(snap.loop.end) }} />}
        <div className="progress-fill" style={{ width: `${(snap.time / song.duration) * 100}%` }} />
      </div>

      <div className="timeline">
        <span>
          {timecode(snap.time)} / {timecode(song.duration)}
        </span>
        {songStats && (
          <span className="practised" title="Temps deja passe sur ce morceau">
            {formatDuration(songStats.seconds)} de travail
            {songStats.completions > 0 && ` · ${songStats.completions} passage${songStats.completions > 1 ? 's' : ''}`}
            {songStats.bestAccuracy > 0 && ` · record ${songStats.bestAccuracy} %`}
          </span>
        )}
      </div>

      <footer className="controls">
        <div className="group">
          <button className="play" aria-label={snap.playing ? 'Mettre en pause' : 'Lancer le morceau'} onClick={togglePlay}>
            {snap.playing ? '❚❚' : '▶'} <span>{snap.playing ? 'Pause' : 'Jouer'}</span>
          </button>
          <button
            onClick={() => {
              engine.reset()
              setSnap(engine.snapshot())
            }}
            title="Revenir au debut (ou au point A si une boucle est posee)"
          >
            ↺
          </button>
        </div>

        <div className="group segmented">
          {(['wait', 'flow', 'listen'] as PlayMode[]).map((m) => (
            <button key={m} aria-pressed={mode === m} className={mode === m ? 'active' : ''} onClick={() => setMode(m)} title={MODE_HELP[m]}>
              {MODE_LABELS[m]}
            </button>
          ))}
        </div>

        <div className="group segmented">
          {(
            [
              ['right', 'Main droite', "Tu joues la main droite ; l'application joue la main gauche."],
              ['left', 'Main gauche', "Tu joues la main gauche ; l'application joue la main droite."],
              ['both', 'Deux mains', "Tu joues tout : l'application n'accompagne plus, elle reste silencieuse."],
            ] as [HandFilter, string, string][]
          ).map(([h, label, help]) => (
            <button key={h} aria-pressed={hand === h} className={hand === h ? 'active' : ''} onClick={() => setHand(h)} title={help}>
              {label}
            </button>
          ))}
        </div>

        <div className="group loop">
          <button
            onClick={() => {
              engine.setLoopStart(engine.time)
              setSnap(engine.snapshot())
            }}
            title="Debut de la boucle a la position courante"
          >
            A
          </button>
          <span className="loop-range">
            {snap.loop.start !== null ? timecode(snap.loop.start) : '—'} ›{' '}
            {snap.loop.end !== null ? timecode(snap.loop.end) : '—'}
          </span>
          <button
            onClick={() => {
              engine.setLoopEnd(engine.time)
              setSnap(engine.snapshot())
            }}
            title="Fin de la boucle a la position courante"
          >
            B
          </button>
          <button
            className={snap.loop.active ? 'active' : ''}
            disabled={snap.loop.start === null || snap.loop.end === null}
            onClick={() => {
              engine.loopEnabled = !engine.loopEnabled
              setSnap(engine.snapshot())
            }}
            title="Activer / desactiver la boucle"
          >
            ⟳
          </button>
          <button
            onClick={() => {
              engine.clearLoop()
              setSnap(engine.snapshot())
            }}
            title="Effacer la boucle"
          >
            ✕
          </button>
        </div>

        <label className="slider">
          Vitesse <b>{Math.round(speed * 100)}%</b>
          <input disabled={guidedSong === song && mode === 'flow'} type="range" min={0.25} max={1.5} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} />
        </label>

        <label className="slider">
          Volume <b>{Math.round(volume * 100)}%</b>
          <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
        </label>

        {/* Les reglages d'affichage tiennent dans un panneau : les garder tous
            visibles noyait les commandes qui servent a chaque minute. */}
        <div className="settings-wrap">
          <button className={settingsOpen ? 'active' : ''} onClick={() => setSettingsOpen((o) => !o)}>
            Réglages ▾
          </button>
          {settingsOpen && (
            <>
              <div className="popover-catch" onClick={() => setSettingsOpen(false)} />
              <div className="popover">
                <label>
                  <input type="checkbox" checked={showSheet} onChange={(e) => setShowSheet(e.target.checked)} />
                  Partition
                </label>
                <label>
                  <input type="checkbox" checked={showNames} onChange={(e) => setShowNames(e.target.checked)} />
                  Noms des notes
                </label>
                <label title="1 = pouce ... 5 = auriculaire (suggestion automatique)">
                  <input type="checkbox" checked={showFingers} onChange={(e) => setShowFingers(e.target.checked)} />
                  Doigtes
                </label>
                <hr />
                <label title="Sans effet en mode Attente : le temps y est fige">
                  <input type="checkbox" checked={metronome} onChange={(e) => setMetronome(e.target.checked)} />
                  Metronome <kbd>M</kbd>
                </label>
                <label title="Une mesure de clics avant le depart, en Tempo reel">
                  <input type="checkbox" checked={countIn} onChange={(e) => setCountIn(e.target.checked)} />
                  Decompte
                </label>
                <label title="Laisse sonner les notes jouees par l'application jusqu'au changement d'harmonie, comme un pianiste qui pedale. Ta propre pedale MIDI n'est pas concernee.">
                  <input type="checkbox" checked={pedal} onChange={(e) => setPedal(e.target.checked)} />
                  Pedale a la lecture
                </label>
                <label title="Utile si ton piano n'a pas de haut-parleurs">
                  <input type="checkbox" checked={selfSound} onChange={(e) => setSelfSound(e.target.checked)} />
                  Son de mes notes
                </label>
                <hr />
                <label title="Jouer avec les touches de l'ordinateur, faute de piano branche">
                  <input
                    type="checkbox"
                    checked={useComputerKeys}
                    onChange={(e) => setUseComputerKeys(e.target.checked)}
                  />
                  Clavier PC
                </label>
                {useComputerKeys && (
                  <div className="octave">
                    <button onClick={() => setOctaveBase((o) => Math.max(36, o - 12))}>−</button>
                    <span>Octave {Math.floor(octaveBase / 12) - 1}</span>
                    <button onClick={() => setOctaveBase((o) => Math.min(84, o + 12))}>+</button>
                  </div>
                )}
                <label className="slider inline">
                  Anticipation <b>{lookahead.toFixed(1)} s</b>
                  <input
                    type="range"
                    min={2}
                    max={8}
                    step={0.5}
                    value={lookahead}
                    onChange={(e) => setLookahead(Number(e.target.value))}
                  />
                </label>
              </div>
            </>
          )}
        </div>

        <div className="audio-state">
          {pianoState === 'loading' && <span className="pill">chargement du piano...</span>}
          {pianoState === 'error' && (
            <span className="pill warn" title="Lance `npm run piano` pour telecharger les echantillons">
              son de secours
            </span>
          )}
          {pedalDown && <span className="pill on">pedale</span>}
        </div>

        {mode === 'flow' && snap.timing.onTime + snap.timing.early + snap.timing.late > 0 && (
          <div className="timing" title="Notes jouees en place / en avance / en retard">
            <span className="ok">{snap.timing.onTime}</span> en place
            <span className="sep">·</span>
            {snap.timing.early} avance
            <span className="sep">·</span>
            {snap.timing.late} retard
            <b>{snap.timing.averageOffset >= 0 ? '+' : ''}{Math.round(snap.timing.averageOffset * 1000)} ms</b>
          </div>
        )}

        <button className="focus-toggle" aria-pressed={focusMode} onClick={() => setFocusMode(v => !v)}>{focusMode ? '↙ Quitter la concentration' : '⛶ Concentration'}</button>
        <div className="score" aria-label="Résultats de la session">
          <span className="ok">{snap.hits}</span>
          <span className="score-label">justes</span>
          <span className="bad">{snap.misses}</span>
          <span className="score-label">erreurs</span><span className="pct">{snap.hits + snap.misses ? `${accuracy}%` : '—'} <small>précision</small></span>
        </div>
      </footer>

      <p className="hint">
        {MODE_HELP[mode]} — Barre d'espace : lecture/pause.{' '}
        {showSheet
          ? 'Sur la partition : glisse pour selectionner le passage a boucler, clique pour te deplacer, double-clique pour effacer.'
          : 'A / B posent les bornes de la boucle a la position courante, ⟳ l’active.'}
      </p>
      </>
      )}
    </div>
  )
}
