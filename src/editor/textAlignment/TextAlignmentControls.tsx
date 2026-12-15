import type { getTextAlignmentStatus } from './commands'
import type { SelectableAlignment } from './model'
import styles from './TextAlignmentControls.module.css'

type Props = {
  items: readonly { value: SelectableAlignment; label: string }[]
  status: ReturnType<typeof getTextAlignmentStatus>
  onSelect: (alignment: SelectableAlignment) => void
}

export function TextAlignmentControls({ items, status, onSelect }: Props) {
  return (
    <div className={styles.controls} role="group" aria-label="Выравнивание текста">
      {items.map(({ value: alignment, label }) => (
        <button
          key={alignment}
          data-toolbar-control
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={status === alignment}
          disabled={status === 'unavailable'}
          onMouseDown={event => event.preventDefault()}
          onClick={() => onSelect(alignment)}
        >
          <span className={styles[alignment]} aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
        </button>
      ))}
    </div>
  )
}
