import type { NodeViewProps } from '@tiptap/core'
import { useCallback, useState } from 'react'
import { AttachmentBlock } from '../attachments/AttachmentBlock'
import { useImageSource } from './imageSource'
import styles from './ImageView.module.css'

function ImageLoading() {
  return <span className={styles.notice} role="status">Загрузка картинки</span>
}

function ImageUnavailable() {
  return <span className={styles.notice} role="img" aria-label="Картинка недоступна">Картинка недоступна</span>
}

function ImagePreview({ src, waitForLoad }: { src: string; waitForLoad: boolean }) {
  const [status, setStatus] = useState<'loading' | 'visible' | 'error'>(waitForLoad ? 'loading' : 'visible')
  const checkCachedImage = useCallback((image: HTMLImageElement | null) => {
    if (image?.complete && image.naturalWidth > 0) setStatus('visible')
  }, [])

  if (status === 'error') return <ImageUnavailable />
  const loading = status === 'loading'
  return (
    <>
      {loading && <ImageLoading />}
      <img
        className={styles.image}
        ref={waitForLoad ? checkCachedImage : undefined}
        src={src}
        alt="Картинка"
        hidden={loading}
        onLoad={() => setStatus('visible')}
        onError={() => setStatus('error')}
      />
    </>
  )
}

export function ImageView({ node, editor }: NodeViewProps) {
  const { id, props } = node.attrs
  const source = useImageSource(props.url)
  let preview = <ImageUnavailable />
  if (source?.status === 'loading') {
    preview = <ImageLoading />
  } else if (source?.status === 'ready' || source?.status === 'resolved') {
    preview = <ImagePreview key={`${source.status}:${source.src}`} src={source.src} waitForLoad={source.status === 'ready'} />
  }

  return (
    <AttachmentBlock editor={editor} id={id} type="image" fileId={props.url}
      name={typeof props.name === 'string' ? props.name : undefined}
      caption={typeof props.caption === 'string' ? props.caption : undefined} empty={<ImageUnavailable />}>
      {preview}
    </AttachmentBlock>
  )
}
