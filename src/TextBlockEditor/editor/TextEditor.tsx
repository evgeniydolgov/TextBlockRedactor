import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import type { keydownHandler } from '@tiptap/pm/keymap'
import { backgroundVariables } from './inlineText/colorPalette'
import { useEditorTheme, type EditorAppearanceProps } from './appearance'
import { editorExtensions } from './extensions'
import { UploadContext } from './attachments/uploadFeature'
import { AttachmentPreparationContext, createAttachmentPreparation } from './attachments/attachmentPreparation'
import { updateFileId } from './attachments/updateFileId'
import { getBlockBackground, removeBlock, setBlockBackground } from './blockActions/commands'
import { moveBlock } from './blockActions/moveBlock'
import { useBlockDrag } from './blockDrag/useBlockDrag'
import { BlockHandles } from './blockHandles/BlockHandles'
import { confirmedAttachment, EditorEditabilityContext } from './editability'
import { useAttachmentInsertion } from './attachments/useAttachmentInsertion'
import { continueDocument, insertBlock } from './blockType/insertBlock'
import { pasteCodeBlockText } from './codeBlock/CodeBlockNode'
import { createClipboardSerializer } from './clipboard/serializer'
import { copyEditorFragment, pasteFormattedClipboard, transformClipboardSlice } from './clipboard'
import { pasteLink } from './link/paste'
import { noteDocumentToTiptap, tiptapToNoteDocument } from './model/noteDocumentConverter'
import { normalizeNoteDocument, type NoteDocument } from './model/noteDocument'
import { pastePlainText } from './plainTextPaste'
import { pasteTable } from './table'
import { TableControls } from './table/TableControls'
import { FormattingToolbar, type MenuView } from './formattingToolbar/FormattingToolbar'
import { useFormattingCommands } from './useFormattingCommands'
import { TrailingRow } from './trailingRow/TrailingRow'
import styles from './TextEditor.module.css'
import appearanceStyles from './appearance.module.css'
import { ContentLimits } from './contentLimits/extension'
import { characterCount } from './contentLimits/model'

export type TextEditorProps = EditorAppearanceProps & {
  initialContent: NoteDocument
  allowCodeBlockCreation?: boolean
  menuView?: MenuView
  onChange: (document: NoteDocument) => void
  onCharacterCountChange?: (count: number) => void
}

export function TextEditor({
  initialContent, allowCodeBlockCreation = true, theme, background = 'surface', fontFamily, editable = true, menuView = 'header', onChange, onCharacterCountChange,
}: TextEditorProps) {
  const [initialDocument] = useState(() => noteDocumentToTiptap(normalizeNoteDocument(initialContent)))
  const root = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const formattingKeys = useRef<ReturnType<typeof keydownHandler>>(null)
  const resolvedTheme = useEditorTheme(root, theme)
  const uploads = useContext(UploadContext)
  const [preparation] = useState(createAttachmentPreparation)
  const insertion = useAttachmentInsertion(uploads, editable)
  const [tableNotice, setTableNotice] = useState<string>()
  const [limitNotice, setLimitNotice] = useState<string>()
  const lastCount = useRef<number | undefined>(undefined)
  const reportCount = (count: number) => {
    if (lastCount.current === count) return
    lastCount.current = count
    onCharacterCountChange?.(count)
  }

  const editor = useEditor({
    extensions: editorExtensions.map(extension => extension === ContentLimits
      ? ContentLimits.configure({ notify: setLimitNotice }) : extension),
    content: initialDocument,
    editable,
    editorProps: {
      handleKeyDown(view, event) {
        if (!view.editable || view.composing || event.isComposing || event.defaultPrevented ||
            event.target !== view.dom) return false
        return formattingKeys.current?.(view, event) ?? false
      },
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
    onTransaction: ({ editor: currentEditor, transaction, appendedTransactions }) => {
      insertion.map(transaction)
      for (const appended of appendedTransactions) insertion.map(appended)
      if (transaction.docChanged || appendedTransactions.some(appended => appended.docChanged)) {
        preparation.reconcile(currentEditor.state.doc)
      }
    },
    onUpdate: ({ editor: currentEditor }) => {
      onChange(tiptapToNoteDocument(currentEditor.getJSON()))
      reportCount(characterCount(currentEditor.state.doc))
    },
  })
  useLayoutEffect(() => {
    if (editor) reportCount(characterCount(editor.state.doc))
  }, [editor])
  useLayoutEffect(() => {
    if (!limitNotice) return undefined
    const timer = setTimeout(() => setLimitNotice(undefined), 3000)
    return () => clearTimeout(timer)
  }, [limitNotice])

  useLayoutEffect(() => {
    if (editor) editor.view.setProps({ clipboardSerializer: createClipboardSerializer(editor.schema, resolvedTheme) })
  }, [editor, resolvedTheme])

  const formatting = useFormattingCommands(editor, editable, allowCodeBlockCreation)
  useLayoutEffect(() => preparation.clear, [preparation, editable, uploads])
  const drag = useBlockDrag({
    content, viewport, canvas, enabled: editable && !!editor, view: editor?.view ?? null,
    onMove: (blockIds, destination) => {
      if (editor) moveBlock(editor.view, blockIds, destination)
    },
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
    if (!editor || !uploads) return undefined
    return uploads.attachEditor((type, blockId, fileId, name) => editor.commands.command(command => {
      if (!updateFileId(type, blockId, fileId, '', name)(command)) return false
      command.tr.setMeta(confirmedAttachment, true)
      return true
    }))
  }, [editor, uploads])

  const toolbar = editable && (
    <FormattingToolbar menuView={menuView} allowCodeBlockCreation={allowCodeBlockCreation}
      commands={formatting} contentRef={content} viewportRef={viewport} shortcutRef={formattingKeys}
    />
  )

  return (
    <div
      ref={root}
      className={`${styles.editor} ${appearanceStyles.palette}`}
      style={{ fontFamily, ...backgroundVariables(resolvedTheme) }}
      data-tbr-theme={resolvedTheme}
      data-tbr-background={background}
    >
      {menuView === 'header' && toolbar}
      <div ref={viewport} className={styles.document} data-tbr-editor-viewport="">
        <EditorEditabilityContext.Provider value={editable}>
          <div ref={canvas} className={styles.canvas}
            onPointerDownCapture={drag.onPointerDownCapture} onClickCapture={drag.onClickCapture}>
            <AttachmentPreparationContext.Provider value={preparation}>
              <EditorContent editor={editor} ref={content} className={styles.content} />
            </AttachmentPreparationContext.Provider>
            {editable && editor && <BlockHandles
              contentRef={content}
              dragActive={drag.active}
              onDragPointerDown={drag.start}
              allowCodeBlockCreation={allowCodeBlockCreation}
              onInsert={(type, blockId) => insertBlock(editor.view, type, blockId, allowCodeBlockCreation)}
              getBackground={blockId => getBlockBackground(editor.state.doc, blockId)}
              onRemove={blockId => removeBlock(editor.view, blockId)}
              onBackground={(blockId, value) => setBlockBackground(editor.view, blockId, value)}
            />}
            {editable && editor && !drag.active && <TableControls editor={editor} contentRef={content} viewportRef={viewport} />}
            {editable && editor && <TrailingRow onContinue={() => continueDocument(editor.view)}
              onDragOver={event => insertion.events.dragover(editor.view, event.nativeEvent)}
              onDrop={event => insertion.dropAtEnd(editor.view, event.nativeEvent)} />}
          </div>
        </EditorEditabilityContext.Provider>
        {insertion.error && <p role="alert">{insertion.error}</p>}
        {tableNotice && <p role="status">{tableNotice}</p>}
        {limitNotice && <p role="status">{limitNotice}</p>}
      </div>
      {menuView === 'floating' && !drag.active && toolbar}
    </div>
  )
}
