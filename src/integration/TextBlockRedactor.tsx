import { useState } from 'react'
import { TextEditor, type NoteDocument } from '../editor'
import { editorDocumentToNoteDocument } from './editorDocument'
import type { EditorDocumentSource } from './editorDocument'

export type TextBlockRedactorProps = {
  editor: EditorDocumentSource
  onChange?: (document: NoteDocument) => void
}

const ignoreLocalChanges = () => {}

export function TextBlockRedactor({ editor, onChange = ignoreLocalChanges }: TextBlockRedactorProps) {
  const [initialContent] = useState(() => editorDocumentToNoteDocument(editor))
  return <TextEditor initialContent={initialContent} onChange={onChange} />
}
