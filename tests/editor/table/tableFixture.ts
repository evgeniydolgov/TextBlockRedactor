import type { TableBlock } from '../../../src/TextBlockEditor/editor/index'
import { createTableCell } from '../../../src/TextBlockEditor/editor/table/model'

export const tableId = '019a0000-0000-7000-8000-000000000010'

export function cell(text: string, colspan = 1, rowspan = 1) {
  return createTableCell(text, rowspan, colspan)
}

export function table(id = tableId): TableBlock {
  return {
    id, type: 'table', props: { textColor: 'default' }, children: [],
    content: { type: 'tableContent', columnWidths: [], rows: [
      { cells: [cell('Заголовок', 3)] },
      { cells: [cell('Слева', 1, 2), cell('12/08/2026'), cell('')] },
      { cells: [cell('Перенос\nстроки'), cell('0042')] },
    ] },
  }
}
