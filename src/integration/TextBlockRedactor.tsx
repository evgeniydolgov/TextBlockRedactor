import { useLayoutEffect, useRef, useState } from 'react'
import { TextEditor, type NoteDocument } from '../editor'
import { createDocumentTransfer, type DeliverBlocks, type DocumentTransfer, type DraftStore, type TransferIssue } from '../transfer'
import { blocksToNoteDocument } from './blocksToNoteDocument'

export type TextBlockRedactorProps = {
  noteId: string
  blocks: readonly unknown[]
  deliver?: DeliverBlocks
  drafts?: DraftStore
  onInitialDocument?: (document: NoteDocument) => void
  onChange?: (document: NoteDocument) => void
  onIssue?: (issue: TransferIssue) => void
}

export function TextBlockRedactor(props: TextBlockRedactorProps) {
  return <NoteEditor key={props.noteId} {...props} />
}

function NoteEditor({ noteId, blocks, deliver, drafts, onInitialDocument, onChange, onIssue }: TextBlockRedactorProps) {
  const [initialContent] = useState(() => blocksToNoteDocument(blocks))
  const transfer = useRef<DocumentTransfer | null>(null)
  const issueHandler = useRef(onIssue)
  const initialDocumentHandler = useRef(onInitialDocument)

  useLayoutEffect(() => {
    const publish = initialDocumentHandler.current
    // Consume the opening callback before it runs, including StrictMode effect replay.
    initialDocumentHandler.current = undefined
    publish?.(structuredClone(initialContent))
  }, [initialContent])

  useLayoutEffect(() => {
    issueHandler.current = onIssue
  }, [onIssue])

  useLayoutEffect(() => {
    if (!deliver) return

    const session = createDocumentTransfer({
      noteId,
      confirmed: initialContent,
      deliver,
      drafts,
      onIssue: issue => issueHandler.current?.(issue),
    })
    transfer.current = session
    return () => {
      session.close()
      transfer.current = null
    }
  }, [noteId, initialContent, deliver, drafts])

  function handleChange(document: NoteDocument) {
    transfer.current?.update(document)
    onChange?.(document)
  }

  return <TextEditor initialContent={initialContent} onChange={handleChange} />
}
