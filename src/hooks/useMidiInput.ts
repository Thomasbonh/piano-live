import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * La Web MIDI API est typee par lib.dom (MIDIAccess, MIDIInput...) mais
 * `requestMIDIAccess` n'existe pas dans tous les navigateurs : on teste sa
 * presence avant de l'appeler.
 */
type MidiAccessLike = MIDIAccess

export type MidiStatus = 'idle' | 'requesting' | 'ready' | 'denied' | 'unsupported'

export interface MidiDevice {
  id: string
  name: string
}

interface Options {
  onNoteOn: (midi: number, velocity: number) => void
  onNoteOff: (midi: number) => void
  /** Pedale forte (controleur 64). */
  onSustain?: (down: boolean) => void
}

export function useMidiInput({ onNoteOn, onNoteOff, onSustain }: Options) {
  const [status, setStatus] = useState<MidiStatus>('idle')
  const [devices, setDevices] = useState<MidiDevice[]>([])
  const [deviceId, setDeviceId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [pressed, setPressed] = useState<number[]>([])

  const accessRef = useRef<MidiAccessLike | null>(null)
  const pressedRef = useRef(new Set<number>())
  const cbRef = useRef({ onNoteOn, onNoteOff, onSustain })
  cbRef.current = { onNoteOn, onNoteOff, onSustain }

  const press = useCallback((midi: number, velocity: number) => {
    if (pressedRef.current.has(midi)) return
    pressedRef.current.add(midi)
    setPressed([...pressedRef.current])
    cbRef.current.onNoteOn(midi, velocity)
  }, [])

  const release = useCallback((midi: number) => {
    if (!pressedRef.current.delete(midi)) return
    setPressed([...pressedRef.current])
    cbRef.current.onNoteOff(midi)
  }, [])

  const refreshDevices = useCallback(() => {
    const access = accessRef.current
    if (!access) return
    const list = [...access.inputs.values()].filter((i) => i.state !== 'disconnected').map((i) => ({
      id: i.id,
      name: [i.name, i.manufacturer].filter(Boolean).join(' — ') || 'Entree MIDI',
    }))
    // Chrome emet aussi un statechange a l'ouverture du port : on garde la
    // meme liste si rien n'a change, pour ne pas rebrancher le listener.
    setDevices((prev) =>
      prev.length === list.length && prev.every((d, i) => d.id === list[i].id && d.name === list[i].name) ? prev : list,
    )
    setDeviceId((current) => (current && list.some((d) => d.id === current) ? current : list[0]?.id ?? null))
  }, [])

  const connect = useCallback(async () => {
    const nav = navigator as Navigator & {
      requestMIDIAccess?: (opts?: { sysex?: boolean }) => Promise<MidiAccessLike>
    }
    if (!nav.requestMIDIAccess) {
      setStatus('unsupported')
      setError("La Web MIDI API n'est pas disponible dans ce navigateur. Utilise Chrome, Edge ou Opera.")
      return
    }
    setStatus('requesting')
    try {
      const access = await nav.requestMIDIAccess({ sysex: false })
      accessRef.current = access
      access.onstatechange = () => refreshDevices()
      refreshDevices()
      setStatus('ready')
      setError(null)
    } catch (e) {
      setStatus('denied')
      setError(e instanceof Error ? e.message : 'Acces MIDI refuse.')
    }
  }, [refreshDevices])

  // Acces deja accorde lors d'une visite precedente : on se reconnecte sans
  // attendre de clic (le navigateur ne redemande rien dans ce cas).
  useEffect(() => {
    const permissions = navigator.permissions
    if (!permissions) return
    let cancelled = false
    permissions
      .query({ name: 'midi' as PermissionName })
      .then((p) => {
        if (!cancelled && p.state === 'granted') void connect()
      })
      .catch(() => {
        /* permission inconnue de ce navigateur : on garde le bouton */
      })
    return () => {
      cancelled = true
    }
  }, [connect])

  // Branche le listener sur le peripherique selectionne.
  useEffect(() => {
    const access = accessRef.current
    if (!access) return
    for (const input of access.inputs.values()) input.onmidimessage = null
    const input = deviceId ? access.inputs.get(deviceId) : undefined
    if (!input) return

    // Notes et pedale tenues sur CE peripherique : si on le debranche (ou en
    // change) touche enfoncee, le relachement n'arrivera jamais. Sans ce
    // nettoyage la note restait « enfoncee » et la touche ne repondait plus.
    const held = new Set<number>()
    let pedalDown = false
    input.onmidimessage = (event: MIDIMessageEvent) => {
      if (!event.data) return
      const [statusByte, note, velocity] = event.data
      const command = statusByte & 0xf0
      if (command === 0x90 && velocity > 0) {
        held.add(note)
        press(note, velocity / 127)
      } else if (command === 0x80 || (command === 0x90 && velocity === 0)) {
        held.delete(note)
        release(note)
      } else if (command === 0xb0 && note === 64) {
        pedalDown = velocity >= 64
        cbRef.current.onSustain?.(pedalDown)
      } else if (command === 0xb0 && note === 123) {
        held.clear()
        for (const m of [...pressedRef.current]) release(m)
      }
    }
    return () => {
      input.onmidimessage = null
      for (const m of held) release(m)
      if (pedalDown) cbRef.current.onSustain?.(false)
    }
  }, [deviceId, devices, press, release, status])

  return {
    status,
    devices,
    deviceId,
    setDeviceId,
    error,
    pressed,
    connect,
    /** Entrees simulees (clavier d'ordinateur, souris). */
    press,
    release,
  }
}

/** Mapping clavier AZERTY/QWERTY -> notes, pour jouer sans piano branche. */
const KEY_MAP: Record<string, number> = {
  KeyQ: 0, KeyA: 0, // Do
  KeyZ: 1, KeyW: 1,
  KeyS: 2,
  KeyE: 3,
  KeyD: 4,
  KeyF: 5,
  KeyT: 6,
  KeyG: 7,
  KeyY: 8,
  KeyH: 9,
  KeyU: 10,
  KeyJ: 11,
  KeyK: 12,
  KeyO: 13,
  KeyL: 14,
  KeyP: 15,
  KeyM: 16,
  Semicolon: 16,
}

/** Repli sur `key` quand l'evenement n'expose pas `code` (certains outils/OS). */
const LETTER_MAP: Record<string, number> = Object.fromEntries(
  Object.entries(KEY_MAP).map(([code, offset]) => [
    code.startsWith('Key') ? code.slice(3).toLowerCase() : ';',
    offset,
  ]),
)

function keyOffset(e: KeyboardEvent): number | undefined {
  if (e.code && KEY_MAP[e.code] !== undefined) return KEY_MAP[e.code]
  const k = e.key?.toLowerCase()
  return k ? LETTER_MAP[k] : undefined
}

export function useComputerKeyboard(
  enabled: boolean,
  octaveBase: number,
  press: (midi: number, velocity: number) => void,
  release: (midi: number) => void,
) {
  useEffect(() => {
    if (!enabled) return
    const held = new Map<string, number>()
    const releaseAll = () => {
      for (const midi of new Set(held.values())) release(midi)
      held.clear()
    }
    const down = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, button, [contenteditable]:not([contenteditable="false"])')) return
      const offset = keyOffset(e)
      if (offset === undefined) return
      e.preventDefault()
      held.set(e.code || e.key, octaveBase + offset)
      press(octaveBase + offset, 0.75)
    }
    const up = (e: KeyboardEvent) => {
      const key = e.code || e.key
      const midi = held.get(key)
      if (midi === undefined) return
      held.delete(key)
      if (![...held.values()].includes(midi)) release(midi)
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', releaseAll)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', releaseAll)
      releaseAll()
    }
  }, [enabled, octaveBase, press, release])
}
