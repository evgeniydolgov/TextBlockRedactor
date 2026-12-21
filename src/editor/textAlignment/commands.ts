import type { EditorState, Transaction } from '@tiptap/pm/state'
import { selectedTopLevelBlocks } from '../blockType/selectedTopLevelBlocks'
import { isolateHistory } from '../history'
import { selectedCells } from '../table/commands'
import { getTextAlignment, hasAlignmentAttribute, supportsTextAlignment, type SelectableAlignment, type TextAlignment } from './model'

function selectedAlignableBlocks(state: EditorState) {
  const cells = selectedCells(state)
  if (cells.length) return cells.map(block => ({ ...block, alignment: (block.node.attrs.textAlignment ?? 'left') as TextAlignment }))
  return selectedTopLevelBlocks(state)
    .filter(({ node }) => supportsTextAlignment(node.type.name))
    .map(block => ({ ...block, alignment: getTextAlignment(block.node) ?? 'left' }))
}

export function getTextAlignmentStatus(state: EditorState): TextAlignment | 'mixed' | 'unavailable' {
  const blocks = selectedAlignableBlocks(state)
  const first = blocks[0]
  if (!first) return 'unavailable'
  return blocks.every(block => block.alignment === first.alignment) ? first.alignment : 'mixed'
}

export function setTextAlignment(
  state: EditorState,
  dispatch: (transaction: Transaction) => void,
  alignment: SelectableAlignment,
): boolean {
  const changed = selectedAlignableBlocks(state).filter(block => block.alignment !== alignment)
  if (changed.length === 0) return false

  const transaction = isolateHistory(state.tr)
  for (const { node, position } of changed) {
    if (hasAlignmentAttribute(node.type.name) || node.type.spec.tableRole === 'cell' || node.type.spec.tableRole === 'header_cell') {
      transaction.setNodeAttribute(position, 'textAlignment', alignment)
    } else {
      transaction.setNodeAttribute(position, 'props', { ...node.attrs.props, textAlignment: alignment })
    }
  }
  if (state.storedMarks) transaction.setStoredMarks(state.storedMarks)
  dispatch(transaction)
  return true
}
