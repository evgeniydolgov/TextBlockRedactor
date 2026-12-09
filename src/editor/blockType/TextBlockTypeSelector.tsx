import { headingLevels, isHeadingLevel } from '../heading'
import type { TextBlockType, TextBlockTypeStatus } from './textBlockType'
import styles from './TextBlockTypeSelector.module.css'

type Props = {
  value: TextBlockTypeStatus
  onSelect: (type: TextBlockType) => void
}

export function TextBlockTypeSelector({ value, onSelect }: Props) {
  return (
    <header className={styles.header}>
      <label className={styles.control}>
        Тип блока
        <select
          aria-label="Тип блока"
          value={value}
          disabled={value === 'unavailable'}
          onChange={event => {
            const option = event.currentTarget.value
            if (option === 'paragraph') {
              onSelect(option)
            } else {
              const level = Number(option)
              if (isHeadingLevel(level)) onSelect(level)
            }
          }}
        >
          {value === 'unavailable' && <option value="unavailable">Недоступно</option>}
          {value === 'mixed' && <option value="mixed" disabled>Разные типы</option>}
          <option value="paragraph">Абзац</option>
          {headingLevels.map(level => <option key={level} value={level}>Заголовок {level}</option>)}
        </select>
      </label>
    </header>
  )
}
