import { splitBlockAs } from '@tiptap/pm/commands'
import type { Command } from '@tiptap/pm/state'

const split = splitBlockAs(node => ({ type: node.type, attrs: node.attrs }))

export const splitParagraph: Command = (state, dispatch) => {
  if (state.selection.$from.parent.type !== state.schema.nodes.paragraph) return false
  return split(state, dispatch)
}
