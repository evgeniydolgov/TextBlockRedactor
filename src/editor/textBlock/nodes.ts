import { Node } from '@tiptap/core'
import { TextSelection, Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { parsePreparedListItem } from '../htmlPaste/listStructure'
import { inlineFormattingGroup } from '../inlineText/marks'
import { linkMarkName } from '../link/markModel'
import { CheckListItemView } from './CheckListItemView'
import { textBlockAppearance } from './appearance'
import { commonTextBlockProps } from './model'
import styles from './textBlock.module.css'

const SimpleTextNode = Node.create({
  group: 'block',
  content: 'text*',
  marks: `${inlineFormattingGroup} ${linkMarkName}`,

  addAttributes() {
    return {
      id: { default: null, rendered: false, parseHTML: () => null },
      props: { default: null, rendered: false, parseHTML: () => null },
    }
  },

  renderHTML({ node }) {
    const { id, textAlignment, color, backgroundColor } = textBlockAppearance(node)
    const isQuote = node.type.name === 'quote'
    const css = [color && `color: ${color}`, backgroundColor && `background-color: ${backgroundColor}`]
      .filter(Boolean).join('; ')
    const attributes = {
      'data-block-id': id,
      'data-text-alignment': isQuote ? undefined : textAlignment,
      style: css || undefined,
    }

    if (isQuote) return ['blockquote', { ...attributes, class: styles.quote }, 0]

    const className = node.type.name === 'bulletListItem' ? `${styles.listItem} ${styles.bullet}` : styles.listItem
    return ['div', { ...attributes, class: className }, ['span', { class: styles.listContent }, 0]]
  },
})

const QuoteNode = SimpleTextNode.extend({
  name: 'quote',
  parseHTML: () => [{ tag: 'blockquote' }],
})

const ListItemNode = SimpleTextNode.extend({
  parseHTML() {
    return [{ tag: 'div', getAttrs: element => parsePreparedListItem(element, this.name) }]
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, view } = this.editor
        const { $from, $to } = state.selection
        if ($from.depth !== 1 || $from.parent.type !== this.type || !$from.sameParent($to)) return false

        const transaction = state.tr.deleteSelection()
        const cursor = transaction.selection.$from
        if (cursor.parent.content.size === 0) {
          transaction.setNodeMarkup(cursor.before(), state.schema.nodes.paragraph, { id: cursor.parent.attrs.id })
        } else {
          const type = this.name
          if (type !== 'bulletListItem' && type !== 'numberedListItem' && type !== 'checkListItem') return false
          const props = commonTextBlockProps(type, cursor.parent.attrs.props)
          transaction.split(cursor.pos, 1, [{ type: this.type, attrs: { id: null, props } }])
          transaction.setSelection(TextSelection.create(transaction.doc, cursor.pos + 2))
        }
        view.dispatch(transaction.scrollIntoView())
        return true
      },
    }
  },
})

const BulletListItemNode = ListItemNode.extend({ name: 'bulletListItem' })

const NumberedListItemNode = ListItemNode.extend({
  name: 'numberedListItem',
  addProseMirrorPlugins() {
    const type = this.type
    return [new Plugin({
      props: {
        decorations(state) {
          const markers: Decoration[] = []
          let number: number | undefined
          state.doc.forEach((node, position) => {
            if (node.type !== type) {
              number = undefined
              return
            }
            number = number === undefined ? (node.attrs.props?.start ?? 1) : number + 1
            markers.push(Decoration.node(position, position + node.nodeSize, { 'data-list-number': String(number) }))
          })
          return DecorationSet.create(state.doc, markers)
        },
      },
    })]
  },
})

const CheckListItemNode = ListItemNode.extend({
  name: 'checkListItem',
  addNodeView() {
    return ReactNodeViewRenderer(CheckListItemView)
  },
})

export const simpleTextExtensions = [QuoteNode, BulletListItemNode, NumberedListItemNode, CheckListItemNode]
