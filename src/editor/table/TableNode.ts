import { Node } from '@tiptap/core'
import { NodeSelection, Plugin } from '@tiptap/pm/state'
import { insertCellBreak, preservesTableGeometry, protectCellBoundary } from './cellEditing'
import styles from './TableNode.module.css'

const tableRoles = new Map([
  ['table', 'table'],
  ['tableRow', 'row'],
  ['tableCell', 'cell'],
])

const TableNode = Node.create({
  name: 'table',
  group: 'block',
  content: 'tableRow+',
  isolating: true,

  addAttributes() {
    return {
      id: { default: null, rendered: false },
      props: { default: { textColor: 'default' }, rendered: false },
    }
  },

  extendNodeSchema(extension) {
    const tableRole = tableRoles.get(extension.name)
    return tableRole ? { tableRole } : {}
  },

  renderHTML({ node }) {
    return [
      'div',
      { class: styles.block, 'data-block-id': node.attrs.id },
      ['table', ['tbody', 0]],
    ]
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => insertCellBreak(this.editor.view),
      Backspace: () => protectCellBoundary(this.editor.state, 'backward'),
      Delete: () => protectCellBoundary(this.editor.state, 'forward'),
    }
  },

  addProseMirrorPlugins() {
    const table = this.type
    return [new Plugin({
      filterTransaction: (transaction, state) => preservesTableGeometry(transaction, state, table),
      props: {
        handleClickOn(view, _position, node, nodePosition, event) {
          if (!view.editable || node.type !== table || event.target !== view.nodeDOM(nodePosition)) return false
          const selection = NodeSelection.create(view.state.doc, nodePosition)
          if (!view.hasFocus()) view.focus()
          view.dispatch(view.state.tr.setSelection(selection))
          return true
        },
      },
    })]
  },
})

const TableRow = Node.create({
  name: 'tableRow',
  content: 'tableCell*',
  selectable: false,
  renderHTML: () => ['tr', 0],
})

const TableCell = Node.create({
  name: 'tableCell',
  content: 'tableCellText',
  isolating: true,
  selectable: false,
  addAttributes: () => ({
    colspan: { default: 1 },
    rowspan: { default: 1 },
  }),
  renderHTML: ({ HTMLAttributes }) => ['td', HTMLAttributes, 0],
})

const TableCellText = Node.create({
  name: 'tableCellText',
  content: 'text*',
  marks: '',
  whitespace: 'pre',
  selectable: false,
  renderHTML: () => ['p', 0],
})

export const tableExtensions = [TableNode, TableRow, TableCell, TableCellText]
