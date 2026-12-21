import { Node } from '@tiptap/core'
import { NodeSelection, Plugin } from '@tiptap/pm/state'
import { TableView, tableEditing, TableMap } from '@tiptap/pm/tables'
import { insertCellBreak, navigateCell, preservesTableGeometry, protectCellBoundary } from './cellEditing'
import { clearCells } from './commands'
import { blockColorAttributes, displayBlockColor } from '../textBlock/blockColors'
import { textAlignmentAttribute } from '../textAlignment/model'
import styles from './TableNode.module.css'

const tableRoles = new Map([
  ['table', 'table'], ['tableRow', 'row'], ['tableCell', 'cell'], ['tableHeader', 'header_cell'],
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
      headerRows: { default: 0, rendered: false },
      headerCols: { default: 0, rendered: false },
    }
  },

  extendNodeSchema(extension) {
    const tableRole = tableRoles.get(extension.name)
    return tableRole ? { tableRole } : {}
  },

  renderHTML({ node }) {
    return ['div', { class: styles.block, 'data-block-id': node.attrs.id }, ['table', ['tbody', 0]]]
  },

  addNodeView() {
    return ({ node }) => {
      const view = new TableView(node, 120)
      view.dom.className = styles.block
      const update = view.update.bind(view)
      const applyAttrs = () => {
        view.dom.dataset.blockId = view.node.attrs.id
        view.dom.style.color = displayBlockColor('textColor', view.node.attrs.props?.textColor) ?? ''
        const map = TableMap.get(view.node)
        const widths = Array.from({ length: map.width }, (_, column) => {
          for (let row = 0; row < map.height; row++) {
            const position = map.map[row * map.width + column]
            if (!position) continue
            const width = view.node.nodeAt(position)?.attrs.colwidth?.[column - map.findCell(position).left]
            if (width) return width as number
          }
          return 0
        })
        while (view.colgroup.children.length > widths.length) view.colgroup.lastElementChild?.remove()
        widths.forEach((width, column) => {
          const element = view.colgroup.children[column] as HTMLElement | undefined ??
            view.colgroup.appendChild(view.dom.ownerDocument.createElement('col'))
          element.style.width = width ? `${width}px` : ''
        })
        const total = widths.reduce((sum, width) => sum + (width || 120), 0)
        view.table.style.width = widths.every(Boolean) ? `${total}px` : ''
        view.table.style.minWidth = widths.every(Boolean) ? '' : `${total}px`
      }
      applyAttrs()
      view.update = next => {
        if (!update(next)) return false
        applyAttrs()
        return true
      }
      return view
    }
  },

  addKeyboardShortcuts() {
    const view = () => this.editor.view
    const remove = (direction: 'backward' | 'forward') =>
      clearCells(view().state, tr => view().dispatch(tr)) || protectCellBoundary(view().state, direction)
    return {
      Enter: () => navigateCell(view(), 'down'),
      'Shift-Enter': () => insertCellBreak(view()),
      Tab: () => navigateCell(view(), 'next'),
      'Shift-Tab': () => navigateCell(view(), 'previous'),
      Backspace: () => remove('backward'),
      Delete: () => remove('forward'),
    }
  },

  addProseMirrorPlugins() {
    const table = this.type
    const editing = tableEditing({ allowTableNodeSelection: true })
    // Imported tables may have ragged rows. Keep their geometry until an explicit command.
    const { appendTransaction: _fixTables, ...editingSpec } = editing.spec
    return [new Plugin({
      filterTransaction: (transaction, state) => preservesTableGeometry(transaction, state, table),
      props: {
        handleClickOn(view, _position, node, nodePosition, event) {
          if (!view.editable || node.type !== table || event.target !== view.nodeDOM(nodePosition)) return false
          if (!view.hasFocus()) view.focus()
          view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePosition)))
          return true
        },
      },
    }), new Plugin(editingSpec)]
  },
})

const TableRow = Node.create({
  name: 'tableRow',
  content: '(tableCell | tableHeader)*',
  selectable: false,
  renderHTML: () => ['tr', 0],
})

function makeCell(name: string, tag: string) {
  return Node.create({
    name,
    content: 'tableCellText',
    isolating: true,
    selectable: false,
    addAttributes: () => ({
      colspan: { default: 1 },
      rowspan: { default: 1 },
      colwidth: { default: null, rendered: false },
      ...blockColorAttributes,
      textAlignment: textAlignmentAttribute,
    }),
    renderHTML: ({ HTMLAttributes }) => [tag, HTMLAttributes, 0],
  })
}

const TableCellText = Node.create({
  name: 'tableCellText',
  content: 'text*',
  whitespace: 'pre',
  selectable: false,
  renderHTML: () => ['p', 0],
})

export const tableExtensions = [TableNode, TableRow, makeCell('tableCell', 'td'), makeCell('tableHeader', 'th'), TableCellText]
