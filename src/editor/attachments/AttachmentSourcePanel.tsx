import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { readAttachmentSourceUrl } from './sourceUrl'
import styles from './AttachmentBlock.module.css'

type SourceTab = 'file' | 'url'

export function AttachmentSourcePanel({ accept, canChooseFile, canImportUrl, onChoose }: {
  accept?: string
  canChooseFile: boolean
  canImportUrl: boolean
  onChoose: (source: File | string) => void
}) {
  const [tab, setTab] = useState<SourceTab>(canChooseFile || !canImportUrl ? 'file' : 'url')
  const [address, setAddress] = useState('')
  const [invalid, setInvalid] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const fileTab = useRef<HTMLButtonElement>(null)
  const urlTab = useRef<HTMLButtonElement>(null)
  const contentId = useId()

  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    if (!canChooseFile || !canImportUrl || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const next = event.key === 'Home' || (event.key !== 'End' && tab === 'url') ? 'file' : 'url'
    setTab(next)
    const button = next === 'file' ? fileTab : urlTab
    button.current?.focus({ preventScroll: true })
  }

  return (
    <>
      <div className={styles.tabs} role="tablist" aria-label="Источник вложения" onKeyDown={moveTab}>
        <button ref={fileTab} type="button" role="tab" id={`${contentId}-file`} aria-controls={contentId}
          aria-selected={tab === 'file'} tabIndex={tab === 'file' ? 0 : -1} disabled={!canChooseFile}
          data-tbr-panel-focus={tab === 'file' && canChooseFile ? '' : undefined} onClick={() => setTab('file')}>
          Загрузить
        </button>
        <button ref={urlTab} type="button" role="tab" id={`${contentId}-url`} aria-controls={contentId}
          aria-selected={tab === 'url'} tabIndex={tab === 'url' ? 0 : -1} disabled={!canImportUrl}
          data-tbr-panel-focus={tab === 'url' && canImportUrl ? '' : undefined} onClick={() => setTab('url')}>
          По ссылке
        </button>
      </div>
      <div id={contentId} role="tabpanel" aria-labelledby={`${contentId}-${tab}`}>
        {tab === 'file' ? (
          <>
            <button type="button" className={styles.choose} disabled={!canChooseFile} onClick={() => fileInput.current?.click()}>
              Выбрать файл
            </button>
            <input ref={fileInput} hidden type="file" accept={accept} onChange={event => {
              const { files } = event.currentTarget
              const file = files?.[0]
              event.currentTarget.value = ''
              if (file) onChoose(file)
            }} />
          </>
        ) : (
          <form noValidate onSubmit={event => {
            event.preventDefault()
            const source = readAttachmentSourceUrl(address)
            if (source) onChoose(source)
            else setInvalid(true)
          }}>
            <input type="url" aria-label="Адрес вложения" placeholder="https://…" className={styles.field}
              aria-invalid={invalid || undefined} aria-describedby={invalid ? `${contentId}-error` : undefined}
              value={address} disabled={!canImportUrl}
              onChange={event => { setAddress(event.currentTarget.value); setInvalid(false) }} />
          </form>
        )}
        {tab === 'url' && invalid && (
          <div id={`${contentId}-error`} role="alert" className={`${styles.sourceFeedback} ${styles.error}`}>
            Введите полный адрес HTTP или HTTPS
          </div>
        )}
      </div>
    </>
  )
}
