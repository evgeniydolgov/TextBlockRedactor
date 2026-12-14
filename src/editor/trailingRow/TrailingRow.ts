import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { insertBlock, isEmptyParagraph } from '../blockType/insertBlock'
import styles from './TrailingRow.module.css'

export const TrailingRow = Extension.create({
  name: 'trailingRow',

  addProseMirrorPlugins() {
    const editor = this.editor
    return [new Plugin({
      props: {
        decorations(state) {
          if (!editor.options.editable || isEmptyParagraph(state.doc.lastChild)) return DecorationSet.empty

          return DecorationSet.create(state.doc, [Decoration.widget(state.doc.content.size, view => {
            const row = view.dom.ownerDocument.createElement('button')
            row.type = 'button'
            row.className = styles.row
            row.contentEditable = 'false'
            row.dataset.tbrTrailingRow = ''
            row.setAttribute('aria-label', 'Продолжить заметку')
            row.addEventListener('mousedown', event => event.preventDefault())
            row.addEventListener('click', () => insertBlock(view, 'paragraph', null))
            return row
          }, {
            side: 1,
            key: 'trailing-row',
            stopEvent: () => true,
          })])
        },
      },
    })]
  },
})
