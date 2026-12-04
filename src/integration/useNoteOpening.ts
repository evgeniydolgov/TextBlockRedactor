import { useLayoutEffect, useRef, useState } from 'react'
import type { NoteDocument } from '../editor'
import { createNoteOpening } from './checkNoteVersion'
import { createPastedImageUpload, type UploadImage } from './pastedImages'
import type { TextBlockRedactorProps } from './TextBlockRedactor'

export function useNoteOpening({
  noteId, blocks, deliver, drafts, onInitialDocument, onChange, onIssue, uploadImage,
}: TextBlockRedactorProps, fileServiceUpload?: UploadImage) {
  const hasDelivery = deliver !== undefined
  const serviceUpload = uploadImage === undefined ? fileServiceUpload : undefined
  const upload = uploadImage ?? serviceUpload
  const enableImagePaste = hasDelivery && upload !== undefined
  const [{ initialContent, connect, update }] = useState(() => {
    const opening = createNoteOpening(hasDelivery, drafts)
    const initialContent = opening.checkNoteVersion(noteId, blocks)
    return { initialContent, connect: opening.connect, update: opening.update }
  })
  const [images] = useState(() => createPastedImageUpload(noteId, initialContent))
  const handlers = useRef({ deliver, onIssue, upload })
  const initialDocumentHandler = useRef(onInitialDocument)

  useLayoutEffect(() => {
    handlers.current = { deliver, onIssue, upload }
  }, [deliver, onIssue, upload])

  useLayoutEffect(() => {
    if (!enableImagePaste) return
    if (serviceUpload) return images.connect(serviceUpload)
    const send = handlers.current.upload
    if (!send) return
    return images.connect((url, options) => (handlers.current.upload ?? send)(url, options))
  }, [enableImagePaste, images, serviceUpload])

  useLayoutEffect(() => {
    const publish = initialDocumentHandler.current
    // Consume the opening callback before it runs, including StrictMode effect replay.
    initialDocumentHandler.current = undefined
    publish?.(structuredClone(initialContent))
    if (!hasDelivery) return

    const send = handlers.current.deliver
    if (!send) return
    return connect(
      (id, change) => (handlers.current.deliver ?? send)(id, change),
      issue => handlers.current.onIssue?.(issue),
      images.confirm,
    )
  }, [initialContent, hasDelivery, connect, images])

  function handleChange(document: NoteDocument) {
    update(document)
    images.update(document)
    onChange?.(document)
  }

  return { initialContent, onChange: handleChange, imagePaste: enableImagePaste ? images.feature : undefined }
}
