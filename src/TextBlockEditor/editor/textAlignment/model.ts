import type { Attribute } from '@tiptap/core'
import type { Node } from '@tiptap/pm/model'

export const selectableAlignments = ['left', 'center', 'right'] as const
export type SelectableAlignment = typeof selectableAlignments[number]
export type TextAlignment = SelectableAlignment | 'justify'

export function isTextAlignment(value: unknown): value is TextAlignment {
  return value === 'justify' || selectableAlignments.some(alignment => value === alignment)
}

export function hasAlignmentAttribute(type: string): boolean {
  return type === 'paragraph' || type === 'heading'
}

export function supportsTextAlignment(type: string): boolean {
  return hasAlignmentAttribute(type) ||
    type === 'bulletListItem' || type === 'numberedListItem' || type === 'checkListItem'
}

export function getTextAlignment(node: Node): TextAlignment | undefined {
  if (!supportsTextAlignment(node.type.name)) return undefined
  const value: unknown = hasAlignmentAttribute(node.type.name)
    ? node.attrs.textAlignment
    : node.attrs.props?.textAlignment
  return isTextAlignment(value) ? value : undefined
}

export const textAlignmentAttribute: Attribute = {
  default: 'left',
  parseHTML: () => 'left',
  renderHTML: attributes => isTextAlignment(attributes.textAlignment) && attributes.textAlignment !== 'left'
    ? { 'data-text-alignment': attributes.textAlignment }
    : {},
}
