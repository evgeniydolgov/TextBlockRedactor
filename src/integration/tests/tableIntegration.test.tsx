// @vitest-environment jsdom

import { act } from 'react'
import type { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { version } from 'uuid'
import type { NoteDocument } from '../../editor'
import { createParagraph } from '../../editor/model/noteDocument'
import { table, tableId } from '../../editor/table/tests/tableFixture'
import { createLocalDraftStore, createRestDelivery } from '../../transfer'
import { memoryStorage } from '../../demo/memoryStorage'
import { TextBlockRedactor } from '../TextBlockRedactor'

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
    mergedEdit.content.rows[1].cells[0].content[0].text = 'Слева и справа'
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
    changed.content.rows[1].cells[0].content[0].text = 'Слева!'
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
      editor().view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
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
    const restored = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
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
      noteId: 'draft-table', operations: [{ operation: 'CREATE', blocks: [table()], position: { after: firstId, before: lastId } }],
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
    invalid.content.rows[0].cells[0].content[0].styles = { bold: true } as never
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
    expect(pasted.content.rows[0].cells.map(cell => cell.content.map(part => part.text).join(''))).toEqual(['A', 'B'])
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
