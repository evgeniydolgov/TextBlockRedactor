import { Node } from '@tiptap/core'

export const DividerNode = Node.create({
  name: 'divider',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      id: { default: null, rendered: false },
    }
  },

  renderHTML({ node }) {
    return ['hr', { 'data-block-id': node.attrs.id }]
  },
})
