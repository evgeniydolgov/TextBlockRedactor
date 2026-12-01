import { splitBlockAs } from '@tiptap/pm/commands'
import type { Command } from '@tiptap/pm/state'

export const splitParagraph = splitBlockAs(node => ({ type: node.type, attrs: node.attrs }))

export const joinWithPreviousParagraph: Command = (state, dispatch) => {
  const { empty, $from } = state.selection
  if (!empty || $from.depth !== 1 || $from.parentOffset !== 0) return false

  const boundary = $from.before(1)
  if (boundary === 0) return false

  dispatch?.(state.tr.join(boundary).scrollIntoView())
  return true
}
