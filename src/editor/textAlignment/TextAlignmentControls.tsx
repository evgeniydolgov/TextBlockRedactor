import type { getTextAlignmentStatus } from './commands'
import { selectableAlignments, type SelectableAlignment } from './model'
import styles from './TextAlignmentControls.module.css'

const labels: Record<SelectableAlignment, string> = {
  left: 'По левому краю',
  center: 'По центру',
  right: 'По правому краю',
}

type Props = {
  status: ReturnType<typeof getTextAlignmentStatus>
  onSelect: (alignment: SelectableAlignment) => void
}

export function TextAlignmentControls({ status, onSelect }: Props) {
  return (
    <div className={styles.controls} role="group" aria-label="Выравнивание текста">
      {selectableAlignments.map(alignment => (
        <button
          key={alignment}
          type="button"
          title={labels[alignment]}
          aria-label={labels[alignment]}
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
