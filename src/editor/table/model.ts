import { isRecord, type BlockModel } from '../model/blockModel'
import { equalJson } from '../model/jsonValue'
import { plainText, type InlineColor } from '../inlineText/model'
import { normalizeColor, type PaletteColor } from '../inlineText/colorPalette'
import { inlineContentText, normalizeInlineContent, type InlineContent } from '../inlineText/content'
import { isTextAlignment, type TextAlignment } from '../textAlignment/model'
import { layoutTable, maxTableColumns, maxTableRows } from './layout'

export type TableColor = PaletteColor | 'default'
export type CellProps = {
  textColor: TableColor
  backgroundColor: TableColor
  textAlignment: TextAlignment
  colspan: number
  rowspan: number
}
export type TableCell = { type: 'tableCell'; props: CellProps; content: InlineContent[] }
export type TableContent = {
  type: 'tableContent'
  rows: { cells: TableCell[] }[]
  columnWidths: (number | null)[]
  headerRows?: number
  headerCols?: number
}
export type TableBlock = {
  id: string
  type: 'table'
  props: { textColor: TableColor }
  content: TableContent
  children: []
}

export function createTableBlock(id: string, content: TableContent): TableBlock {
  return { id, type: 'table', props: { textColor: 'default' }, content, children: [] }
}

export function createTableCell(text: string, rowspan: number, colspan: number): TableCell {
  return {
    type: 'tableCell',
    props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left', rowspan, colspan },
    content: text ? [plainText(text)] : [],
  }
}

function color(value: unknown, channel: InlineColor, invalid: (reason: string) => never): TableColor {
  if (value == null || value === 'default') return 'default'
  if (typeof value !== 'string' || !value.trim()) return invalid('неверный цвет таблицы')
  return normalizeColor(channel, value) ?? 'default'
}

function normalizeCell(input: unknown, invalid: (reason: string) => never): TableCell {
  if (!isRecord(input) || input.type !== 'tableCell' || !isRecord(input.props) ||
    Object.keys(input.props).some(key => !['textColor', 'backgroundColor', 'textAlignment', 'colspan', 'rowspan'].includes(key))) {
    return invalid('неверная структура ячейки')
  }
  const { colspan = 1, rowspan = 1, textAlignment = 'left' } = input.props
  if (typeof colspan !== 'number' || typeof rowspan !== 'number' || !isTextAlignment(textAlignment)) {
    return invalid('неверные свойства ячейки')
  }
  const content = normalizeInlineContent(input.content, invalid)
  return {
    type: 'tableCell',
    props: { colspan, rowspan, textAlignment, textColor: color(input.props.textColor, 'textColor', invalid),
      backgroundColor: color(input.props.backgroundColor, 'backgroundColor', invalid) },
    content: inlineContentText(content) ? content : [],
  }
}

export const tableModel: BlockModel<TableBlock> = {
  normalize({ props, content }, id, invalid) {
    if (!isRecord(props) || Object.keys(props).some(key => key !== 'textColor') ||
      !isRecord(content) || content.type !== 'tableContent' ||
      !Array.isArray(content.rows) || content.rows.length < 1 || content.rows.length > maxTableRows) {
      return invalid('ожидалась таблица с числом строк от 1 до 50')
    }
    const { headerRows = 0, headerCols = 0, columnWidths = [] } = content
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
    if (typeof headerRows !== 'number' || !Number.isInteger(headerRows) || headerRows < 0 || headerRows > dimensions.rows ||
      typeof headerCols !== 'number' || !Number.isInteger(headerCols) || headerCols < 0 || headerCols > dimensions.columns ||
      !Array.isArray(columnWidths) || columnWidths.length > dimensions.columns ||
      !Array.from(columnWidths).every(width => width == null || (typeof width === 'number' && Number.isFinite(width) && width > 0))) {
      return invalid('неверные заголовки или ширина столбцов')
    }
    const widths = columnWidths.some(width => width != null)
      ? Array.from({ length: dimensions.columns }, (_, column) => columnWidths[column] ?? null) : []
    return {
      ...createTableBlock(id, { type: 'tableContent', rows, columnWidths: widths,
        ...(headerRows && { headerRows }), ...(headerCols && { headerCols }) }),
      props: { textColor: color(props.textColor, 'textColor', invalid) },
    }
  },
  sameData: (left, right) => equalJson(left.props, right.props) && equalJson(left.content, right.content),
}
