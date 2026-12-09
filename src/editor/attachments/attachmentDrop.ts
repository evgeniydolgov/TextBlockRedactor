import type { EditorView } from '@tiptap/pm/view'

export function isExternalFileDrag(view: EditorView, transfer: DataTransfer, dropped = false) {
  return !view.dragging && (transfer.types.includes('Files') || (dropped && Boolean(transfer.files?.length)))
}

export function getAttachmentDropPosition(view: EditorView, event: DragEvent) {
  const hit = view.posAtCoords({ left: event.clientX, top: event.clientY })
  if (!hit) return undefined

  const { doc } = view.state
  const inside = doc.resolve(hit.inside >= 0 ? hit.inside : hit.pos)
  const blockPosition = inside.depth ? inside.before(1) : hit.inside
  const block = blockPosition >= 0 ? doc.nodeAt(blockPosition) : null
  if (!block || block.isTextblock) return hit.pos

  const dom = view.nodeDOM(blockPosition)
  if (dom?.nodeType !== 1) return blockPosition
  const { top, bottom } = (dom as Element).getBoundingClientRect()
  return event.clientY < (top + bottom) / 2 ? blockPosition : blockPosition + block.nodeSize
}
