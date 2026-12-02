/**
 * Global iOS 27 Liquid Glass pointer-tracking specular illumination & click sheen engine.
 * Sets local --gx / --gy coordinates on interactive glass surfaces and triggers a brief
 * glossy liquid flash class on pointerdown, while respecting prefers-reduced-motion.
 */
const GLASS_SELECTOR = [
  '.rent-chips button',
  '.rent-top-list button',
  '.rent-apply button',
  '.rent-districts button',
  '.mini-action',
  '.mini-presets button',
  '.mini-features button',
  '.rf-cselect-trigger',
  '.rf-catalog-row',
  '.bath-options button',
  '.rf-edit-actions button',
  '.rf-copy-report',
  '.action-button',
  '.preset-card',
  '.fp-pad button',
  '.fp-zoom-tools button',
  '.mini-tabbar button',
].join(',')

export function initLiquidGlassFX() {
  if (typeof window === 'undefined') return
  const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const onMove = (event: PointerEvent) => {
    if (reduced() || event.pointerType === 'touch') return
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(GLASS_SELECTOR)
    if (!target) return
    const rect = target.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return
    const x = ((event.clientX - rect.left) / rect.width) * 100
    const y = ((event.clientY - rect.top) / rect.height) * 100
    target.style.setProperty('--gx', `${x.toFixed(1)}%`)
    target.style.setProperty('--gy', `${y.toFixed(1)}%`)
  }

  const onDown = (event: PointerEvent) => {
    if (reduced() || event.button !== 0) return
    const target = (event.target as HTMLElement | null)?.closest<HTMLElement>(GLASS_SELECTOR)
    if (!target) return
    const rect = target.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      target.style.setProperty('--gx', `${(((event.clientX - rect.left) / rect.width) * 100).toFixed(1)}%`)
      target.style.setProperty('--gy', `${(((event.clientY - rect.top) / rect.height) * 100).toFixed(1)}%`)
    }
    target.classList.remove('is-glass-burst')
    // Force reflow so rapid repeated clicks replay the sheen burst cleanly
    void target.offsetWidth
    target.classList.add('is-glass-burst')
    window.setTimeout(() => target.classList.remove('is-glass-burst'), 460)
  }

  document.addEventListener('pointermove', onMove, { passive: true })
  document.addEventListener('pointerdown', onDown, { passive: true })
  return () => {
    document.removeEventListener('pointermove', onMove)
    document.removeEventListener('pointerdown', onDown)
  }
}
