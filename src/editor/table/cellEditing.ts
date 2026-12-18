import { isHistoryTransaction } from '@tiptap/pm/history'
import type { Node, NodeType } from '@tiptap/pm/model'
import type { EditorState, Selection, Transaction } from '@tiptap/pm/state'
import { findTable } from '@tiptap/pm/tables'
import type { EditorView } from '@tiptap/pm/view'
import { limitText } from '../contentLimits/model'
import { reportTextLimit } from '../contentLimits/extension'
import { isolateHistory } from '../history'

function isWithinOneCell({ $from, $to }: Selection) {
  return $from.sameParent($to) && $from.parent.type.name === 'tableCellText'
}

function touchesTable({ $from, $to }: Selection) {
  return Boolean(findTable($from) || findTable($to))
}

export function pasteCellText(view: EditorView, event: ClipboardEvent, clipboard: DataTransfer) {
  const { selection, tr } = view.state
  if (!touchesTable(selection)) return false

  event.preventDefault()
  const text = clipboard.getData('text/plain').replace(/\r\n?/g, '\n')
  if (text && isWithinOneCell(selection)) {
    const accepted = limitText(view.state, text)
    if (accepted.length < text.length) reportTextLimit(view)
    if (accepted) view.dispatch(isolateHistory(tr).insertText(accepted).setMeta('paste', true).setMeta('uiEvent', 'paste').scrollIntoView())
  }
  return true
}

export function insertCellBreak(view: EditorView) {
  const { selection, tr } = view.state
  if (!touchesTable(selection)) return false

  if (isWithinOneCell(selection)) view.dispatch(tr.insertText('\n').scrollIntoView())
  return true
}

export function protectCellBoundary({ selection }: EditorView['state'], direction: 'backward' | 'forward') {
  if (!touchesTable(selection)) return false
  if (!isWithinOneCell(selection)) return true
  if (!selection.empty) return false

  const { parentOffset, parent } = selection.$from
  return direction === 'backward' ? parentOffset === 0 : parentOffset === parent.content.size
}

function sameGeometry(before: Node, after: Node) {
  return before === after || (
    before.childCount === after.childCount &&
    before.children.every((row, index) => {
      const next = after.child(index)
      return row === next || (
        row.childCount === next.childCount &&
        row.children.every((cell, column) => cell.sameMarkup(next.child(column)))
      )
    })
  )
}

export function preservesTableGeometry(transaction: Transaction, state: EditorState, tableType: NodeType) {
  if (!transaction.docChanged) return true
  const before = state.doc.children.filter(node => node.type === tableType)
  if (!before.length) return true

  const after = new Map(transaction.doc.children
    .filter(node => node.type === tableType)
    .map(node => [node.attrs.id, node]))
  const { $from, $to } = state.selection
  const partialSelection = [findTable($from)?.node, findTable($to)?.node]

  // A range spanning cells can make ProseMirror fit the replacement by dropping cells or rows.
  return before.every(table => {
    const updated = after.get(table.attrs.id)
    if (updated) return sameGeometry(table, updated)
    return !partialSelection.includes(table) || isHistoryTransaction(transaction)
  })
}
