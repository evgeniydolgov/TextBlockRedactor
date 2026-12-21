import type { EditorView } from '@tiptap/pm/view'
import { afterBlockTarget, type AfterBlockTarget } from './attachmentTarget'

export function isExternalFileDrag(view: EditorView, transfer: DataTransfer, dropped = false) {
  return !view.dragging && (transfer.types.includes('Files') || (dropped && Boolean(transfer.files?.length)))
}

export function getAttachmentDropTarget(view: EditorView, event: DragEvent): AfterBlockTarget | { position: number } | undefined {
  const hit = view.posAtCoords({ left: event.clientX, top: event.clientY })
  if (!hit) return undefined

  const { doc } = view.state
  const inside = doc.resolve(hit.inside >= 0 ? hit.inside : hit.pos)
  const blockPosition = inside.depth ? inside.before(1) : hit.inside
  const block = blockPosition >= 0 ? doc.nodeAt(blockPosition) : null
  if (!block || block.isTextblock) {
    const position = doc.resolve(hit.pos)
    if (!block || position.parent === block) {
      return afterBlockTarget(position) ?? { position: hit.pos }
    }
    return { position: hit.pos }
  }

  const dom = view.nodeDOM(blockPosition)
  if (dom?.nodeType !== 1) return { position: blockPosition }
  const { top, bottom } = (dom as Element).getBoundingClientRect()
  return { position: event.clientY < (top + bottom) / 2 ? blockPosition : blockPosition + block.nodeSize }
}
