import { splitBlockAs } from '@tiptap/pm/commands'
import type { Command } from '@tiptap/pm/state'

const split = splitBlockAs(node => ({ type: node.type, attrs: node.attrs }))

export const splitParagraph: Command = (state, dispatch) => {
  if (state.selection.$from.parent.type !== state.schema.nodes.paragraph) return false
  return split(state, dispatch)
}

export const joinWithPreviousParagraph: Command = (state, dispatch) => {
  const { empty, $from } = state.selection
  const paragraph = state.schema.nodes.paragraph
  if (!empty || $from.depth !== 1 || $from.parentOffset !== 0 || $from.parent.type !== paragraph) return false

  const boundary = $from.before(1)
  const previous = state.doc.resolve(boundary).nodeBefore
  if (!previous) return false
  // The default Backspace command can remove a preceding atomic block.
  if (previous.type !== paragraph) return true

  dispatch?.(state.tr.join(boundary).scrollIntoView())
  return true
}
