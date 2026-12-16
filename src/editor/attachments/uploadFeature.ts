import { createContext, useContext, useSyncExternalStore } from 'react'

export type PastedImageSource = { blockId: string; sourceUrl: string }
export type AttachmentType = 'image' | 'file'
export type LocalFile = { type: AttachmentType; file: File }
type StageFiles = (blockIds: readonly string[], urls: PastedImageSource[]) => () => void
export type UploadStatus = 'waiting' | 'uploading' | 'error'
export type UploadView = { status?: UploadStatus; storageError?: boolean }

export type UploadFeature = {
  stageSources(sources: PastedImageSource[]): () => void
  prepareFiles?(files: readonly LocalFile[], signal: AbortSignal): Promise<StageFiles>
  attachSource(type: AttachmentType, blockId: string, source: File | string, signal: AbortSignal): Promise<void>
  canAttachUrl(type: AttachmentType): boolean
  attachEditor(updateFileId: (type: AttachmentType, blockId: string, fileId: string, name?: string) => boolean): () => void
  subscribe(listener: () => void): () => void
  getView(blockId: string): UploadView | undefined
  retry(blockId: string): void
}

export const UploadContext = createContext<UploadFeature | undefined>(undefined)

const noSubscription = () => () => {}

export function useBlockUpload(blockId: string) {
  const feature = useContext(UploadContext)
  const upload = useSyncExternalStore(feature?.subscribe ?? noSubscription, () => feature?.getView(blockId))
  return { upload, feature }
}
