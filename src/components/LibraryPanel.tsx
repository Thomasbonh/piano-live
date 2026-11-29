import { useEffect, useRef, useState } from 'react'
import { TransferBackup } from './TransferBackup'
import { analyseDifficulty } from '../lib/difficulty'
import { exportLibrary } from '../lib/library'
import type { Song } from '../lib/song'

interface Props {
  songs: Song[]
  library: Song[]
  current: string
  onClose: () => void
  onPick: (index: number) => void
  onImportMidi: (file: File) => Promise<void>
  onRestore: (file: File) => Promise<number>
  onSearch: () => void
  onRemove: (index: number) => void
  onUndo: () => void
  canUndo: boolean
}

export function LibraryPanel({ songs, library, current, onClose, onPick, onImportMidi, onRestore, onSearch, onRemove, onUndo, canUndo }: Props) {
  const [query, setQuery] = useState('')
  const [level, setLevel] = useState('all')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const dialog = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    dialog.current?.querySelector<HTMLInputElement>('input[type="search"]')?.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current() }
      if (e.key !== 'Tab') return
      const items = [...(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select') ?? [])]
      const first = items[0], last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus() }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('keydown', key); previous?.focus() }
  }, [])
  const normal = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const rows = songs.map((song, index) => ({ song, index, difficulty: analyseDifficulty(song) }))
    .filter(({song, difficulty}) => normal(song.title).includes(normal(query)) && (level === 'all' || difficulty.level <= Number(level)))
  const backup = () => {
    const url = URL.createObjectURL(new Blob([exportLibrary(library)], {type: 'application/json'}))
    const link = document.createElement('a')
    link.href = url
    link.download = `piano-live-bibliotheque-${new Date().toISOString().slice(0,10)}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setMessage('Sauvegarde téléchargée : conserve ce fichier pour retrouver tes morceaux importés.')
  }
  return <div className="modal-backdrop library-backdrop" onClick={onClose}>
    <div ref={dialog} className="modal library-modal" role="dialog" aria-modal="true" aria-labelledby="library-title" onClick={e => e.stopPropagation()}>
      <header className="modal-head"><div><span className="eyebrow">TON RÉPERTOIRE</span><h2 id="library-title">Bibliothèque</h2></div><button aria-label="Fermer la bibliothèque" onClick={onClose}>✕</button></header>
      <div className="library-filters"><input type="search" aria-label="Filtrer les morceaux" placeholder="Un titre, un compositeur…" value={query} onChange={e => setQuery(e.target.value)} /><select aria-label="Niveau maximum" value={level} onChange={e => setLevel(e.target.value)}><option value="all">Tous les niveaux</option><option value="1">Débutant</option><option value="2">Jusqu’à facile</option><option value="3">Jusqu’à intermédiaire</option></select></div>
      <div className="library-list">
        {rows.map(({song,index,difficulty}) => <div className="library-row" key={song.title}><button className={`library-song ${song.title === current ? 'selected' : ''}`} onClick={() => onPick(index)}>
          <span className="song-icon" aria-hidden="true">{song.title === current ? '♫' : '♪'}</span><span className="song-details"><strong>{song.title}</strong><span>{index < songs.length - library.length ? 'Morceau inclus' : 'Ma collection'} · {Math.round(song.bpm)} BPM · {Math.floor(song.duration / 60)}:{String(Math.floor(song.duration % 60)).padStart(2,'0')}</span></span><span className={`level level-${difficulty.level}`}>{difficulty.label}</span><span aria-hidden="true">↗</span>
        </button>{index >= songs.length - library.length && <button className="remove-song" aria-label={`Retirer ${song.title}`} title="Retirer ce morceau" onClick={() => onRemove(index)}>✕</button>}</div>)}
        {!rows.length && <div className="library-empty">Aucun morceau trouvé. Essaie un autre titre ou un niveau plus élevé.</div>}
      </div>
      <div className="library-actions"><label className="file-btn primary">+ Importer un MIDI<input type="file" accept=".mid,.midi" aria-label="Importer un MIDI" disabled={busy} onChange={async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; setBusy(true); try { await onImportMidi(file) } finally { setBusy(false) } }} /></label><button onClick={onSearch}>Chercher en ligne ↗</button></div>
      <div className="backup-area"><div><strong>Garde tes morceaux avec toi</strong><p>Exporte tes imports, puis retrouve-les dans un autre navigateur.</p></div><div className="library-actions"><button disabled={!library.length || busy} onClick={backup}>Exporter ({library.length})</button><label className="file-btn">Restaurer<input type="file" accept=".json,application/json" aria-label="Restaurer une bibliothèque" disabled={busy} onChange={async e => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; setBusy(true); try { const added = await onRestore(file); setMessage(`${added} morceau${added > 1 ? 'x' : ''} ajouté${added > 1 ? 's' : ''}. Les morceaux déjà présents sont conservés.`) } catch (error) { setMessage(error instanceof Error ? error.message : 'Impossible de lire la sauvegarde.') } finally { setBusy(false) } }} /></label></div></div>
      <TransferBackup />
      {canUndo && <button onClick={onUndo}>↶ Annuler le dernier retrait</button>}
      <p className="library-message" role="status">{busy ? 'Lecture du fichier…' : message || `${rows.length} morceau${rows.length > 1 ? 'x' : ''} disponible${rows.length > 1 ? 's' : ''}`}</p>
    </div>
  </div>
}
