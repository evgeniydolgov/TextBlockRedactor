import type { Node } from '@tiptap/pm/model'
import type { JsonObject } from '../model/jsonValue'
import { getTextAlignment } from '../textAlignment/model'
import { displayBlockColor } from './blockColors'

export function textBlockAppearance(node: Node) {
  const props = node.attrs.props as JsonObject | null
  const { textColor, backgroundColor } = props ?? {}
  return {
    id: node.attrs.id as string,
    textAlignment: getTextAlignment(node),
    color: displayBlockColor('textColor', textColor),
    backgroundColor: displayBlockColor('backgroundColor', backgroundColor),
  }
}
