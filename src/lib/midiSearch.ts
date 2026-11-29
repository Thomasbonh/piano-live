/**
 * Recherche de fichiers MIDI en ligne via l'API publique de BitMidi.
 * Les deux endpoints renvoient `access-control-allow-origin: *`, donc le
 * navigateur peut les appeler directement (pas de proxy necessaire).
 *
 * Attention : ce sont des transcriptions deposees par des utilisateurs. Beaucoup
 * de morceaux recents sont encore proteges par le droit d'auteur — a n'utiliser
 * que pour ta pratique personnelle.
 */

const API = 'https://bitmidi.com/api/midi/search'
const HOST = 'https://bitmidi.com'

export interface SearchHit {
  id: number
  name: string
  downloadUrl: string
  views: number
}

interface ApiResponse {
  result?: {
    results?: { id: number; name: string; downloadUrl: string; views?: number }[]
  }
}

export async function searchMidi(query: string, signal?: AbortSignal): Promise<SearchHit[]> {
  const q = query.trim()
  if (!q) return []
  const res = await fetch(`${API}?q=${encodeURIComponent(q)}`, { signal })
  if (!res.ok) throw new Error(`La recherche a echoue (${res.status}).`)
  const data = (await res.json()) as ApiResponse
  const hits = data.result?.results ?? []
  return hits
    .filter((h) => typeof h.downloadUrl === 'string')
    .map((h) => ({
      id: h.id,
      name: h.name.replace(/\.midi?$/i, ''),
      downloadUrl: h.downloadUrl,
      views: h.views ?? 0,
    }))
}

export async function downloadMidi(hit: SearchHit, signal?: AbortSignal): Promise<ArrayBuffer> {
  const url = hit.downloadUrl.startsWith('http') ? hit.downloadUrl : HOST + hit.downloadUrl
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`Telechargement impossible (${res.status}).`)
  const buffer = await res.arrayBuffer()
  // Un fichier MIDI commence toujours par l'entete "MThd".
  const head = new Uint8Array(buffer.slice(0, 4))
  if (String.fromCharCode(...head) !== 'MThd') throw new Error("Ce fichier n'est pas un MIDI valide.")
  return buffer
}
