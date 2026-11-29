/**
 * Telecharge les echantillons du Salamander Grand Piano (Alexander Holm,
 * licence CC-BY 3.0) dans public/piano/, pour que l'application sonne comme un
 * vrai piano et fonctionne ensuite hors ligne.
 *
 *   node scripts/fetch-piano-samples.mjs
 *
 * Le jeu couvre un echantillon tous les 3 demi-tons ; les hauteurs
 * intermediaires sont obtenues par transposition a la lecture.
 */
import { mkdir, writeFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

const BASE = 'https://tonejs.github.io/audio/salamander'
const OUT = join(process.cwd(), 'public', 'piano')

const NAMES = ['A0']
for (let octave = 1; octave <= 6; octave++) {
  NAMES.push(`C${octave}`, `Ds${octave}`, `Fs${octave}`, `A${octave}`)
}
NAMES.push('C7', 'Ds7', 'Fs7', 'A7', 'C8')

await mkdir(OUT, { recursive: true })

let downloaded = 0
let skipped = 0
let bytes = 0

await Promise.all(
  NAMES.map(async (name) => {
    const file = join(OUT, `${name}.mp3`)
    try {
      const info = await stat(file)
      if (info.size > 1000) {
        skipped++
        bytes += info.size
        return
      }
    } catch {
      /* fichier absent : on telecharge */
    }
    const res = await fetch(`${BASE}/${name}.mp3`)
    if (!res.ok) throw new Error(`${name}.mp3 : HTTP ${res.status}`)
    const buffer = Buffer.from(await res.arrayBuffer())
    await writeFile(file, buffer)
    downloaded++
    bytes += buffer.length
  }),
)

console.log(
  `${downloaded} echantillon(s) telecharge(s), ${skipped} deja present(s) — ` +
    `${(bytes / 1024 / 1024).toFixed(1)} Mo dans public/piano/`,
)
