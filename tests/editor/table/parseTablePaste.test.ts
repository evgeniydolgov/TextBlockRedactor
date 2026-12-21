// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { parseTablePaste } from '../../../src/TextBlockEditor/editor/table/parseTablePaste'

const grid = (rows: number, columns: number) => `<table>${Array.from({ length: rows }, (_, row) =>
  `<tr>${Array.from({ length: columns }, (_, column) => `<td>${row}:${column}</td>`).join('')}</tr>`).join('')}</table>`

describe('parseTablePaste', () => {
  it('keeps visible Excel text, empty cells and line breaks while stripping styles and resources', () => {
    const html = `<meta charset="utf-8"><table style="color:red"><tr><td style="font-weight:bold" data-formula="=1+1"><i>0012</i></td><td>08.12.2026</td><td></td></tr><tr><td>Первая<br>вторая</td><td>0.00</td><td><img src="https://example.com/image.png"></td></tr></table>`
    const result = parseTablePaste(html, document)
    expect(result?.original).toEqual({ rows: 2, columns: 3 })
    expect(result?.inserted).toEqual({ rows: 2, columns: 3 })
    const cells = result!.content.rows.flatMap(row => row.cells)
    expect(cells[0].content).toEqual([{ type: 'text', text: '0012', styles: {} }])
    expect(cells[1].content).toEqual([{ type: 'text', text: '08.12.2026', styles: {} }])
    expect(cells[2].content).toEqual([])
    expect(cells[3].content).toEqual([{ type: 'text', text: 'Первая\nвторая', styles: {} }])
    expect(JSON.stringify(result)).not.toMatch(/formula|font-weight|https:\/\/|<i>/)
  })

  it.each([[12, 4, 12, 4], [100, 100, 50, 50], [70, 4, 50, 4], [4, 70, 4, 50]])
  ('clips %i × %i to %i × %i independently', (rows, columns, keptRows, keptColumns) => {
    const result = parseTablePaste(grid(rows, columns), document)
    expect(result?.original).toEqual({ rows, columns })
    expect(result?.inserted).toEqual({ rows: keptRows, columns: keptColumns })
    expect(result?.content.rows).toHaveLength(keptRows)
    expect(result?.content.rows[0].cells).toHaveLength(keptColumns)
    expect(result?.content.rows.at(-1)?.cells.at(-1)?.content).toEqual([
      { type: 'text', text: `${keptRows - 1}:${keptColumns - 1}`, styles: {} },
    ])
  })

  it('clips horizontal and vertical merged cells at the grid boundary', () => {
    const horizontal = `<table><tr>${Array.from({ length: 48 }, (_, index) => `<td>${index}</td>`).join('')}<td colspan="4">Граница</td></tr></table>`
    const h = parseTablePaste(horizontal, document)
    expect(h?.original).toEqual({ rows: 1, columns: 52 })
    expect(h?.inserted).toEqual({ rows: 1, columns: 50 })
    expect(h?.content.rows[0].cells.at(-1)).toMatchObject({
      props: { colspan: 2, rowspan: 1 }, content: [{ text: 'Граница' }],
    })

    const vertical = `<table>${Array.from({ length: 48 }, () => '<tr><td>x</td></tr>').join('')}<tr><td rowspan="4">Низ</td></tr>${'<tr></tr>'.repeat(3)}</table>`
    const v = parseTablePaste(vertical, document)
    expect(v?.original).toEqual({ rows: 52, columns: 1 })
    expect(v?.inserted).toEqual({ rows: 50, columns: 1 })
    expect(v?.content.rows[48].cells[0]).toMatchObject({
      props: { colspan: 1, rowspan: 2 }, content: [{ text: 'Низ' }],
    })
  })

  it('rejects a table whose only cell is below the retained row limit', () => {
    const html = `<table>${'<tr></tr>'.repeat(50)}<tr><td>Lost</td></tr></table>`
    expect(parseTablePaste(html, document)).toBeUndefined()
  })

  it('retains fifty real empty cells when content appears only in row fifty-one', () => {
    const html = `<table>${'<tr><td></td></tr>'.repeat(50)}<tr><td>Lost</td></tr></table>`
    const result = parseTablePaste(html, document)
    expect(result?.original).toEqual({ rows: 51, columns: 1 })
    expect(result?.inserted).toEqual({ rows: 50, columns: 1 })
    expect(result?.content.rows).toHaveLength(50)
    expect(result?.content.rows.every(row => row.cells.length === 1 && row.cells[0].content.length === 0)).toBe(true)
  })

  it('reports the retained width when the widest row lies below the row limit', () => {
    const html = `<table>${'<tr><td></td></tr>'.repeat(50)}<tr><td>A</td><td>B</td><td>C</td></tr></table>`
    const result = parseTablePaste(html, document)
    expect(result?.original).toEqual({ rows: 51, columns: 3 })
    expect(result?.inserted).toEqual({ rows: 50, columns: 1 })
  })

  it('does not claim mixed HTML or multiple tables', () => {
    expect(parseTablePaste('<p>До</p><table><tr><td>A</td></tr></table><p>После</p>', document)).toBeUndefined()
    expect(parseTablePaste('<table><tr><td>A</td></tr></table><table><tr><td>B</td></tr></table>', document)).toBeUndefined()
  })
})
