import { useState } from 'react'
import { TextEditor } from '../editor'
import { editorDocumentToNoteDocument } from './editorDocument'
import type { EditorDocumentSource } from './editorDocument'

export type TextBlockRedactorProps = {
  editor: EditorDocumentSource
}

// Rendering-only integration: local changes are not sent back to BlockNote.
const ignoreLocalChanges = () => {}

export function TextBlockRedactor({ editor }: TextBlockRedactorProps) {
  const [initialContent] = useState(() => editorDocumentToNoteDocument(editor))
  return <TextEditor initialContent={initialContent} onChange={ignoreLocalChanges} />
}
