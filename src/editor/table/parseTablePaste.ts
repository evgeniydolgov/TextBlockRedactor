import { layoutTable, maxTableColumns, maxTableRows } from './layout'
import { createTableCell, type TableContent } from './model'
import { MAX_BLOCK_LENGTH } from '../contentLimits/model'

const ignored = new Set(['head', 'link', 'meta', 'script', 'style', 'title', 'template', 'noscript'])
const standaloneContent = new Set(['img', 'svg', 'iframe', 'object', 'video', 'audio', 'canvas', 'input', 'hr'])
const lineContainers = new Set(['div', 'p', 'li', 'pre'])

function isIgnored(element: Element) {
  return ignored.has(element.localName) || element.hasAttribute('hidden') ||
    ('style' in element && (element as HTMLElement).style.display === 'none')
}

function hasOtherContent(node: Node, table: HTMLTableElement): boolean {
  if (node === table) return false
  if (node.nodeType === 3) return Boolean(node.textContent?.trim())
  if (node.nodeType === 1) {
    const element = node as Element
    if (isIgnored(element)) return false
    if (standaloneContent.has(element.localName)) return true
  }
  return Array.from(node.childNodes).some(child => hasOtherContent(child, table))
}

function readCellText(cell: HTMLTableCellElement) {
  let text = ''
  let lineBoundary = false

  function visit(node: Node) {
    if (node.nodeType === 3) {
      const value = node.textContent ?? ''
      if (lineBoundary && !value.trim()) return
      if (lineBoundary && text && !text.endsWith('\n')) text += '\n'
      text += value.replace(/\r\n?/g, '\n')
      lineBoundary = false
      return
    }
    if (node.nodeType !== 1) return
    const element = node as Element
    if (isIgnored(element)) return
    if (element.localName === 'br') {
      text += '\n'
      lineBoundary = false
      return
    }
    const separatesLines = lineContainers.has(element.localName)
    if (separatesLines) lineBoundary = true
    element.childNodes.forEach(visit)
    if (separatesLines) lineBoundary = true
  }

  cell.childNodes.forEach(visit)
  return text === '\u00a0' ? '' : text
}

function readSpan(value: string | null) {
  if (value === null) return 1
  const parsed = Number(value)
  return /^\d+$/.test(value.trim()) && Number.isSafeInteger(parsed) ? parsed : NaN
}

function* readCells(row: HTMLTableRowElement, remainingRows: number) {
  for (const cell of Array.from(row.cells)) {
    const rowspan = readSpan(cell.getAttribute('rowspan'))
    yield {
      cell,
      rowspan: rowspan === 0 ? remainingRows : Math.min(rowspan, remainingRows),
      colspan: readSpan(cell.getAttribute('colspan')),
    }
  }
}

export function parseTablePaste(html: string, document: Document) {
  const template = document.createElement('template')
  template.innerHTML = html
  const tables = template.content.querySelectorAll('table')
  if (tables.length !== 1 || hasOtherContent(template.content, tables[0]) || isIgnored(tables[0])) return undefined

  const rows = Array.from(tables[0].rows)
  const groupEnds = new Map(rows.map((row, i) => [row.parentElement, i + 1]))
  const content: TableContent = {
    type: 'tableContent',
    columnWidths: [],
    rows: rows.slice(0, maxTableRows).map(() => ({ cells: [] })),
  }
  let characters = 0
  let exceedsCellLimit = false
  const original = layoutTable(
    rows.map((row, index) => readCells(row, groupEnds.get(row.parentElement)! - index)),
    ({ cell, rowspan, colspan }, row, column) => {
      if (row >= maxTableRows || column >= maxTableColumns) return
      const text = readCellText(cell)
      characters += text.length
      exceedsCellLimit ||= text.length > MAX_BLOCK_LENGTH
      content.rows[row].cells.push(createTableCell(
        text, Math.min(rowspan, maxTableRows - row), Math.min(colspan, maxTableColumns - column),
      ))
    },
  )
  if (!original) return undefined

  const inserted = layoutTable(content.rows.map(row => row.cells.map(cell => cell.props)))
  if (!inserted) return undefined

  return { content, original, inserted, characters, exceedsCellLimit }
}
