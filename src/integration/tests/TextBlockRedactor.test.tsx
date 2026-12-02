// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ParagraphBlock } from '../../editor'
import { createLocalDraftStore, createRestDelivery, DeliveryRejected, type DraftStore } from '../../transfer'
import { memoryStorage } from '../../demo/memoryStorage'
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
    await act(async () => root.render(<TextBlockRedactor noteId="first" editor={source} />))
    expect(renderedParagraphs()).toEqual([
      { id: firstId, text: 'Привет' }, { id: secondId, text: '' }, { id: thirdId, text: 'Мир' },
    ])
  })

  it('shows one editable paragraph for an empty source without writing into it', async () => {
    const source = { document: [] }
    await act(async () => root.render(<TextBlockRedactor noteId="empty" editor={source} />))
    expect(renderedParagraphs()).toHaveLength(1)
    expect(renderedParagraphs()[0].text).toBe('')
    expect(source.document).toEqual([])
  })

  it('holds its mount snapshot on rerender and reads another note without an external key', async () => {
    const source = { document: [paragraph(firstId, 'Первая')] }
    await act(async () => root.render(<TextBlockRedactor noteId="one" editor={source} />))
    source.document = [paragraph(secondId, 'Изменено позже')]
    await act(async () => root.render(<TextBlockRedactor noteId="one" editor={source} />))
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Первая' }])

    await act(async () => root.render(<TextBlockRedactor noteId="two" editor={source} />))
    expect(renderedParagraphs()).toEqual([{ id: secondId, text: 'Изменено позже' }])
    expect(source.document).toEqual([paragraph(secondId, 'Изменено позже')])
  })

  it('keeps a local paste away from source data, commands, and application callback', async () => {
    const source = {
      document: [paragraph(firstId, 'Начало')],
      insertBlocks: vi.fn(),
      onChangeNote: vi.fn(),
    }
    const original = structuredClone(source.document)
    await act(async () => root.render(<TextBlockRedactor noteId="local" editor={source} />))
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
    await act(async () => root.render(<TextBlockRedactor noteId="changes" editor={source} onChange={onChange} />))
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
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    prepareSelection()
    {
      await act(async () => root.render(<TextBlockRedactor noteId="empty-note" editor={source} drafts={drafts} deliver={deliver} />))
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
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    prepareSelection()
    {
      await act(async () => root.render(<TextBlockRedactor noteId="ten-blocks" editor={source} drafts={createLocalDraftStore(window.localStorage)} deliver={deliver} />))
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
    }
  })

  it('uses browser storage by default and does not save or notify on open or cursor movement', async () => {
    const source = { document: [paragraph(firstId, 'Исходный')] }
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="browser" editor={source} deliver={deliver} onChange={onChange} />))
    expect(window.localStorage.length).toBe(0)
    await selectParagraph(0)
    expect(window.localStorage.length).toBe(0)
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()

    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'Правка')
    expect(onChange).toHaveBeenCalledExactlyOnceWith([paragraph(firstId, 'Правка')])
    expect(createLocalDraftStore(window.localStorage).read('browser')[0].document).toEqual([paragraph(firstId, 'Правка')])
    expect(deliver).not.toHaveBeenCalled()
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('browser', { kind: 'edit', block: paragraph(firstId, 'Правка') })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(source.document).toEqual([paragraph(firstId, 'Исходный')])
  })

  it('uses injected drafts ahead of browser storage and cancels a pending send on note switch and unmount', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    const deliver = vi.fn(async () => {})
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="one" editor={{ document: [paragraph(firstId, 'Один')] }} drafts={drafts} deliver={deliver} />))
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'Правка один')
    expect(drafts.read('one')[0].document).toEqual([paragraph(firstId, 'Правка один')])
    expect(window.localStorage.length).toBe(0)

    await act(async () => root.render(<TextBlockRedactor noteId="two" editor={{ document: [paragraph(secondId, 'Два')] }} drafts={drafts} deliver={deliver} />))
    expect(renderedParagraphs()).toEqual([{ id: secondId, text: 'Два' }])
    await flushDebounce()
    expect(deliver).not.toHaveBeenCalled()
    await pasteIntoParagraph(0, 'Правка два')
    expect(drafts.read('two')[0].document).toEqual([paragraph(secondId, 'Правка два')])
    await act(async () => root.unmount())
    root = createRoot(host)
    await flushDebounce()
    expect(deliver).not.toHaveBeenCalled()
    expect(window.localStorage.length).toBe(0)
  })

  it('ignores a late confirmation from the closed note while the new note keeps its draft', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    let confirmOld!: () => void
    const deliver = vi.fn((noteId: string) => noteId === 'old'
      ? new Promise<void>(resolve => { confirmOld = resolve })
      : Promise.resolve())
    const onChange = vi.fn()
    const onIssue = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="old" editor={{ document: [paragraph(firstId, 'Старый')] }} drafts={drafts} deliver={deliver} onChange={onChange} onIssue={onIssue} />))
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'Отправлено')
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('old', { kind: 'edit', block: paragraph(firstId, 'Отправлено') })

    await act(async () => root.render(<TextBlockRedactor noteId="new" editor={{ document: [paragraph(secondId, 'Новый')] }} drafts={drafts} deliver={deliver} onChange={onChange} onIssue={onIssue} />))
    await pasteIntoParagraph(0, 'Новая правка')
    const newDraft = [paragraph(secondId, 'Новая правка')]
    expect(drafts.read('new')[0].document).toEqual(newDraft)
    await act(async () => { confirmOld(); await Promise.resolve() })
    expect(drafts.read('new')[0].document).toEqual(newDraft)
    expect(drafts.read('old')[0].document).toEqual([paragraph(firstId, 'Отправлено')])
    expect(renderedParagraphs()).toEqual([{ id: secondId, text: 'Новая правка' }])
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onIssue).not.toHaveBeenCalled()
    await flushDebounce()
    expect(deliver).toHaveBeenNthCalledWith(2, 'new', { kind: 'edit', block: paragraph(secondId, 'Новая правка') })
  })

  it('forwards the original storage error without interrupting editing or delivery', async () => {
    const failure = new Error('storage denied')
    const drafts: DraftStore = {
      open: () => ({ write: () => { throw failure }, clear: () => {} }),
      read: () => [],
    }
    const deliver = vi.fn(async () => {})
    const onIssue = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="storage" editor={{ document: [paragraph(firstId, 'До')] }} drafts={drafts} deliver={deliver} onIssue={onIssue} />))
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'После')
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'После' }])
    expect(onIssue).toHaveBeenCalledExactlyOnceWith({ kind: 'storage', error: failure })
    expect(onIssue.mock.calls[0][0].error).toBe(failure)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['rejected', new DeliveryRejected('not applied')],
    ['reconcile', new Error('unknown outcome')],
  ] as const)('forwards the original %s delivery error', async (kind, failure) => {
    const deliver = vi.fn(async () => { throw failure })
    const onIssue = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="failure" editor={{ document: [paragraph(firstId, 'До')] }} deliver={deliver} onIssue={onIssue} />))
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'После')
    await flushDebounce()
    expect(onIssue).toHaveBeenCalledExactlyOnceWith({ kind, error: failure })
    expect(onIssue.mock.calls[0][0].error).toBe(failure)
  })
})
