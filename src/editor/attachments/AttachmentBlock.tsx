import type { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { NodeViewWrapper } from '@tiptap/react'
import { useCallback, useContext, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { removeBlock } from '../blockActions/commands'
import { EditorEditabilityContext } from '../editability'
import { undoEditorChange } from '../history'
import { selectAttachment, updateAttachmentCaption } from './attachmentCommands'
import { useAttachmentDownload } from './attachmentDownload'
import { AttachmentPopover } from './AttachmentPopover'
import { AttachmentSourcePanel } from './AttachmentSourcePanel'
import { useAttachmentActionsPosition } from './useAttachmentActionsPosition'
import { useBlockUpload, type AttachmentType } from './uploadFeature'
import styles from './AttachmentBlock.module.css'

const kindSettings = {
  image: {
    add: 'Добавить изображение',
    loading: 'Загрузка картинки',
    failed: 'Не удалось загрузить картинку',
    storageError: 'Не удалось сохранить исходный адрес картинки',
    accept: 'image/*',
    icon: 'M2 2h12v12H2zm0 10 4-4 3 3 2-3 3 4M6 5h.01',
  },
  file: {
    add: 'Добавить файл',
    loading: 'Загрузка файла',
    failed: 'Не удалось загрузить файл',
    storageError: 'Не удалось обработать локальный файл',
    accept: undefined,
    icon: 'M3 1h6l4 4v10H3zm6 0v5h4M6 9h4m-4 3h4',
  },
}

function Icon({ path }: { path: string }) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function AttachmentBlock({ editor, getPos, id, type, fileId, name, caption, empty, children, preview = null }: {
  editor: Editor
  getPos: () => number | undefined
  id: string
  type: AttachmentType
  fileId: string
  name?: string
  caption?: string
  empty: ReactNode
  children: ReactNode
  preview?: HTMLDivElement | null
}) {
  const editable = useContext(EditorEditabilityContext)
  const { upload, feature } = useBlockUpload(id)
  const download = useAttachmentDownload(fileId)
  const labels = kindSettings[type]
  const panelId = useId()
  const [panel, setPanel] = useState<{ kind: 'source' | 'caption'; trigger: HTMLButtonElement }>()
  const [captionDraft, setCaptionDraft] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [sourceError, setSourceError] = useState<{ source?: File | string; message: string }>()
  const [scope, setScope] = useState({ editable, feature, fileId })
  const [active, setActive] = useState(false)
  const block = useRef<HTMLDivElement>(null)
  const preparation = useRef<AbortController | null>(null)
  const closePanel = useCallback(() => setPanel(undefined), [])
  const actionsVisible = Boolean(fileId && active && (editable || download.available))
  const actionsRef = useAttachmentActionsPosition(preview, actionsVisible)

  if (scope.editable !== editable || scope.feature !== feature || scope.fileId !== fileId) {
    setScope({ editable, feature, fileId })
    setPanel(undefined)
    setPreparing(false)
    setSourceError(undefined)
  }

  useLayoutEffect(() => () => {
    preparation.current?.abort()
    preparation.current = null
  }, [editable, feature, fileId])

  useLayoutEffect(() => {
    if (!fileId) return
    function syncSelection() {
      const { selection } = editor.state
      const selected = selection instanceof NodeSelection && selection.from === getPos()
      setActive(selected)
      if (!selected) setPanel(current => current?.kind === 'caption' ? undefined : current)
    }
    editor.on('selectionUpdate', syncSelection)
    return () => { editor.off('selectionUpdate', syncSelection) }
  }, [editor, fileId, getPos])

  useLayoutEffect(() => {
    const element = block.current
    if (!active || !element) return
    const document = element.ownerDocument
    function dismissOutside(event: Event) {
      const target = event.target
      if (!(target instanceof Node) || element?.contains(target) ||
          (panel?.kind === 'caption' && document.getElementById(panelId)?.contains(target))) return
      setActive(false)
      if (panel?.kind === 'caption') closePanel()
    }
    document.addEventListener('pointerdown', dismissOutside, true)
    document.addEventListener('focusin', dismissOutside)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside, true)
      document.removeEventListener('focusin', dismissOutside)
    }
  }, [active, panel, panelId, closePanel])

  function activate() {
    selectAttachment(editor.view, getPos(), type, id)
    setActive(true)
  }

  function returnToTrigger() {
    panel?.trigger.focus({ preventScroll: true })
    closePanel()
  }

  async function attach(source: File | string) {
    if (!editable || !editor.isEditable || fileId || !feature || preparation.current) return
    returnToTrigger()
    if (typeof source !== 'string' && labels.accept && (!source.size || !source.type.startsWith('image/'))) {
      setSourceError({ message: 'Выберите файл изображения.' })
      return
    }
    const controller = new AbortController()
    preparation.current = controller
    setSourceError(undefined)
    setPreparing(true)
    try {
      await feature.attachSource(type, id, source, controller.signal)
    } catch {
      if (!controller.signal.aborted) setSourceError({ source, message: 'Не удалось сохранить источник вложения.' })
    } finally {
      if (preparation.current === controller) {
        preparation.current = null
        setPreparing(false)
      }
    }
  }

  const status = fileId ? undefined : upload?.status
  const hasPlaceholder = !fileId && !status && !preparing
  const captionVisible = (fileId || (!editable && hasPlaceholder)) && caption?.trim()
  const retrySource = sourceError?.source
  const hasActions = editable || download.available

  return (
    <NodeViewWrapper ref={block} className={styles.block} data-block-id={id} contentEditable={false} onKeyDown={(event: KeyboardEvent<HTMLElement>) => {
      // When a block control has focus, ProseMirror leaves its keyboard events to the control.
      if (!editable || !editor.isEditable || !(event.target instanceof HTMLButtonElement) ||
          event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.shiftKey ||
          event.altKey || event.key.toLowerCase() !== 'z') return
      event.preventDefault()
      if (undoEditorChange(editor.view)) editor.view.focus()
    }}>
      {fileId && (
        <div className={styles.ready} data-tbr-ready-attachment="" tabIndex={hasActions ? 0 : undefined}
          aria-label={type === 'image' ? 'Изображение' : name?.trim() || 'Файл'}
          onFocus={hasActions ? activate : undefined}
          onClick={hasActions ? activate : undefined}>
          {children}
        </div>
      )}
      {!fileId && status && type === 'file' && name?.trim() && children}
      {hasPlaceholder && (editable ? (
        <button type="button" className={styles.placeholder} data-tbr-add-attachment="" aria-label={labels.add}
          title={labels.add} aria-haspopup="dialog" aria-expanded={panel?.kind === 'source'}
          aria-controls={panel?.kind === 'source' ? panelId : undefined}
          onClick={event => {
            if (panel) closePanel()
            else setPanel({ kind: 'source', trigger: event.currentTarget })
          }}>
          <Icon path={labels.icon} />
          <span>{labels.add}</span>
        </button>
      ) : empty)}
      {captionVisible && <div className={styles.caption}>{caption}</div>}
      {actionsVisible && (
        <div ref={actionsRef} className={preview ? `${styles.actions} ${styles.previewActions}` : styles.actions}
          role="group" aria-label="Действия вложения">
          <button type="button" title="Скачать" aria-label="Скачать" disabled={!download.available || download.status === 'pending'}
            onClick={event => { void download.start(event.currentTarget.ownerDocument, name?.trim() || (type === 'image' ? 'Изображение' : 'Файл')) }}>
            <Icon path="M8 2v8m-3-3 3 3 3-3M2 10v4h12v-4" />
          </button>
          {editable && (
            <>
              <button type="button" title="Подпись" aria-label="Подпись" aria-haspopup="dialog"
                aria-expanded={panel?.kind === 'caption'} aria-controls={panel?.kind === 'caption' ? panelId : undefined}
                onClick={event => {
                  if (panel) closePanel()
                  else {
                    setCaptionDraft(caption ?? '')
                    setPanel({ kind: 'caption', trigger: event.currentTarget })
                  }
                }}>
                <Icon path="M2 3h12v10H2zm3 6h6m-6 2h4" />
              </button>
              <button type="button" title="Удалить блок" aria-label="Удалить блок" onClick={() => removeBlock(editor.view, id)}>
                <Icon path="M2 4h12M6 4V2h4v2m3 0-1 10H4L3 4m3 3v4m4-4v4" />
              </button>
            </>
          )}
        </div>
      )}
      {(preparing || status === 'waiting' || status === 'uploading') && (
        <div className={styles.status} role="status">
          {preparing ? 'Подготовка вложения' : status === 'waiting' ? 'Ожидает сохранения' : labels.loading}
        </div>
      )}
      {status === 'error' && (
        <div className={styles.error} role="status">
          {labels.failed}
          {editable && feature && <button type="button" onClick={() => feature.retry(id)}>Повторить</button>}
        </div>
      )}
      {!fileId && sourceError && (
        <div className={styles.error} role="alert">
          {sourceError.message}
          {editable && retrySource !== undefined && (
            <button type="button" onClick={() => { void attach(retrySource) }}>Повторить</button>
          )}
        </div>
      )}
      {upload?.storageError && <div className={styles.status} role="status">{labels.storageError}</div>}
      {fileId && download.status === 'error' && <div className={styles.error} role="alert">Не удалось скачать вложение.</div>}
      {editable && panel?.kind === 'source' && hasPlaceholder && (
        <AttachmentPopover id={panelId} label={labels.add} trigger={panel.trigger} onClose={closePanel} variant="source">
          <AttachmentSourcePanel accept={labels.accept} canChooseFile={Boolean(feature?.prepareFiles)}
            canImportUrl={Boolean(feature?.canAttachUrl(type))} onChoose={source => { void attach(source) }} />
        </AttachmentPopover>
      )}
      {editable && panel?.kind === 'caption' && fileId && (
        <AttachmentPopover id={panelId} label="Подпись вложения" trigger={panel.trigger} onClose={closePanel}>
          <form onSubmit={event => {
            event.preventDefault()
            updateAttachmentCaption(editor.view, type, id, fileId, captionDraft.trim() ? captionDraft : '')
            returnToTrigger()
          }}>
            <input type="text" className={styles.field} aria-label="Подпись" placeholder="Подпись" data-tbr-panel-focus=""
              value={captionDraft} onChange={event => setCaptionDraft(event.currentTarget.value)} />
          </form>
        </AttachmentPopover>
      )}
    </NodeViewWrapper>
  )
}
