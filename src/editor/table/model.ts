import { isRecord, type BlockModel } from '../model/blockModel'
import { equalJson } from '../model/jsonValue'
import { isPlainTextPart, type ParagraphBlock } from '../paragraph/model'
import { layoutTable, maxTableColumns, maxTableRows } from './layout'

const tableProps = { textColor: 'default' } as const
const cellDefaults = { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' } as const
const cellProps = { ...cellDefaults, colspan: 1, rowspan: 1 }

export type TableCell = {
  type: 'tableCell'
  props: typeof cellProps
  content: ParagraphBlock['content']
}

export type TableContent = {
  type: 'tableContent'
  rows: { cells: TableCell[] }[]
  columnWidths: []
}

export type TableBlock = {
  id: string
  type: 'table'
  props: typeof tableProps
  content: TableContent
  children: []
}

export function createTableBlock(id: string, content: TableContent): TableBlock {
  return { id, type: 'table', props: { ...tableProps }, content, children: [] }
}

export function createTableCell(text: string, rowspan: number, colspan: number): TableCell {
  return {
    type: 'tableCell',
    props: { ...cellDefaults, rowspan, colspan },
    content: text ? [{ type: 'text', text, styles: {} }] : [],
  }
}

function isStandardProps(input: unknown, defaults: Record<string, unknown>, optional: Record<string, unknown> = {}) {
  return isRecord(input) && Object.keys(input).every(key =>
    (Object.hasOwn(defaults, key) && input[key] === defaults[key]) || Object.hasOwn(optional, key))
}

function normalizeCell(input: unknown, invalid: (reason: string) => never): TableCell {
  if (!isRecord(input) || input.type !== 'tableCell' || !isRecord(input.props) ||
    !isStandardProps(input.props, cellDefaults, { colspan: true, rowspan: true }) ||
    !Array.isArray(input.content) || !Array.from(input.content).every(isPlainTextPart)) {
    return invalid('ожидалась ячейка с обычным текстом и стандартными свойствами')
  }
  const { colspan = 1, rowspan = 1 } = input.props
  if (typeof colspan !== 'number' || typeof rowspan !== 'number') {
    return invalid('размер объединения должен быть числом')
  }
  return createTableCell(input.content.map(part => part.text).join(''), rowspan, colspan)
}

export const tableModel: BlockModel<TableBlock> = {
  normalize({ props, content }, id, invalid) {
    if (!isStandardProps(props, tableProps) || !isRecord(content) || content.type !== 'tableContent' ||
      !Array.isArray(content.rows) || content.rows.length < 1 || content.rows.length > maxTableRows) {
      return invalid('ожидалась таблица со стандартными свойствами и числом строк от 1 до 50')
    }
    const { headerRows = 0, headerCols = 0, columnWidths = [] } = content
    if (headerRows !== 0 || headerCols !== 0 || !Array.isArray(columnWidths) ||
      columnWidths.length > maxTableColumns || !columnWidths.every(width => width == null)) {
      return invalid('настроенные заголовки и ширина столбцов не поддерживаются')
    }

    const rows = Array.from(content.rows, (row: unknown) => {
      if (!isRecord(row) || !Array.isArray(row.cells) || row.cells.length > maxTableColumns) {
        return invalid('в строке ожидается массив ячеек длиной до 50')
      }
      return { cells: Array.from(row.cells, cell => normalizeCell(cell, invalid)) }
    })
    const dimensions = layoutTable(rows.map(row => row.cells.map(cell => cell.props)))
    if (!dimensions || dimensions.columns > maxTableColumns) {
      return invalid('неверная сетка таблицы или превышен лимит 50 столбцов')
    }
    return createTableBlock(id, { type: 'tableContent', rows, columnWidths: [] })
  },
  sameData: (left, right) => equalJson(left.content, right.content),
}
