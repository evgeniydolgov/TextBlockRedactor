import { closeHistory, redo, undo } from '@tiptap/pm/history'
import { keydownHandler } from '@tiptap/pm/keymap'
import type { Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

export const isolatedHistory = 'isolatedHistory'

export function isolateHistory(transaction: Transaction): Transaction {
  return closeHistory(transaction).setMeta(isolatedHistory, true)
}

function applyHistory(view: EditorView, command: typeof undo) {
  // History already restores the type and UUID, even for an empty block.
  return view.editable && command(view.state, tr => view.dispatch(tr.setMeta('preventClearDocument', true)))
}

export function undoEditorChange(view: EditorView) {
  return applyHistory(view, undo)
}

export function redoEditorChange(view: EditorView) {
  return applyHistory(view, redo)
}

const historyKeys = keydownHandler({
  'Mod-z': (_state, _dispatch, view) => !!view && undoEditorChange(view),
  'Ctrl-z': (_state, _dispatch, view) => !!view && undoEditorChange(view),
  'Ctrl-y': (_state, _dispatch, view) => !!view && redoEditorChange(view),
  'Ctrl-Shift-z': (_state, _dispatch, view) => !!view && redoEditorChange(view),
})

export function handleHistoryKey(view: EditorView, event: KeyboardEvent) {
  return !event.defaultPrevented && !event.isComposing && !view.composing && historyKeys(view, event)
}
