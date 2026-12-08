import { createContext } from 'react'

export type PastedImageSource = { blockId: string; sourceUrl: string }
type StageImageFiles = (blockIds: readonly string[]) => () => void
export type ImageUploadStatus = 'waiting' | 'uploading' | 'error'
export type ImageUploadView = { status?: ImageUploadStatus; storageError?: boolean }

export type ImagePasteFeature = {
  stageSources(sources: PastedImageSource[]): () => void
  prepareFiles?(files: readonly File[], signal: AbortSignal): Promise<StageImageFiles>
  attachEditor(updateFileId: (blockId: string, fileId: string) => boolean): () => void
  subscribe(listener: () => void): () => void
  getView(blockId: string): ImageUploadView | undefined
  retry(blockId: string): void
}

export const ImagePasteContext = createContext<ImagePasteFeature | undefined>(undefined)
