import type { Command } from '@tiptap/core'
import type { AttachmentType } from './uploadFeature'

export function updateFileId(type: AttachmentType, blockId: string, fileId: string, expectedUrl?: string, name?: string): Command {
  return ({ tr, dispatch }) => {
    if (typeof fileId !== 'string') return false

    let position = 0
    for (const node of tr.doc.children) {
      if (node.type.name === type && node.attrs.id === blockId) {
        const props = node.attrs.props
        if (expectedUrl !== undefined && props.url !== expectedUrl) return false
        if (dispatch && props.url !== fileId) {
          const next = { ...props, url: fileId }
          if (type === 'file' && name && !props.name?.trim()) next.name = name
          tr.setNodeAttribute(position, 'props', next).setMeta('addToHistory', false)
        }
        return true
      }
      position += node.nodeSize
    }
    return false
  }
}
