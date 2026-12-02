import { useCallback, useEffect, useRef } from 'react'

export type WalkDirection = 'forward' | 'backward' | 'left' | 'right'
const vector: Record<WalkDirection, [number, number]> = {
  forward: [1,0], backward: [-1,0], left: [0,-1], right: [0,1],
}
const keys: Record<string, WalkDirection> = {
  w: 'forward', arrowup: 'forward', s: 'backward', arrowdown: 'backward',
  a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right',
}
function isEditing(target: EventTarget | null) {
  return target instanceof HTMLElement &&
    (target.isContentEditable || !!target.closest('input, textarea, select, [role="textbox"]'))
}

export function useRoamWalking(active: boolean, move: (forward: number, right: number) => void) {
  const held = useRef(new Map<string, { direction: WalkDirection, startsAt: number }>())
  const frame = useRef(0)
  const stop = useCallback(() => {
    held.current.clear()
    cancelAnimationFrame(frame.current)
    frame.current = 0
  }, [])
  const release = (source: string) => {
    held.current.delete(source)
    if (!held.current.size) stop()
  }
  const single = useCallback((direction: WalkDirection) => {
    const [forward, right] = vector[direction]
    move(25*forward, 25*right)
  }, [move])
  const press = useCallback((source: string, direction: WalkDirection) => {
    if (!active || held.current.has(source)) return
    single(direction)
    let last = performance.now()
    held.current.set(source, {direction, startsAt: last+240})
    if (frame.current) return
    const tick = (now: number) => {
      let forward = 0, right = 0
      for (const hold of held.current.values()) {
        if (now < hold.startsAt) continue
        const delta = vector[hold.direction]
        forward += delta[0]
        right += delta[1]
      }
      const magnitude = Math.hypot(forward,right)
      if (magnitude) {
        const distance = Math.min(60, Math.max(0,now-last)) * .18
        move(distance*forward/magnitude, distance*right/magnitude)
      }
      last = now
      frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }, [active, move, single])

  useEffect(() => {
    if (!active) return
    const keyDown = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase()
      const direction = keys[key]
      if (!direction || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey ||
          event.isComposing || isEditing(event.target)) return
      event.preventDefault()
      if (!event.repeat) press(key,direction)
    }
    const keyUp = (event: KeyboardEvent) => release(event.key.toLowerCase())
    const focusChanged = (event: FocusEvent) => { if (isEditing(event.target)) stop() }
    window.addEventListener('keydown',keyDown)
    window.addEventListener('keyup',keyUp)
    window.addEventListener('blur',stop)
    document.addEventListener('visibilitychange',stop)
    document.addEventListener('focusin',focusChanged)
    return () => {
      stop()
      window.removeEventListener('keydown',keyDown)
      window.removeEventListener('keyup',keyUp)
      window.removeEventListener('blur',stop)
      document.removeEventListener('visibilitychange',stop)
      document.removeEventListener('focusin',focusChanged)
    }
  }, [active, press, stop])
  return {press, release, single, stop}
}
