import type { NodeViewProps } from '@tiptap/core'
import { useCallback, useContext, useState } from 'react'
import { AttachmentBlock } from '../attachments/AttachmentBlock'
import { updateImagePreviewWidth } from '../attachments/attachmentCommands'
import { EditorEditabilityContext } from '../editability'
import { useImageSource } from './imageSource'
import { useImageResize } from './useImageResize'
import styles from './ImageView.module.css'

function ImageLoading() {
  return <span className={styles.notice} role="status">Загрузка картинки</span>
}

function ImageUnavailable() {
  return <span className={styles.notice} role="img" aria-label="Картинка недоступна">Картинка недоступна</span>
}

function ImagePreview({ src, waitForLoad, savedWidth, saveWidth, onPreviewChange }: {
  src: string
  waitForLoad: boolean
  savedWidth?: number
  saveWidth: (width: number) => void
  onPreviewChange: (element: HTMLDivElement | null) => void
}) {
  const editable = useContext(EditorEditabilityContext)
  const [status, setStatus] = useState<'loading' | 'visible' | 'error'>(waitForLoad ? 'loading' : 'visible')
  const enabled = editable && status === 'visible'
  const { bindFrame, width, resizing, start, move, finish } = useImageResize(enabled, savedWidth, saveWidth, onPreviewChange)
  const checkCachedImage = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth > 0) setStatus('visible')
  }, [])

  if (status === 'error') return <ImageUnavailable />
  const loading = status === 'loading'
  return (
    <>
      {loading && <ImageLoading />}
      <div ref={loading ? undefined : bindFrame} className={styles.preview} hidden={loading}
        style={{ inlineSize: width }} data-resizing={resizing || undefined}>
        <img
          className={styles.image}
          ref={waitForLoad ? checkCachedImage : undefined}
          src={src}
          alt="Картинка"
          hidden={loading}
          draggable={false}
          data-sized={width !== undefined || undefined}
          onLoad={() => setStatus('visible')}
          onError={() => setStatus('error')}
        />
        {enabled && (['left', 'right'] as const).map(edge => (
          <span key={edge} className={styles.handle} data-resize-edge={edge} aria-hidden="true"
            onPointerDown={event => start(event, edge === 'left' ? -1 : 1)}
            onPointerMove={move}
            onPointerUp={event => finish(event, true)}
            onPointerCancel={finish}
            onLostPointerCapture={finish}
            onClick={event => event.stopPropagation()} />
        ))}
      </div>
    </>
  )
}

export function ImageView({ node, editor, getPos }: NodeViewProps) {
  const { id, props } = node.attrs
  const source = useImageSource(props.url)
  const [previewElement, setPreviewElement] = useState<HTMLDivElement | null>(null)
  const savedWidth = typeof props.previewWidth === 'number' && Number.isFinite(props.previewWidth) && props.previewWidth > 0
    ? props.previewWidth : undefined
  let preview = <ImageUnavailable />
  if (source?.status === 'loading') {
    preview = <ImageLoading />
  } else if (source?.status === 'ready' || source?.status === 'resolved') {
    preview = <ImagePreview key={`${props.url}:${source.status}:${source.src}`} src={source.src}
      waitForLoad={source.status === 'ready'} savedWidth={savedWidth} onPreviewChange={setPreviewElement}
      saveWidth={width => updateImagePreviewWidth(editor.view, getPos(), id, props.url, width)} />
  }

  return (
    <AttachmentBlock editor={editor} getPos={getPos} id={id} type="image" fileId={props.url} preview={previewElement}
      name={typeof props.name === 'string' ? props.name : undefined}
      caption={typeof props.caption === 'string' ? props.caption : undefined} empty={<ImageUnavailable />}>
      {preview}
    </AttachmentBlock>
  )
}
