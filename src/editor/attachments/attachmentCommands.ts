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
