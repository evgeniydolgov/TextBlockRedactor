import type { Node } from '@tiptap/pm/model'
import { AllSelection, type EditorState } from '@tiptap/pm/state'
import { selectedTopLevelBlocks } from '../blockType/selectedTopLevelBlocks'

export function blockMoveSource(state: EditorState, blockId: string): string[] {
  if (state.selection instanceof AllSelection) {
    const ids: string[] = []
    state.doc.forEach(node => ids.push(node.attrs.id))
    return ids.includes(blockId) ? ids : [blockId]
  }
  const ids = selectedTopLevelBlocks(state).map(({ node }) => node.attrs.id as string)
  return ids.length > 1 && ids.includes(blockId) ? ids : [blockId]
}

export function blockMoveRange(doc: Node, ids: readonly string[]) {
  if (!ids.length) return undefined
  let from = -1
  let to = -1
  let matched = 0
  doc.forEach((node, position) => {
    if (matched === ids.length || node.attrs.id !== ids[matched]) return
    if (matched && position !== to) return
    if (!matched) from = position
    to = position + node.nodeSize
    matched++
  })
  return matched === ids.length ? { from, to } : undefined
}
