// @vitest-environment jsdom

import { StrictMode, act } from 'react'
import type { Editor } from '@tiptap/core'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { validate, version } from 'uuid'
import type { NoteDocument, ParagraphBlock } from '../../src/TextBlockEditor/editor'
import { paragraphText } from '../../src/TextBlockEditor/editor/paragraph/model'
import { exampleNotes } from '../../src/demo/exampleNotes'
import type { BlocksClient } from '../../src/TextBlockEditor/transfer/restDelivery'
import App from '../../src/App'

const deliveryCalls = vi.hoisted(() => ({ record: vi.fn() }))

vi.mock('../../src/TextBlockEditor/transfer', async importOriginal => {
  const actual = await importOriginal<typeof import('../../src/TextBlockEditor/transfer')>()
  return {
    ...actual,
    createRestDelivery: (client: BlocksClient) => actual.createRestDelivery({
      async updateBlock(id, body) {
        deliveryCalls.record('PUT', id, body)
        return client.updateBlock(id, body)
      },
      async updateBlocksOperations(body) {
        deliveryCalls.record('POST', '/blocks/operations', body)
        return client.updateBlocksOperations(body)
      },
    }),
  }
})

let host: HTMLDivElement
let root: Root
const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  deliveryCalls.record.mockClear()
  window.localStorage.clear()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  Object.defineProperty(Range.prototype, 'getClientRects', {
    configurable: true, value: () => ({ length: 1, item: () => rect, 0: rect }),
  })
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect })
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete (Range.prototype as Partial<Range>).getClientRects
  delete (Range.prototype as Partial<Range>).getBoundingClientRect
})

async function renderApp(strict = false) {
  await act(async () => root.render(strict ? <StrictMode><App /></StrictMode> : <App />))
  vi.useFakeTimers()
}

function preview() {
  const heading = host.querySelector('#document-preview-title')
  expect(heading?.textContent).toBe('Документ')
  return JSON.parse(heading!.closest('section')!.querySelector('pre')!.textContent!) as NoteDocument
}

function asParagraph(block: NoteDocument[number]): ParagraphBlock {
  if (block.type !== 'paragraph') throw new Error('Expected a paragraph in the paragraph demo')
  return block
}

function requestPanel() {
  const heading = host.querySelector('#request-preview-title')
  expect(heading?.textContent).toBe('Последний запрос после паузы')
  const section = heading!.closest('section')!
  expect(section.previousElementSibling).toBe(host.querySelector('#document-preview-title')!.closest('section'))
  return section
}

function request() {
  const panel = requestPanel()
  return { methodAndPath: panel.querySelector('code')?.textContent, body: JSON.parse(panel.querySelector('pre')!.textContent!) }
}

function expectNoRequest() {
  expect(requestPanel().textContent).toContain('Запросов пока нет')
  expect(requestPanel().querySelector('pre')).toBeNull()
}

function paragraphs() {
  return [...host.querySelectorAll<HTMLElement>('[role="textbox"] > p')].map(element => ({
    id: element.getAttribute('data-block-id'), text: element.textContent,
  }))
}

async function selectNote(id: string) {
  const example = exampleNotes.find(item => item.id === id)!
  const button = [...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="Пример заметки"] button')]
    .find(element => element.textContent === example.label)!
  await act(async () => button.click())
  expect(button.getAttribute('aria-pressed')).toBe('true')
}

async function pasteIntoParagraph(index: number, text: string) {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  const paragraph = textbox.querySelectorAll('p')[index]
  textbox.focus()
  const range = document.createRange()
  range.selectNodeContents(paragraph)
  const selection = window.getSelection()!
  selection.removeAllRanges()
  selection.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
  await act(async () => { textbox.dispatchEvent(new Event('mouseup', { bubbles: true })) })
  const paste = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(paste, 'clipboardData', {
    value: { getData: (type: string) => type === 'text/plain' ? text : '' },
  })
  await act(async () => { textbox.dispatchEvent(paste) })
}

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

describe('unified editor demo', () => {
  it('switches the formatting toolbar from outside the editor without resending the current document', async () => {
    await renderApp()
    await pasteIntoParagraph(0, 'Правка')
    await advance(1000)
    const snapshot = preview()
    const sent = request()
    const textbox = host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
    const toggle = host.querySelector<HTMLSelectElement>('select[aria-label="Панель форматирования"]')!
    expect(toggle.closest('[data-tbr-theme]')).toBeNull()
    expect(toggle.value).toBe('header')
    await act(async () => textbox.editor.commands.setTextSelection({ from: 1, to: 4 }))
    const selection = textbox.editor.state.selection
    const changeMode = (mode: string) => act(async () => {
      toggle.focus()
      toggle.value = mode
      toggle.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await changeMode('floating')
    expect(host.querySelector('[data-tbr-menu-view="header"]')).toBeNull()
    await act(async () => textbox.editor.view.focus())
    expect(host.querySelector('[data-tbr-menu-view="floating"]')).not.toBeNull()
    await changeMode('header')
    expect(host.querySelector('[data-tbr-menu-view="header"]')).not.toBeNull()
    expect(host.querySelector('[role="textbox"]')).toBe(textbox)
    expect(textbox.editor.state.selection.eq(selection)).toBe(true)
    expect(preview()).toEqual(snapshot)
    await advance(1000)
    expect(request()).toEqual(sent)
    expect(deliveryCalls.record).toHaveBeenCalledTimes(1)
  })

  it('shows one real editor and the selected note source, using memory drafts', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const removeItem = vi.spyOn(Storage.prototype, 'removeItem')
    await renderApp()
    const initial: NoteDocument = [
      {
        id: '019f0000-0000-7000-8000-000000000001',
        type: 'paragraph',
        props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
        content: [{ type: 'text', text: 'Текст из массива блоков.', styles: {} }],
        children: [],
      },
      {
        id: '019f0000-0000-7000-8000-000000000003',
        type: 'paragraph',
        props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
        content: [{ type: 'text', text: '', styles: {} }],
        children: [],
      },
      {
        id: '019f0000-0000-7000-8000-000000000002',
        type: 'paragraph',
        props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
        content: [{ type: 'text', text: 'Enter разделяет абзац, Backspace объединяет.', styles: {} }],
        children: [],
      },
    ]
    expect(host.querySelectorAll('[role="textbox"][aria-label="Текст заметки"]')).toHaveLength(1)
    const surface = host.querySelector('[aria-label="Демонстрация редактора"]')!
    const workspace = surface.parentElement!
    expect(workspace.querySelector('header')).not.toBeNull()
    expect(workspace.querySelector('[aria-label="Настройки демонстрации"]')).toBe(surface.previousElementSibling)
    expect(workspace.nextElementSibling).toBe(host.querySelector('#document-preview-title')!.closest('section'))
    expect(preview()).toEqual(initial)
    expect(paragraphs()).toEqual(initial.map(block => ({ id: block.id, text: paragraphText(asParagraph(block)) })))
    expectNoRequest()
    await pasteIntoParagraph(0, 'Изменённый абзац')
    expect(asParagraph(preview()[0]).content).toEqual([{ type: 'text', text: 'Изменённый абзац', styles: {} }])
    expect(setItem).not.toHaveBeenCalled()
    expect(removeItem).not.toHaveBeenCalled()
    expect(window.localStorage.length).toBe(0)
  })

  it('waits 1000 ms after the latest edit before showing PUT with the complete current block', async () => {
    await renderApp()
    await pasteIntoParagraph(0, 'Первая правка')
    expect(paragraphText(asParagraph(preview()[0]))).toBe('Первая правка')
    await advance(600)
    await pasteIntoParagraph(0, 'Последняя правка')
    expect(paragraphText(asParagraph(preview()[0]))).toBe('Последняя правка')
    await advance(999)
    expectNoRequest()
    await advance(1)
    const latest = preview()
    const confirmedRequest = { methodAndPath: `PUT /blocks/${latest[0].id}`, body: { ...latest[0], noteId: 'paragraphs' } }
    expect(request()).toEqual(confirmedRequest)
    expect(deliveryCalls.record).toHaveBeenCalledTimes(1)

    await pasteIntoParagraph(0, 'Промежуточная правка')
    expect(request()).toEqual(confirmedRequest)
    await pasteIntoParagraph(0, 'Последняя правка')
    await advance(1000)
    expect(request()).toEqual(confirmedRequest)
    expect(deliveryCalls.record).toHaveBeenCalledTimes(1)
  })

  it('shows POST for a new paragraph in the empty note', async () => {
    await renderApp()
    await selectNote('empty')
    expect(preview()).toEqual([])
    expect(paragraphs()).toHaveLength(1)
    const emptyParagraphId = paragraphs()[0].id!
    expect(validate(emptyParagraphId) && version(emptyParagraphId) === 7).toBe(true)
    expectNoRequest()
    await pasteIntoParagraph(0, 'Новый абзац')
    const current = preview()
    expect(current).toHaveLength(1)
    expect(current[0].id).toBe(emptyParagraphId)
    expect(paragraphText(asParagraph(current[0]))).toBe('Новый абзац')
    await advance(999)
    expectNoRequest()
    await advance(1)
    expect(request()).toEqual({
      methodAndPath: 'POST /blocks/operations',
      body: { noteId: 'empty', operations: [
        { operation: 'CREATE', blocks: current, position: { after: null, before: null } },
      ] },
    })
    expect(deliveryCalls.record).toHaveBeenCalledTimes(1)
    expect((request().body as { operations: { blocks: NoteDocument }[] }).operations[0].blocks[0].id).toBe(emptyParagraphId)

    await pasteIntoParagraph(0, 'После подтверждения')
    expect(request().methodAndPath).toBe('POST /blocks/operations')
    await advance(1000)
    expect(request()).toEqual({
      methodAndPath: `PUT /blocks/${current[0].id}`,
      body: { ...preview()[0], noteId: 'empty' },
    })
    expect(deliveryCalls.record).toHaveBeenCalledTimes(2)
  })

  it('resets both panels on selection and cancels the previous note pending request', async () => {
    await renderApp()
    await pasteIntoParagraph(0, 'Неотправленная правка')
    await advance(500)
    await selectNote('another')
    const another: NoteDocument = [{
      id: '019f0000-0000-7000-8000-000000000004',
      type: 'paragraph',
      props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
      content: [{ type: 'text', text: 'Текст другой заметки.', styles: {} }],
      children: [],
    }]
    expect(host.querySelectorAll('[role="textbox"][aria-label="Текст заметки"]')).toHaveLength(1)
    expect(paragraphs()).toEqual([{ id: another[0].id, text: 'Текст другой заметки.' }])
    expect(preview()).toEqual(another)
    expectNoRequest()
    await advance(1000)
    expectNoRequest()
    expect(deliveryCalls.record).not.toHaveBeenCalled()
    await pasteIntoParagraph(0, 'Правка другой заметки')
    await advance(1000)
    expect(request()).toEqual({ methodAndPath: `PUT /blocks/${another[0].id}`, body: { ...preview()[0], noteId: 'another' } })
    await selectNote('paragraphs')
    expect(preview().map(block => paragraphText(asParagraph(block)))).toEqual([
      'Неотправленная правка', '', 'Enter разделяет абзац, Backspace объединяет.',
    ])
    expectNoRequest()
    await advance(1000)
    expect(request()).toEqual({
      methodAndPath: `PUT /blocks/${preview()[0].id}`,
      body: { ...preview()[0], noteId: 'paragraphs' },
    })
  })

  it('does not duplicate a request under StrictMode effect replay', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    await renderApp(true)
    expectNoRequest()
    expect(setItem).not.toHaveBeenCalled()
    await pasteIntoParagraph(0, 'Одна правка')
    await advance(1000)
    expect(request()).toEqual({ methodAndPath: `PUT /blocks/${preview()[0].id}`, body: { ...preview()[0], noteId: 'paragraphs' } })
    expect(setItem).not.toHaveBeenCalled()
    expect(deliveryCalls.record).toHaveBeenCalledTimes(1)
    await advance(1000)
    expect(deliveryCalls.record).toHaveBeenCalledTimes(1)
  })
})
