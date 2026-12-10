import { useContext, useLayoutEffect, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { editorExtensions } from './extensions'
import { UploadContext } from './attachments/uploadFeature'
import { updateFileId } from './attachments/updateFileId'
import { useAttachmentInsertion } from './attachments/useAttachmentInsertion'
import { TextBlockTypeSelector } from './blockType/TextBlockTypeSelector'
import { getTextBlockTypeStatus, setTextBlockType } from './blockType/textBlockType'
import { pasteCodeBlockText } from './codeBlock/CodeBlockNode'
import { noteDocumentToTiptap, tiptapToNoteDocument } from './model/noteDocumentConverter'
import { normalizeNoteDocument, type NoteDocument } from './model/noteDocument'
import { pastePlainText } from './plainTextPaste'
import { pasteTable } from './table'
import styles from './TextEditor.module.css'

export type TextEditorProps = {
  initialContent: NoteDocument
  allowCodeBlockCreation?: boolean
  onChange: (document: NoteDocument) => void
}

export function TextEditor({ initialContent, allowCodeBlockCreation = true, onChange }: TextEditorProps) {
  const [initialDocument] = useState(() => noteDocumentToTiptap(normalizeNoteDocument(initialContent)))
  const uploads = useContext(UploadContext)
  const insertion = useAttachmentInsertion(uploads)
  const [tableNotice, setTableNotice] = useState<string>()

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
        ...insertion.events,
        paste(view, event) {
          setTableNotice(undefined)
          return pasteCodeBlockText(view, event) ||
            pasteTable(view, event, setTableNotice) || insertion.events.paste(view, event)
        },
      },
      handlePaste: pastePlainText,
    },
    onTransaction: ({ transaction, appendedTransactions }) => {
      insertion.map(transaction)
      for (const appended of appendedTransactions) insertion.map(appended)
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(tiptapToNoteDocument(currentEditor.getJSON()))
    },
  })

  const blockType = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => currentEditor
      ? getTextBlockTypeStatus(currentEditor.state)
      : 'unavailable',
  })

  useLayoutEffect(() => {
    if (!editor || !uploads) return
    return uploads.attachEditor((type, blockId, fileId) => editor.commands.command(updateFileId(type, blockId, fileId, '')))
  }, [editor, uploads])

  return (
    <div className={styles.editor}>
      <TextBlockTypeSelector
        value={blockType ?? 'unavailable'}
        allowCodeBlockCreation={allowCodeBlockCreation}
        onSelect={type => {
          if (editor && setTextBlockType(editor.state, editor.view.dispatch, type, allowCodeBlockCreation)) {
            editor.view.focus()
          }
        }}
      />
      <div className={styles.document}>
        <EditorContent editor={editor} />
        {insertion.error && <p role="alert">{insertion.error}</p>}
        {tableNotice && <p role="status">{tableNotice}</p>}
      </div>
    </div>
  )
}
