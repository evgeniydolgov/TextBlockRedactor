import type { Node } from '@tiptap/pm/model'
import { Selection, type EditorState, type Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { isolateHistory } from '../history'
import { normalizeBlockIds } from '../identity/blockIdentity'
import { isSimpleTextBlockType } from '../textBlock/model'
import { removedBlockId } from './transaction'

function findBlock(doc: Node, blockId: string) {
  let block: { node: Node; position: number } | undefined
  doc.forEach((node, position) => {
    if (node.attrs.id === blockId) block = { node, position }
  })
  return block
}

function blockAction(transaction: Transaction) {
  // These commands explicitly determine the resulting block, even when the document was selected.
  return isolateHistory(transaction).setMeta('preventClearDocument', true)
}

export function removeBlock(view: EditorView, blockId: string) {
  if (!view.editable || view.composing) return false
  const { state } = view
  const block = findBlock(state.doc, blockId)
  if (!block) return false

  view.dispatch(removeBlockTransaction(state, block).scrollIntoView())
  if (findBlock(view.state.doc, blockId)) return false
  view.focus()
  return true
}

export function removeBlockTransaction(state: EditorState, { node, position }: { node: Node; position: number }) {
  const transaction = blockAction(state.tr).setMeta(removedBlockId, node.attrs.id)
  if (state.doc.childCount === 1) {
    const [, id] = normalizeBlockIds([node.attrs.id, null])
    transaction.replaceWith(position, position + node.nodeSize, state.schema.nodes.paragraph.create({ id }))
  } else {
    transaction.delete(position, position + node.nodeSize)
  }
  return transaction.setSelection(Selection.near(transaction.doc.resolve(position)))
}

function backgroundOf(node: Node) {
  const type = node.type.name
  if (type === 'paragraph' || type === 'heading') return node.attrs.backgroundColor as string
  if (isSimpleTextBlockType(type)) return (node.attrs.props?.backgroundColor as string | undefined) || 'default'
  return undefined
}

export function getBlockBackground(doc: Node, blockId: string) {
  const block = findBlock(doc, blockId)
  return block && backgroundOf(block.node)
}

export function setBlockBackground(view: EditorView, blockId: string, value: string) {
  if (!view.editable || view.composing) return false
  const { state } = view
  const block = findBlock(state.doc, blockId)
  if (!block) return false
  const { node, position } = block
  const current = backgroundOf(node)
  if (current === undefined || current.toLowerCase() === value.toLowerCase()) return false

  const transaction = blockAction(state.tr)
  if (isSimpleTextBlockType(node.type.name)) {
    const props = { ...node.attrs.props }
    if (value === 'default') delete props.backgroundColor
    else props.backgroundColor = value
    transaction.setNodeAttribute(position, 'props', Object.keys(props).length ? props : null)
  } else {
    transaction.setNodeAttribute(position, 'backgroundColor', value)
  }
  view.dispatch(transaction)
  view.focus()
  return true
}
