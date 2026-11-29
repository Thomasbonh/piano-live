import { useState } from 'react'
import { createBackup, restoreBackup, validateBackup } from '../lib/backup'

export function TransferBackup() {
  const [pending, setPending] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const download = () => {
    try {
      const url = URL.createObjectURL(new Blob([createBackup(localStorage)], {type:'application/json'}))
      const link = document.createElement('a')
      link.href = url; link.download = 'piano-live-sauvegarde-complete.json'; link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage('Sauvegarde complète téléchargée. Tu peux la restaurer à la nouvelle adresse.')
    } catch { setMessage('Le stockage du navigateur est inaccessible.') }
  }
  return <section className="backup-area" style={{flexWrap:'wrap'}} aria-label="Transférer toutes mes données">
    <div><strong>Changer de navigateur ou d’adresse</strong><p>Transfère tes morceaux, ta progression, tes cours et tes réglages.</p></div>
    <div className="library-actions"><button onClick={download}>Tout sauvegarder</button><label className="file-btn">Importer une sauvegarde complète<input type="file" accept=".json,application/json" aria-label="Importer une sauvegarde complète" onChange={async e => {
      const file = e.target.files?.[0]; e.target.value = ''; setPending(null)
      if (!file) return
      try { if (file.size > 10 * 1024 * 1024) throw new Error('Le fichier dépasse 10 Mo.'); const raw = await file.text(); validateBackup(raw); setPending(raw); setMessage('') }
      catch (error) { setMessage(error instanceof Error ? error.message : 'Sauvegarde illisible.') }
    }} /></label></div>
    {pending && <div><p>Cette restauration remplace les données Piano Live de ce navigateur par celles de la sauvegarde.</p><div className="library-actions"><button className="primary" onClick={() => {
      try { restoreBackup(pending, localStorage); window.location.reload() }
      catch { setMessage('Restauration impossible. Vérifie l’espace disponible dans ce navigateur.'); setPending(null) }
    }}>Restaurer toutes mes données</button><button onClick={() => setPending(null)}>Annuler</button></div></div>}
    {message && <p className="library-message" role="status">{message}</p>}
  </section>
}
