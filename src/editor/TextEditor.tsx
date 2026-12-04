import { useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { editorExtensions } from './extensions'
import { noteDocumentToTiptap, tiptapToNoteDocument } from './model/noteDocumentConverter'
import { normalizeNoteDocument, type NoteDocument } from './model/noteDocument'
import { pastePlainText } from './plainTextPaste'
import './editor.css'

export type TextEditorProps = {
  initialContent: NoteDocument
  onChange: (document: NoteDocument) => void
}

export function TextEditor({ initialContent, onChange }: TextEditorProps) {
  const [initialDocument] = useState(() => noteDocumentToTiptap(normalizeNoteDocument(initialContent)))

  const editor = useEditor({
    extensions: editorExtensions,
    content: initialDocument,
    editorProps: {
      attributes: { role: 'textbox', 'aria-label': 'Текст заметки', 'aria-multiline': 'true' },
      handlePaste: pastePlainText,
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(tiptapToNoteDocument(currentEditor.getJSON()))
    },
  })

  return <EditorContent editor={editor} className="text-editor" />
}
