import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import { useEditorTheme, type EditorAppearanceProps } from './appearance'
import { editorExtensions } from './extensions'
import { UploadContext } from './attachments/uploadFeature'
import { updateFileId } from './attachments/updateFileId'
import { getBlockBackground, removeBlock, setBlockBackground } from './blockActions/commands'
import { BlockHandles } from './blockHandles/BlockHandles'
import { confirmedAttachment, EditorEditabilityContext } from './editability'
import { useAttachmentInsertion } from './attachments/useAttachmentInsertion'
import { TextBlockTypeSelector } from './blockType/TextBlockTypeSelector'
import { getTextBlockTypeStatus, setTextBlockType } from './blockType/textBlockType'
import { continueDocument, insertBlock } from './blockType/insertBlock'
import { pasteCodeBlockText } from './codeBlock/CodeBlockNode'
import { copyEditorFragment, pasteFormattedClipboard, transformClipboardSlice } from './clipboard'
import { InlineFormattingControls } from './inlineText/InlineFormattingControls'
import { getInlineColorsStatus, getInlineFormattingStatus, toggleInlineStyle } from './inlineText/formatting'
import { InlineColorControls } from './inlineText/InlineColorControls'
import { useInlineColorSelection } from './inlineText/useInlineColorSelection'
import { applyLinkFields, getLinkControls } from './link/commands'
import { LinkControls } from './link/LinkControls'
import { pasteLink } from './link/paste'
import { noteDocumentToTiptap, tiptapToNoteDocument } from './model/noteDocumentConverter'
import { normalizeNoteDocument, type NoteDocument } from './model/noteDocument'
import { pastePlainText } from './plainTextPaste'
import { pasteTable } from './table'
import { getTextAlignmentStatus, setTextAlignment } from './textAlignment/commands'
import { TextAlignmentControls } from './textAlignment/TextAlignmentControls'
import { TrailingRow } from './trailingRow/TrailingRow'
import styles from './TextEditor.module.css'
import appearanceStyles from './appearance.module.css'

export type TextEditorProps = EditorAppearanceProps & {
  initialContent: NoteDocument
  allowCodeBlockCreation?: boolean
  onChange: (document: NoteDocument) => void
}

export function TextEditor({
  initialContent, allowCodeBlockCreation = true, theme, background = 'surface', fontFamily, editable = true, onChange,
}: TextEditorProps) {
  const [initialDocument] = useState(() => noteDocumentToTiptap(normalizeNoteDocument(initialContent)))
  const root = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const resolvedTheme = useEditorTheme(root, theme)
  const uploads = useContext(UploadContext)
  const insertion = useAttachmentInsertion(uploads, editable)
  const [tableNotice, setTableNotice] = useState<string>()

  const editor = useEditor({
    extensions: editorExtensions,
    content: initialDocument,
    editable,
    editorProps: {
      attributes: {
        class: styles.editable,
        role: 'textbox',
        'aria-label': 'Текст заметки',
        'aria-multiline': 'true',
        'aria-readonly': String(!editable),
      },
      handleDOMEvents: {
        ...insertion.events,
        copy: copyEditorFragment,
        paste(view, event) {
          if (!view.editable) {
            event.preventDefault()
            return true
          }
          setTableNotice(undefined)
          const pasteCode = () => pasteCodeBlockText(view, event)
          return insertion.paste(view, event, hasFilesAfterBlock =>
            (!hasFilesAfterBlock && pasteCode()) ||
            pasteTable(view, event, setTableNotice, hasFilesAfterBlock ? pasteCode : undefined),
          )
        },
      },
      handlePaste: (view, event, slice) => view.editable && (
        pasteFormattedClipboard(view, event, slice, allowCodeBlockCreation) ||
        pasteLink(view, event) || pastePlainText(view, event)
      ),
      transformPasted: transformClipboardSlice,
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

  const formatting = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => currentEditor
      ? getInlineFormattingStatus(currentEditor.state, allowCodeBlockCreation)
      : undefined,
  })

  const colorStatus = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => currentEditor ? getInlineColorsStatus(currentEditor.state) : undefined,
  })
  const colorSelection = useInlineColorSelection(editor, editable)
  const links = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => currentEditor ? getLinkControls(currentEditor.state) : undefined,
  })

  const alignment = useEditorState({
    editor,
    selector: ({ editor: currentEditor }) => currentEditor
      ? getTextAlignmentStatus(currentEditor.state)
      : 'unavailable',
  })

  useLayoutEffect(() => {
    if (editor && editor.options.editable !== editable) editor.setEditable(editable, false)
  }, [editor, editable])

  useLayoutEffect(() => {
    if (!editor || allowCodeBlockCreation) return
    const { state, view } = editor
    const code = state.schema.marks.code
    if (state.storedMarks && code.isInSet(state.storedMarks)) {
      view.dispatch(state.tr.removeStoredMark(code))
    }
  }, [editor, allowCodeBlockCreation])

  useLayoutEffect(() => {
    if (!editor || !uploads) return
    return uploads.attachEditor((type, blockId, fileId) => editor.commands.command(command => {
      if (!updateFileId(type, blockId, fileId, '')(command)) return false
      command.tr.setMeta(confirmedAttachment, true)
      return true
    }))
  }, [editor, uploads])

  return (
    <div
      ref={root}
      className={`${styles.editor} ${appearanceStyles.palette}`}
      style={{ fontFamily }}
      data-tbr-theme={resolvedTheme}
      data-tbr-background={background}
    >
      {editable && <header className={styles.header}>
        <TextBlockTypeSelector
          value={blockType ?? 'unavailable'}
          allowCodeBlockCreation={allowCodeBlockCreation}
          onSelect={type => {
            if (editor?.isEditable && setTextBlockType(editor.state, editor.view.dispatch, type, allowCodeBlockCreation)) {
              editor.view.focus()
            }
          }}
        />
        <InlineFormattingControls
          status={formatting ?? undefined}
          onToggle={style => {
            if (editor?.isEditable && toggleInlineStyle(editor.state, editor.view.dispatch, style, allowCodeBlockCreation)) {
              editor.view.focus()
            }
          }}
        />
        <InlineColorControls
          status={colorStatus ?? undefined}
          onOpen={colorSelection.remember}
          onDismiss={colorSelection.discard}
          onSelect={colorSelection.apply}
        />
        <TextAlignmentControls
          status={alignment ?? 'unavailable'}
          onSelect={value => {
            if (!editor?.isEditable) return
            setTextAlignment(editor.state, editor.view.dispatch, value)
            editor.view.focus()
          }}
        />
        <LinkControls
          state={links ?? undefined}
          onSubmit={(target, fields) => editor?.isEditable
            ? applyLinkFields(editor.state, editor.view.dispatch, target, fields)
            : 'Редактор недоступен.'}
          onClose={() => { if (editor?.isEditable) editor.view.focus() }}
        />
      </header>}
      <div className={styles.document}>
        <EditorEditabilityContext.Provider value={editable}>
          <div className={styles.canvas}>
            <EditorContent editor={editor} ref={content} className={styles.content} />
            {editable && editor && <BlockHandles
              contentRef={content}
              allowCodeBlockCreation={allowCodeBlockCreation}
              onInsert={(type, blockId) => insertBlock(editor.view, type, blockId, allowCodeBlockCreation)}
              getBackground={blockId => getBlockBackground(editor.state.doc, blockId)}
              onRemove={blockId => removeBlock(editor.view, blockId)}
              onBackground={(blockId, value) => setBlockBackground(editor.view, blockId, value)}
            />}
            {editable && editor && <TrailingRow onContinue={() => continueDocument(editor.view)} />}
          </div>
        </EditorEditabilityContext.Provider>
        {insertion.error && <p role="alert">{insertion.error}</p>}
        {tableNotice && <p role="status">{tableNotice}</p>}
      </div>
    </div>
  )
}
