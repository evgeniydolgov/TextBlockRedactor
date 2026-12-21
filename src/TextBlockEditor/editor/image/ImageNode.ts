import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { updateFileId } from '../attachments/updateFileId'
import { ImageView } from './ImageView'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    imageFileId: {
      updateImageFileId: (blockId: string, fileId: string) => ReturnType
    }
  }
}

export const ImageNode = Node.create({
  name: 'image',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      id: { default: null, rendered: false },
      props: { default: { url: '' }, rendered: false },
    }
  },

  renderHTML({ node }) {
    return ['div', { 'data-block-id': node.attrs.id }]
  },

  addNodeView() {
    return ReactNodeViewRenderer(ImageView)
  },

  addCommands() {
    return {
      updateImageFileId: (blockId, fileId) => updateFileId('image', blockId, fileId),
    }
  },
})
