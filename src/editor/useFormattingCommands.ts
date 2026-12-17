import { useCallback } from 'react'
import type { Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { getTextBlockTypeStatus, setTextBlockType, type TextBlockType } from './blockType/textBlockType'
import { getInlineColorsStatus, getInlineFormattingStatus, toggleInlineStyle } from './inlineText/formatting'
import type { InlineStyle } from './inlineText/model'
import { useInlineColorSelection } from './inlineText/useInlineColorSelection'
import { applyLinkFields, getLinkControls, getLinkSelection, type LinkFields, type LinkTarget } from './link/commands'
import { getTextAlignmentStatus, setTextAlignment } from './textAlignment/commands'
import type { SelectableAlignment } from './textAlignment/model'

export function useFormattingCommands(editor: Editor | null, editable: boolean, allowCodeBlockCreation: boolean) {
  const status = useEditorState({
    editor,
    selector: ({ editor }) => {
      if (!editor) return
      const { state } = editor
      const selection = getLinkSelection(state)
      return {
        blockType: getTextBlockTypeStatus(state),
        formatting: getInlineFormattingStatus(state, allowCodeBlockCreation),
        colors: getInlineColorsStatus(state),
        alignment: getTextAlignmentStatus(state),
        links: getLinkControls(state, selection),
        selection,
      }
    },
  })
  const colors = useInlineColorSelection(editor, editable)

  const getSelectionRects = useCallback(() => {
    if (!editor) return []
    const { state, view } = editor
    return getLinkSelection(state).flatMap(({ from, to }) => {
      const start = view.domAtPos(from, 1)
      const end = view.domAtPos(to, -1)
      const range = view.dom.ownerDocument.createRange()
      range.setStart(start.node, start.offset)
      range.setEnd(end.node, end.offset)
      return Array.from(range.getClientRects?.() ?? [])
    })
  }, [editor])

  const focusEditor = useCallback(() => {
    if (editor?.isEditable) editor.view.focus()
  }, [editor])

  return {
    status,
    getSelectionRects,
    setBlockType(type: TextBlockType) {
      if (editor?.isEditable && setTextBlockType(editor.state, editor.view.dispatch, type, allowCodeBlockCreation)) {
        editor.view.focus()
      }
    },
    toggleStyle(style: InlineStyle) {
      if (editor?.isEditable && toggleInlineStyle(editor.state, editor.view.dispatch, style, allowCodeBlockCreation)) {
        editor.view.focus()
        return true
      }
      return false
    },
    setAlignment(value: SelectableAlignment) {
      if (!editor?.isEditable) return
      setTextAlignment(editor.state, editor.view.dispatch, value)
      editor.view.focus()
    },
    rememberColor: colors.remember,
    discardColor: colors.discard,
    applyColor: colors.apply,
    getLinkTarget(source?: 'shortcut'): LinkTarget | undefined {
      if (!editor?.isEditable) return
      const { state } = editor
      const ranges = getLinkSelection(state)
      const row = source === 'shortcut' && getLinkControls(state, ranges).row
      if (row) return { kind: 'edit', row }
      if (ranges.length) return { kind: 'selection', doc: state.doc, selection: state.selection }
    },
    saveLink(target: LinkTarget, fields: LinkFields) {
      return editor?.isEditable
        ? applyLinkFields(editor.state, editor.view.dispatch, target, fields)
        : 'Редактор недоступен.'
    },
    focusEditor,
  }
}

export type FormattingCommands = ReturnType<typeof useFormattingCommands>
