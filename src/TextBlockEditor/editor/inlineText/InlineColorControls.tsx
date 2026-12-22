import { useCallback, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { useToolbarPopover } from '../formattingToolbar/useToolbarPopover'
import { colorPalette, displayEditorColor, isPaletteColor, type PaletteColor } from './colorPalette'
import type { InlineColorStatus } from './formatting'
import type { InlineColor } from './model'
import styles from './InlineColorControls.module.css'

const colors: (PaletteColor | null)[] = [null, ...(Object.keys(colorPalette) as PaletteColor[])]
const sections: readonly { channel: InlineColor; label: string }[] = [
  { channel: 'textColor', label: 'Цвет текста' },
  { channel: 'backgroundColor', label: 'Подложка текста' },
]
const automatic = 'Авто'

function currentLabel(status: InlineColorStatus | undefined) {
  if (status?.kind === 'mixed') return 'Разные цвета'
  if (status?.kind !== 'value') return undefined
  if (status.value === null) return automatic
  return isPaletteColor(status.value) ? colorPalette[status.value].label : automatic
}

function previewColor(channel: InlineColor, status: InlineColorStatus | undefined) {
  return status?.kind === 'value' && status.value !== null ? displayEditorColor(channel, status.value) : undefined
}

type Props = {
  status?: Record<InlineColor, InlineColorStatus>
  viewportRef: RefObject<HTMLDivElement | null>
  floatingToolbar: boolean
  onOpen: () => void
  onDismiss: () => void
  onSelect: (channel: InlineColor, color: PaletteColor | null) => void
}

export function InlineColorControls({ status, viewportRef, floatingToolbar, onOpen, onDismiss, onSelect }: Props) {
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
  const menu = useRef<HTMLDivElement>(null)
  const id = useId()
  const available = sections.some(({ channel }) => status?.[channel] && status[channel].kind !== 'unavailable')
  const description = sections.flatMap(({ channel, label }) => {
    const summary = currentLabel(status?.[channel])
    return summary ? [`${label}: ${summary}`] : []
  }).join('. ')

  const close = useCallback(() => {
    setTrigger(null)
    onDismiss()
  }, [onDismiss])

  useToolbarPopover({ popupRef: menu, trigger, viewportRef, floatingToolbar, onDismiss: close })
  useLayoutEffect(() => {
    if (!trigger) return
    const firstGroup = menu.current?.querySelector('[role="group"]')
    const firstOption = firstGroup?.querySelector<HTMLButtonElement>('[aria-checked="true"]') ??
      menu.current?.querySelector<HTMLButtonElement>('button:enabled')
    firstOption?.focus()
  }, [trigger])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (!trigger || !menu.current) return
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      trigger.focus()
      return
    }
    const items = [...menu.current.querySelectorAll<HTMLButtonElement>('button:enabled')]
    const index = items.findIndex(item => item === menu.current?.ownerDocument.activeElement)
    if (event.key === 'Enter' && index >= 0) {
      event.preventDefault()
      items[index].click()
      return
    }
    const target = {
      ArrowDown: items[(index + 1) % items.length],
      ArrowUp: index <= 0 ? items.at(-1) : items[index - 1],
      Home: items[0],
      End: items.at(-1),
    }[event.key]
    if (target) {
      event.preventDefault()
      target.focus()
    }
  }

  return (
    <div onKeyDown={onKeyDown} onBlur={event => {
      if (trigger && (event.relatedTarget === trigger || !event.currentTarget.contains(event.relatedTarget))) close()
    }}>
      <button
        type="button"
        data-toolbar-control
        title="Цвета"
        aria-label="Цвета"
        aria-haspopup="menu"
        aria-expanded={Boolean(trigger)}
        aria-controls={trigger ? id : undefined}
        aria-describedby={description ? `${id}-description` : undefined}
        disabled={!available}
        onMouseDown={event => event.preventDefault()}
        onClick={event => {
          if (trigger) {
            close()
            return
          }
          onOpen()
          setTrigger(event.currentTarget)
        }}
      >
        <span className={styles.preview} aria-hidden="true" style={{
          color: previewColor('textColor', status?.textColor),
          backgroundColor: previewColor('backgroundColor', status?.backgroundColor),
        }}>А</span>
      </button>
      {description && <span className={styles.visuallyHidden} id={`${id}-description`}>{description}</span>}
      {trigger && (
        <div id={id} ref={menu} className={styles.menu} role="menu" aria-label="Цвета">
          <div role="presentation">
            {sections.map(({ channel, label }) => {
              const current = status?.[channel]
              const summary = currentLabel(current)
              const labelId = `${id}-${channel}`
              const exceptional = current?.kind === 'mixed' ||
                (current?.kind === 'value' && current.value !== null && !isPaletteColor(current.value))
              return (
                <div key={channel} className={styles.section} role="group" aria-labelledby={labelId}
                  aria-describedby={exceptional ? `${labelId}-summary` : undefined}>
                  <div className={styles.heading} id={labelId}>{label}</div>
                  {exceptional && <div className={styles.summary} id={`${labelId}-summary`}>{summary}</div>}
                  {colors.map(color => {
                    const checked = current?.kind === 'value' && current.value === color
                    return (
                      <button key={color ?? 'auto'} className={styles.option} type="button" role="menuitemradio"
                        tabIndex={-1} aria-checked={checked} disabled={!current || current.kind === 'unavailable'}
                        onClick={() => {
                          setTrigger(null)
                          onSelect(channel, color)
                        }}
                      >
                        <span className={styles.preview} aria-hidden="true"
                          style={{
                            [channel === 'textColor' ? 'color' : 'backgroundColor']: color === null
                              ? undefined : displayEditorColor(channel, color),
                          }}
                        >А</span>
                        <span className={styles.label}>{color === null ? automatic : colorPalette[color].label}</span>
                        <span className={styles.check} aria-hidden="true">{checked ? '✓' : ''}</span>
                      </button>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
