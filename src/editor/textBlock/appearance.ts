import type { Node } from '@tiptap/pm/model'
import type { JsonObject } from '../model/jsonValue'
import { getTextAlignment } from '../textAlignment/model'

function color(value: unknown): string | undefined {
  if (typeof value === 'string' && value !== 'default' && /^[\w#(),.% /+-]+$/.test(value)) return value
}

export function textBlockAppearance(node: Node) {
  const props = node.attrs.props as JsonObject | null
  const { textColor, backgroundColor } = props ?? {}
  return {
    id: node.attrs.id as string,
    textAlignment: getTextAlignment(node),
    color: color(textColor),
    backgroundColor: color(backgroundColor),
  }
}
