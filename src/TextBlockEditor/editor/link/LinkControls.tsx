import { useCallback, useId, useImperativeHandle, useRef, useState, type RefObject } from 'react'
import type { LinkFields, LinkTarget, getLinkControls } from './commands'
import { LinkForm } from './LinkForm'
import { openableHref } from './url'
import styles from './linkControls.module.css'

type Props = {
  state?: ReturnType<typeof getLinkControls>
  compact?: boolean
  viewportRef: RefObject<HTMLDivElement | null>
  getTarget: () => LinkTarget | undefined
  openRef: RefObject<((target: LinkTarget) => void) | null>
  onSubmit: (target: LinkTarget, fields: LinkFields) => string | undefined
  onClose: () => void
}

export function LinkControls({ state, compact = false, viewportRef, getTarget, openRef, onSubmit, onClose }: Props) {
  const [form, setForm] = useState<{ trigger: HTMLButtonElement; target: LinkTarget; initial: LinkFields } | null>(null)
  const formId = useId()
  const formRef = useRef<HTMLDivElement>(null)
  const createButton = useRef<HTMLButtonElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const dismiss = useCallback(() => setForm(null), [])
  const row = state?.row
  const href = row && openableHref(row.href)

  function openForm(target: LinkTarget) {
    const trigger = target.kind === 'edit' ? editButton.current : createButton.current
    if (!trigger || trigger.disabled) return
    const initial = target.kind === 'edit'
      ? { url: target.row.href, caption: target.row.text === target.row.href ? '' : target.row.text }
      : { url: state?.href ?? '', caption: '' }
    setForm({ trigger, target, initial })
  }
  useImperativeHandle(openRef, () => openForm)

  function closeForm() {
    dismiss()
    onClose()
  }

  return (
    <div className={styles.controls}
      onBlur={event => {
        const next = event.relatedTarget
        if (form && next !== form.trigger && !formRef.current?.contains(next)) dismiss()
      }}
      onKeyDown={event => {
        if (form && event.key === 'Escape') {
          event.preventDefault()
          closeForm()
        }
      }}
    >
      <button ref={createButton} type="button" className={styles.action} data-toolbar-control
        title="Создать ссылку" aria-label="Создать ссылку" aria-haspopup="dialog"
        aria-expanded={form?.target.kind === 'selection'}
        aria-controls={form?.target.kind === 'selection' ? formId : undefined} disabled={!state?.canCreate}
        onMouseDown={event => event.preventDefault()} onClick={() => {
          if (form?.target.kind === 'selection') {
            closeForm()
            return
          }
          const target = getTarget()
          if (target) openForm(target)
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
        <button ref={editButton} className={styles.action} data-toolbar-control type="button"
          aria-label="Редактировать ссылку" title="Редактировать ссылку"
          aria-haspopup="dialog" aria-expanded={form?.target.kind === 'edit'}
          aria-controls={form?.target.kind === 'edit' ? formId : undefined}
          onMouseDown={event => event.preventDefault()}
          onClick={() => {
            if (form?.target.kind === 'edit') {
              closeForm()
              return
            }
            openForm({ kind: 'edit', row })
          }}
        >{compact ? <span aria-hidden="true">✎</span> : 'Редактировать ссылку'}</button>
      )}
      {form && (
        <LinkForm
          key={form.target.kind}
          id={formId}
          popupRef={formRef}
          trigger={form.trigger}
          viewportRef={viewportRef}
          floatingToolbar={compact}
          edit={form.target.kind === 'edit'}
          title={form.target.kind === 'edit' ? 'Редактировать ссылку' : 'Создать ссылку'}
          initial={form.initial}
          onSubmit={fields => onSubmit(form.target, fields)}
          onDismiss={dismiss}
          onClose={closeForm}
        />
      )}
    </div>
  )
}
