import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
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
      updateImageFileId: (blockId, fileId) => ({ tr, dispatch }) => {
        if (typeof fileId !== 'string') return false

        let position = 0
        for (const node of tr.doc.children) {
          if (node.type.name === this.name && node.attrs.id === blockId) {
            if (dispatch && node.attrs.props.url !== fileId) {
              tr.setNodeAttribute(position, 'props', { ...node.attrs.props, url: fileId })
            }
            return true
          }
          position += node.nodeSize
        }
        return false
      },
    }
  },
})
