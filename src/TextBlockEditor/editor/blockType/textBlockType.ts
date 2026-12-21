import { closeHistory } from '@tiptap/pm/history'
import type { Node } from '@tiptap/pm/model'
import type { EditorState, Transaction } from '@tiptap/pm/state'
import { defaultCodeLanguage } from '../codeBlock/model'
import { isHeadingLevel, type HeadingLevel } from '../heading'
import { createParagraph } from '../paragraph'
import { isBlockColor } from '../textBlock/blockColors'
import { commonTextBlockProps, isSimpleTextBlockType, type SimpleTextBlockType } from '../textBlock/model'
import { getTextAlignment, hasAlignmentAttribute, supportsTextAlignment } from '../textAlignment/model'
import { selectedTopLevelBlocks } from './selectedTopLevelBlocks'

export type TextBlockType = 'paragraph' | 'codeBlock' | HeadingLevel | SimpleTextBlockType
export type TextBlockTypeStatus = TextBlockType | 'mixed' | 'unavailable'

function getTextBlockType(node: Node): TextBlockType | undefined {
  const { name } = node.type
  if (name === 'paragraph' || name === 'codeBlock' || isSimpleTextBlockType(name)) return name
  if (node.type.name === 'heading' && isHeadingLevel(node.attrs.level)) return node.attrs.level
  return undefined
}

function selectedTextBlocks(state: EditorState) {
  return selectedTopLevelBlocks(state).flatMap(block => {
    const type = getTextBlockType(block.node)
    return type === undefined ? [] : [{ ...block, type }]
  })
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
    const alignment = getTextAlignment(node)
    const sourceProps = hasAlignmentAttribute(node.type.name)
      ? {
          ...createParagraph(id, '', alignment ?? null).props,
          textColor: node.attrs.textColor,
          backgroundColor: node.attrs.backgroundColor,
        }
      : node.attrs.props
    if (typeof type === 'number') attrs.level = type
    if (hasAlignmentAttribute(nodeType.name)) {
      if (supportsTextAlignment(node.type.name)) attrs.textAlignment = alignment ?? null
      if (isBlockColor(sourceProps?.textColor)) attrs.textColor = sourceProps.textColor
      if (isBlockColor(sourceProps?.backgroundColor)) attrs.backgroundColor = sourceProps.backgroundColor
    }
    if (type === 'codeBlock') {
      attrs.props = { language: defaultCodeLanguage }
      transaction.removeMark(position + 1, position + node.nodeSize - 1)
    }
    if (isSimpleTextBlockType(type)) {
      attrs.props = commonTextBlockProps(type, sourceProps)
    }
    transaction.setNodeMarkup(position, nodeType, attrs)
  }
  dispatch(transaction)
  return true
}
