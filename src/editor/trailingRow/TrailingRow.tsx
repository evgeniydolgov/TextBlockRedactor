import styles from './TrailingRow.module.css'

export function TrailingRow({ onContinue }: { onContinue: () => void }) {
  return (
    <button type="button" className={styles.row} data-tbr-trailing-row="" aria-label="Продолжить заметку"
      onMouseDown={event => event.preventDefault()} onClick={onContinue}
    />
  )
}
