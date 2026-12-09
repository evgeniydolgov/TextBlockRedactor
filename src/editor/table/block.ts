import type { JSONContent } from '@tiptap/core'
import type { BlockDefinition } from '../model/blockModel'
import { createTableCell, tableModel, type TableBlock, type TableCell } from './model'

function cellToNode(cell: TableCell): JSONContent {
  const { colspan, rowspan } = cell.props
  const text = cell.content.map(part => part.text).join('')
  return {
    type: 'tableCell',
    attrs: { colspan, rowspan },
    content: [{ type: 'tableCellText', content: text ? [{ type: 'text', text }] : [] }],
  }
}

export const tableBlock: BlockDefinition<TableBlock> = {
  ...tableModel,
  toNode(block) {
    return {
      type: block.type,
      attrs: { id: block.id, props: { ...block.props } },
      content: block.content.rows.map(row => ({ type: 'tableRow', content: row.cells.map(cellToNode) })),
    }
  },
  fromNode(node, id) {
    const rows = (node.content ?? []).map(row => ({
      cells: (row.content ?? []).map(cell => createTableCell(
        (cell.content?.[0]?.content ?? []).map(part => part.text).join(''),
        cell.attrs?.rowspan ?? 1,
        cell.attrs?.colspan ?? 1,
      )),
    }))
    return tableModel.normalize({
      props: node.attrs?.props,
      content: { type: 'tableContent', rows, columnWidths: [] },
    }, id, reason => {
      throw new Error(`Блок ${id}: ${reason}.`)
    })
  },
}
