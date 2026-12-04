import { createContext, useCallback, useContext, useSyncExternalStore } from 'react'

export type ResolveImageSrc = (fileId: string) => string | undefined
export const ImageSourceContext = createContext<ResolveImageSrc | undefined>(undefined)

export type ImageFileSource = {
  subscribe(fileId: string, listener: () => void): () => void
  getSrc(fileId: string): string | undefined
}

export const ImageFileSourceContext = createContext<ImageFileSource | undefined>(undefined)

const unsubscribe = () => {}
const emptySrc = () => undefined

export function useImageSrc(fileId: string): string | undefined {
  const resolve = useContext(ImageSourceContext)
  const files = useContext(ImageFileSourceContext)
  const source = fileId && !resolve ? files : undefined
  const subscribe = useCallback(
    (listener: () => void) => source?.subscribe(fileId, listener) ?? unsubscribe,
    [source, fileId],
  )
  const getSrc = useCallback(() => source?.getSrc(fileId), [source, fileId])
  const fileSrc = useSyncExternalStore(subscribe, getSrc, emptySrc)

  if (!fileId || !resolve) return fileSrc
  try {
    return resolve(fileId)
  } catch {
    return undefined
  }
}
