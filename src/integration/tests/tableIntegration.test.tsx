// @vitest-environment jsdom

import { act } from 'react'
import type { Editor } from '@tiptap/core'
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

async function paste(html: string, selection?: number | { from: number; to: number }, files: File[] = []) {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  textbox.focus()
  if (selection !== undefined) {
    await act(async () => { editor().commands.setTextSelection(selection) })
  }
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: {
    getData: (type: string) => type === 'text/html' ? html : type === 'text/plain' ? 'plain fallback' : '',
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
    expect(host.querySelector(`[data-block-id="${tableId}"]`)?.getAttribute('contenteditable')).toBe('false')
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith([createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')])
    expect(onChange).not.toHaveBeenCalled()
    expect(source).toEqual(original)
  })

  it('restores a table draft and delivers the full table as a CREATE', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    const restored = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    drafts.open('draft-table').write(restored)
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const onInitialDocument = vi.fn()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="draft-table" blocks={[restored[0], restored[2]]} drafts={drafts} deliver={deliver} onInitialDocument={onInitialDocument} />))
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
    const drafts = createLocalDraftStore(memoryStorage())
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="table-range" blocks={source} drafts={drafts} deliver={deliver} onChange={onChange} />))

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
      instance.commands.setNodeSelection(instance.state.doc.child(0).nodeSize)
      instance.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }))
    })
    expect(onChange).toHaveBeenLastCalledWith([changed[0], changed[2]])
    expect(renderedTable()).toBeNull()
  })

  it('rejects an unsupported saved table without writing a draft', async () => {
    const invalid = structuredClone(table())
    invalid.content.rows[0].cells[0].content[0].styles = { bold: true } as never
    const drafts = createLocalDraftStore(memoryStorage())
    await expect(act(async () => root.render(<TextBlockRedactor noteId="invalid-table" blocks={[invalid]} drafts={drafts} />))).rejects.toThrow(/Блок 1|styles|ячейк/i)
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
