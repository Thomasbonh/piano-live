import { useState } from 'react'

const selections = [
  { title: 'Gamme de do', composer: 'Échauffement', level: 1, version: 'Exercice inclus', why: 'Pour retrouver tes repères et travailler une pulsation régulière avant un nouveau morceau.', query: '', included: 0 },
  { title: 'Ode à la joie', composer: 'Beethoven', level: 2, version: 'Arrangement débutant inclus', why: 'Une mélodie facile à retenir pour travailler les deux mains sans trop de déplacements.', query: '', included: 1 },
  { title: 'Ah ! vous dirai-je, maman', composer: 'Air traditionnel', level: 1, version: 'Mélodie avec accompagnement simple', why: 'Une bonne pause entre deux séances de Bach. Évite les variations de Mozart, beaucoup plus difficiles.', query: 'twinkle twinkle little star', included: -1 },
  { title: 'Prélude en do majeur · BWV 846', composer: 'J. S. Bach', level: 2, version: 'Les 8 premières mesures, incluses', why: 'Ton point de repère : des arpèges réguliers et une main gauche peu mobile. Enchaîne les passages avant de chercher la version complète.', query: '', included: 2 },
  { title: 'Menuet en sol majeur · BWV Anh. 114', composer: 'Christian Petzold', level: 2, version: 'Version pour piano solo', why: 'Mon premier choix après ton extrait de Bach : une mélodie claire, des phrases courtes et un nouveau rythme à trois temps.', query: 'minuet g major', included: -1 },
  { title: 'La Candeur · op. 100 n° 1', composer: 'Friedrich Burgmüller', level: 2, version: 'Piano solo, à travailler lentement', why: 'Pour retrouver un jeu calme et lié. Les accords demandent un peu plus de coordination que ton extrait du Prélude.', query: 'burgmuller candeur', included: -1 },
  { title: 'Mélodie · op. 68 n° 1', composer: 'Robert Schumann', level: 2, version: 'Piano solo', why: 'Courte et chantante : un bon choix pour faire ressortir la main droite et garder un accompagnement discret.', query: 'schumann melody', included: -1 },
  { title: 'Prélude en do majeur · BWV 846', composer: 'J. S. Bach', level: 3, version: 'Version complète, sans la fugue', why: 'La suite naturelle quand tes 8 mesures deviennent fluides. Plus long, avec davantage de changements de positions et d’harmonies.', query: 'bach prelude c major', included: -1 },
  { title: 'Gymnopédie n° 1', composer: 'Erik Satie', level: 3, version: 'Version originale pour piano solo', why: 'Pour la suite : le tempo lent est séduisant, mais les sauts de main gauche et l’équilibre sonore demandent du travail.', query: 'gymnopedie', included: -1 },
]

export function Discover({ onPlay, onSearch }: { onPlay: (index: number) => void; onSearch: (query: string) => void }) {
  const [level, setLevel] = useState(2)
  return <main className="discover">
    <header><span className="eyebrow">TON PROCHAIN MORCEAU</span><h2>À découvrir</h2><p>Tu travailles les 8 premières mesures du Prélude de Bach. Commence par cette sélection proche de ton exercice actuel.</p></header>
    <nav className="discover-filters" aria-label="Niveau recommandé">{[[1, 'Plus accessible'], [2, 'Proche de ton Bach'], [3, 'Pour la suite'], [0, 'Tout voir']].map(([value, label]) => <button key={value} aria-pressed={level === value} onClick={() => setLevel(Number(value))}>{label}</button>)}</nav>
    <p className="discover-note">Les niveaux sont des repères de travail, pas des notes d’examen. Ils dépendent de la version : après import, la bibliothèque estime la difficulté du fichier réellement choisi. Un morceau lent n’est pas forcément facile.</p>
    <div className="discover-grid">{selections.filter(s => level === 0 || s.level === level).map(s => <article key={s.title + s.version}>
      <span className="eyebrow">{s.level === 1 ? 'NIVEAU 1 · DÉBUTANT' : s.level === 2 ? 'NIVEAU 2 · FACILE' : 'NIVEAU 3 · PROCHAIN DÉFI'}</span>
      <h3>{s.title}</h3><p className="discover-composer">{s.composer}</p><strong>{s.version}</strong><p>{s.why}</p>
      <button className="primary" onClick={() => s.included >= 0 ? onPlay(s.included) : onSearch(s.query)}>{s.included >= 0 ? 'Ouvrir le morceau' : 'Chercher un MIDI'}</button>
      {s.included < 0 && <small>Recherche en ligne : disponibilité et qualité des arrangements variables.</small>}
    </article>)}</div>
    <footer><p>Mon conseil : essaie d’abord le Menuet en sol ou la Mélodie de Schumann, un petit passage à la fois avec le guide.</p><small>Repères éditoriaux : <a href="https://www.alfred.com/products/bach-first-lessons-in-bach-ed-carroll-00-pc-0004707" target="_blank" rel="noreferrer">Premières pièces de Bach et de son entourage</a> · <a href="https://www.henle.de/us/Prelude-and-Fugue-C-major-BWV-846-Well-Tempered-Clavier-Part-I/HN-642" target="_blank" rel="noreferrer">Prélude BWV 846</a>. La sélection et les trois groupes ci-dessus sont nos recommandations pédagogiques.</small></footer>
  </main>
}
