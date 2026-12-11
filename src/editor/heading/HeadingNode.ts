import { Node } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { inlineFormattingGroup } from '../inlineText/marks'
import { linkMarkName } from '../link/markModel'
import { textAlignmentAttribute } from '../textAlignment/model'

export const HeadingNode = Node.create({
  name: 'heading',
  group: 'block',
  content: 'text*',
  marks: `${inlineFormattingGroup} ${linkMarkName}`,

  addAttributes() {
    return {
      id: { default: null, rendered: false },
      level: { default: 1, rendered: false },
      textAlignment: textAlignmentAttribute,
    }
  },

  renderHTML({ node, HTMLAttributes }) {
    return [`h${node.attrs.level}`, { 'data-block-id': node.attrs.id, ...HTMLAttributes }, 0]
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
