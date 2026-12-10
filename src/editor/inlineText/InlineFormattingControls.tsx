import { inlineStyleNames, type InlineStyle } from './model'
import type { getInlineFormattingStatus } from './formatting'
import styles from './InlineFormattingControls.module.css'

const labels: Record<InlineStyle, [label: string, symbol: string]> = {
  bold: ['Жирный', 'Ж'],
  italic: ['Курсив', 'К'],
  underline: ['Подчёркнутый', 'П'],
  strike: ['Зачёркнутый', 'З'],
  code: ['Встроенный код', '</>'],
}

type Props = {
  status?: ReturnType<typeof getInlineFormattingStatus>
  onToggle: (style: InlineStyle) => void
}

export function InlineFormattingControls({ status, onToggle }: Props) {
  return (
    <div className={styles.controls} role="group" aria-label="Форматирование текста">
      {inlineStyleNames.map(style => {
        const [label, symbol] = labels[style]
        const value = status?.[style] ?? 'unavailable'
        return (
          <button
            key={style}
            className={styles[style]}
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
