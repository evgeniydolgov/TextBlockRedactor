import { Node } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { inlineFormattingGroup } from '../inlineText/marks'

export const HeadingNode = Node.create({
  name: 'heading',
  group: 'block',
  content: 'text*',
  marks: inlineFormattingGroup,

  addAttributes() {
    return {
      id: { default: null, rendered: false },
      level: { default: 1, rendered: false },
    }
  },

  renderHTML({ node }) {
    return [`h${node.attrs.level}`, { 'data-block-id': node.attrs.id }, 0]
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, view } = this.editor
        const { empty, $from } = state.selection
        if (!empty || $from.parent.type !== this.type || $from.parentOffset !== $from.parent.content.size) {
          return false
        }

        const transaction = state.tr.split($from.pos, 1, [{ type: state.schema.nodes.paragraph }])
        transaction.setSelection(TextSelection.create(transaction.doc, $from.pos + 2))
        view.dispatch(transaction.scrollIntoView())
        return true
      },
    }
  },
})
