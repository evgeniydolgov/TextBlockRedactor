// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ParagraphBlock } from '../../editor'
import { createDocumentTransfer, createLocalDraftStore, createRestDelivery } from '../../transfer'
import { TextBlockRedactor } from '../TextBlockRedactor'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'

function paragraph(id: string, text: string): ParagraphBlock {
  return {
    id, type: 'paragraph',
    props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
    content: text ? [{ type: 'text', text, styles: {} }] : [],
    children: [],
  }
}

let host: HTMLDivElement
let root: Root

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.localStorage.clear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
  delete (Range.prototype as Partial<Range>).getClientRects
  delete (Range.prototype as Partial<Range>).getBoundingClientRect
})

function renderedParagraphs() {
  return [...host.querySelectorAll<HTMLElement>('[role="textbox"] > p')].map(element => ({
    id: element.getAttribute('data-block-id'), text: element.textContent,
  }))
}

const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }

function prepareSelection() {
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ length: 1, item: () => rect, 0: rect }) })
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect })
}

async function selectParagraph(index: number) {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  const element = textbox.querySelectorAll('p')[index]
  textbox.focus()
  const range = document.createRange()
  range.selectNodeContents(element)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
  await act(async () => { textbox.dispatchEvent(new Event('mouseup', { bubbles: true })) })
  return textbox
}

async function pasteIntoParagraph(index: number, text: string) {
  const textbox = await selectParagraph(index)
  const paste = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(paste, 'clipboardData', { value: { getData: (type: string) => type === 'text/plain' ? text : '' } })
  await act(async () => { textbox.dispatchEvent(paste) })
}

async function flushDebounce() {
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
}

describe('TextBlockRedactor', () => {
  it('mounts the real text editor with multiple paragraphs and an empty paragraph', async () => {
    const source = { document: [paragraph(firstId, 'Привет'), paragraph(secondId, ''), paragraph(thirdId, 'Мир')] }
    await act(async () => root.render(<TextBlockRedactor editor={source} />))
    expect(renderedParagraphs()).toEqual([
      { id: firstId, text: 'Привет' }, { id: secondId, text: '' }, { id: thirdId, text: 'Мир' },
    ])
  })

  it('shows one editable paragraph for an empty source without writing into it', async () => {
    const source = { document: [] }
    await act(async () => root.render(<TextBlockRedactor editor={source} />))
    expect(renderedParagraphs()).toHaveLength(1)
    expect(renderedParagraphs()[0].text).toBe('')
    expect(source.document).toEqual([])
  })

  it('holds its mount snapshot on rerender and reads a new note after key remount', async () => {
    const source = { document: [paragraph(firstId, 'Первая')] }
    await act(async () => root.render(<TextBlockRedactor key="one" editor={source} />))
    source.document = [paragraph(secondId, 'Изменено позже')]
    await act(async () => root.render(<TextBlockRedactor key="one" editor={source} />))
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Первая' }])

    await act(async () => root.render(<TextBlockRedactor key="two" editor={source} />))
    expect(renderedParagraphs()).toEqual([{ id: secondId, text: 'Изменено позже' }])
  })

  it('keeps a local paste away from source data, commands, and application callback', async () => {
    const source = {
      document: [paragraph(firstId, 'Начало')],
      insertBlocks: vi.fn(),
      onChangeNote: vi.fn(),
    }
    const original = structuredClone(source.document)
    await act(async () => root.render(<TextBlockRedactor editor={source} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    prepareSelection()
    textbox.focus()
    const paste = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', { value: { getData: (type: string) => type === 'text/plain' ? ' локально' : '' } })
    await act(async () => { textbox.dispatchEvent(paste) })

    expect(renderedParagraphs()).toEqual([{ id: firstId, text: ' локальноНачало' }])
    expect(source.document).toEqual(original)
    expect(source.insertBlocks).not.toHaveBeenCalled()
    expect(source.onChangeNote).not.toHaveBeenCalled()
    expect(window.localStorage.length).toBe(0)
  })

  it('only publishes changes after an edit, with current paragraph IDs and order', async () => {
    const source = { document: [paragraph(firstId, 'Первый'), paragraph(secondId, 'Второй')] }
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor editor={source} onChange={onChange} />))
    expect(onChange).not.toHaveBeenCalled()

    await selectParagraph(1)
    expect(onChange).not.toHaveBeenCalled()
    await pasteIntoParagraph(1, 'Новый')

    expect(renderedParagraphs()).toEqual([
      { id: firstId, text: 'Первый' }, { id: secondId, text: 'Новый' },
    ])
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.lastCall?.[0]).toEqual([
      paragraph(firstId, 'Первый'), paragraph(secondId, 'Новый'),
    ])
    expect(source.document).toEqual([paragraph(firstId, 'Первый'), paragraph(secondId, 'Второй')])
  })

  it('creates the editor-assigned paragraph from an empty server document after the pause', async () => {
    const source = { document: [] }
    const drafts = createLocalDraftStore(window.localStorage)
    const priorDraft = [paragraph(firstId, 'Привет')]
    drafts.open('empty-note').write(priorDraft)
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const transfer = createDocumentTransfer({
      noteId: 'empty-note', confirmed: [],
      drafts,
      deliver: createRestDelivery({ updateBlock, updateBlocksOperations }),
      onIssue: vi.fn(),
    })
    prepareSelection()
    try {
      await act(async () => root.render(<TextBlockRedactor editor={source} onChange={transfer.update} />))
      const editorId = renderedParagraphs()[0].id
      expect(editorId).toBeTruthy()
      expect(updateBlocksOperations).not.toHaveBeenCalled()
      expect(renderedParagraphs()).toEqual([{ id: editorId, text: '' }])
      expect(drafts.read('empty-note').map(entry => entry.document)).toEqual([priorDraft])
      expect(window.localStorage.length).toBe(1)
      await selectParagraph(0)
      expect(window.localStorage.length).toBe(1)
      vi.useFakeTimers()

      await pasteIntoParagraph(0, 'Первый текст')
      expect(renderedParagraphs()).toEqual([{ id: editorId, text: 'Первый текст' }])
      expect(drafts.read('empty-note').map(entry => entry.document)).toEqual([[
        paragraph(editorId!, 'Первый текст'),
      ]])
      expect(window.localStorage.length).toBe(1)
      expect(updateBlocksOperations).not.toHaveBeenCalled()
      await flushDebounce()

      expect(updateBlock).not.toHaveBeenCalled()
      expect(updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
        noteId: 'empty-note',
        operations: [{
          operation: 'CREATE',
          blocks: [paragraph(editorId!, 'Первый текст')],
          position: { after: null, before: null },
        }],
      })
      expect(source.document).toEqual([])
    } finally {
      transfer.close()
    }
  })

  it('sends one replacement for edits to blocks 2 and 6 and keeps typing during its response', async () => {
    const ids = Array.from({ length: 10 }, (_, index) =>
      `019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`)
    const original = ids.map((id, index) => paragraph(id, `Текст ${index + 1}`))
    const source = { document: structuredClone(original) }
    let resolveRequest!: () => void
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(() => new Promise<void>(resolve => { resolveRequest = resolve }))
    const transfer = createDocumentTransfer({
      noteId: 'ten-blocks', confirmed: original,
      drafts: createLocalDraftStore(window.localStorage),
      deliver: createRestDelivery({ updateBlock, updateBlocksOperations }),
      onIssue: vi.fn(),
    })
    prepareSelection()
    try {
      await act(async () => root.render(<TextBlockRedactor editor={source} onChange={transfer.update} />))
      vi.useFakeTimers()
      await pasteIntoParagraph(1, 'Новый 2')
      await pasteIntoParagraph(5, 'Новый 6')
      expect(updateBlocksOperations).not.toHaveBeenCalled()
      await flushDebounce()

      const changed = structuredClone(original)
      changed[1] = paragraph(ids[1], 'Новый 2')
      changed[5] = paragraph(ids[5], 'Новый 6')
      expect(updateBlock).not.toHaveBeenCalled()
      expect(updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
        noteId: 'ten-blocks',
        operations: [
          { operation: 'DELETE', ids: ids.slice(1, 6) },
          { operation: 'CREATE', blocks: changed.slice(1, 6), position: { after: ids[0], before: ids[6] } },
        ],
      })

      await pasteIntoParagraph(5, 'Ещё новее')
      expect(renderedParagraphs()[5]).toEqual({ id: ids[5], text: 'Ещё новее' })
      expect(updateBlocksOperations).toHaveBeenCalledTimes(1)
      await act(async () => { resolveRequest(); await Promise.resolve() })
      expect(renderedParagraphs()[5]).toEqual({ id: ids[5], text: 'Ещё новее' })
      expect(source.document).toEqual(original)
    } finally {
      transfer.close()
    }
  })
})
