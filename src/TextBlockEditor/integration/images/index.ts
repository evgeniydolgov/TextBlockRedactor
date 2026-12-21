import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { NoteDocument } from '../../editor'
import type { EditorStorage } from '../../storage'
import { createImageFileSource } from './display'
import { createUploadQueue } from './queue'
import type { EditorFileService, UploadImage } from './types'
import { createFileUploads } from './upload'

export type { EditorFileService, UploadImage } from './types'

export function useNoteUploads({
  noteId, initialContent, hasDelivery, service, uploadImage, storage,
}: {
  noteId: string
  initialContent: NoteDocument
  hasDelivery: boolean
  service?: EditorFileService
  uploadImage?: UploadImage
  storage: EditorStorage
}) {
  const [queue] = useState(() => createUploadQueue(noteId, initialContent, storage))
  const files = useMemo(() => service && {
    upload: createFileUploads(service),
    display: createImageFileSource(service),
    download: async (id: string) => service.download(id).result,
  }, [service])
  useLayoutEffect(() => files?.display.connect(), [files])

  const currentUpload = useRef(uploadImage)
  useLayoutEffect(() => { currentUpload.current = uploadImage }, [uploadImage])
  const hasUrlOverride = Boolean(uploadImage)
  const canPasteFiles = Boolean(files)
  const canPaste = hasDelivery && (hasUrlOverride || canPasteFiles)

  useLayoutEffect(() => {
    if (!canPaste) return undefined
    const url: UploadImage | undefined = hasUrlOverride ? async (sourceUrl, options) => {
      const send = currentUpload.current
      if (!send) throw new Error('Обработчик загрузки по URL отключён.')
      return send(sourceUrl, options)
    } : files?.upload.url
    return queue.connect({ url, file: files?.upload.file, fileUrl: files?.upload.fileUrl })
  }, [queue, canPaste, hasUrlOverride, files])

  const uploads = useMemo(() => {
    if (!canPaste) return undefined
    return {
      ...queue.feature,
      prepareFiles: canPasteFiles ? queue.feature.prepareFiles : undefined,
      canAttachUrl: (type: 'image' | 'file') => canPasteFiles || (type === 'image' && hasUrlOverride),
    }
  }, [queue, canPaste, canPasteFiles, hasUrlOverride])
  return { uploads, download: files?.download, display: files?.display.source, update: queue.update, confirm: queue.confirm }
}
