import { closeHistory } from '@tiptap/pm/history'
import type { Node } from '@tiptap/pm/model'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { isHeadingLevel, type HeadingLevel } from '../heading'

export type TextBlockType = 'paragraph' | HeadingLevel
export type TextBlockTypeStatus = TextBlockType | 'mixed' | 'unavailable'

function getTextBlockType(node: Node): TextBlockType | undefined {
  if (node.type.name === 'paragraph') return 'paragraph'
  if (node.type.name === 'heading' && isHeadingLevel(node.attrs.level)) return node.attrs.level
}

function selectedTextBlocks(state: EditorState) {
  const { empty, from, to } = state.selection
  const blocks: { node: Node; position: number; type: TextBlockType }[] = []

  state.doc.forEach((node, position) => {
    const type = getTextBlockType(node)
    if (type === undefined) return

    const end = position + node.nodeSize
    // Text positions at the edges of a selection do not include the adjacent block.
    const selected = empty ? position < from && from < end : from < end - 1 && to > position + 1
    if (selected) blocks.push({ node, position, type })
  })

  return blocks
}

export function getTextBlockTypeStatus(state: EditorState): TextBlockTypeStatus {
  const blocks = selectedTextBlocks(state)
  const first = blocks[0]
  if (!first) return 'unavailable'
  return blocks.every(block => block.type === first.type) ? first.type : 'mixed'
}

export function setTextBlockType(
  state: EditorState,
  dispatch: (transaction: Transaction) => void,
  type: TextBlockType,
): boolean {
  if (type !== 'paragraph' && !isHeadingLevel(type)) return false

  const changed = selectedTextBlocks(state).filter(block => block.type !== type)
  if (changed.length === 0) return false

  const nodeType = state.schema.nodes[type === 'paragraph' ? 'paragraph' : 'heading']
  const transaction = closeHistory(state.tr)
  for (const { node, position } of changed) {
    const attrs = type === 'paragraph' ? { id: node.attrs.id } : { id: node.attrs.id, level: type }
    transaction.setNodeMarkup(position, nodeType, attrs)
  }
  dispatch(transaction)
  return true
}
