import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, type LucideIcon } from 'lucide-react'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

export function CustomSelect({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  icon: Icon,
  placeholder = '请选择',
  compact = false,
  className = '',
}: {
  id?: string
  ariaLabel: string
  value: string
  options: SelectOption[]
  onChange: (value: string) => void
  icon?: LucideIcon
  placeholder?: string
  compact?: boolean
  className?: string
}) {
  const autoId = useId()
  const listId = (id ?? autoId) + '-listbox'
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)

  const current = options.find(opt => opt.value === value)
  const selectable = options.filter(opt => !opt.disabled)

  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const toggle = () => {
    if (!open && wrapRef.current) {
      const rect = wrapRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom
      const estimatedHeight = Math.min(260, options.length * 38 + 12)
      setOpenUp(spaceBelow < estimatedHeight && rect.top > spaceBelow)
    }
    setOpen(prev => !prev)
  }

  const pick = (next: string) => {
    setOpen(false)
    if (next !== value) onChange(next)
    triggerRef.current?.focus({ preventScroll: true })
  }

  const stepOption = (delta: number) => {
    if (!selectable.length) return
    const idx = selectable.findIndex(opt => opt.value === value)
    const nextIdx = idx < 0 ? 0 : (idx + delta + selectable.length) % selectable.length
    onChange(selectable[nextIdx].value)
  }

  return (
    <div
      ref={wrapRef}
      className={
        'rf-cselect' +
        (compact ? ' is-compact' : '') +
        (open ? ' is-open' : '') +
        (openUp ? ' is-up' : '') +
        (className ? ' ' + className : '')
      }
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-controls={listId}
        className="rf-cselect-trigger"
        onClick={toggle}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); open ? stepOption(1) : toggle() }
          else if (e.key === 'ArrowUp') { e.preventDefault(); open ? stepOption(-1) : toggle() }
        }}
      >
        {Icon && <Icon size={14} className="rf-cselect-icon" aria-hidden="true" />}
        <span className={'rf-cselect-label' + (!current ? ' is-placeholder' : '')}>
          {current ? current.label : placeholder}
        </span>
        <ChevronDown size={14} className="rf-cselect-chevron" aria-hidden="true" />
      </button>
      {open && (
        <ul id={listId} role="listbox" aria-label={ariaLabel} className="rf-cselect-menu">
          {options.map(opt => {
            const active = opt.value === value
            return (
              <li key={opt.value} role="option" aria-selected={active}>
                <button
                  type="button"
                  disabled={opt.disabled}
                  className={'rf-cselect-option' + (active ? ' is-active' : '')}
                  onClick={() => !opt.disabled && pick(opt.value)}
                >
                  <span>{opt.label}</span>
                  {active && <Check size={14} aria-hidden="true" />}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
