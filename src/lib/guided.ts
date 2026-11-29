import { buildChords, type Song } from './song'

/** Short time windows, aligned with note onsets; never split a chord. */
export function guidedPassages(song: Song) {
  const times = buildChords(song.notes).map(chord => chord.time)
  const sections: { start: number; end: number }[] = []
  const seconds = Math.max(3, Math.min(8, 4 * 60 / (song.bpm || 60)))
  let i = 0
  while (i < times.length) {
    const start = times[i]
    let j = i + 1
    while (j < times.length && times[j] - start < seconds && j - i < 16) j++
    sections.push({ start, end: j < times.length ? times[j] : Math.max(song.duration, times[times.length - 1] + 0.3) })
    i = j
  }
  return sections
}
