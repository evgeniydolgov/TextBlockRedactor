import type { NodeViewProps } from '@tiptap/core'
import { NodeViewWrapper } from '@tiptap/react'
import { useCallback, useContext, useState, useSyncExternalStore } from 'react'
import { ImagePasteContext } from './imagePasteFeature'
import { useImageSource } from './imageSource'
import styles from './ImageView.module.css'

function ImageLoading() {
  return <span role="status">Загрузка картинки</span>
}

function ImageUnavailable() {
  return <span role="img" aria-label="Картинка недоступна">Картинка недоступна</span>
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

const noSubscription = () => () => {}

export function ImageView({ node }: NodeViewProps) {
  const feature = useContext(ImagePasteContext)
  const { id, props } = node.attrs
  const upload = useSyncExternalStore(feature?.subscribe ?? noSubscription, () => feature?.getView(id))
  const source = useImageSource(props.url)
  let preview = <ImageUnavailable />
  if (source?.status === 'loading') {
    preview = <ImageLoading />
  } else if (source?.status === 'ready' || source?.status === 'resolved') {
    preview = <ImagePreview key={`${source.status}:${source.src}`} src={source.src} waitForLoad={source.status === 'ready'} />
  }

  return (
    <NodeViewWrapper className={styles.block} data-block-id={id} contentEditable={false}>
      {props.url || !upload?.status ? preview : (
        <>
          {upload.status === 'waiting' && <span role="status">Ожидает сохранения</span>}
          {upload.status === 'uploading' && <ImageLoading />}
          {upload.status === 'error' && (
            <div role="status">
              <span>Не удалось загрузить картинку</span>
              <button type="button" onClick={() => feature?.retry(id)}>Повторить</button>
            </div>
          )}
        </>
      )}
      {upload?.storageError && <span role="status">Не удалось сохранить исходный адрес картинки</span>}
    </NodeViewWrapper>
  )
}
