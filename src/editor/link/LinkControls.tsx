import { useState } from 'react'
import type { LinkFields, LinkTarget, getLinkControls } from './commands'
import { LinkForm } from './LinkForm'
import { openableHref } from './url'
import styles from './linkControls.module.css'

type Props = {
  state?: ReturnType<typeof getLinkControls>
  compact?: boolean
  getTarget: () => LinkTarget | undefined
  onSubmit: (target: LinkTarget, fields: LinkFields) => string | undefined
  onClose: () => void
}

export function LinkControls({ state, compact = false, getTarget, onSubmit, onClose }: Props) {
  const [form, setForm] = useState<{ target: LinkTarget; initial: LinkFields } | null>(null)
  const row = state?.row
  const href = row && openableHref(row.href)

  function closeForm() {
    setForm(null)
    onClose()
  }

  return (
    <div className={styles.controls} onBlur={event => {
      if (form?.target.kind === 'selection' && !event.currentTarget.contains(event.relatedTarget)) setForm(null)
    }}>
      <button type="button" className={styles.action} data-toolbar-control
        title="Создать ссылку" aria-label="Создать ссылку" aria-haspopup="dialog"
        aria-expanded={form?.target.kind === 'selection'} disabled={!state?.canCreate}
        onMouseDown={event => event.preventDefault()} onClick={() => {
          if (form?.target.kind === 'selection') {
            closeForm()
            return
          }
          const target = getTarget()
          if (target) setForm({ target, initial: { url: state?.href ?? '', caption: '' } })
        }}
      >
        <span className={styles.chain} aria-hidden="true" />
      </button>
      {href && (
        <a className={styles.action} data-toolbar-control href={href} target="_blank" rel="noopener noreferrer"
          aria-label="Открыть ссылку" title="Открыть ссылку"
        >{compact ? <span aria-hidden="true">↗</span> : 'Открыть ссылку'}</a>
      )}
      {row && (
        <button className={styles.action} data-toolbar-control type="button"
          aria-label="Редактировать ссылку" title="Редактировать ссылку"
          onMouseDown={event => event.preventDefault()}
          onClick={() => setForm({
            target: { kind: 'edit', row },
            initial: { url: row.href, caption: row.text === row.href ? '' : row.text },
          })}
        >{compact ? <span aria-hidden="true">✎</span> : 'Редактировать ссылку'}</button>
      )}
      {form && (
        <LinkForm
          key={form.target.kind}
          inline={form.target.kind === 'selection'}
          title={form.target.kind === 'edit' ? 'Редактировать ссылку' : 'Создать ссылку'}
          initial={form.initial}
          onSubmit={fields => onSubmit(form.target, fields)}
          onClose={closeForm}
        />
      )}
    </div>
  )
}
