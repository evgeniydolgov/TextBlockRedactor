import Paragraph from '@tiptap/extension-paragraph'
import { splitBlockAs } from '@tiptap/pm/commands'

export const PlainParagraph = Paragraph.extend({
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: () => null,
        renderHTML: attributes => ({ 'data-block-id': attributes.id }),
      },
    }
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => splitBlockAs(node => ({ type: node.type, attrs: node.attrs }))(
        this.editor.state,
        this.editor.view.dispatch,
      ),
      Backspace: () => {
        const { state, view } = this.editor
        const { empty, $from } = state.selection
        if (!empty || $from.depth !== 1 || $from.parentOffset !== 0) return false

        const boundary = $from.before(1)
        if (boundary === 0) return false
        view.dispatch(state.tr.join(boundary).scrollIntoView())
        return true
      },
    }
  },
})
