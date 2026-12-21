import { CellSelection, TableMap, findTable, selectionCell } from '@tiptap/pm/tables'
import { Fragment, type Node } from '@tiptap/pm/model'
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { tableBlock } from './block'
import { createTableCell, type TableBlock, type TableCell, type TableColor } from './model'
import { layoutTable, maxTableColumns, maxTableRows } from './layout'
import { inlineContentText } from '../inlineText/content'
import { plainText } from '../inlineText/model'
import { MAX_BLOCK_LENGTH, MAX_NOTE_LENGTH, characterCount } from '../contentLimits/model'
import { reportTextLimit } from '../contentLimits/extension'
import { isolateHistory } from '../history'
import { tableCommand } from './transaction'
export type Axis = 'row' | 'column'
type Coordinate = { row: number; column: number }
export type TableTarget = Coordinate & { id: string; node: Node }
export type TableAction = { kind: 'insert' | 'delete'; axis: Axis; index: number } |
  { kind: 'heading'; axis: Axis } | { kind: 'width'; column: number; width: number } |
  { kind: 'fill'; axis: Axis | 'cell'; value: TableColor } |
  { kind: 'split' } | { kind: 'merge' }
type PositionedCell = Coordinate & { cell: TableCell }

function tableCells(block: TableBlock) {
  const cells: PositionedCell[] = []
  const byProps = new Map(block.content.rows.flatMap(row => row.cells.map(cell => [cell.props, cell] as const)))
  const dimensions = layoutTable(block.content.rows.map(row => row.cells.map(cell => cell.props)), (props, row, column) => {
    cells.push({ row, column, cell: byProps.get(props)! })
  })!
  return { cells, ...dimensions }
}

function at(cells: PositionedCell[], row: number, column: number) {
  return cells.find(item => row >= item.row && row < item.row + item.cell.props.rowspan &&
    column >= item.column && column < item.column + item.cell.props.colspan)
}

export function currentTableTarget(state: EditorState): TableTarget | undefined {
  const table = findTable(state.selection.$from)
  if (!table || findTable(state.selection.$to)?.node !== table.node) return undefined
  const $cell = selectionCell(state)
  if (!$cell) return undefined
  const rect = TableMap.get(table.node).findCell($cell.pos - table.start)
  return { id: table.node.attrs.id, node: table.node, row: rect.top, column: rect.left }
}

export function selectedCells(state: EditorState) {
  const selection = state.selection
  const cells: { node: Node; position: number }[] = []
  if (selection instanceof CellSelection) {
    selection.forEachCell((node, position) => cells.push({ node, position }))
  } else if (selection instanceof TextSelection && selection.$from.sameParent(selection.$to) &&
    selection.$from.parent.type.name === 'tableCellText') {
    const $cell = selectionCell(state)
    if ($cell?.nodeAfter) cells.push({ node: $cell.nodeAfter, position: $cell.pos })
  }
  return cells
}

export function mergeBounds(state: EditorState) {
  const selection = state.selection
  if (!(selection instanceof CellSelection) || selection.$anchorCell.pos === selection.$headCell.pos) return undefined
  const table = findTable(selection.$anchorCell)
  if (!table) return undefined
  const map = TableMap.get(table.node)
  const rect = map.rectBetween(selection.$anchorCell.pos - table.start, selection.$headCell.pos - table.start)
  const positions = new Set<number>()
  for (let row = rect.top; row < rect.bottom; row++) {
    for (let col = rect.left; col < rect.right; col++) {
      const position = map.map[row * map.width + col]
      if (!position) return undefined
      positions.add(position)
    }
  }
  if ([...positions].some(pos => {
    const cell = map.findCell(pos)
    return cell.left < rect.left || cell.right > rect.right || cell.top < rect.top || cell.bottom > rect.bottom
  })) return undefined
  return rect
}

function resizeGrid(cells: PositionedCell[], axis: Axis, index: number, insert: boolean, rows: number, columns: number) {
  const span = axis === 'row' ? 'rowspan' : 'colspan'
  const result = cells.filter(item => {
    const start = item[axis]
    const end = start + item.cell.props[span]
    if (insert) {
      if (start >= index) item[axis]++
      else if (end > index) item.cell.props[span]++
    } else {
      if (start > index) item[axis]--
      else if (end > index) {
        if (item.cell.props[span] === 1) return false
        item.cell.props[span]--
      }
    }
    return true
  })
  if (insert) {
    const count = axis === 'row' ? columns : rows
    for (let i = 0; i < count; i++) {
      const row = axis === 'row' ? index : i
      const column = axis === 'column' ? index : i
      if (!at(result, row, column)) result.push({ row, column, cell: createTableCell('', 1, 1) })
    }
  }
  return result
}

function rebuildRows(block: TableBlock, cells: PositionedCell[], rows: number) {
  block.content.rows = Array.from({ length: rows }, (_, row) => {
    const starting = cells.filter(item => item.row === row).sort((a, b) => a.column - b.column)
    const result: TableCell[] = []
    let column = 0
    for (const item of starting) {
      // Ragged imported rows can have an empty region before a newly inserted cell.
      // Fill only the missing positions needed to keep the specified coordinates.
      while (column < item.column) {
        const occupied = at(cells, row, column)
        if (occupied) column = occupied.column + occupied.cell.props.colspan
        else { result.push(createTableCell('', 1, 1)); column++ }
      }
      result.push(item.cell)
      column = item.column + item.cell.props.colspan
    }
    return { cells: result }
  })
}

function limitAllows(view: EditorView, before: Node, after: Node) {
  // Existing oversized cells remain editable; newly formed cells must satisfy the limit.
  const length = characterCount(view.state.doc)
  if (length - before.textContent.length + after.textContent.length > Math.max(MAX_NOTE_LENGTH, length)) {
    reportTextLimit(view, false)
    return false
  }
  return true
}

export function runTableAction(view: EditorView, target: TableTarget, action: TableAction) {
  if (!view.editable) return false
  const { state } = view
  let position = -1
  state.doc.forEach((node, pos) => { if (node === target.node && node.attrs.id === target.id) position = pos })
  if (position < 0) return false
  if (action.kind === 'fill' && action.axis === 'cell') {
    const map = TableMap.get(target.node)
    if (target.row < 0 || target.row >= map.height || target.column < 0 || target.column >= map.width) return false
    const offset = map.map[target.row * map.width + target.column]
    if (!offset) return false
    const cellPosition = position + 1 + offset
    const node = state.doc.nodeAt(cellPosition)
    if (!node) return false
    const selected = selectedCells(state)
    const cells = selected.some(cell => cell.position === cellPosition) ? selected : [{ node, position: cellPosition }]
    const transaction = isolateHistory(state.tr)
    for (const cell of cells) {
      if (cell.node.attrs.backgroundColor !== action.value) {
        transaction.setNodeAttribute(cell.position, 'backgroundColor', action.value)
      }
    }
    if (!transaction.docChanged) return false
    view.dispatch(transaction)
    view.focus()
    return true
  }
  const block = tableBlock.fromNode(target.node.toJSON(), target.id)
  let { cells, rows, columns } = tableCells(block)
  const chosen = at(cells, target.row, target.column)
  if (!chosen) return false
  const { content } = block
  if (action.kind === 'insert' || action.kind === 'delete') {
    const insert = action.kind === 'insert'
    const size = action.axis === 'row' ? rows : columns
    if (insert ? size >= (action.axis === 'row' ? maxTableRows : maxTableColumns) || action.index < 0 || action.index > size
      : size <= 1 || action.index < 0 || action.index >= size) return false
    cells = resizeGrid(cells, action.axis, action.index, insert, rows, columns)
    if (action.axis === 'row') rows += insert ? 1 : -1
    else {
      const widths = Array.from({ length: columns }, (_, i) => content.columnWidths[i] ?? null)
      widths.splice(action.index, insert ? 0 : 1, ...(insert ? [null] : []))
      content.columnWidths = widths
      columns += insert ? 1 : -1
    }
    content.headerRows = Math.min(content.headerRows ?? 0, rows)
    content.headerCols = Math.min(content.headerCols ?? 0, columns)
  } else if (action.kind === 'heading') {
    const key = action.axis === 'row' ? 'headerRows' : 'headerCols'
    content[key] = content[key] ? 0 : 1
  } else if (action.kind === 'width') {
    if (action.column < 0 || action.column >= columns || !Number.isFinite(action.width) || action.width <= 0) return false
    content.columnWidths = Array.from({ length: columns }, (_, i) => i === action.column ? action.width : content.columnWidths[i] ?? null)
  } else if (action.kind === 'fill') {
    for (const item of cells) {
      if (action.axis === 'row'
        ? target.row >= item.row && target.row < item.row + item.cell.props.rowspan
        : target.column >= item.column && target.column < item.column + item.cell.props.colspan) {
        item.cell.props.backgroundColor = action.value
      }
    }
  } else if (action.kind === 'split') {
    const { rowspan, colspan } = chosen.cell.props
    if (rowspan === 1 && colspan === 1) return false
    chosen.cell.props = { ...chosen.cell.props, rowspan: 1, colspan: 1 }
    for (let row = chosen.row; row < chosen.row + rowspan; row++) {
      for (let column = chosen.column; column < chosen.column + colspan; column++) {
        if (row !== chosen.row || column !== chosen.column) cells.push({ row, column, cell: {
          ...createTableCell('', 1, 1), props: { ...chosen.cell.props },
        } })
      }
    }
  } else if (action.kind === 'merge') {
    const rect = mergeBounds(state)
    if (!rect) return false
    const inside = cells.filter(item => item.row >= rect.top && item.row < rect.bottom && item.column >= rect.left && item.column < rect.right)
    const first = inside[0]
    if (!first || inside.length < 2) return false
    const merged = inside.flatMap(item => inlineContentText(item.cell.content) ? [item.cell.content] : [])
    first.cell.content = merged.flatMap((parts, index) => index ? [plainText('\n'), ...parts] : parts)
    if (inlineContentText(first.cell.content).length > MAX_BLOCK_LENGTH) { reportTextLimit(view, true); return false }
    first.cell.props = { ...first.cell.props, rowspan: rect.bottom - rect.top, colspan: rect.right - rect.left }
    cells = cells.filter(item => item === first || !inside.includes(item))
  } else return false
  rebuildRows(block, cells, rows)
  const dimensions = layoutTable(content.rows.map(row => row.cells.map(cell => cell.props)))
  if (!dimensions) return false
  content.columnWidths = content.columnWidths.slice(0, dimensions.columns)
  content.headerCols = Math.min(content.headerCols ?? 0, dimensions.columns)
  const normalized = tableBlock.normalize(block, block.id, reason => { throw new Error(reason) })
  const next = state.schema.nodeFromJSON(tableBlock.toNode(normalized))
  if (next.eq(target.node) || !limitAllows(view, target.node, next)) return false
  const transaction = isolateHistory(state.tr).replaceWith(position, position + target.node.nodeSize, next)
    .setMeta(tableCommand, target.id)
  const map = TableMap.get(next)
  const offset = map.map[Math.min(target.row, map.height - 1) * map.width + Math.min(target.column, map.width - 1)]
  transaction.setSelection(TextSelection.near(transaction.doc.resolve(position + 1 + (offset || map.map[0]) + 1), 1))
  view.dispatch(transaction.scrollIntoView())
  view.focus()
  return true
}

export function clearCells(state: EditorState, dispatch: (tr: Transaction) => void) {
  if (!(state.selection instanceof CellSelection)) return false
  const transaction = isolateHistory(state.tr)
  const cells = selectedCells(state)
  for (const { node, position } of cells.reverse()) {
    if (node.textContent) transaction.replaceWith(position + 1, position + node.nodeSize - 1,
      Fragment.from(state.schema.nodes.tableCellText.create()))
  }
  if (transaction.docChanged) dispatch(transaction)
  return true
}
