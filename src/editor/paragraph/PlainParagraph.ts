import Paragraph from '@tiptap/extension-paragraph'
import { inlineFormattingGroup } from '../inlineText/marks'
import { linkMarkName } from '../link/markModel'
import { blockColorAttributes } from '../textBlock/blockColors'
import { textAlignmentAttribute } from '../textAlignment/model'
import { joinWithPreviousParagraph, splitParagraph } from './paragraphCommands'

export const PlainParagraph = Paragraph.extend({
  marks: `${inlineFormattingGroup} ${linkMarkName}`,

  addAttributes() {
    return {
      ...blockColorAttributes,
      textAlignment: textAlignmentAttribute,
      id: {
        default: null,
        parseHTML: () => null,
        renderHTML: attributes => ({ 'data-block-id': attributes.id }),
      },
    }
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => splitParagraph(this.editor.state, this.editor.view.dispatch),
      Backspace: () => joinWithPreviousParagraph(this.editor.state, this.editor.view.dispatch),
    }
  },
})
