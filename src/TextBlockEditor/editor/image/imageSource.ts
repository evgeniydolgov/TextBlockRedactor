import { createContext, useCallback, useContext, useSyncExternalStore } from 'react'

export type ResolveImageSrc = (fileId: string) => string | undefined
export const ImageSourceContext = createContext<ResolveImageSrc | undefined>(undefined)

export type ImageFileSnapshot =
  | { status: 'loading' }
  | { status: 'ready'; src: string }
  | { status: 'error' }

export type ImageFileSource = {
  subscribe(fileId: string, listener: () => void): () => void
  getSnapshot(fileId: string): ImageFileSnapshot
}

export const ImageFileSourceContext = createContext<ImageFileSource | undefined>(undefined)

type ImageDisplaySource = ImageFileSnapshot | { status: 'resolved'; src: string } | undefined

const unsubscribe = () => {}
const emptySnapshot = () => undefined

export function useImageSource(fileId: string): ImageDisplaySource {
  const resolve = useContext(ImageSourceContext)
  const files = useContext(ImageFileSourceContext)
  const source = fileId && !resolve ? files : undefined
  const subscribe = useCallback(
    (listener: () => void) => source?.subscribe(fileId, listener) ?? unsubscribe,
    [source, fileId],
  )
  const getSnapshot = useCallback(() => source?.getSnapshot(fileId), [source, fileId])
  const file = useSyncExternalStore(subscribe, getSnapshot, emptySnapshot)

  if (!fileId || !resolve) return file
  try {
    const src = resolve(fileId)
    return src ? { status: 'resolved', src } : undefined
  } catch {
    return undefined
  }
}
