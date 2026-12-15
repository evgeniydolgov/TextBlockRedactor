import type { InlineStyle } from './model'
import type { getInlineFormattingStatus } from './formatting'
import styles from './InlineFormattingControls.module.css'

type Props = {
  items: readonly { value: InlineStyle; label: string; symbol: string }[]
  status?: ReturnType<typeof getInlineFormattingStatus>
  onToggle: (style: InlineStyle) => void
}

export function InlineFormattingControls({ items, status, onToggle }: Props) {
  return (
    <div className={styles.controls} role="group" aria-label="Форматирование текста">
      {items.map(({ value: style, label, symbol }) => {
        const value = status?.[style] ?? 'unavailable'
        return (
          <button
            key={style}
            className={styles[style]}
            data-toolbar-control
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={value === 'unavailable' ? false : value}
            disabled={value === 'unavailable'}
            onMouseDown={event => event.preventDefault()}
            onClick={() => onToggle(style)}
          >
            {symbol}
          </button>
        )
      })}
    </div>
  )
}
