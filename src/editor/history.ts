import { closeHistory, undo } from '@tiptap/pm/history'
import type { Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

export const isolatedHistory = 'isolatedHistory'

export function isolateHistory(transaction: Transaction): Transaction {
  return closeHistory(transaction).setMeta(isolatedHistory, true)
}

export function undoEditorChange(view: EditorView) {
  // An undo restoring an empty block already carries its original type and UUID.
  return undo(view.state, transaction => view.dispatch(transaction.setMeta('preventClearDocument', true)))
}
