import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { NoteDocument } from '../../editor'
import { createImageFileSource } from './display'
import { createUploadQueue } from './queue'
import type { EditorFileService, ImageSourceStorage, UploadImage } from './types'
import { createFileUploads } from './upload'

export type { EditorFileService, ImageSourceStorage, UploadImage } from './types'

export function useNoteUploads({
  noteId, initialContent, hasDelivery, service, uploadImage, storage,
}: {
  noteId: string
  initialContent: NoteDocument
  hasDelivery: boolean
  service?: EditorFileService
  uploadImage?: UploadImage
  storage?: ImageSourceStorage
}) {
  const [queue] = useState(() => createUploadQueue(noteId, initialContent, storage))
  const files = useMemo(() => service && {
    upload: createFileUploads(service),
    display: createImageFileSource(service),
  }, [service])
  useLayoutEffect(() => files?.display.connect(), [files])

  const currentUpload = useRef(uploadImage)
  useLayoutEffect(() => { currentUpload.current = uploadImage }, [uploadImage])
  const hasUrlOverride = Boolean(uploadImage)
  const canPasteFiles = Boolean(files)
  const canPaste = hasDelivery && (hasUrlOverride || canPasteFiles)

  useLayoutEffect(() => {
    if (!canPaste) return
    const url: UploadImage | undefined = hasUrlOverride ? async (sourceUrl, options) => {
      const send = currentUpload.current
      if (!send) throw new Error('Обработчик загрузки по URL отключён.')
      return send(sourceUrl, options)
    } : files?.upload.url
    return queue.connect({ url, file: files?.upload.file })
  }, [queue, canPaste, hasUrlOverride, files])

  const uploads = useMemo(() => {
    if (!canPaste) return undefined
    return canPasteFiles ? queue.feature : { ...queue.feature, prepareFiles: undefined }
  }, [queue, canPaste, canPasteFiles])
  return { uploads, display: files?.display.source, update: queue.update, confirm: queue.confirm }
}
