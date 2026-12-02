import { useEffect, useRef, useState, type PointerEvent } from 'react'

const fit = { zoom: 1, x: 0, y: 0 }
const limit = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const limitZoom = (zoom: number) => limit(zoom, .5, 3.5)

// Keep the center in drawing coordinates so the SVG can reveal detail outside
// the original crop. Moving a cropped SVG element would expose blank margins.
export function useStageCamera() {
  const [camera, setCamera] = useState(fit)
  const [stage, setStage] = useState<HTMLDivElement | null>(null)
  const [hand, setHand] = useState(false)
  const drag = useRef<{ pointer: number; x: number; y: number; cx: number; cy: number; scale: number; w: number; h: number } | null>(null)
  const dragged = useRef(false)

  useEffect(() => {
    if (!stage) return
    const wheel = (event: WheelEvent) => {
      const svg = stage.querySelector('svg')
      const transform = svg?.getScreenCTM()
      if (!svg || !transform || !event.deltaY) return
      event.preventDefault()
      const rect = svg.getBoundingClientRect(), box = svg.viewBox.baseVal
      const dx = (event.clientX - rect.left - rect.width / 2) / transform.a
      const dy = (event.clientY - rect.top - rect.height / 2) / transform.d
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1)
      const width = box.width, height = box.height
      setCamera(last => {
        const zoom = limitZoom(last.zoom * Math.exp(-delta * .0018))
        const shift = 1 - last.zoom / zoom
        return { zoom, x: limit(last.x + dx * shift, -width * last.zoom / 2, width * last.zoom / 2),
          y: limit(last.y + dy * shift, -height * last.zoom / 2, height * last.zoom / 2) }
      })
    }
    stage.addEventListener('wheel', wheel, { passive: false })
    return () => { stage.removeEventListener('wheel', wheel); drag.current = null }
  }, [stage])

  function panDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || (event.button !== 0 && event.button !== 1)) return
    dragged.current = false
    if (!hand && event.button === 0 && (event.target as Element).closest('[data-item-id], [data-surface-item]')) return
    const svg = event.currentTarget.querySelector('svg')
    const scale = svg?.getScreenCTM()?.a
    if (!svg || !scale) return
    const box = svg.viewBox.baseVal
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, cx: camera.x, cy: camera.y,
      scale, w: box.width * camera.zoom, h: box.height * camera.zoom }
    if (hand || event.button === 1) { event.preventDefault(); event.stopPropagation() }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function panMove(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current
    if (!start || event.pointerId !== start.pointer) return
    const dx = event.clientX - start.x, dy = event.clientY - start.y
    if (!dragged.current && Math.hypot(dx, dy) < 3) return
    dragged.current = true
    setCamera(last => ({ ...last, x: limit(start.cx - dx / start.scale, -start.w / 2, start.w / 2),
      y: limit(start.cy - dy / start.scale, -start.h / 2, start.h / 2) }))
  }
  const panEnd = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerId === drag.current?.pointer) drag.current = null
  }
  return {
    camera, hand, setHand, setStage, dragged, panDown, panMove, panEnd,
    resetCamera: () => setCamera(fit),
    stepZoom: (amount: number) => setCamera(last => ({ ...last, zoom: limitZoom(last.zoom + amount) })),
  }
}
