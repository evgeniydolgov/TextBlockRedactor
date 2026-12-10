import { headingLevels, isHeadingLevel } from '../heading'
import { isSimpleTextBlockType, simpleTextBlockTypes, type SimpleTextBlockType } from '../textBlock/model'
import type { TextBlockType, TextBlockTypeStatus } from './textBlockType'
import styles from './TextBlockTypeSelector.module.css'

type Props = {
  value: TextBlockTypeStatus
  allowCodeBlockCreation: boolean
  onSelect: (type: TextBlockType) => void
}

const labels: Record<SimpleTextBlockType, string> = {
  quote: 'Цитата',
  bulletListItem: 'Маркированный список',
  numberedListItem: 'Нумерованный список',
  checkListItem: 'Чек-лист',
}

export function TextBlockTypeSelector({ value, allowCodeBlockCreation, onSelect }: Props) {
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
            if (option === 'paragraph' || option === 'codeBlock' || isSimpleTextBlockType(option)) {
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
          {simpleTextBlockTypes.map(type => <option key={type} value={type}>{labels[type]}</option>)}
          {(allowCodeBlockCreation || value === 'codeBlock') &&
            <option value="codeBlock" disabled={!allowCodeBlockCreation}>Блок кода</option>}
        </select>
      </label>
    </header>
  )
}
