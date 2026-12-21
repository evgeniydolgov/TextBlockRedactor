import { isHistoryTransaction } from '@tiptap/pm/history'
import type { Node, NodeType } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Selection, type Transaction } from '@tiptap/pm/state'
import { findTable, selectionCell, TableMap } from '@tiptap/pm/tables'
import type { EditorView } from '@tiptap/pm/view'
import { limitText } from '../contentLimits/model'
import { reportTextLimit } from '../contentLimits/extension'
import { isolateHistory } from '../history'
import { removedBlockId } from '../blockActions/transaction'
import { tableCommand } from './transaction'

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

  if (isWithinOneCell(selection)) {
    if (limitText(view.state, '\n')) view.dispatch(tr.insertText('\n').scrollIntoView())
    else reportTextLimit(view)
  }
  return true
}

export function navigateCell(view: EditorView, direction: 'down' | 'next' | 'previous') {
  const { state } = view
  const table = findTable(state.selection.$head)
  if (!table) return false
  if (!view.editable) return true
  const cell = selectionCell(state)
  const map = TableMap.get(table.node)
  const current = cell.pos - table.start
  const rect = map.findCell(current)
  const ordered = [...new Set(map.map.filter(Boolean))]
  const index = ordered.indexOf(current)
  const next = direction === 'down'
    ? map.map[rect.bottom * map.width + rect.left]
    : ordered[index + (direction === 'next' ? 1 : -1)]
  if (next) view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(table.start + next + 1), 1)).scrollIntoView())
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
        row.children.every((cell, column) => {
          const other = next.child(column)
          return cell.attrs.colspan === other.attrs.colspan && cell.attrs.rowspan === other.attrs.rowspan
        })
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
    if (updated) return transaction.getMeta(tableCommand) === table.attrs.id ||
      isHistoryTransaction(transaction) || sameGeometry(table, updated)
    return transaction.getMeta(removedBlockId) === table.attrs.id ||
      !partialSelection.includes(table) || isHistoryTransaction(transaction)
  })
}
