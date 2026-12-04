import { createContext } from 'react'

export type PastedImageSource = { blockId: string; sourceUrl: string }
export type ImageUploadStatus = 'waiting' | 'uploading' | 'error'
export type ImageUploadView = { status?: ImageUploadStatus; storageError?: boolean }

export type ImagePasteFeature = {
  stageSources(sources: PastedImageSource[]): () => void
  attachEditor(updateFileId: (blockId: string, fileId: string) => boolean): () => void
  subscribe(listener: () => void): () => void
  getView(blockId: string): ImageUploadView | undefined
  retry(blockId: string): void
}

export const ImagePasteContext = createContext<ImagePasteFeature | undefined>(undefined)
