import { NodeSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { isolateHistory } from '../history'
import type { AttachmentType } from './uploadFeature'

export function updateAttachmentCaption(view: EditorView, type: AttachmentType, id: string, fileId: string, caption: string) {
  if (!view.editable || view.composing) return
  const { state } = view
  state.doc.forEach((node, position) => {
    if (node.type.name !== type || node.attrs.id !== id || node.attrs.props.url !== fileId) return
    const props = { ...node.attrs.props }
    if (caption ? props.caption === caption : props.caption === undefined) return
    if (caption) props.caption = caption
    else delete props.caption
    view.dispatch(isolateHistory(state.tr.setNodeAttribute(position, 'props', props)))
  })
}

export function selectAttachment(view: EditorView, position: number | undefined, type: AttachmentType, id: string) {
  if (position === undefined) return
  const { state } = view
  const node = state.doc.nodeAt(position)
  if (node?.type.name !== type || node.attrs.id !== id) return
  if (state.selection instanceof NodeSelection && state.selection.from === position) return
  view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, position)))
}

export function updateImagePreviewWidth(view: EditorView, position: number | undefined, id: string, fileId: string, width: number) {
  if (!view.editable || view.composing || position === undefined) return
  const { state } = view
  const node = state.doc.nodeAt(position)
  if (node?.type.name !== 'image' || node.attrs.id !== id || node.attrs.props.url !== fileId) return
  if (node.attrs.props.previewWidth === width) return
  const props = { ...node.attrs.props, previewWidth: width }
  view.dispatch(isolateHistory(state.tr.setNodeAttribute(position, 'props', props)))
}
