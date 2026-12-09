import { Node } from '@tiptap/core'
import type { DOMOutputSpec } from '@tiptap/pm/model'
import type { TableContent } from './model'
import styles from './TableNode.module.css'

export const TableNode = Node.create({
  name: 'table',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      id: { default: null, rendered: false },
      props: { default: { textColor: 'default' }, rendered: false },
      tableContent: { default: null, rendered: false },
    }
  },

  renderHTML({ node }) {
    const content = node.attrs.tableContent as TableContent | null
    const rows: DOMOutputSpec[] = (content?.rows ?? []).map(({ cells }) => [
      'tr',
      ...cells.map(({ props, content }): DOMOutputSpec => [
        'td',
        { colspan: props.colspan, rowspan: props.rowspan },
        content.map(part => part.text).join(''),
      ]),
    ])
    return [
      'div',
      { class: styles.block, contenteditable: 'false', 'data-block-id': node.attrs.id },
      ['table', ['tbody', ...rows]],
    ]
  },
})
