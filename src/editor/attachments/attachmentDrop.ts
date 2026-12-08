import type { EditorView } from '@tiptap/pm/view'

export function isExternalFileDrag(view: EditorView, transfer: DataTransfer, dropped = false) {
  return !view.dragging && (transfer.types.includes('Files') || (dropped && Boolean(transfer.files?.length)))
}

export function getAttachmentDropPosition(view: EditorView, event: DragEvent) {
  const hit = view.posAtCoords({ left: event.clientX, top: event.clientY })
  if (!hit) return undefined

  const node = hit.inside >= 0 ? view.state.doc.nodeAt(hit.inside) : null
  if (!node || (node.type !== view.state.schema.nodes.image && node.type !== view.state.schema.nodes.file)) return hit.pos

  const dom = view.nodeDOM(hit.inside)
  if (dom?.nodeType !== 1) return hit.pos
  const { top, bottom } = (dom as Element).getBoundingClientRect()
  return event.clientY < (top + bottom) / 2 ? hit.inside : hit.inside + node.nodeSize
}
