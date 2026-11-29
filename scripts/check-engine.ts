/**
 * Verification du moteur de jeu hors navigateur : `npx tsx scripts/check-engine.ts`
 * (l'audio est bouchonne, on ne teste que la logique de progression).
 */
import * as toneMidi from '@tonejs/midi'

const ns = toneMidi as unknown as { Midi?: typeof toneMidi.Midi; default?: { Midi: typeof toneMidi.Midi } }
const Midi = (ns.Midi ?? ns.default?.Midi)!

// --- stub Web Audio avant l'import du moteur ---
class FakeParam {
  value = 0
  setValueAtTime() {}
  exponentialRampToValueAtTime() {}
  cancelScheduledValues() {}
}
class FakeNode {
  gain = new FakeParam()
  frequency = new FakeParam()
  detune = new FakeParam()
  Q = new FakeParam()
  type = ''
  connect(n: unknown) {
    return n
  }
  start() {}
  stop() {}
}
;(globalThis as Record<string, unknown>).AudioContext = class {
  currentTime = 0
  state = 'running'
  destination = new FakeNode()
  createGain() {
    return new FakeNode()
  }
  createOscillator() {
    return new FakeNode()
  }
  createBiquadFilter() {
    return new FakeNode()
  }
  resume() {}
}

const { Engine } = await import('../src/lib/engine')
const { DEMO_SONGS } = await import('../src/lib/demoSongs')
const { songFromMidiFile } = await import('../src/lib/song')

let failures = 0
function check(label: string, condition: boolean, detail?: unknown) {
  if (condition) console.log(`  ok   ${label}`)
  else {
    failures++
    console.log(`  FAIL ${label}`, detail ?? '')
  }
}

const gamme = DEMO_SONGS[0]

console.log('\n[mode attente — main droite]')
{
  const e = new Engine(gamme)
  e.setMode('wait')
  e.setHand('right')
  e.play()
  e.update(0.05)
  check('gele sur la 1re note', e.waiting && e.upcomingTargets().join() === '60', e.upcomingTargets())

  const t0 = e.time
  e.update(2) // le temps ne doit pas avancer tant qu'on ne joue pas
  check('le temps reste fige pendant l attente', e.time === t0, e.time)

  check('note fausse rejetee', e.noteOn(64) === false)
  check('erreur comptee', e.misses === 1, e.misses)

  check('bonne note acceptee', e.noteOn(60) === true)
  check('attente levee', !e.waiting)
  check('reussite comptee', e.hits === 1, e.hits)

  e.update(1)
  check('gele sur la 2e note (Re)', e.waiting && e.upcomingTargets().join() === '62', e.upcomingTargets())
  check('le temps a avance jusqu a la note', Math.abs(e.time - 0.75) < 0.01, e.time)
}

console.log('\n[accords — main gauche]')
{
  const e = new Engine(gamme)
  e.setMode('wait')
  e.setHand('left')
  e.play()
  e.update(0.05)
  check('accord attendu (Do + Sol)', e.upcomingTargets().sort((a, b) => a - b).join() === '48,55', e.upcomingTargets())
  e.noteOn(48)
  check('accord incomplet -> toujours en attente', e.waiting)
  e.noteOn(55)
  check('accord complet -> on repart', !e.waiting)
}

console.log('\n[mode ecoute]')
{
  const e = new Engine(gamme)
  e.setMode('listen')
  e.play()
  for (let i = 0; i < 400; i++) e.update(0.1)
  check('le morceau se termine tout seul', e.finished && !e.playing, { t: e.time, dur: gamme.duration })
}

console.log('\n[mode tempo reel]')
{
  const e = new Engine(gamme)
  e.setMode('flow')
  e.setHand('right')
  e.countInEnabled = false // teste ici le comptage, pas le decompte de depart
  e.play()
  e.update(0.05)
  check('pas de gel en mode flow', !e.waiting)
  check('note dans la fenetre validee', e.noteOn(60) === true)
  for (let i = 0; i < 20; i++) e.update(0.1) // on laisse passer des notes
  check('notes ratees comptabilisees', e.misses > 0, e.misses)
}

console.log('\n[vitesse]')
{
  const e = new Engine(gamme)
  e.setMode('listen')
  e.speed = 0.5
  e.play()
  e.update(1)
  check('vitesse 50% -> 0.5s ecoulees', Math.abs(e.time - 0.5) < 1e-6, e.time)
}

console.log('\n[boucle A -> B]')
{
  const e = new Engine(gamme)
  e.setMode('listen')
  e.play()
  e.setLoopStart(1)
  e.setLoopEnd(3)
  check('boucle active des que les 2 bornes sont posees', e.loopActive())

  e.seek(2.9)
  e.playing = true
  e.update(0.3)
  check('rembobine sur A a la fin de la boucle', Math.abs(e.time - 1) < 1e-6, e.time)
  check('la lecture continue apres le rembobinage', e.playing)

  for (let i = 0; i < 200; i++) e.update(0.1)
  check('ne sort jamais de la boucle', e.time >= 1 && e.time <= 3, e.time)
  check('le morceau ne se termine pas', !e.finished)

  e.loopEnabled = false
  e.update(0.5)
  check('boucle desactivee -> on repart en avant', e.time > 1, e.time)

  const e2 = new Engine(gamme)
  e2.setLoopStart(2)
  e2.setLoopEnd(2.1) // trop courte
  check('bornes trop rapprochees -> boucle ignoree', !e2.loopActive())

  const e3 = new Engine(gamme)
  e3.setMode('listen')
  e3.setLoopStart(2)
  e3.setLoopEnd(4)
  e3.seek(3)
  e3.reset()
  check('reset revient au point A', Math.abs(e3.time - 2) < 1e-6, e3.time)

  const e4 = new Engine(gamme)
  e4.setLoopStart(1)
  e4.setLoopEnd(3)
  e4.setSong(DEMO_SONGS[1])
  check('changer de morceau efface la boucle', !e4.loopActive() && e4.loopStart === null)
}

console.log('\n[boucle en mode attente]')
{
  const e = new Engine(gamme)
  e.setMode('wait')
  e.setHand('right')
  e.play()
  e.setLoopStart(0)
  e.setLoopEnd(1.6) // ~2 notes a 80 bpm
  e.update(0.05)
  check('gele sur la 1re note de la boucle', e.waiting && e.upcomingTargets().join() === '60')
  e.noteOn(60)
  e.update(1)
  check('gele sur la 2e note', e.waiting && e.upcomingTargets().join() === '62', e.upcomingTargets())
  e.noteOn(62)
  for (let i = 0; i < 20; i++) e.update(0.05)
  // La derniere note avant B doit etre jouee : l'attente prime sur le rembobinage.
  check('gele sur la derniere note avant B', e.waiting && e.upcomingTargets().join() === '64', {
    t: e.time,
    next: e.upcomingTargets(),
  })
  e.noteOn(64)
  for (let i = 0; i < 20; i++) e.update(0.05)
  check('revenu au debut de la boucle', e.time < 1.6 && e.upcomingTargets().join() === '60', {
    t: e.time,
    next: e.upcomingTargets(),
  })
}

console.log('\n[bibliotheque]')
{
  const store = new Map<string, string>()
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  }
  const lib = await import('../src/lib/library')
  const err = lib.saveLibrary([DEMO_SONGS[1]])
  check('sauvegarde sans erreur', err === null, err)
  const back = lib.loadLibrary()
  check('un morceau relu', back.length === 1)
  check('titre conserve', back[0].title === DEMO_SONGS[1].title)
  check('notes conservees', back[0].notes.length === DEMO_SONGS[1].notes.length)
  check('mains conservees', back[0].notes[0].hand === DEMO_SONGS[1].notes[0].hand)
  check(
    'temps conserves',
    back[0].notes.every((n, i) => Math.abs(n.time - DEMO_SONGS[1].notes[i].time) < 0.002),
  )
  check('titre unique en cas de doublon', lib.uniqueTitle('Nocturne', [
    { title: 'Nocturne' } as never,
  ]) === 'Nocturne (2)')
  check('stockage vide -> liste vide', (store.clear(), lib.loadLibrary().length === 0))
}

console.log('\n[decompte avant depart]')
{
  const e = new Engine(gamme)
  e.setMode('flow')
  e.countInEnabled = true
  e.play()
  e.update(0.05)
  check('decompte arme a 4 temps', e.snapshot().countdown === 4, e.snapshot().countdown)
  check('la lecture ne demarre pas pendant le decompte', e.time === 0, e.time)

  const beat = 60 / gamme.bpm // vitesse 1
  for (let i = 0; i < 4; i++) for (let k = 0; k < 20; k++) e.update(beat / 20)
  check('decompte termine', e.snapshot().countdown === null, e.snapshot().countdown)
  e.update(0.2)
  check('la lecture demarre ensuite', e.time > 0, e.time)

  const noCount = new Engine(gamme)
  noCount.setMode('flow')
  noCount.countInEnabled = false
  noCount.play()
  noCount.update(0.1)
  check('sans decompte, depart immediat', noCount.time > 0, noCount.time)

  const waitMode = new Engine(gamme)
  waitMode.setMode('wait')
  waitMode.play()
  waitMode.update(0.05)
  check('pas de decompte en mode attente', waitMode.snapshot().countdown === null)

  // En ecoute on veut entendre le morceau tout de suite, pas patienter 4 temps.
  const listen = new Engine(gamme)
  listen.setMode('listen')
  listen.countInEnabled = true
  listen.play()
  listen.update(0.1)
  check('pas de decompte en mode ecoute', listen.snapshot().countdown === null)
  check('la lecture demarre aussitot en ecoute', listen.time > 0, listen.time)
}

console.log('\n[justesse rythmique]')
{
  const e = new Engine(gamme)
  e.setMode('flow')
  e.setHand('right')
  e.countInEnabled = false
  e.play()
  e.update(0.02)
  e.noteOn(60) // premiere note, quasiment a l heure
  check('note en place comptee juste', e.timing.onTime === 1, e.timing)

  // 2e note attendue a 0.75 s : on la joue en avance
  for (let i = 0; i < 30; i++) e.update(0.02) // t ~ 0.62
  e.noteOn(62)
  check('note anticipee comptee en avance', e.timing.early === 1, e.timing)
  check('ecart moyen negatif quand on anticipe', e.timing.averageOffset < 0, e.timing.averageOffset)
  check('dernier ecart renseigne', e.timing.lastOffset !== null && e.timing.lastOffset < 0, e.timing.lastOffset)

  const late = new Engine(gamme)
  late.setMode('flow')
  late.setHand('right')
  late.countInEnabled = false
  late.play()
  for (let i = 0; i < 10; i++) late.update(0.02) // t ~ 0.2, la note etait a 0
  late.noteOn(60)
  check('note tardive comptee en retard', late.timing.late === 1, late.timing)
}

console.log('\n[statistiques de travail]')
{
  const e = new Engine(gamme)
  e.setMode('wait')
  e.setHand('right')
  e.countInEnabled = false
  e.play()
  e.update(0.5)
  check('temps de travail cumule', Math.abs(e.practiced - 0.5) < 1e-6, e.practiced)

  e.noteOn(64) // faux : on attendait un Do
  check('erreur imputee a la note attendue', e.missedByPitch.get(60) === 1, [...e.missedByPitch])
  check('rien impute a la note fausse', e.missedByPitch.get(64) === undefined)

  e.setSong(DEMO_SONGS[1])
  check('changer de morceau remet les stats a zero', e.practiced === 0 && e.missedByPitch.size === 0)
}

console.log('\n[doigtes]')
{
  const { annotateFingering } = await import('../src/lib/fingering')
  const scale = DEMO_SONGS[0]
  annotateFingering(scale)
  const right = scale.notes.filter((n) => n.hand === 'right').slice(0, 8)
  check(
    'tous les doigts sont dans 1..5',
    scale.notes.every((n) => n.finger !== undefined && n.finger >= 1 && n.finger <= 5),
  )
  check(
    'la gamme montante suit 1-2-3 puis passe le pouce',
    right.slice(0, 4).map((n) => n.finger).join() === '1,2,3,1',
    right.map((n) => n.finger),
  )

  const chords = DEMO_SONGS[1] // accords a la main gauche
  annotateFingering(chords)
  const leftChord = chords.notes
    .filter((n) => n.hand === 'left' && Math.abs(n.time - chords.notes[0].time) < 0.01)
    .sort((a, b) => a.midi - b.midi)
  check(
    'accord main gauche doigte 5-3-1 du grave a l aigu',
    leftChord.map((n) => n.finger).join() === '5,3,1',
    leftChord.map((n) => ({ midi: n.midi, finger: n.finger })),
  )
}

console.log('\n[qui joue quoi]')
{
  const { synth } = await import('../src/lib/synth')
  const vraiPlay = synth.play.bind(synth)
  const compter = (mode: 'wait' | 'flow' | 'listen', hand: 'right' | 'left' | 'both') => {
    let jouees = 0
    synth.play = () => {
      jouees++
    }
    const e = new Engine(DEMO_SONGS[2])
    e.setMode(mode)
    e.setHand(hand)
    e.countInEnabled = false
    e.play()
    for (let i = 0; i < 100; i++) e.update(0.1)
    synth.play = vraiPlay
    return jouees
  }

  check("main droite : l'application joue la main gauche", compter('flow', 'right') > 0)
  check("main gauche : l'application joue la main droite", compter('flow', 'left') > 0)
  // Volontaire : en deux mains il ne reste aucune main a accompagner. L'interface
  // doit le dire, sinon le silence passe pour une panne.
  check('deux mains : silence assume en attente', compter('wait', 'both') === 0)
  check('deux mains : silence assume en tempo reel', compter('flow', 'both') === 0)
  check('ecoute : le morceau est joue en entier quelle que soit la main', compter('listen', 'both') > 0)
  check(
    'ecoute : meme nombre de notes pour les trois mains',
    compter('listen', 'right') === compter('listen', 'both') &&
      compter('listen', 'left') === compter('listen', 'both'),
  )
}

console.log('\n[pedale a la lecture]')
{
  const { sustainedDuration } = await import('../src/lib/engine')
  const bpm = 66
  const bar = (60 / bpm) * 4 // 3.636 s

  const start = sustainedDuration(0, 0.227, bpm)
  check('une double croche en debut de mesure sonne toute la mesure', Math.abs(start - bar) < 1e-6, start)

  const middle = sustainedDuration(bar / 2, 0.227, bpm)
  check('au milieu de la mesure, elle sonne jusqu a la barre', Math.abs(middle - bar / 2) < 1e-6, middle)

  const longNote = sustainedDuration(0, 10, bpm)
  check('une note plus longue garde sa duree', longNote === 10, longNote)

  const nextBar = sustainedDuration(bar * 3 + 0.5, 0.2, bpm)
  check('le calcul repart a chaque mesure', Math.abs(nextBar - (bar - 0.5)) < 1e-6, nextBar)

  check('tempo aberrant -> duree inchangee', sustainedDuration(0, 0.3, 0) === 0.3)

  // Effet reel sur le prelude : sans pedale l'harmonie ne s'installe jamais.
  const prelude = DEMO_SONGS[2]
  const seiziemes = prelude.notes.filter((n) => n.hand === 'right')
  const avant = seiziemes[0].duration
  const apres = sustainedDuration(seiziemes[0].time, avant, prelude.bpm)
  check('les doubles croches du prelude sonnent bien plus longtemps', apres > avant * 8, { avant, apres })
}

console.log('\n[reglages conserves]')
{
  const store = new Map<string, string>()
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  }
  const prefs = await import('../src/lib/prefs')

  check('valeurs par defaut quand rien n est enregistre', prefs.loadPrefs().mode === 'wait')

  prefs.savePrefs({ ...prefs.DEFAULT_PREFS, mode: 'flow', hand: 'both', speed: 0.6, metronome: true })
  const back = prefs.loadPrefs()
  check('reglages relus a l identique', back.mode === 'flow' && back.hand === 'both' && back.speed === 0.6, back)
  check('cases a cocher relues', back.metronome === true)

  // Le stockage peut contenir n'importe quoi : l'app doit demarrer quand meme.
  store.set('piano_live_prefs_v1', '{"mode":"n importe quoi","speed":42,"volume":"fort"}')
  const safe = prefs.loadPrefs()
  check('mode invalide -> valeur par defaut', safe.mode === 'wait', safe.mode)
  check('vitesse hors bornes -> ramenee dans la plage', safe.speed === 1.5, safe.speed)
  check('volume non numerique -> valeur par defaut', safe.volume === 0.5, safe.volume)

  store.set('piano_live_prefs_v1', 'ceci n est pas du json')
  check('stockage illisible -> valeurs par defaut', prefs.loadPrefs().speed === 1)
}

console.log('\n[suivi du travail]')
{
  const stats = await import('../src/lib/stats')

  let s = stats.addPractice({}, 'Gamme', { seconds: 30, missed: [[60, 2]] })
  s = stats.addPractice(s, 'Gamme', { seconds: 15, missed: [[60, 1], [64, 3]] })
  check('temps cumule', s['Gamme'].seconds === 45, s['Gamme'].seconds)
  check('erreurs cumulees par note', s['Gamme'].missed[60] === 3 && s['Gamme'].missed[64] === 3, s['Gamme'].missed)

  s = stats.addCompletion(s, 'Gamme', 88)
  s = stats.addCompletion(s, 'Gamme', 71)
  check('passages comptes', s['Gamme'].completions === 2, s['Gamme'].completions)
  check('seul le record de justesse est garde', s['Gamme'].bestAccuracy === 88, s['Gamme'].bestAccuracy)

  s = stats.addPractice(s, 'Ode', { seconds: 60, missed: [] })
  check('total tous morceaux', stats.totalSeconds(s) === 105, stats.totalSeconds(s))

  const hard = stats.hardestNotes(s['Gamme'], 2)
  check('notes les plus ratees, triees', hard.length === 2 && hard[0].count === 3, hard)
  check('les notes sont nommees', hard.every((h) => /^[A-Za-z]/.test(h.name)), hard)
  check('aucune note ratee -> liste vide', stats.hardestNotes(s['Ode']).length === 0)
  check('morceau inconnu -> liste vide', stats.hardestNotes(undefined).length === 0)

  // Ecouter n'est pas jouer : sinon on inscrit un faux 100 % de justesse.
  check('ecoute jusqu au bout -> pas un passage joue', !stats.shouldRecordCompletion('listen', 0, 0))
  check('defile sans jouer -> pas un passage joue', !stats.shouldRecordCompletion('wait', 0, 0))
  check('joue meme imparfaitement -> passage compte', stats.shouldRecordCompletion('wait', 12, 5))
  check('tempo reel avec des erreurs -> passage compte', stats.shouldRecordCompletion('flow', 0, 8))

  check('durees lisibles', stats.formatDuration(45) === '45 s' && stats.formatDuration(600) === '10 min', [
    stats.formatDuration(45),
    stats.formatDuration(600),
    stats.formatDuration(3900),
  ])
  check('duree en heures', stats.formatDuration(3900) === '1 h 05', stats.formatDuration(3900))

  stats.saveStats(s)
  check('suivi relu depuis le stockage', stats.loadStats()['Gamme'].seconds === 45)
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: () => '{"Truc": 42, "Bidule": {"seconds": 10}}',
    setItem: () => {},
    removeItem: () => {},
  }
  const messy = stats.loadStats()
  check('entrees malformees ignorees', messy['Truc'] === undefined && messy['Bidule'].seconds === 10, messy)

  // On remet un stockage sain : les blocs suivants s'en servent.
  const store = new Map<string, string>()
  ;(globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  }
}

console.log('\n[remise a zero des compteurs]')
{
  const e = new Engine(gamme)
  e.setMode('wait')
  e.setHand('right')
  e.countInEnabled = false
  e.play()
  e.update(2)
  e.noteOn(64) // faux
  const first = e.consumePractice()
  check('le travail est restitue', Math.abs(first.seconds - 2) < 1e-6 && first.missed.length === 1, first)
  const second = e.consumePractice()
  check('rien n est compte deux fois', second.seconds === 0 && second.missed.length === 0, second)
}

console.log('\n[difficulte]')
{
  const { analyseDifficulty, levelStars } = await import('../src/lib/difficulty')
  const [gammeSong, ode, prelude, elise] = DEMO_SONGS
  const g = analyseDifficulty(gammeSong)
  const p = analyseDifficulty(prelude)
  const e = analyseDifficulty(elise)

  check(
    'niveaux dans 1..5 et note dans 0..100',
    [g, p, e].every((r) => r.level >= 1 && r.level <= 5 && r.score >= 0 && r.score <= 100),
    [g.level, p.level, e.level],
  )
  // Calibrage verifie sur de vrais fichiers MIDI (Twinkle, Gymnopedie, Fur
  // Elise, Fantaisie-Impromptu, Vol du bourdon) : ces reperes fixent l'echelle.
  check('la gamme de Do est de niveau debutant', g.level === 1, { level: g.level, score: g.score })
  check('les morceaux d etude restent en niveau 2', p.level === 2 && e.level === 2, {
    prelude: p.level,
    elise: e.level,
  })
  check('le prelude de Bach est plus dur que la gamme', p.score > g.score, { prelude: p.score, gamme: g.score })
  check('la Lettre a Elise est plus dure que la gamme', e.score > g.score, { elise: e.score, gamme: g.score })
  check('aucune touche noire detectee dans la gamme', g.metrics.accidentals === 0, g.metrics.accidentals)
  check(
    'les accords de la main gauche sont reperes dans l Ode a la joie',
    analyseDifficulty(ode).metrics.maxChord === 3,
    analyseDifficulty(ode).metrics.maxChord,
  )
  check('le prelude est reconnu comme dense', p.metrics.density > g.metrics.density, {
    prelude: p.metrics.density,
    gamme: g.metrics.density,
  })
  check('des raisons sont donnees pour un morceau non trivial', p.reasons.length > 0, p.reasons)
  check('l affichage en etoiles a 5 caracteres', levelStars(3) === '★★★☆☆', levelStars(3))

  // Une main seule n'est jamais plus dure que les deux mains reunies.
  check(
    'la main droite seule n est pas plus dure que le morceau entier',
    [g, p, e].every((r) => r.perHand.right <= r.level),
    [g, p, e].map((r) => [r.perHand.right, r.level]),
  )

  // Cas extremes construits pour verifier les bornes.
  const trivial = {
    title: 'trois notes',
    bpm: 60,
    duration: 10,
    notes: [60, 62, 64].map((midi, i) => ({
      midi,
      time: i * 2,
      duration: 1,
      hand: 'right' as const,
      velocity: 0.8,
    })),
  }
  check('un morceau de 3 notes espacees est niveau 1', analyseDifficulty(trivial).level === 1, analyseDifficulty(trivial).score)

  const brutal = {
    title: 'brutal',
    bpm: 180,
    duration: 20,
    notes: Array.from({ length: 400 }, (_, i) => ({
      midi: 30 + ((i * 7) % 60) + (i % 2 ? 1 : 0),
      time: i * 0.05,
      duration: 0.1,
      hand: (i % 2 ? 'right' : 'left') as const,
      velocity: 0.8,
    })),
  }
  const b = analyseDifficulty(brutal)
  check('un morceau tres dense et saute atteint le niveau 5', b.level === 5, { level: b.level, score: b.score })
}

console.log('\n[cours]')
{
  const { LESSONS, checkStep } = await import('../src/lib/lessons')
  check('10 lecons', LESSONS.length === 10, LESSONS.length)
  check('identifiants uniques', new Set(LESSONS.map((l) => l.id)).size === LESSONS.length)
  check(
    'chaque lecon a un exercice non vide',
    LESSONS.every((l) => l.drill.steps.length > 0 && l.drill.steps.every((s) => s.midis.length > 0)),
  )
  check(
    'notes dans l etendue d un piano',
    LESSONS.every((l) => l.drill.steps.every((s) => s.midis.every((m) => m >= 21 && m <= 108))),
  )
  check(
    'les exercices de lecture ne devoilent pas les touches',
    LESSONS.filter((l) => l.drill.show === 'staff').every((l) => !l.drill.reveal),
  )

  const single = { midis: [60], label: 'Do4' }
  check('rien d enfonce -> incomplet', checkStep(single, []) === 'partial')
  check('bonne note -> ok', checkStep(single, [60]) === 'ok')
  check('mauvaise note -> faux', checkStep(single, [61]) === 'wrong')
  check('bonne note + une fausse -> faux', checkStep(single, [60, 62]) === 'wrong')

  const chord = { midis: [60, 64, 67], label: 'Do majeur' }
  check('accord incomplet -> incomplet', checkStep(chord, [60, 64]) === 'partial')
  check('accord complet -> ok', checkStep(chord, [67, 60, 64]) === 'ok')
  check('accord + note etrangere -> faux', checkStep(chord, [60, 64, 67, 62]) === 'wrong')

  // Verifie que les accords annonces correspondent bien a leur recette.
  const majeurs = LESSONS.find((l) => l.id === 'accords-majeurs')!.drill.steps
  check(
    'accords majeurs = +4 puis +3 demi-tons',
    majeurs.every((s) => {
      const [a, b, c] = [...s.midis].sort((x, y) => x - y)
      return b - a === 4 && c - b === 3
    }),
    majeurs.map((s) => s.midis),
  )
  const mineurs = LESSONS.find((l) => l.id === 'accords-mineurs')!.drill.steps
  check(
    'accords mineurs = +3 puis +4 demi-tons',
    mineurs.every((s) => {
      const [a, b, c] = [...s.midis].sort((x, y) => x - y)
      return b - a === 3 && c - b === 4
    }),
    mineurs.map((s) => s.midis),
  )
  const gamme = LESSONS.find((l) => l.id === 'sept-notes')!.drill.steps.map((s) => s.midis[0])
  check('la gamme de Do ne contient aucune touche noire', gamme.every((m) => ![1, 3, 6, 8, 10].includes(m % 12)))
  check('la gamme monte du Do4 au Do5', gamme[0] === 60 && gamme[gamme.length - 1] === 72)
}

console.log('\n[progression des cours]')
{
  const lib = await import('../src/lib/library')
  lib.saveLessonProgress(['reperes', 'sept-notes'])
  check('progression relue', lib.loadLessonProgress().join() === 'reperes,sept-notes')
  lib.saveLessonProgress([])
  check('progression remise a zero', lib.loadLessonProgress().length === 0)
}

console.log('\n[import MIDI]')
{
  const m = new Midi()
  const right = m.addTrack()
  right.addNote({ midi: 72, time: 0, duration: 0.5 })
  right.addNote({ midi: 74, time: 0.5, duration: 0.5 })
  const left = m.addTrack()
  left.addNote({ midi: 48, time: 0, duration: 1 })
  const buf = m.toArray().buffer as ArrayBuffer

  const song = songFromMidiFile(buf, 'Test')
  check('3 notes importees', song.notes.length === 3, song.notes.length)
  check('piste aigue = main droite', song.notes.find((n) => n.midi === 72)?.hand === 'right')
  check('piste grave = main gauche', song.notes.find((n) => n.midi === 48)?.hand === 'left')
  const e = new Engine(song)
  e.setHand('right')
  e.setMode('wait')
  e.play()
  e.update(0.05)
  check('jouable apres import', e.waiting && e.upcomingTargets().join() === '72', e.upcomingTargets())
}

console.log('\n[regressions audit]')
{
  const lib = await import('../src/lib/library')
  const valid = { title: 'Valide', bpm: 60, duration: 3, notes: [[60, 1, 1, 0, 0.8], [62, 0, 1, 0, 0.8]] }
  const broken = [null, { ...valid, title: null }, { ...valid, bpm: 0 }, { ...valid, notes: [null] },
    { ...valid, notes: [[60, -1, 1, 0, 0.8]] }]
  localStorage.setItem('piano_live_library_v1', JSON.stringify([...broken, valid]))
  const restored = lib.loadLibrary()
  check('bibliotheque: une entree corrompue ne masque pas les morceaux valides', restored.length === 1 && restored[0].title === 'Valide')
  check('bibliotheque: notes restaurees dans l ordre chronologique', restored[0]?.notes[0].time === 0)
  const chordSong = { title: 'Audit', bpm: 60, duration: 3, notes: [60, 64].map(midi =>
    ({ midi, time: 0, duration: 1, velocity: 0.8, hand: 'right' as const })) }
  for (const mode of ['wait', 'flow'] as const) {
    const e = new Engine(chordSong)
    e.countInEnabled = false
    e.setMode('listen')
    e.setMode(mode)
    check(`${mode}: cibles restaurees apres ecoute`, e.upcomingTargets().join() === '60,64')
    e.play()
    e.update(0.01)
    e.noteOn(60)
    e.noteOn(60)
    check(`${mode}: note repetee sans double score`, e.hits === 1)
    e.noteOn(64)
    check(`${mode}: accord termine avec deux reussites`, e.hits === 2)
    e.setSong(chordSong)
    e.play()
    e.update(0.01)
    check(`${mode}: nouveau morceau repart sur le premier accord`, e.upcomingTargets().join() === '60,64')
  }
  const e = new Engine(chordSong)
  e.setMode('flow')
  e.noteOn(60)
  e.noteOn(61)
  check('pause: aucun score modifie', e.hits === 0 && e.misses === 0)
  e.play()
  e.noteOn(60)
  check('decompte: aucune note validee', e.hits === 0)
  e.setMode('wait')
  check('changer de mode annule le decompte', e.snapshot().countdown === null)
  e.setSong(chordSong)
  e.setMode('listen')
  e.play()
  e.update(1)
  check('ecoute exclue du temps de travail', e.consumePractice().seconds === 0)
  e.setSong(chordSong)
  e.setMode('flow')
  e.countInEnabled = false
  e.play()
  e.update(0.01)
  e.noteOn(60)
  e.update(0.5)
  const missed = e.consumePractice().missed
  check('notes omises attribuees au suivi', missed.length === 1 && missed[0][0] === 64 && missed[0][1] === 1)
  e.setSong({ ...chordSong, notes: chordSong.notes.map(n => ({ ...n, time: 0.95 })) })
  e.setMode('wait')
  e.setLoopStart(0)
  e.setLoopEnd(1)
  e.play()
  e.update(1.1)
  check('boucle: derniere note attendue meme si une image depasse B', e.waiting && e.time === 0.95)
}

console.log('\n[bibliotheque portable et clavier tactile]')
{
  const { exportLibrary, importLibrary } = await import('../src/lib/library')
  const original = { ...gamme, title: 'Mon exercice' }
  const raw = exportLibrary([original])
  const restored = importLibrary(raw, [])
  check('export puis import conserve les notes', restored[0].notes.length === original.notes.length)
  check('restaurer deux fois ne duplique pas le morceau', importLibrary(raw, restored).length === 1)
  check('collision de titre renommee sans ecrasement', importLibrary(raw, [], [original])[0].title === 'Mon exercice (2)')
  let rejected = false
  try { importLibrary('{"format":"piano-live-library","version":1,"songs":[null]}', restored) } catch { rejected = true }
  check('sauvegarde invalide rejetee sans toucher a l existant', rejected && restored.length === 1)
  const { PointerNotes } = await import('../src/lib/pointerNotes')
  const fingers = new PointerNotes()
  const events: string[] = []
  const down = (n: number) => { events.push(`on:${n}`) }
  const up = (n: number) => { events.push(`off:${n}`) }
  fingers.move(1, 60, down, up)
  fingers.move(2, 64, down, up)
  check('deux doigts jouent un accord', events.join() === 'on:60,on:64')
  fingers.move(1, 62, down, up)
  check('glisse relache l ancienne note et joue la nouvelle', events.slice(-2).join() === 'off:60,on:62')
  fingers.move(3, 64, down, up)
  fingers.move(2, null, down, up)
  check('une touche partagee reste active', !events.includes('off:64'))
  fingers.clear(up)
  check('nettoyage relache toutes les notes', events.slice(-2).join() === 'off:62,off:64')
}
{
  console.log('\n[apprentissage guide]')
  const { guidedPassages } = await import('../src/lib/guided')
  const song = { title: 'Guide test', bpm: 60, duration: 8, notes: [
    { midi: 60, time: 0, duration: 0.5, hand: 'right' as const, velocity: 0.8 },
    { midi: 64, time: 3.9, duration: 0.1, hand: 'right' as const, velocity: 0.8 },
    { midi: 67, time: 4, duration: 1, hand: 'right' as const, velocity: 0.8 },
    { midi: 48, time: 4, duration: 1, hand: 'left' as const, velocity: 0.8 },
  ] }
  const parts = guidedPassages(song)
  check('guide: chaque note appartient a exactement un passage', song.notes.every(n => parts.filter(p => n.time >= p.start && n.time < p.end).length === 1))
  check('guide: accord a la frontiere conserve entier', parts.length === 2 && parts[1].start === 4)
  check('guide: morceau vide sans passage', guidedPassages({ ...song, notes: [] }).length === 0)
  const e = new Engine(song)
  e.setLoopStart(0); e.setLoopEnd(4)
  let ends = 0
  e.onPassageEnd = () => { ends++ }
  e.play(); e.update(0.1); e.noteOn(60); e.update(5)
  check('guide: derniere note attendue avant bilan', e.waiting && ends === 0)
  e.noteOn(64); e.update(0.2)
  check('guide: arret au bord sans avancer au passage suivant', !e.playing && e.time === 4 && ends === 1 && !e.finished)
  e.update(1)
  check('guide: bilan declenche une seule fois', ends === 1)
}
{
  console.log('\n[enchaînement au tempo original]')
  const song = { title: 'Tempo test', bpm: 60, duration: 2, notes: [
    { midi: 60, time: 0.5, duration: 0.1, hand: 'right' as const, velocity: 0.8 },
    { midi: 64, time: 1.5, duration: 0.1, hand: 'right' as const, velocity: 0.8 },
    { midi: 67, time: 1.95, duration: 0.05, hand: 'right' as const, velocity: 0.8 },
  ] }
  const e = new Engine(song)
  e.setMode('flow'); e.setHand('both'); e.countInEnabled = false
  e.setLoopStart(0); e.setLoopEnd(2)
  let ends = 0
  e.onPassageEnd = () => ends++
  e.play(); e.update(0.4); e.noteOn(60)
  e.update(1.2); e.noteOn(64)
  check('les avances et retards ne se compensent pas', Math.abs(e.timing.averageOffset) < 1e-6 && Math.abs(e.timing.averageAbsoluteOffset - 0.1) < 1e-6)
  e.update(0.41)
  check('derniere note: fenetre tardive disponible meme en fin de morceau', ends === 0 && e.playing && !e.finished)
  e.noteOn(67); e.update(0.3)
  check('fin cumulative: trois notes validees et arret unique', e.hits === 3 && e.misses === 0 && ends === 1 && !e.playing)
  e.reset()
  check('recommencer efface les mesures rythmiques precedentes', e.timing.onTime === 0 && e.timing.averageAbsoluteOffset === 0 && e.timing.lastOffset === null)
  e.play(); e.update(3)
  check('silence: toutes les notes comptees ratees y compris la derniere', e.hits === 0 && e.misses === 3 && ends === 2)
}
{
  console.log('\n[conseils et reprise du guide]')
  const { guideAdvice, guideKey, loadGuideProgress, saveGuideProgress } = await import('../src/lib/guideProgress')
  check('conseil: exemple 100% notes et 54% rythme', guideAdvice('flow', 48, 0, 26, 48).includes('rythme à consolider'))
  check('conseil: notes fragiles avant rythme', guideAdvice('flow', 20, 10, 20, 30).includes('notes lentement'))
  check('conseil: resultat solide invite a avancer', guideAdvice('flow', 48, 0, 40, 48).includes('passer à la suite'))
  check('conseil: silence ne felicite pas', guideAdvice('flow', 0, 48, 0, 48).includes('aucune note'))
  check('conseil: attente ne pretend pas evaluer le rythme', guideAdvice('wait', 48, 0, 0, 48).includes('sera évalué'))
  const previous = globalThis.localStorage
  const memory = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => memory.set(k, v) } })
  const key = guideKey(DEMO_SONGS[0])
  const progress = { index: 2, step: 4, unlocked: 3, done: false }
  check('guide: sauvegarde reussie', saveGuideProgress(key, progress))
  check('guide: position et deblocages relus', JSON.stringify(loadGuideProgress(key, 8)) === JSON.stringify(progress))
  check('guide: autre arrangement distingue', guideKey({ ...DEMO_SONGS[0], bpm: DEMO_SONGS[0].bpm + 1 }) !== key)
  memory.set(key, '{invalid')
  check('guide: stockage corrompu ne bloque pas', loadGuideProgress(key, 8).index === 0)
  memory.set(key, JSON.stringify({ index: 99, step: 99, unlocked: 1, done: true }))
  const bounded = loadGuideProgress(key, 8)
  check('guide: position bornee aux passages accessibles', bounded.index === 1 && bounded.step === 4 && !bounded.done)
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { setItem: () => { throw new Error('quota') } } })
  check('guide: echec de sauvegarde signale', !saveGuideProgress(key, progress))
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: previous })
}
{
  const { rhythmAdvice } = await import('../src/lib/attempt')
  const e = new Engine(DEMO_SONGS[0])
  e.setMode('flow'); e.setHand('both'); e.speed = 0.65
  e.onPassageEnd = () => {}
  e.setLoopStart(0); e.setLoopEnd(3); e.reset(); e.play()
  e.noteOn(60)
  check('capture: decompte exclu', e.attempt.events.length === 0 && e.attempt.elapsed === 0)
  for (let i = 0; i < 1000 && e.snapshot().countdown !== null; i++) e.update(0.02)
  e.update(0.2); e.noteOn(60, 0.42); e.recordPedal(true)
  e.update(0.3); e.noteOff(60)
  const events = [...e.attempt.events]
  const on = events.find(x => 'down' in x && x.down)
  const off = events.find(x => 'down' in x && !x.down)
  check('capture: temps reels a vitesse lente', !!on && Math.abs(on.time - 0.2) < 0.001 && !!off && Math.abs(off.time - 0.5) < 0.001)
  check('capture: intensite conservee', !!on && 'velocity' in on && on.velocity === 0.42)
  check('capture: pedale conservee', events.some(x => 'pedal' in x && x.pedal))
  e.pause(); e.update(2); e.noteOn(63)
  check('capture: pause exclue', e.attempt.events.length === events.length && Math.abs(e.attempt.elapsed - 0.5) < 0.001)
  e.reset()
  check('capture: nouvel essai efface precedent', e.attempt.events.length === 0 && e.attempt.elapsed === 0)
  check('conseil: anticipation sans diagnostic acceleration', rhythmAdvice(23, 6).includes('surtout en avance'))
  check('conseil: retard', rhythmAdvice(3, 10).includes('surtout en retard'))
  check('conseil: irregularite', rhythmAdvice(10, 9).includes('tantôt'))
  check('conseil: pas de conclusion sur deux notes', rhythmAdvice(2, 0) === '')
}

console.log('\n[note anticipee en mode attente]')
{
  const e = new Engine(gamme)
  e.setMode('wait'); e.setHand('right'); e.play(); e.update(0.05)
  e.noteOn(60); e.noteOff(60)
  for (let i = 0; i < 12; i++) e.update(0.05) // Re attendu a 0.75 s, on est a 0.60 s
  check('note juste 150 ms en avance acceptee', e.noteOn(62) === true && e.hits === 2 && e.misses === 0)
  e.noteOff(62)
  for (let i = 0; i < 5; i++) e.update(0.05)
  check('accord deja joue franchi sans arret', !e.waiting && e.time > 0.75, { waiting: e.waiting, time: e.time })
  check('note suivante attendue ensuite', e.upcomingTargets()[0] === 64)
  e.reset(); e.play(); e.update(0.05); e.noteOn(60)
  e.update(0.1) // Re a 0.75 s : encore 0.65 s, hors marge
  check('note jouee trop tot refusee', e.noteOn(62) === false && e.hits === 1)
  e.speed = 0.5; e.update(0.4) // 0.2 s de morceau a mi-vitesse : reste 0.35 s = 0.7 s reelles
  check('marge en temps reel (vitesse 50 %)', e.noteOn(62) === false)
}

console.log('\n[demarrage depuis le clavier]')
{
  const e = new Engine(DEMO_SONGS[2]) // Prelude : 1re note main droite a 0.45 s
  e.setMode('wait'); e.setHand('right')
  check('fausse note : ne lance rien', e.startOn(61) === false && !e.playing)
  check('bonne note : lance et compte', e.startOn(55) === true && e.playing && e.hits === 1)
  for (let i = 0; i < 12; i++) e.update(0.05)
  check('premiere note franchie sans attente', !e.waiting && e.time > 0.46, { waiting: e.waiting, time: e.time })
  check('deja en lecture : startOn sans effet', e.startOn(60) === false && e.hits === 1)
  const flow = new Engine(DEMO_SONGS[0]); flow.setMode('flow')
  check('tempo reel : pas de demarrage au clavier', flow.startOn(60) === false && !flow.playing)
}

console.log('\n[lettre a elise — mains alignees]')
{
  const elise = DEMO_SONGS[3]
  const spb = 60 / elise.bpm
  const rightOnsets = elise.notes.filter(n => n.hand === 'right').map(n => n.time)
  const left = elise.notes.filter(n => n.hand === 'left')
  check('chaque accord de main gauche tombe avec une note de main droite',
    left.every(l => rightOnsets.some(t => Math.abs(t - l.time) < 1e-6)),
    left.filter(l => !rightOnsets.some(t => Math.abs(t - l.time) < 1e-6)).map(l => l.time / spb))
  const longRight = elise.notes.filter(n => n.hand === 'right' && n.duration > 0.8 * spb).map(n => n.time)
  const leftOnsets = [...new Set(left.map(l => l.time))]
  check('les notes longues de la melodie tombent sur les accords',
    longRight.length === leftOnsets.length && longRight.every((t, i) => Math.abs(t - leftOnsets[i]) < 1e-6),
    { melodie: longRight.map(t => t / spb), accords: leftOnsets.map(t => t / spb) })
  const lastRight = Math.max(...elise.notes.filter(n => n.hand === 'right').map(n => n.time))
  check('la main gauche ne joue pas apres la fin de la melodie', left.every(l => l.time <= lastRight + 1e-6))
}

console.log('\n[tempo reel — note sautee dans un trait rapide]')
{
  const { buildChords } = await import('../src/lib/song')
  const run = (skip: number | null) => {
    const song = DEMO_SONGS[2]
    const e = new Engine(song); e.countInEnabled = false; e.setMode('flow'); e.setHand('right'); e.play()
    const chords = buildChords(song.notes.filter(n => n.hand === 'right')).slice(0, 12)
    let k = 0
    while (k < chords.length || e.time < chords[11].time + 0.5) {
      e.update(0.01)
      while (k < chords.length && chords[k].time <= e.time) {
        if (k !== skip) for (const m of chords[k].midis) { e.noteOn(m); e.noteOff(m) }
        k++
      }
    }
    return e
  }
  const perfect = run(null)
  check('jeu parfait : 12 justes', perfect.hits === 12 && perfect.misses === 0, perfect)
  const skipped = run(3)
  check('une note sautee = une seule erreur', skipped.hits === 11 && skipped.misses === 1, { hits: skipped.hits, misses: skipped.misses })
  check('la note sautee est imputee', skipped.missedByPitch.size === 1)
}
console.log(failures === 0 ? '\nTout est vert.\n' : `\n${failures} echec(s).\n`)
process.exit(failures === 0 ? 0 : 1)
