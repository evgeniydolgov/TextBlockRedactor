import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { colorPalette, displayColor, isPaletteColor, type PaletteColor } from './colorPalette'
import type { InlineColorStatus } from './formatting'
import { inlineColors, type InlineColor } from './model'
import styles from './InlineColorControls.module.css'

const labels: Record<InlineColor, string> = { textColor: 'Цвет текста', backgroundColor: 'Цвет подложки' }
const colors: (PaletteColor | null)[] = [null, ...(Object.keys(colorPalette) as PaletteColor[])]
const unavailable: InlineColorStatus = { kind: 'unavailable' }

function currentLabel(status: InlineColorStatus): string {
  if (status.kind === 'mixed') return 'Разные цвета'
  if (status.kind !== 'value') return ''
  if (status.value === null) return 'По умолчанию'
  return isPaletteColor(status.value) ? colorPalette[status.value].label : 'Другой цвет'
}

type Props = {
  status?: Record<InlineColor, InlineColorStatus>
  onOpen: () => void
  onDismiss: () => void
  onSelect: (channel: InlineColor, color: PaletteColor | null) => void
}

export function InlineColorControls({ status, onOpen, onDismiss, onSelect }: Props) {
  const [open, setOpen] = useState<InlineColor | null>(null)
  const group = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    if (!open || !menu.current) return
    const options = menu.current.querySelectorAll<HTMLButtonElement>('button')
    const checked = menu.current.querySelector<HTMLButtonElement>('[aria-checked="true"]')
    const firstOption = checked ?? options[0]
    firstOption?.focus()
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !group.current?.contains(event.target)) {
        setOpen(null)
        onDismiss()
      }
    }
    document.addEventListener('pointerdown', dismissOutside)
    return () => document.removeEventListener('pointerdown', dismissOutside)
  }, [open, onDismiss])

  function close() {
    setOpen(null)
    onDismiss()
  }

  function onMenuKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')]
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      trigger.current?.focus()
      return
    }
    if (event.key === 'Tab') {
      close()
      return
    }
    const index = items.findIndex(item => item === document.activeElement)
    const target = {
      ArrowDown: items[(index + 1) % items.length],
      ArrowUp: items[(index - 1 + items.length) % items.length],
      Home: items[0],
      End: items.at(-1),
    }[event.key]
    if (target) {
      event.preventDefault()
      target.focus()
    }
  }

  return (
    <div
      ref={group}
      className={styles.controls}
      role="group"
      aria-label="Цвета текста"
      onBlur={event => {
        if (open && !event.currentTarget.contains(event.relatedTarget)) close()
      }}
    >
      {inlineColors.map(channel => {
        const current = status?.[channel] ?? unavailable
        const label = labels[channel]
        const summary = currentLabel(current)
        const active = open === channel
        const swatch = current.kind === 'value' && current.value !== null ? displayColor(channel, current.value) : undefined
        return (
          <div className={styles.control} key={channel}>
            <button
              type="button"
              className={styles.trigger}
              title={summary ? `${label}: ${summary}` : label}
              aria-label={label}
              aria-haspopup="menu"
              aria-expanded={active}
              aria-controls={active ? id : undefined}
              aria-describedby={summary ? `${id}-${channel}` : undefined}
              disabled={current.kind === 'unavailable'}
              onMouseDown={event => event.preventDefault()}
              onClick={event => {
                if (active) {
                  close()
                  return
                }
                trigger.current = event.currentTarget
                if (!open) onOpen()
                setOpen(channel)
              }}
            >
              <span className={styles.preview} aria-hidden="true" style={{ [channel]: swatch }}>А</span>
              <span>{label}</span>
            </button>
            {summary && <span className={styles.visuallyHidden} id={`${id}-${channel}`}>{summary}</span>}
            {active && (
              <div id={id} ref={menu} className={styles.menu} role="menu" aria-label={label} onKeyDown={onMenuKeyDown}>
                {summary && <span className={styles.summary}>{summary}</span>}
                {colors.map(color => (
                  <button
                    key={color ?? 'default'}
                    className={styles.option}
                    type="button"
                    role="menuitemradio"
                    tabIndex={-1}
                    aria-checked={current.kind === 'value' && current.value === color}
                    onClick={() => {
                      setOpen(null)
                      onSelect(channel, color)
                    }}
                  >
                    <span
                      className={styles.preview}
                      aria-hidden="true"
                      style={{ [channel]: color === null ? undefined : colorPalette[color][channel] }}
                    >А</span>
                    {color === null ? 'По умолчанию' : colorPalette[color].label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
