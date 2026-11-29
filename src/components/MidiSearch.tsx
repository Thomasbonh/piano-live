import { useEffect, useRef, useState } from 'react'
import { downloadMidi, searchMidi, type SearchHit } from '../lib/midiSearch'

/** Panneau de recherche de morceaux MIDI en ligne. */

interface Props {
  initialQuery?: string
  onClose: () => void
  /** Recoit le fichier telecharge ; retourne le titre ajoute a la bibliotheque. */
  onPick: (buffer: ArrayBuffer, name: string) => string | null
}

export function MidiSearch({ onClose, onPick, initialQuery = '' }: Props) {
  const [query, setQuery] = useState(initialQuery)
  const [hits, setHits] = useState<SearchHit[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [downloading, setDownloading] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [added, setAdded] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // La requete en cours ne doit etre annulee QU'A la fermeture du panneau.
  // (Cet effet ne doit dependre de rien : l'application se redessine plusieurs
  // fois par seconde, et tout nettoyage declenche ici tuerait la recherche.)
  useEffect(() => {
    inputRef.current?.focus()
    return () => abortRef.current?.abort()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const run = async () => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setError(null)
    setAdded(null)
    try {
      setHits(await searchMidi(query, controller.signal))
    } catch (e) {
      // Une recherche interrompue par une nouvelle recherche est normale ; toute
      // autre interruption doit se voir plutot que de laisser le panneau vide.
      const aborted = (e as Error).name === 'AbortError'
      if (!aborted || controller === abortRef.current) {
        setError(
          aborted
            ? 'La recherche a ete interrompue. Reessaie.'
            : e instanceof Error
              ? e.message
              : 'Recherche impossible.',
        )
        setHits(null)
      }
    } finally {
      setBusy(false)
    }
  }

  const pick = async (hit: SearchHit) => {
    setDownloading(hit.id)
    setError(null)
    try {
      const buffer = await downloadMidi(hit)
      const title = onPick(buffer, hit.name)
      if (title) setAdded(title)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Telechargement impossible.')
    } finally {
      setDownloading(null)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>Chercher un morceau</h2>
          <button onClick={onClose} title="Fermer">
            ✕
          </button>
        </header>

        <form
          className="search-row"
          onSubmit={(e) => {
            e.preventDefault()
            void run()
          }}
        >
          <input
            ref={inputRef}
            type="search"
            value={query}
            placeholder="Titre ou compositeur — ex. clair de lune, ludovico einaudi"
            onChange={(e) => setQuery(e.target.value)}
          />
          <button className="primary" type="submit" disabled={busy || !query.trim()}>
            {busy ? 'Recherche...' : 'Chercher'}
          </button>
        </form>

        {error && <p className="search-error">{error}</p>}
        {added && (
          <p className="search-added">
            « {added} » ajoute a ta bibliotheque — ferme cette fenetre pour le jouer.
          </p>
        )}

        <div className="search-results">
          {hits === null && !busy && (
            <p className="search-hint">
              Les fichiers viennent de bitmidi.com, une base de MIDI deposes par des utilisateurs. La
              qualite varie beaucoup d'une transcription a l'autre : essaie-en plusieurs. Verifie que
              tu as le droit d'utiliser le morceau — beaucoup d'oeuvres recentes sont encore protegees.
            </p>
          )}
          {hits?.length === 0 && <p className="search-hint">Aucun resultat pour cette recherche.</p>}
          {hits?.map((hit) => (
            <div key={hit.id} className="search-hit">
              <div>
                <strong>{hit.name}</strong>
                <span>{hit.views.toLocaleString('fr-FR')} vues</span>
              </div>
              <button onClick={() => void pick(hit)} disabled={downloading !== null}>
                {downloading === hit.id ? '...' : 'Ajouter'}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
