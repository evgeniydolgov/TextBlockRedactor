import type { NodeViewProps } from '@tiptap/core'
import { NodeViewWrapper } from '@tiptap/react'
import { useContext, useState, useSyncExternalStore } from 'react'
import { ImagePasteContext } from './imagePasteFeature'
import { ImageSourceContext, type ResolveImageSrc } from './imageSource'
import './image.css'

function resolveSource(fileId: string, resolve?: ResolveImageSrc): string | undefined {
  if (!fileId) return undefined
  try {
    return resolve?.(fileId)
  } catch {
    return undefined
  }
}

function ImagePreview({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false)
  if (src && !failed) {
    return <img src={src} alt="Картинка" onError={() => setFailed(true)} />
  }
  return <span role="img" aria-label="Картинка недоступна">Картинка недоступна</span>
}

const noSubscription = () => () => {}

export function ImageView({ node }: NodeViewProps) {
  const resolve = useContext(ImageSourceContext)
  const feature = useContext(ImagePasteContext)
  const { id, props } = node.attrs
  const upload = useSyncExternalStore(feature?.subscribe ?? noSubscription, () => feature?.getView(id))
  const src = resolveSource(props.url, resolve)
  return (
    <NodeViewWrapper className="image-block" data-block-id={id} contentEditable={false}>
      {props.url || !upload?.status ? <ImagePreview key={src} src={src} /> : (
        <div className="image-upload-status" role="status">
          {upload.status === 'waiting' && <span>Ожидает сохранения</span>}
          {upload.status === 'uploading' && <span>Загрузка картинки</span>}
          {upload.status === 'error' && (
            <>
              <span>Не удалось загрузить картинку</span>
              <button type="button" onClick={() => feature?.retry(id)}>Повторить</button>
            </>
          )}
        </div>
      )}
      {upload?.storageError && <span role="status">Не удалось сохранить исходный адрес картинки</span>}
    </NodeViewWrapper>
  )
}
