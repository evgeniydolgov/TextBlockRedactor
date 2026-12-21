import { useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react'
import type { LinkFields } from './commands'
import { useToolbarPopover } from '../formattingToolbar/useToolbarPopover'
import styles from './linkControls.module.css'

type Props = {
  id: string
  popupRef: RefObject<HTMLDivElement | null>
  trigger: HTMLButtonElement
  viewportRef: RefObject<HTMLDivElement | null>
  floatingToolbar: boolean
  edit: boolean
  title: string
  initial: LinkFields
  onSubmit: (fields: LinkFields) => string | undefined
  onDismiss: () => void
  onClose: () => void
}

export function LinkForm({
  id, popupRef, trigger, viewportRef, floatingToolbar, edit, title, initial, onSubmit, onDismiss, onClose,
}: Props) {
  const [url, setUrl] = useState(initial.url)
  const [caption, setCaption] = useState(initial.caption)
  const [error, setError] = useState<string>()
  const urlInput = useRef<HTMLInputElement>(null)
  const errorId = `${id}-error`

  useToolbarPopover({ popupRef, trigger, viewportRef, floatingToolbar, onDismiss })
  useLayoutEffect(() => {
    urlInput.current?.focus({ preventScroll: true })
  }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const message = onSubmit({ url, caption })
    if (message) {
      setError(message)
      urlInput.current?.focus({ preventScroll: true })
    } else {
      onClose()
    }
  }

  return (
    <div id={id} ref={popupRef} className={styles.popover} role="dialog" aria-label={title}>
      <form className={styles.form} noValidate onSubmit={submit}>
        <input
          ref={urlInput}
          type="url"
          required
          enterKeyHint="done"
          aria-label="Адрес ссылки"
          placeholder="Адрес ссылки"
          value={url}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={event => { setUrl(event.target.value); setError(undefined) }}
        />
        {error && <p id={errorId} className={styles.error} role="alert">{error}</p>}
        {edit && (
          <input
            aria-label="Текст ссылки"
            placeholder="Текст ссылки"
            enterKeyHint="done"
            value={caption}
            onChange={event => setCaption(event.target.value)}
          />
        )}
        <button className={styles.submit} type="submit" tabIndex={-1}>Сохранить ссылку</button>
      </form>
    </div>
  )
}
