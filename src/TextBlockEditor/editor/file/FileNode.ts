import { Node } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { FileView } from './FileView'

export const FileNode = Node.create({
  name: 'file',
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
    return ReactNodeViewRenderer(FileView)
  },
})
