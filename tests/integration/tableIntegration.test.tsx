// @vitest-environment jsdom

import { act } from 'react'
import type { Editor } from '@tiptap/core'
import { NodeSelection, Plugin } from '@tiptap/pm/state'
import { CellSelection, TableMap } from '@tiptap/pm/tables'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { version } from 'uuid'
import type { NoteDocument } from '../../src/TextBlockEditor/editor'
import { createParagraph } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { removedBlockId } from '../../src/TextBlockEditor/editor/blockActions/transaction'
import { removeBlock } from '../../src/TextBlockEditor/editor/blockActions/commands'
import { table, tableId } from '../editor/table/tableFixture'
import { currentTableTarget, runTableAction } from '../../src/TextBlockEditor/editor/table/commands'
import { createLocalDraftStore, createRestDelivery } from '../../src/TextBlockEditor/transfer'
import { memoryStorage } from '../../src/demo/memoryStorage'
import { TextBlockRedactor } from '../../src/TextBlockEditor/integration/TextBlockRedactor'

const firstId = '019a0000-0000-7000-8000-000000000001'
const lastId = '019a0000-0000-7000-8000-000000000002'
let host: HTMLDivElement
let root: Root
const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ length: 1, item: () => rect, 0: rect }) })
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete (Range.prototype as Partial<Range>).getClientRects
  delete (Range.prototype as Partial<Range>).getBoundingClientRect
})

function renderedTable() {
  return host.querySelector<HTMLElement>(`[data-block-id="${tableId}"] table`)
}

function editor() {
  const mounted = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
  return mounted.editor
}

function cellTextPosition(rowIndex: number, cellIndex: number) {
  const instance = editor()
  const tableStart = instance.state.doc.child(0).nodeSize
  const tableNode = instance.state.doc.child(1)
  let position = tableStart + 1
  for (let index = 0; index < rowIndex; index++) position += tableNode.child(index).nodeSize
  const row = tableNode.child(rowIndex)
  position += 1
  for (let index = 0; index < cellIndex; index++) position += row.child(index).nodeSize
  return position + 2
}

async function paste(html: string, selection?: number | { from: number; to: number }, files: File[] = [], plain = 'plain fallback') {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  textbox.focus()
  if (selection !== undefined) {
    await act(async () => { editor().commands.setTextSelection(selection) })
  }
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: {
    getData: (type: string) => type === 'text/html' ? html : type === 'text/plain' ? plain : '',
    files, items: [],
  } })
  await act(async () => { textbox.dispatchEvent(event); await Promise.resolve() })
}

describe('TextBlockRedactor table integration', () => {
  it('opens and saves formatted BlockNote cells and width-only changes', async () => {
    const formatted = table()
    formatted.content.headerRows = 1
    formatted.content.headerCols = 1
    formatted.content.columnWidths = [160, null, 120]
    formatted.content.rows[0].cells[0].props.backgroundColor = 'yellow'
    formatted.content.rows[0].cells[0].content = [
      { type: 'link', href: 'https://example.com', content: [{ type: 'text', text: 'Link', styles: { bold: true } }] },
    ]
    const blocks = [createParagraph(firstId, 'Before'), formatted, createParagraph(lastId, 'After')]
    const onChange = vi.fn()
    const onInitialDocument = vi.fn()
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="styled" blocks={blocks} onChange={onChange}
      onInitialDocument={onInitialDocument} theme="dark" background="transparent" storage={storage} deliver={deliver} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(blocks)
    expect(onChange).not.toHaveBeenCalled()
    expect(renderedTable()?.querySelector('th a strong')?.textContent ?? renderedTable()?.querySelector('th strong a')?.textContent).toBe('Link')
    expect(renderedTable()?.querySelector('col')?.style.width).toBe('160px')
    expect(renderedTable()?.closest('[data-tbr-theme="dark"]')).not.toBeNull()
    expect(renderedTable()?.closest<HTMLElement>('[data-tbr-theme]')?.style.getPropertyValue('--tbr-document-background-yellow')).toBe('#51420D')
    expect(renderedTable()?.querySelector('th')?.style.backgroundColor).toBe('var(--tbr-document-background-yellow, #FBF3DB)')
    await act(async () => root.render(<TextBlockRedactor noteId="styled" blocks={blocks} onChange={onChange}
      onInitialDocument={onInitialDocument} theme="light" background="surface" storage={storage} deliver={deliver} />))
    expect(renderedTable()?.closest('[data-tbr-theme="light"]')).not.toBeNull()
    expect(renderedTable()?.closest<HTMLElement>('[data-tbr-theme]')?.style.getPropertyValue('--tbr-document-background-yellow')).toBe('#FBF3DB')
    expect(renderedTable()?.querySelector('th')?.style.backgroundColor).toBe('var(--tbr-document-background-yellow, #FBF3DB)')
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => {
      const instance = editor()
      instance.commands.setTextSelection(cellTextPosition(1, 1))
      expect(runTableAction(instance.view, currentTableTarget(instance.state)!, { kind: 'width', column: 1, width: 180 })).toBe(true)
    })
    const updated = onChange.mock.lastCall?.[0][1]
    expect(updated.content.columnWidths).toEqual([160, 180, 120])
    expect(updated.content.headerRows).toBe(1)
    expect(updated.content.rows[0]).toEqual(formatted.content.rows[0])
    expect(drafts.read('styled')[0].document[1]).toEqual(updated)
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(tableId, { ...updated, noteId: 'styled' })
    expect(updateBlocksOperations).not.toHaveBeenCalled()
    const delivered = [blocks[0], updated, blocks[2]]
    await act(async () => root.render(<TextBlockRedactor noteId="styled-reopened" blocks={delivered} />))
    expect(renderedTable()?.querySelectorAll('col')[1]?.style.width).toBe('180px')
    expect(renderedTable()?.querySelector('th a')?.textContent).toBe('Link')
  })

  it('shows merge in the header for empty cell selections and clears it in view mode', async () => {
    const formatted = table()
    formatted.content.rows = [{ cells: [formatted.content.rows[1].cells[2], structuredClone(formatted.content.rows[1].cells[2])] }]
    const blocks = [createParagraph(firstId, 'Before'), formatted, createParagraph(lastId, 'After')]
    const onChange = vi.fn()
    const render = (editable: boolean) => act(async () => root.render(<TextBlockRedactor noteId="empty-cells" blocks={blocks} editable={editable} onChange={onChange} />))
    await render(true)
    await act(async () => {
      const instance = editor()
      const start = instance.state.doc.child(0).nodeSize + 1
      const map = TableMap.get(instance.state.doc.child(1))
      instance.view.dispatch(instance.state.tr.setSelection(CellSelection.create(instance.state.doc, start + map.map[0], start + map.map[1])))
    })
    const merge = host.querySelector<HTMLButtonElement>('[aria-label="Объединить ячейки"]')
    expect(merge).not.toBeNull()
    await act(async () => merge?.click())
    expect(onChange.mock.lastCall?.[0][1].content.rows[0].cells[0].props.colspan).toBe(2)
    await render(false)
    expect(host.querySelector('[aria-label="Объединить ячейки"]')).toBeNull()
    expect(host.querySelector('[aria-label="Действия ячейки"]')).toBeNull()
  })

  function mockTableGeometry() {
    const makeRect = (left: number, top: number, width: number, height: number) => ({
      left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}),
    } as DOMRect)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.tagName === 'TABLE') return makeRect(100, 100, 360, 90)
      if (this.tagName === 'COL') return makeRect(100 + [...this.parentElement!.children].indexOf(this) * 120, 100, 120, 90)
      if (this instanceof HTMLTableRowElement) return makeRect(100, 100 + this.rowIndex * 30, 360, 30)
      if (this instanceof HTMLTableCellElement) return makeRect(100, 100, 120 * this.colSpan, 30)
      if (this.matches('[data-block-id]')) return makeRect(100, 88, 400, 114)
      return makeRect(0, 0, 800, 600)
    })
  }

  it('keeps table fills independent of toolbar colors and reopens inherited text colors', async () => {
    mockTableGeometry()
    const original = table()
    original.props.textColor = 'brown'
    const cell = original.content.rows[1].cells[1]
    cell.props.textColor = 'blue'
    cell.content = [{ type: 'text', text: 'Дата', styles: { bold: true } }]
    const blocks = [createParagraph(firstId), original, createParagraph(lastId)]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="fills" blocks={blocks} onChange={onChange} theme="dark" />))
    const from = cellTextPosition(1, 1)
    const selectWord = () => act(async () => { editor().commands.setTextSelection({ from, to: from + 4 }) })
    const latest = (): typeof original => onChange.mock.lastCall![0][1]
    const currentCell = () => latest().content.rows[1].cells[1]
    const click = (button: HTMLButtonElement) => act(async () => button.click())
    async function fill(scope: 'строки' | 'столбца' | 'ячейки', color: string) {
      await click(host.querySelector<HTMLButtonElement>(`[aria-label="Действия ${scope}"]`)!)
      const items = (menu: string) => [...host.querySelectorAll<HTMLButtonElement>(
        `[role="menu"][aria-label="${menu}"] [role="menuitem"]`,
      )]
      const actions = items('Действия таблицы')
      expect(actions.map(item => item.textContent)).not.toContain('Цвет текста')
      const label = `Заливка ${scope}`
      await click(actions.find(item => item.textContent === label)!)
      const option = items(label).find(item => item.textContent === color)!
      if (color === 'Жёлтый') {
        expect(option.querySelector<HTMLElement>('span')?.style.backgroundColor).toBe('var(--tbr-document-background-yellow, #FBF3DB)')
        expect(option.closest<HTMLElement>('[data-tbr-theme]')?.style.getPropertyValue('--tbr-document-background-yellow')).toBe('#51420D')
      }
      await click(option)
    }
    async function format(section: 'Цвет текста' | 'Подложка текста', color: string) {
      await selectWord()
      await click(host.querySelector<HTMLButtonElement>('button[aria-label="Цвета"]')!)
      const group = [...host.querySelectorAll('[role="menu"][aria-label="Цвета"] [role="group"]')]
        .find(item => document.getElementById(item.getAttribute('aria-labelledby')!)?.textContent === section)!
      await click([...group.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.includes(color))!)
    }

    await format('Цвет текста', 'Красный')
    await format('Подложка текста', 'Зелёный')
    await fill('столбца', 'Жёлтый')
    const styled = [{ type: 'text', text: 'Дата', styles: { bold: true, textColor: 'red', backgroundColor: 'green' } }]
    expect(currentCell().content).toEqual(styled)
    expect(currentCell().props).toMatchObject({ textColor: 'blue', backgroundColor: 'yellow' })
    await fill('ячейки', 'Авто')
    expect(currentCell().content).toEqual(styled)
    expect(currentCell().props.backgroundColor).toBe('default')
    expect(latest().content.rows[0].cells[0].props).toMatchObject({ colspan: 3, backgroundColor: 'yellow' })

    await fill('строки', 'Розовый')
    await format('Подложка текста', 'Авто')
    expect(currentCell().content).toEqual([{ type: 'text', text: 'Дата', styles: { bold: true, textColor: 'red' } }])
    await format('Цвет текста', 'Авто')
    expect(currentCell().content).toEqual(cell.content)
    expect(currentCell().props).toEqual({ ...cell.props, backgroundColor: 'pink' })
    await format('Цвет текста', 'Красный')
    await format('Подложка текста', 'Зелёный')
    expect(currentCell().content).toEqual(styled)
    expect(currentCell().props.backgroundColor).toBe('pink')
    await format('Цвет текста', 'Авто')
    expect(currentCell().content).toEqual([{ type: 'text', text: 'Дата', styles: { bold: true, backgroundColor: 'green' } }])

    const saved = onChange.mock.lastCall![0]
    const reopened = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="fills-reopened" blocks={saved} onInitialDocument={reopened} />))
    expect(reopened).toHaveBeenCalledExactlyOnceWith(saved)
    expect(saved[1].props.textColor).toBe('brown')
    const rendered = renderedTable()!.querySelectorAll('tr')[1].cells[1]
    expect(rendered.style.color).toBe('rgb(11, 110, 153)')
    expect(rendered.style.backgroundColor).toBe('var(--tbr-document-background-pink, #F4DFEB)')
    expect(rendered.querySelector('[data-tbr-color="textColor"]')).toBeNull()
    expect(rendered.querySelector('[data-tbr-color="backgroundColor"]')?.getAttribute('data-tbr-color-value')).toBe('green')
  })

  it('fills a selected range through its cell menu and targets a cell outside the range separately', async () => {
    mockTableGeometry()
    const original = table()
    const blocks = [createParagraph(firstId), original, createParagraph(lastId)]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="range-fill" blocks={blocks} onChange={onChange} />))
    const instance = editor()
    const start = instance.state.doc.child(0).nodeSize + 1
    const map = TableMap.get(instance.state.doc.child(1))
    await act(async () => instance.view.dispatch(instance.state.tr.setSelection(
      CellSelection.create(instance.state.doc, start + map.map[4], start + map.map[8]))))
    const selection = instance.state.selection
    async function fill(color: string) {
      await act(async () => host.querySelector<HTMLButtonElement>('[aria-label="Действия ячейки"]')!.click())
      await act(async () => [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(item => item.textContent === 'Заливка ячейки')!.click())
      await act(async () => [...host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find(item => item.textContent === color)!.click())
    }
    await fill('Красный')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(instance.state.selection.eq(selection)).toBe(true)
    const expected = structuredClone(original)
    for (const cell of [...expected.content.rows[1].cells.slice(1), ...expected.content.rows[2].cells]) cell.props.backgroundColor = 'red'
    expect(onChange.mock.lastCall![0][1]).toEqual(expected)
    await act(async () => renderedTable()!.querySelector('td')!.dispatchEvent(new MouseEvent('mousemove', { bubbles: true })))
    await fill('Жёлтый')
    expected.content.rows[0].cells[0].props.backgroundColor = 'yellow'
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.lastCall![0][1]).toEqual(expected)
  })

  it.each([{ widths: [] }, { widths: [null, 180, null] }])('keeps rendered column widths fixed for $widths during typing', async ({ widths }) => {
    const original = table()
    original.content.columnWidths = widths
    const blocks = [createParagraph(firstId), original, createParagraph(lastId)]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="fixed-width" blocks={blocks} onChange={onChange} />))
    const expected = [120, widths[1] ?? 120, 120]
    const checkWidths = () => {
      expect([...renderedTable()!.querySelectorAll('col')].map(col => col.style.width)).toEqual(expected.map(width => `${width}px`))
      expect(renderedTable()!.style.width).toBe(`${expected.reduce((sum, width) => sum + width, 0)}px`)
    }
    checkWidths()
    await act(async () => editor().commands.insertContentAt(cellTextPosition(1, 1), 'longword'.repeat(60)))
    checkWidths()
    const saved = onChange.mock.lastCall![0]
    expect(saved[1].content.columnWidths).toEqual(widths)
    await act(async () => root.render(<TextBlockRedactor noteId="fixed-width-reopened" blocks={saved} />))
    checkWidths()
  })

  it('uses the row menu and commits a resize only on pointer release', async () => {
    mockTableGeometry()
    const blocks = [createParagraph(firstId, 'Before'), table(), createParagraph(lastId, 'After')]
    const onChange = vi.fn()
    const render = (editable: boolean) => act(async () => root.render(<TextBlockRedactor noteId="table-controls" blocks={blocks} editable={editable} onChange={onChange} />))
    await render(true)
    await act(async () => { editor().commands.setTextSelection(cellTextPosition(0, 0)) })
    for (const label of ['Действия строки', 'Действия столбца', 'Действия ячейки', 'Добавить строку', 'Добавить столбец']) {
      const button = host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
      expect(button.textContent).toBe('')
      const icon = button.querySelector('svg[aria-hidden="true"][focusable="false"]')!
      expect(icon.getAttribute('width')).toBe('16')
      expect(icon.getAttribute('height')).toBe('16')
    }
    const trigger = host.querySelector<HTMLButtonElement>('[aria-label="Действия строки"]')
    expect(trigger).not.toBeNull()
    await act(async () => editor().view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', altKey: true, bubbles: true, cancelable: true })))
    expect(host.querySelector('[aria-label="Действия таблицы"]')).not.toBeNull()
    await act(async () => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(host.querySelector('[aria-label="Действия таблицы"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    await act(async () => trigger?.click())
    const menu = host.querySelector('[aria-label="Действия таблицы"]')
    const below = Array.from(menu?.querySelectorAll('button') ?? []).find(button => button.textContent === 'Вставить строку ниже')
    expect(below).not.toBeUndefined()
    await act(async () => below?.click())
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(renderedTable()?.querySelectorAll('tr')).toHaveLength(4)
    const resize = host.querySelector<HTMLButtonElement>('[aria-label="Изменить ширину столбца"]')
    expect(resize).not.toBeNull()
    function pointer(target: EventTarget, name: string, clientX: number) {
      const event = new MouseEvent(name, { bubbles: true, cancelable: true, button: 0, clientX })
      Object.defineProperty(event, 'pointerId', { value: 1 })
      target.dispatchEvent(event)
    }
    await act(async () => { pointer(resize!, 'pointerdown', 220); pointer(document, 'pointermove', 260) })
    expect(onChange).toHaveBeenCalledTimes(1)
    await act(async () => { pointer(document, 'pointerup', 260) })
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.lastCall?.[0][1].content.columnWidths[0]).toBe(160)
    await act(async () => {
      pointer(host.querySelector('[aria-label="Изменить ширину столбца"]')!, 'pointerdown', 220)
      pointer(document, 'pointermove', 300)
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      pointer(document, 'pointerup', 300)
    })
    expect(onChange).toHaveBeenCalledTimes(2)
    await act(async () => {
      pointer(host.querySelector('[aria-label="Изменить ширину столбца"]')!, 'pointerdown', 220)
      pointer(document, 'pointermove', 300)
    })
    await render(false)
    await act(async () => pointer(document, 'pointerup', 300))
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(host.querySelector('[aria-label="Изменить ширину столбца"]')).toBeNull()
  })

  it('opens a server table with original geometry and leaves the source untouched', async () => {
    const source = [createParagraph(firstId, 'До'), { ...table(), noteId: 'n', position: 2, createdAt: 'server' }, createParagraph(lastId, 'После')]
    const original = structuredClone(source)
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="n" blocks={source} onInitialDocument={onInitialDocument} onChange={onChange} />))

    expect(renderedTable()).not.toBeNull()
    expect(renderedTable()?.querySelector('td[colspan="3"]')?.textContent).toBe('Заголовок')
    expect(renderedTable()?.querySelector('td[rowspan="2"]')?.textContent).toBe('Слева')
    expect(renderedTable()?.querySelectorAll('tr')[2].cells[0].textContent).toBe('Перенос\nстроки')
    expect(host.querySelector(`[data-block-id="${tableId}"]`)?.getAttribute('contenteditable')).not.toBe('false')
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith([createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')])
    expect(onChange).not.toHaveBeenCalled()
    expect(source).toEqual(original)
  })

  it('edits a merged cell and an empty cell while retaining the external table geometry', async () => {
    const source = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="edit-table-cells" blocks={source} onChange={onChange} />))

    await act(async () => {
      editor().commands.setTextSelection(cellTextPosition(1, 0) + 'Слева'.length)
      editor().commands.insertContent(' и справа')
    })
    const mergedEdit = structuredClone(table())
    mergedEdit.content.rows[1].cells[0].content = [{ type: 'text', text: 'Слева и справа', styles: {} }]
    expect(onChange.mock.lastCall?.[0]).toEqual([source[0], mergedEdit, source[2]])

    await act(async () => {
      editor().commands.setTextSelection(cellTextPosition(1, 2))
      editor().commands.insertContent('Новое')
    })
    const changed = onChange.mock.lastCall?.[0]
    expect(changed?.[1].type === 'table' && changed[1].content.rows[1].cells[2].content).toEqual([
      { type: 'text', text: 'Новое', styles: {} },
    ])
    expect(changed?.map(block => block.id)).toEqual([firstId, tableId, lastId])
    expect(changed?.[1].type === 'table' && changed[1].content.rows[1].cells[0].props).toMatchObject({ colspan: 1, rowspan: 2 })
  })

  it('stores a cell edit, PUTs the full table with its UUID, and reopens the delivered snapshot', async () => {
    const source = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="edit-delivery" blocks={source} storage={storage} deliver={deliver} />))
    await act(async () => {
      editor().commands.setTextSelection(cellTextPosition(1, 0) + 'Слева'.length)
      editor().commands.insertContent('!')
    })
    const changed = structuredClone(table())
    changed.content.rows[1].cells[0].content = [{ type: 'text', text: 'Слева!', styles: {} }]
    const snapshot = [source[0], changed, source[2]]
    expect(drafts.read('edit-delivery')[0].document).toEqual(snapshot)
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(tableId, { ...changed, noteId: 'edit-delivery' })
    expect(updateBlocksOperations).not.toHaveBeenCalled()

    await act(async () => root.render(<TextBlockRedactor noteId="reopened-table" blocks={snapshot} />))
    expect(renderedTable()?.querySelector('td[rowspan="2"]')?.textContent).toBe('Слева!')
    expect(renderedTable()?.querySelectorAll('tr')[2].cells[0].textContent).toBe('Перенос\nстроки')
  })

  it('pastes a URL as plain text and inserts a line break inside one cell without changing the grid', async () => {
    const source = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="cell-lines" blocks={source} onChange={onChange} />))
    const from = cellTextPosition(2, 0)
    const url = 'https://example.test'
    await paste('', { from, to: from + 'Перенос\nстроки'.length }, [], url)
    const afterPaste = onChange.mock.lastCall?.[0]
    expect(afterPaste?.[1].type === 'table' && afterPaste[1].content.rows[2].cells[0].content).toEqual([
      { type: 'text', text: url, styles: {} },
    ])

    await act(async () => {
      editor().view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }))
      editor().commands.insertContent('next')
    })
    const changed = onChange.mock.lastCall?.[0]
    expect(changed?.[1].type === 'table' && changed[1].content.rows[2].cells[0].content).toEqual([
      { type: 'text', text: `${url}\nnext`, styles: {} },
    ])
    expect(changed?.[1].type === 'table' && changed[1].content.rows.map(row => row.cells.length)).toEqual([1, 3, 2])
    expect(changed?.[0]).toEqual(source[0])
    expect(changed?.[2]).toEqual(source[2])
  })

  it('uses plain text from table HTML inside a cell and ignores a file-only cell paste', async () => {
    const source = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const upload = vi.fn(async () => ({ id: 'uploaded-file' }))
    const fileService = { upload: () => ({ result: upload() }), download: () => ({ result: Promise.resolve(new Blob()) }) }
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="cell-paste-routing" blocks={source} fileService={fileService} onChange={onChange} />))
    await paste('<table><tr><td>HTML</td></tr></table>', cellTextPosition(1, 2))
    const afterText = onChange.mock.lastCall?.[0]
    expect(afterText?.filter(block => block.type === 'table')).toHaveLength(1)
    expect(afterText?.[1].type === 'table' && afterText[1].content.rows[1].cells[2].content).toEqual([
      { type: 'text', text: 'plain fallback', styles: {} },
    ])

    const count = onChange.mock.calls.length
    await paste('', cellTextPosition(1, 2), [new File(['file'], 'document.txt', { type: 'text/plain' })], '')
    expect(onChange).toHaveBeenCalledTimes(count)
    expect(upload).not.toHaveBeenCalled()
    expect(host.querySelectorAll(`[data-block-id="${tableId}"]`)).toHaveLength(1)
  })

  it('drops an external file beside the table when the pointer hits a cell', async () => {
    const source = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const upload = vi.fn(async () => ({ id: 'uploaded-file' }))
    const fileService = { upload: () => ({ result: upload() }), download: () => ({ result: Promise.resolve(new Blob()) }) }
    const deliver = vi.fn(async () => undefined)
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="cell-file-drop" blocks={source} fileService={fileService} deliver={deliver} onChange={onChange} />))
    const instance = editor()
    const position = cellTextPosition(1, 0)
    const posAtCoords = vi.spyOn(instance.view, 'posAtCoords').mockReturnValue({ pos: position, inside: position, affinity: 0 })
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperties(drop, {
      dataTransfer: { value: {
        types: ['Files'], files: [new File(['file'], 'document.txt', { type: 'text/plain' })],
        dropEffect: 'none', getData: () => '',
      } },
      clientX: { value: 10 },
      clientY: { value: 10 },
    })
    await act(async () => {
      instance.view.dom.dispatchEvent(drop)
      await vi.waitFor(() => expect(onChange.mock.lastCall?.[0].some(block => block.type === 'file')).toBe(true))
    })
    posAtCoords.mockRestore()
    expect(onChange.mock.lastCall?.[0].map(block => block.type)).toEqual(['paragraph', 'table', 'file', 'paragraph'])
    expect(onChange.mock.lastCall?.[0][1]).toEqual(table())
  })

  it('keeps an emptied cell and its neighbors after Backspace at the cell boundary', async () => {
    const source = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="cell-backspace" blocks={source} onChange={onChange} />))
    const from = cellTextPosition(1, 1)
    await act(async () => {
      editor().commands.setTextSelection({ from, to: from + '12/08/2026'.length })
      editor().commands.deleteSelection()
      editor().view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }))
      editor().view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }))
    })
    const changed = onChange.mock.lastCall?.[0]
    expect(changed?.[1].type === 'table' && changed[1].content.rows[1].cells[1].content).toEqual([])
    expect(changed?.[1].type === 'table' && changed[1].content.rows[1].cells.map(cell => cell.props)).toEqual(table().content.rows[1].cells.map(cell => cell.props))
    expect(changed?.[0]).toEqual(source[0])
    expect(changed?.[2]).toEqual(source[2])
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it.each(['Backspace', 'Delete'])('selects the whole table before a separate %s press deletes it', async key => {
    const noteId = 'table-keyboard-deletion'
    const blocks = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const write = vi.spyOn(storage, 'setItem')
    const deliver = vi.fn(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, blocks, onChange, storage, deliver }} />))
    const { state, view } = editor()
    const tablePosition = state.doc.firstChild!.nodeSize
    const tableEnd = tablePosition + state.doc.child(1).nodeSize
    const press = (value: string, options: KeyboardEventInit = {}) => act(async () => {
      view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true, ...options }))
    })
    await act(async () => { editor().commands.setTextSelection(key === 'Backspace' ? tableEnd + 1 : tablePosition - 1) })
    await press(key)
    expect(editor().state.selection).toBeInstanceOf(NodeSelection)
    expect(renderedTable()?.parentElement?.classList.contains('ProseMirror-selectednode')).toBe(true)
    expect(renderedTable()?.querySelector('td[rowspan="2"]')?.textContent).toBe('Слева')
    await press(key, { repeat: true })
    expect(onChange).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()

    await press(key)
    expect(renderedTable()).toBeNull()
    expect(onChange).toHaveBeenCalledExactlyOnceWith([blocks[0], blocks[2]])
    expect(drafts.read(noteId)[0].document).toEqual([blocks[0], blocks[2]])
    expect(editor().state.selection.$from.parent.attrs.id).toBe(lastId)
    await press('z', { ctrlKey: true })
    expect(onChange).toHaveBeenLastCalledWith(blocks)
    expect(renderedTable()?.querySelector('td[rowspan="2"]')?.textContent).toBe('Слева')
  })

  it.each(['view mode', 'rejected transaction'])('reports unsuccessful table removal in %s', async reason => {
    const source = [createParagraph(firstId, 'Before'), table(), createParagraph(lastId, 'After')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="rejected-table-removal" blocks={source} editable={reason !== 'view mode'} onChange={onChange} />))
    const instance = editor()
    if (reason === 'rejected transaction') {
      await act(async () => { instance.registerPlugin(new Plugin({ filterTransaction: transaction => !transaction.docChanged })) })
    }
    const before = instance.state.doc
    await act(async () => { expect(removeBlock(instance.view, tableId)).toBe(false) })
    expect(instance.state.doc.eq(before)).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    if (reason === 'view mode') expect(host.querySelector('[aria-label="Открыть меню блока"]')).toBeNull()
  })

  it.each([undefined, lastId])('protects the active table from removal with metadata %s', async removalId => {
    const source = [createParagraph(firstId, 'Before'), table(), table(lastId)]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="protect-active-table" blocks={source} onChange={onChange} />))
    const instance = editor()
    const position = cellTextPosition(1, 1)
    await act(async () => { instance.commands.setTextSelection(position) })
    const before = instance.state.doc
    await act(async () => {
      const { state, view } = instance
      const start = state.doc.child(0).nodeSize
      const transaction = state.tr.delete(start, state.doc.content.size)
      if (removalId !== undefined) transaction.setMeta(removedBlockId, removalId)
      view.dispatch(transaction)
    })
    expect(instance.state.doc.eq(before)).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('rejects a raw text replacement across cells without changing the table or publishing a snapshot', async () => {
    const source = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="cross-cell-edit" blocks={source} onChange={onChange} />))
    const instance = editor()
    const before = instance.state.doc.toJSON()
    const from = cellTextPosition(1, 0) + 1
    const to = cellTextPosition(1, 1) + 2
    await act(async () => {
      instance.view.dispatch(instance.state.tr.insertText('replacement', from, to))
    })
    expect(instance.state.doc.toJSON()).toEqual(before)
    expect(onChange).not.toHaveBeenCalled()
    expect(renderedTable()?.querySelectorAll('tr')).toHaveLength(3)
    expect(renderedTable()?.querySelectorAll('tr')[1].cells).toHaveLength(3)
    expect(renderedTable()?.querySelector('td[rowspan="2"]')?.textContent).toBe('Слева')
    expect(renderedTable()?.querySelectorAll('tr')[1].cells[1].textContent).toBe('12/08/2026')
  })

  it('undoes a cell edit before delivery and restores the original table without a PUT', async () => {
    const source = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const storage = memoryStorage()
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="undo-table" blocks={source} storage={storage} deliver={deliver} onChange={onChange} />))
    await act(async () => {
      editor().commands.setTextSelection(cellTextPosition(1, 0) + 'Слева'.length)
      editor().commands.insertContent('!')
    })
    await act(async () => {
      editor().view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }))
    })
    expect(onChange).toHaveBeenLastCalledWith(source)
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(updateBlock).not.toHaveBeenCalled()
    expect(updateBlocksOperations).not.toHaveBeenCalled()
  })

  it('restores a table draft and delivers the full table as a CREATE', async () => {
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const formatted = table()
    formatted.content.headerRows = 1
    formatted.content.columnWidths = [null, 180, null]
    formatted.content.rows[0].cells[0].props.textColor = 'red'
    const restored = [createParagraph(firstId, 'До'), formatted, createParagraph(lastId, 'После')]
    drafts.open('draft-table').write(restored)
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const onInitialDocument = vi.fn()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="draft-table" blocks={[restored[0], restored[2]]} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} />))
    expect(renderedTable()).not.toBeNull()
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(restored)
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(updateBlock).not.toHaveBeenCalled()
    expect(updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId: 'draft-table', operations: [{ operation: 'CREATE', blocks: [formatted], position: { after: firstId, before: lastId } }],
    })
  })

  it('keeps the table in a delivered range and deletes it as one block', async () => {
    const source = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="table-range" blocks={source} storage={storage} deliver={deliver} onChange={onChange} />))

    const instance = editor()
    const tablePosition = instance.state.doc.child(0).nodeSize
    const lastPosition = tablePosition + instance.state.doc.child(1).nodeSize + 1
    await act(async () => {
      instance.view.dispatch(instance.state.tr.insertText('Правка ', lastPosition).insertText('Правка ', 1))
    })
    const changed = [createParagraph(firstId, 'Правка До'), table(), createParagraph(lastId, 'Правка После')]
    expect(drafts.read('table-range')[0].document).toEqual(changed)
    await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
    expect(updateBlock).not.toHaveBeenCalled()
    expect(updateBlocksOperations).toHaveBeenLastCalledWith({
      noteId: 'table-range',
      operations: [
        { operation: 'DELETE', ids: [firstId, tableId, lastId] },
        { operation: 'CREATE', blocks: changed, position: { after: null, before: null } },
      ],
    })

    await act(async () => {
      const position = instance.state.doc.child(0).nodeSize
      const click = new MouseEvent('click', { bubbles: true })
      Object.defineProperty(click, 'target', { value: host.querySelector(`[data-block-id="${tableId}"]`) })
      expect(instance.view.someProp('handleClickOn', handler => handler(
        instance.view, position, instance.state.doc.child(1), position, click, true,
      ))).toBe(true)
      expect(instance.state.selection).toBeInstanceOf(NodeSelection)
      expect((instance.state.selection as NodeSelection).node.type.name).toBe('table')
      instance.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }))
    })
    expect(onChange).toHaveBeenLastCalledWith([changed[0], changed[2]])
    expect(renderedTable()).toBeNull()
  })

  it('rejects an unsupported saved table without writing a draft', async () => {
    const invalid = structuredClone(table())
    invalid.content.rows[0].cells[0].content = [{ type: 'text', text: 'invalid', styles: { unknown: true } as never }]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    await expect(act(async () => root.render(<TextBlockRedactor noteId="invalid-table" blocks={[invalid]} storage={storage} />))).rejects.toThrow(/Блок 1|styles|ячейк/i)
    expect(drafts.read('invalid-table')).toEqual([])
  })

  it('pastes one table into an empty note and leaves a paragraph for continued typing', async () => {
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="paste-table" blocks={[]} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    textbox.focus()
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', { value: {
      getData: (type: string) => type === 'text/html' ? '<table><tr><td>A</td><td>B</td></tr></table>' : 'A\tB',
      files: [], items: [],
    } })
    await act(async () => { textbox.dispatchEvent(event) })
    const changed = onChange.mock.lastCall?.[0]
    expect(changed?.filter(block => block.type === 'table')).toHaveLength(1)
    const pasted = changed?.find(block => block.type === 'table')
    expect(pasted?.type).toBe('table')
    if (pasted?.type !== 'table') return
    expect(version(pasted.id)).toBe(7)
    expect(pasted.content.rows[0].cells.map(cell => cell.content.map(part => part.type === 'text' ? part.text : '').join(''))).toEqual(['A', 'B'])
    expect(changed?.at(-1)?.type).toBe('paragraph')

    const instance = editor()
    expect(instance.state.selection.$from.parent.type.name).toBe('paragraph')
    await act(async () => { instance.commands.insertContent('Продолжение') })
    expect(onChange.mock.lastCall?.[0]).toMatchObject([
      pasted,
      { type: 'paragraph', content: [{ text: 'Продолжение' }] },
    ])
  })

  it('passes a clipped cell-less table to ordinary paste and still publishes the next edit', async () => {
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="cell-less-table" blocks={[]} onChange={onChange} />))
    await paste(`<table>${'<tr></tr>'.repeat(50)}<tr><td>Lost</td></tr></table>`)
    expect(onChange.mock.lastCall?.[0].some(block => block.type === 'table')).not.toBe(true)
    expect(host.querySelector('[role="textbox"]')?.textContent).toContain('plain fallback')

    await act(async () => { editor().commands.insertContent(' edited') })
    const changed = onChange.mock.lastCall?.[0]
    expect(changed?.some(block => block.type === 'table')).toBe(false)
    expect(changed?.at(-1)).toMatchObject({ type: 'paragraph', content: [{ text: 'plain fallback edited' }] })
  })

  it('replaces selected text with a table and reports independent clipping', async () => {
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const text = 'До лишнее После'
    await act(async () => root.render(<TextBlockRedactor noteId="middle-table" blocks={[createParagraph(firstId, text)]} onChange={onChange} />))
    const html = `<table>${Array.from({ length: 70 }, (_, row) => `<tr>${Array.from({ length: 4 }, (_, column) => `<td>${row}:${column}</td>`).join('')}</tr>`).join('')}</table>`
    await paste(html, { from: text.indexOf(' ') + 1, to: text.indexOf('После') + 1 })
    const changed = onChange.mock.lastCall?.[0]
    expect(changed?.map(block => block.type)).toEqual(['paragraph', 'table', 'paragraph'])
    expect(changed?.[0]).toMatchObject({ content: [{ text: 'До' }] })
    expect(changed?.[2]).toMatchObject({ content: [{ text: 'После' }] })
    expect(changed?.[1].type === 'table' && changed[1].content.rows).toHaveLength(50)
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Вставлено 50 × 4 из 70 × 4')
  })

  it('inserts fifty real empty rows and reports the source width below the retained limit', async () => {
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="empty-table-rows" blocks={[]} onChange={onChange} />))
    const html = `<table>${'<tr><td></td></tr>'.repeat(50)}<tr><td>A</td><td>B</td><td>C</td></tr></table>`
    await paste(html)
    const pasted = onChange.mock.lastCall?.[0].find(block => block.type === 'table')
    expect(pasted?.type === 'table' && pasted.content.rows).toHaveLength(50)
    expect(pasted?.type === 'table' && pasted.content.rows.every(row => row.cells.length === 1 && row.cells[0].content.length === 0)).toBe(true)
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Вставлено 50 × 1 из 51 × 3')
  })

  it('prefers a standalone table over its image preview and keeps ordinary file paste available', async () => {
    const upload = vi.fn(async () => ({ id: 'file-123' }))
    const fileService = { upload: () => ({ result: upload() }), download: () => ({ result: Promise.resolve(new Blob()) }) }
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const deliver = vi.fn(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="paste-priority" blocks={[]} fileService={fileService} deliver={deliver} onChange={onChange} />))
    await paste('<table><tr><td>Таблица</td></tr></table>', undefined, [new File(['image'], 'preview.png', { type: 'image/png' })])
    expect(onChange.mock.lastCall?.[0].filter(block => block.type === 'table')).toHaveLength(1)
    expect(onChange.mock.lastCall?.[0].filter(block => block.type === 'image')).toHaveLength(0)
    expect(upload).not.toHaveBeenCalled()

    await paste('<table><tr><td>Не вставляется</td></tr></table>', undefined, [new File(['file'], 'ordinary.txt', { type: 'text/plain' })])
    await act(async () => {
      await vi.waitFor(() => expect(onChange.mock.lastCall?.[0].some(block => block.type === 'file')).toBe(true))
    })
    expect(onChange.mock.lastCall?.[0].filter(block => block.type === 'table')).toHaveLength(1)
  })
})
