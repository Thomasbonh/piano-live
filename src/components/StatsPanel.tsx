import { analyseDifficulty, levelStars } from '../lib/difficulty'
import type { Song } from '../lib/song'
import { formatDuration, hardestNotes, totalSeconds, type StatsStore } from '../lib/stats'

/** Panneau « Progression » : ou en est le travail, morceau par morceau. */

interface Props {
  stats: StatsStore
  songs: Song[]
  lessonsDone: number
  lessonsTotal: number
  onClose: () => void
  onPick: (title: string) => void
}

export function StatsPanel({ stats, songs, lessonsDone, lessonsTotal, onClose, onPick }: Props) {
  const rows = Object.entries(stats)
    .filter(([, s]) => s.seconds > 0 || s.completions > 0)
    .sort((a, b) => b[1].lastPlayed - a[1].lastPlayed)

  const total = totalSeconds(stats)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <header className="modal-head">
          <h2>Progression</h2>
          <button onClick={onClose} title="Fermer">
            ✕
          </button>
        </header>

        <div className="stats-totals">
          <div>
            <b>{formatDuration(total)}</b>
            <span>de piano au total</span>
          </div>
          <div>
            <b>{rows.length}</b>
            <span>morceau{rows.length > 1 ? 'x' : ''} travaille{rows.length > 1 ? 's' : ''}</span>
          </div>
          <div>
            <b>
              {lessonsDone} / {lessonsTotal}
            </b>
            <span>lecons terminees</span>
          </div>
        </div>

        <div className="stats-list">
          {rows.length === 0 && (
            <p className="search-hint">
              Rien encore. Choisis un morceau de niveau 1, lance-le en mode Attente : le temps passe et les notes
              qui te resistent apparaitront ici.
            </p>
          )}
          {rows.map(([title, s]) => {
            const song = songs.find((x) => x.title === title)
            const trouble = hardestNotes(s, 3)
            return (
              <div key={title} className="stats-row">
                <div className="stats-row-main">
                  <strong>
                    {song && <span className="stars">{levelStars(analyseDifficulty(song).level)}</span>} {title}
                  </strong>
                  <span>
                    {formatDuration(s.seconds)}
                    {s.completions > 0 && ` · ${s.completions} passage${s.completions > 1 ? 's' : ''}`}
                    {s.bestAccuracy > 0 && ` · record ${s.bestAccuracy} %`}
                  </span>
                  {trouble.length > 0 && (
                    <span className="stats-trouble">
                      a retravailler : {trouble.map((n) => `${n.name} (${n.count})`).join(', ')}
                    </span>
                  )}
                </div>
                {song && (
                  <button
                    onClick={() => {
                      onPick(title)
                      onClose()
                    }}
                  >
                    Ouvrir
                  </button>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
