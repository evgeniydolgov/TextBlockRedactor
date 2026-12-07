import { useContext, useLayoutEffect, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { editorExtensions } from './extensions'
import { pasteHtmlImages } from './htmlPaste/pasteHtmlImages'
import { ImagePasteContext } from './image/imagePasteFeature'
import { noteDocumentToTiptap, tiptapToNoteDocument } from './model/noteDocumentConverter'
import { normalizeNoteDocument, type NoteDocument } from './model/noteDocument'
import { pastePlainText } from './plainTextPaste'
import styles from './TextEditor.module.css'

export type TextEditorProps = {
  initialContent: NoteDocument
  onChange: (document: NoteDocument) => void
}

export function TextEditor({ initialContent, onChange }: TextEditorProps) {
  const [initialDocument] = useState(() => noteDocumentToTiptap(normalizeNoteDocument(initialContent)))
  const imagePaste = useContext(ImagePasteContext)

  const editor = useEditor({
    extensions: editorExtensions,
    content: initialDocument,
    editorProps: {
      attributes: {
        class: styles.editable,
        role: 'textbox',
        'aria-label': 'Текст заметки',
        'aria-multiline': 'true',
      },
      handleDOMEvents: {
        paste(view, event) {
          if (!imagePaste || view.composing || !pasteHtmlImages(view, event, imagePaste.stageSources)) return false
          event.preventDefault()
          return true
        },
      },
      handlePaste: pastePlainText,
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(tiptapToNoteDocument(currentEditor.getJSON()))
    },
  })

  useLayoutEffect(() => {
    if (!editor || !imagePaste) return
    return imagePaste.attachEditor((blockId, fileId) => editor.commands.updateImageFileId(blockId, fileId))
  }, [editor, imagePaste])

  return <EditorContent editor={editor} />
}
