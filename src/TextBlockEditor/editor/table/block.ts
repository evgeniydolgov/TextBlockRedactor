import type { JSONContent } from '@tiptap/core'
import type { BlockDefinition } from '../model/blockModel'
import { inlineContentFromNode, inlineContentToNodes } from '../inlineText/content'
import { tableModel, type TableBlock, type TableCell } from './model'
import { layoutTable } from './layout'

export const tableBlock: BlockDefinition<TableBlock> = {
  ...tableModel,
  toNode(block) {
    const { rows, columnWidths, headerRows = 0, headerCols = 0 } = block.content
    const positions = new Map<object, number>()
    layoutTable(rows.map(row => row.cells.map(cell => cell.props)), (props, _, col) => positions.set(props, col))
    return {
      type: block.type,
      attrs: { id: block.id, props: { ...block.props }, headerRows, headerCols },
      content: rows.map((row, index) => ({
        type: 'tableRow',
        content: row.cells.map(cell => {
          const col = positions.get(cell.props)!
          const widths = Array.from({ length: cell.props.colspan }, (_, i) => columnWidths[col + i] ?? 0)
          return {
            type: index < headerRows || col < headerCols ? 'tableHeader' : 'tableCell',
            attrs: { ...cell.props, colwidth: widths.some(Boolean) ? widths : null },
            content: [{ type: 'tableCellText', content: inlineContentToNodes(cell.content) }],
          }
        }),
      })),
    }
  },
  fromNode(node, id) {
    const widths: (number | null)[] = []
    const cellNodes = new Map<TableCell['props'], JSONContent>()
    const rows = (node.content ?? []).map(row => ({
      cells: (row.content ?? []).map(cell => {
        const { colwidth: _width, ...attrs } = cell.attrs ?? {}
        const props = { textColor: 'default', backgroundColor: 'default', textAlignment: 'left', colspan: 1, rowspan: 1, ...attrs } as TableCell['props']
        const content = inlineContentFromNode(cell.content?.[0] ?? {})
        cellNodes.set(props, cell)
        return { type: 'tableCell', props, content }
      }),
    }))
    layoutTable(rows.map(row => row.cells.map(cell => cell.props)), (props, _, col) => {
      const colwidth = cellNodes.get(props)?.attrs?.colwidth as number[] | null | undefined
      for (let index = 0; index < props.colspan; index++) {
        if (colwidth?.[index]) widths[col + index] = colwidth[index]
      }
    })
    return tableModel.normalize({
      props: node.attrs?.props,
      content: { type: 'tableContent', rows, columnWidths: widths,
        headerRows: node.attrs?.headerRows ?? 0, headerCols: node.attrs?.headerCols ?? 0 },
    }, id, reason => { throw new Error(`Блок ${id}: ${reason}.`) })
  },
}
