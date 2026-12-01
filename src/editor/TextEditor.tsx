import { useRef } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { editorExtensions } from './extensions'
import { noteDocumentToTiptap, tiptapToNoteDocument } from './model/noteDocumentConverter'
import type { NoteDocument } from './model/noteDocument'
import { pastePlainText } from './plainTextPaste'
import './editor.css'

export type TextEditorProps = {
  initialContent: NoteDocument
  onChange: (document: NoteDocument) => void
}

export function TextEditor({ initialContent, onChange }: TextEditorProps) {
  const initialDocument = useRef<ReturnType<typeof noteDocumentToTiptap> | null>(null)
  if (!initialDocument.current) {
    initialDocument.current = noteDocumentToTiptap(initialContent)
  }

  const editor = useEditor({
    extensions: editorExtensions,
    content: initialDocument.current,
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
