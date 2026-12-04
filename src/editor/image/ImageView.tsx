import type { NodeViewProps } from '@tiptap/core'
import { NodeViewWrapper } from '@tiptap/react'
import { useContext, useState } from 'react'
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

export function ImageView({ node }: NodeViewProps) {
  const resolve = useContext(ImageSourceContext)
  const src = resolveSource(node.attrs.props.url, resolve)
  return (
    <NodeViewWrapper className="image-block" data-block-id={node.attrs.id} contentEditable={false}>
      <ImagePreview key={src} src={src} />
    </NodeViewWrapper>
  )
}
