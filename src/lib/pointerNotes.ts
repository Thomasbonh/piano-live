/** Each finger owns its note; shared notes are released by the last finger. */
export class PointerNotes {
  private notes = new Map<number, number>()
  move(id: number, note: number | null, down: (note: number) => void, up: (note: number) => void) {
    const previous = this.notes.get(id)
    if (previous === note) return
    this.notes.delete(id)
    if (previous !== undefined && ![...this.notes.values()].includes(previous)) up(previous)
    if (note === null) return
    const sounding = [...this.notes.values()].includes(note)
    this.notes.set(id, note)
    if (!sounding) down(note)
  }
  clear(up: (note: number) => void) {
    for (const note of new Set(this.notes.values())) up(note)
    this.notes.clear()
  }
}
