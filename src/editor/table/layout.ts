export const maxTableRows = 50
export const maxTableColumns = 50
export const defaultColumnWidth = 120

type CellSpan = { rowspan: number; colspan: number }
type Occupied = { column: number; endColumn: number; endRow: number }

export function layoutTable<Cell extends CellSpan>(
  rows: readonly Iterable<Cell>[],
  visit?: (cell: Cell, row: number, column: number) => void,
) {
  let active: Occupied[] = []
  let columns = 0

  for (const [row, cells] of rows.entries()) {
    const previous = active.filter(span => span.endRow > row)
    const next: Occupied[] = []
    let occupied = 0
    let column = 0
    for (const cell of cells) {
      while (occupied < previous.length && previous[occupied].column <= column) {
        const span = previous[occupied++]
        column = span.endColumn
        next.push(span)
      }

      const { colspan, rowspan } = cell
      const endColumn = column + colspan
      const endRow = row + rowspan
      if (!Number.isSafeInteger(colspan) || colspan < 1 || !Number.isSafeInteger(endColumn) ||
        !Number.isSafeInteger(rowspan) || rowspan < 1 || endRow > rows.length ||
        (occupied < previous.length && previous[occupied].column < endColumn)) return undefined

      visit?.(cell, row, column)
      if (rowspan > 1) next.push({ column, endColumn, endRow })
      columns = Math.max(columns, endColumn)
      column = endColumn
    }
    active = next.concat(previous.slice(occupied))
  }

  return columns ? { rows: rows.length, columns } : undefined
}
