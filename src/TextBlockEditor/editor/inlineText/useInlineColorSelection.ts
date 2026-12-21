import { useLayoutEffect, useRef } from 'react'
import type { Editor, EditorEvents } from '@tiptap/core'
import type { SelectionBookmark } from '@tiptap/pm/state'
import type { PaletteColor } from './colorPalette'
import { setInlineColor } from './formatting'
import type { InlineColor } from './model'

export function useInlineColorSelection(editor: Editor | null, editable: boolean) {
  const saved = useRef<{ bookmark: SelectionBookmark; empty: boolean } | null>(null)

  useLayoutEffect(() => {
    if (!editor || !editable) return undefined
    const mapSelection = ({ transaction, appendedTransactions }: EditorEvents['transaction']) => {
      const current = saved.current
      if (!current) return

      for (const step of [transaction, ...appendedTransactions]) {
        const before = current.bookmark.resolve(step.before)
        const left = step.mapping.mapResult(before.from, 1)
        const right = step.mapping.mapResult(before.to, -1)
        if (left.deletedAcross && right.deletedAcross) {
          saved.current = null
          return
        }
        current.bookmark = current.bookmark.map(step.mapping)
      }
    }

    editor.on('transaction', mapSelection)
    return () => {
      saved.current = null
      editor.off('transaction', mapSelection)
    }
  }, [editor, editable])

  return {
    remember() {
      if (!editor?.isEditable) return
      const { selection } = editor.state
      saved.current = { bookmark: selection.getBookmark(), empty: selection.empty }
    },
    discard() {
      saved.current = null
    },
    apply(channel: InlineColor, color: PaletteColor | null) {
      const current = saved.current
      saved.current = null
      if (!editor?.isEditable || !current) return
      const { state, view } = editor
      const selection = current.bookmark.resolve(state.doc)
      if (current.empty === selection.empty) setInlineColor(state, view.dispatch, channel, color, selection)
      view.focus()
    },
  }
}
