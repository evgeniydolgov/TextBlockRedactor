import { useEffect, useId, useRef, useState } from 'react'
import type { LinkFields, LinkTarget, getLinkControls } from './commands'
import { LinkForm } from './LinkForm'
import { openableHref } from './url'
import styles from './linkControls.module.css'

type Props = {
  state?: ReturnType<typeof getLinkControls>
  onSubmit: (target: LinkTarget, fields: LinkFields) => string | undefined
  onClose: () => void
}

export function LinkControls({ state, onSubmit, onClose }: Props) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [target, setTarget] = useState<LinkTarget | null>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const addLinkButton = useRef<HTMLButtonElement>(null)
  const id = useId()
  const row = state?.row
  const href = row && openableHref(row.href)

  useEffect(() => {
    if (menuOpen) addLinkButton.current?.focus()
  }, [menuOpen])

  function addLink() {
    setMenuOpen(false)
    if (state?.anchor) setTarget({ kind: 'new', anchor: state.anchor })
  }

  function closeForm() {
    setTarget(null)
    onClose()
  }

  return (
    <div className={styles.controls}>
      <div
        className={styles.add}
        onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false)
        }}
        onKeyDown={event => {
          if (event.key === 'Escape' && menuOpen) {
            event.preventDefault()
            setMenuOpen(false)
            menuButton.current?.focus()
          }
        }}
      >
        <button
          ref={menuButton}
          type="button"
          className={styles.action}
          aria-expanded={menuOpen}
          aria-controls={menuOpen ? id : undefined}
          disabled={!state?.anchor}
          onMouseDown={event => event.preventDefault()}
          onClick={() => setMenuOpen(!menuOpen)}
        >Добавить блок</button>
        {menuOpen && (
          <div className={styles.menu} id={id}>
            <button type="button" className={styles.action} ref={addLinkButton} onClick={addLink}>Ссылка</button>
          </div>
        )}
      </div>
      {href && (
        <a className={styles.action} href={href} target="_blank" rel="noopener noreferrer">Открыть ссылку</a>
      )}
      {row && (
        <button
          className={styles.action}
          type="button"
          onMouseDown={event => event.preventDefault()}
          onClick={() => setTarget({ kind: 'edit', row })}
        >Редактировать ссылку</button>
      )}
      {target && (
        <LinkForm
          title={target.kind === 'edit' ? 'Редактировать ссылку' : 'Добавить ссылку'}
          initial={target.kind === 'edit'
            ? { url: target.row.href, caption: target.row.text === target.row.href ? '' : target.row.text }
            : { url: '', caption: '' }}
          onSubmit={fields => onSubmit(target, fields)}
          onClose={closeForm}
        />
      )}
    </div>
  )
}
