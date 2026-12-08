import { useLayoutEffect, useRef, useState } from 'react'
import type { NoteDocument } from '../editor'
import { createNoteOpening } from './checkNoteVersion'
import { useNoteImages } from './images'
import type { TextBlockRedactorProps } from './TextBlockRedactor'

export function useNoteOpening({
  noteId, blocks, deliver, drafts, onInitialDocument, onChange, onIssue, uploadImage, fileService, imageSourceStorage,
}: TextBlockRedactorProps) {
  const hasDelivery = deliver !== undefined
  const [{ initialContent, connect, update }] = useState(() => {
    const opening = createNoteOpening(hasDelivery, drafts)
    const initialContent = opening.checkNoteVersion(noteId, blocks)
    return { initialContent, connect: opening.connect, update: opening.update }
  })
  const { paste, display, update: updateImages, confirm: confirmImages } = useNoteImages({
    noteId, initialContent, hasDelivery, service: fileService, uploadImage, storage: imageSourceStorage,
  })
  const handlers = useRef({ deliver, onIssue })
  const initialDocumentHandler = useRef(onInitialDocument)

  useLayoutEffect(() => {
    handlers.current = { deliver, onIssue }
  }, [deliver, onIssue])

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
      confirmImages,
    )
  }, [initialContent, hasDelivery, connect, confirmImages])

  function handleChange(document: NoteDocument) {
    update(document)
    updateImages(document)
    onChange?.(document)
  }

  return { initialContent, onChange: handleChange, imagePaste: paste, imageDisplay: display }
}
