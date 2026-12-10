import { closeHistory } from '@tiptap/pm/history'
import type { Node } from '@tiptap/pm/model'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { defaultCodeLanguage } from '../codeBlock/model'
import { isHeadingLevel, type HeadingLevel } from '../heading'
import { createParagraph } from '../paragraph'
import { commonTextBlockProps, isSimpleTextBlockType, type SimpleTextBlockType } from '../textBlock/model'

export type TextBlockType = 'paragraph' | 'codeBlock' | HeadingLevel | SimpleTextBlockType
export type TextBlockTypeStatus = TextBlockType | 'mixed' | 'unavailable'

function getTextBlockType(node: Node): TextBlockType | undefined {
  const { name } = node.type
  if (name === 'paragraph' || name === 'codeBlock' || isSimpleTextBlockType(name)) return name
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
  allowCodeBlockCreation = true,
): boolean {
  if (type === 'codeBlock') {
    if (!allowCodeBlockCreation) return false
  } else if (type !== 'paragraph' && !isHeadingLevel(type) && !isSimpleTextBlockType(type)) return false
  const changed = selectedTextBlocks(state).filter(block => block.type !== type)
  if (changed.length === 0) return false

  const nodeType = state.schema.nodes[typeof type === 'number' ? 'heading' : type]
  const transaction = closeHistory(state.tr)
  for (const { node, position } of changed) {
    const id: string = node.attrs.id
    const attrs: Record<string, unknown> = { id }
    if (typeof type === 'number') attrs.level = type
    if (type === 'codeBlock') {
      attrs.props = { language: defaultCodeLanguage }
      transaction.removeMark(position + 1, position + node.nodeSize - 1)
    }
    if (isSimpleTextBlockType(type)) {
      const sourceProps = node.type.name === 'codeBlock' || isSimpleTextBlockType(node.type.name)
        ? node.attrs.props
        : createParagraph(id).props
      attrs.props = commonTextBlockProps(type, sourceProps)
    }
    transaction.setNodeMarkup(position, nodeType, attrs)
  }
  dispatch(transaction)
  return true
}
