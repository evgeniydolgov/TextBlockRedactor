import { useLayoutEffect, useRef, useState } from 'react'
import { TextEditor, type NoteDocument } from '../editor'
import { createDocumentTransfer, type DeliverBlocks, type DocumentTransfer, type DraftStore, type TransferIssue } from '../transfer'
import { editorDocumentToNoteDocument } from './editorDocument'
import type { EditorDocumentSource } from './editorDocument'

export type TextBlockRedactorProps = {
  noteId: string
  editor: EditorDocumentSource
  deliver?: DeliverBlocks
  drafts?: DraftStore
  onChange?: (document: NoteDocument) => void
  onIssue?: (issue: TransferIssue) => void
}

export function TextBlockRedactor(props: TextBlockRedactorProps) {
  return <NoteEditor key={props.noteId} {...props} />
}

function NoteEditor({ noteId, editor, deliver, drafts, onChange, onIssue }: TextBlockRedactorProps) {
  const [initialContent] = useState(() => editorDocumentToNoteDocument(editor))
  const transfer = useRef<DocumentTransfer | null>(null)
  const issueHandler = useRef(onIssue)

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
