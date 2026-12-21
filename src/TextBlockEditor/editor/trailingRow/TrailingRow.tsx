import type { DragEventHandler } from 'react'
import styles from './TrailingRow.module.css'

export function TrailingRow({ onContinue, onDragOver, onDrop }: {
  onContinue: () => void
  onDragOver: DragEventHandler<HTMLButtonElement>
  onDrop: DragEventHandler<HTMLButtonElement>
}) {
  return (
    <button type="button" className={styles.row} data-tbr-trailing-row="" aria-label="Продолжить заметку"
      onMouseDown={event => event.preventDefault()} onClick={onContinue}
      onDragOver={onDragOver} onDrop={onDrop}
    />
  )
}
