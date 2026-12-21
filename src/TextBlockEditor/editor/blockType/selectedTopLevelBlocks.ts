import type { Node } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'

export function selectedTopLevelBlocks(state: EditorState) {
  const { empty, from, to } = state.selection
  const blocks: { node: Node; position: number }[] = []
  state.doc.forEach((node, position) => {
    const end = position + node.nodeSize
    // Text positions at the edges of a selection do not include the adjacent block.
    const selected = empty ? position < from && from < end : from < end - 1 && to > position + 1
    if (selected) blocks.push({ node, position })
  })
  return blocks
}
