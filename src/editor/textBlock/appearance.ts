import type { Node } from '@tiptap/pm/model'
import type { JsonObject } from '../model/jsonValue'

function color(value: unknown): string | undefined {
  if (typeof value === 'string' && value !== 'default' && /^[\w#(),.% /+-]+$/.test(value)) return value
}

export function textBlockAppearance(node: Node) {
  const props = node.attrs.props as JsonObject | null
  const { textColor, backgroundColor, textAlignment } = props ?? {}
  return {
    id: node.attrs.id as string,
    textAlignment: typeof textAlignment === 'string' ? textAlignment : undefined,
    color: color(textColor),
    backgroundColor: color(backgroundColor),
  }
}
