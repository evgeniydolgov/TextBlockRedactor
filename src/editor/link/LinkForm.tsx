import { useId, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import type { LinkFields } from './commands'
import styles from './linkControls.module.css'

type Props = {
  inline?: boolean
  title: string
  initial: LinkFields
  onSubmit: (fields: LinkFields) => string | undefined
  onClose: () => void
}

export function LinkForm({ inline = false, title, initial, onSubmit, onClose }: Props) {
  const [url, setUrl] = useState(initial.url)
  const [caption, setCaption] = useState(initial.caption)
  const [error, setError] = useState<string>()
  const dialog = useRef<HTMLDialogElement>(null)
  const urlInput = useRef<HTMLInputElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    const element = dialog.current
    if (element && !element.open) {
      if (typeof element.showModal === 'function') element.showModal()
      else element.open = true
    }
    urlInput.current?.focus()
  }, [])

  function close() {
    const element = dialog.current
    if (element?.open) {
      if (typeof element.close === 'function') element.close()
      else element.open = false
    }
    onClose()
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = onSubmit({ url, caption })
    if (message) {
      setError(message)
      urlInput.current?.focus()
    } else {
      close()
    }
  }

  const form = (
    <form className={styles.form} noValidate onSubmit={submit} onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    }}>
      {!inline && <h2 id={`${id}-title`}>{title}</h2>}
      <label>
        URL
        <input
          ref={urlInput}
          type="url"
          required
          value={url}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={event => { setUrl(event.target.value); setError(undefined) }}
        />
      </label>
      {!inline && <label>
        Подпись
        <input value={caption} onChange={event => setCaption(event.target.value)} />
      </label>}
      {error && <p id={`${id}-error`} className={styles.error} role="alert">{error}</p>}
      <div className={styles.actions}>
        <button type="button" onClick={close}>Отмена</button>
        <button type="submit">Сохранить</button>
      </div>
    </form>
  )

  return inline ? <div className={styles.popover} role="dialog" aria-label={title}>{form}</div> : (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby={`${id}-title`}
      onCancel={event => { event.preventDefault(); close() }}
    >
      {form}
    </dialog>
  )
}
