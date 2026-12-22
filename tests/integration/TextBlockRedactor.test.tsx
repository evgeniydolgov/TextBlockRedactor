// @vitest-environment jsdom

import { act, StrictMode } from 'react'
import type { Editor } from '@tiptap/core'
import { CellSelection, TableMap } from '@tiptap/pm/tables'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { validate, version } from 'uuid'
import type { CodeBlock, DividerBlock, FileBlock, HeadingBlock, ImageBlock, NoteDocument, ParagraphBlock } from '../../src/TextBlockEditor/editor'
import { inlineContentText } from '../../src/TextBlockEditor/editor/inlineText/content'
import { editorClipboardType } from '../../src/TextBlockEditor/editor/clipboard/nativeFormat'
import { createParagraph } from '../../src/TextBlockEditor/editor/paragraph'
import { createLocalDraftStore } from '../../src/TextBlockEditor/transfer'
import { memoryStorage } from '../../src/demo/memoryStorage'
import { TextBlockRedactor, createRestDelivery, DeliveryRejected } from '../../src/TextBlockEditor'
import { createNoteOpening } from '../../src/TextBlockEditor/integration/checkNoteVersion'
import styles from '../../src/TextBlockEditor/integration/noteScroll.module.css'
import handlesStyles from '../../src/TextBlockEditor/editor/blockHandles/BlockHandles.module.css'
import { table } from '../editor/table/tableFixture'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'

const image = (id: string, url = ''): ImageBlock => ({
  id, type: 'image', props: { url, width: 640, alt: 'Диаграмма' }, children: [],
})

const file = (id: string, url: string, name?: string, caption?: string): FileBlock => ({
  id, type: 'file', props: { url, ...(name === undefined ? {} : { name }), ...(caption === undefined ? {} : { caption }), metadata: { reviewed: true, pages: [1, 2] } }, children: [],
})

const divider = (id: string): DividerBlock => ({ id, type: 'divider', props: {}, children: [] })

function paragraph(id: string, text: string): ParagraphBlock {
  return {
    id, type: 'paragraph',
    props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
    content: text ? [{ type: 'text', text, styles: {} }] : [],
    children: [],
  }
}

function heading(id: string, text: string, level: 1 | 2 | 3 | 4 | 5 | 6): HeadingBlock {
  return {
    id, type: 'heading',
    props: { level, textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
    content: text ? [{ type: 'text', text, styles: {} }] : [], children: [],
  }
}

function blockTypeSelect() {
  const select = host.querySelector<HTMLSelectElement>('select[aria-label="Тип блока"]')
  expect(select).not.toBeNull()
  return select!
}

async function chooseBlockType(value: string) {
  const select = blockTypeSelect()
  await act(async () => {
    select.value = value
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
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
  vi.unstubAllGlobals()
  vi.useRealTimers()
  delete (Range.prototype as Partial<Range>).getClientRects
  delete (Range.prototype as Partial<Range>).getBoundingClientRect
  delete (document as Partial<Document>).elementFromPoint
})

function renderedParagraphs() {
  return [...host.querySelectorAll<HTMLElement>('[role="textbox"] > p')].map(element => ({
    id: element.getAttribute('data-block-id'), text: element.textContent,
  }))
}

function scrollRegion() {
  return host.getElementsByClassName(styles.scroll).item(0) as HTMLElement | null
}

const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }

function prepareSelection() {
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ length: 1, item: () => rect, 0: rect }) })
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect })
}

async function selectParagraph(index: number) {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  const element = textbox.querySelectorAll('p')[index]
  const range = document.createRange()
  range.selectNodeContents(element)
  await act(async () => {
    textbox.focus()
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    textbox.dispatchEvent(new Event('mouseup', { bubbles: true }))
  })
  return textbox
}

async function selectTextRange(start: Element, startOffset: number, end: Element, endOffset: number) {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  const range = document.createRange()
  const firstText = (element: Element) =>
    document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode() ?? element.firstChild ?? element
  range.setStart(firstText(start), startOffset)
  range.setEnd(firstText(end), endOffset)
  await act(async () => {
    textbox.focus()
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    textbox.dispatchEvent(new Event('mouseup', { bubbles: true }))
  })
  return textbox
}

async function pasteText(textbox: HTMLElement, text: string, html = '', native = '') {
  const paste = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(paste, 'clipboardData', { value: {
    getData: (type: string) => type === 'text/plain' ? text : type === 'text/html' ? html : type === editorClipboardType ? native : '',
  } })
  await act(async () => { textbox.dispatchEvent(paste) })
}

async function pasteIntoParagraph(index: number, text: string) {
  await pasteText(await selectParagraph(index), text)
}

describe('content limits integration', () => {
  it('publishes the two existing UUIDs once on repeated overflow and delivers their range', async () => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'reused-continuation'
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => undefined)
    const onChange = vi.fn()
    const source = [paragraph(firstId, 'a'.repeat(8000)), paragraph(secondId, 'next')]
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onChange }} blocks={source} />))
    const textbox = host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
    await act(async () => { textbox.editor.commands.setTextSelection(1) })
    await pasteText(textbox, 'b')
    const continuationId = onChange.mock.lastCall![0][1].id
    await flushDebounce()
    onChange.mockClear()
    deliver.mockClear()
    await pasteText(textbox, 'c')
    expect(onChange).toHaveBeenCalledTimes(1)
    const result = onChange.mock.lastCall![0]
    expect(result.map((block: ParagraphBlock) => block.id)).toEqual([firstId, continuationId, secondId])
    expect(result.map((block: ParagraphBlock) => inlineContentText(block.content))).toEqual(['bc' + 'a'.repeat(7998), 'aa', 'next'])
    expect(drafts.read(noteId)[0].document).toEqual(result)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, {
      kind: 'range', deletedIds: [firstId, continuationId], blocks: result.slice(0, 2), after: null, before: secondId,
    })
  })
  it.each(['html', 'markdown', 'native'] as const)('limits %s paste without losing existing content', async mode => {
    prepareSelection()
    const source = Array.from({ length: 7 }, (_, index) =>
      paragraph(`019a0000-0000-7000-8000-00000000000${index + 1}`, 'a'.repeat(index === 6 ? 1900 : 8000)),
    )
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="formatted-limits" blocks={source} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
    await act(async () => { textbox.editor.commands.setTextSelection(1) })
    const text = 'b'.repeat(500)
    await pasteText(textbox, mode === 'markdown' ? '**' + text + '**' : text,
      mode === 'html' ? '<strong>' + text + '</strong>' : '',
      mode === 'native' ? JSON.stringify({ version: 1, kind: 'inline', content: [{ type: 'text', text, styles: { bold: true } }] }) : '')
    expect(textbox.editor.state.doc.textContent).toBe('b'.repeat(100) + 'a'.repeat(49900))
    expect(textbox.editor.state.doc.firstChild?.firstChild?.marks.some(mark => mark.type.name === 'bold')).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('publishes the final split once, saves it, and reports the count on edit and history', async () => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'content-limits'
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => undefined)
    const onChange = vi.fn()
    const onCharacterCountChange = vi.fn()
    const source = [paragraph(firstId, 'a'.repeat(8000)), paragraph(secondId, 'next')]
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onChange, onCharacterCountChange }} blocks={source} />))
    expect(onCharacterCountChange).toHaveBeenCalledExactlyOnceWith(8004)
    const textbox = host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
    await act(async () => { textbox.editor.commands.setTextSelection(8001) })
    await pasteText(textbox, 'b')
    expect(onChange).toHaveBeenCalledTimes(1)
    const result = onChange.mock.lastCall![0]
    expect(result.map((block: ParagraphBlock) => inlineContentText(block.content))).toEqual(['a'.repeat(8000), 'b', 'next'])
    expect(drafts.read(noteId)[0].document).toEqual(result)
    expect(onCharacterCountChange.mock.calls).toEqual([[8004], [8005]])
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, { kind: 'range', deletedIds: [], blocks: [result[1]], after: firstId, before: secondId })
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true })))
    expect(onCharacterCountChange.mock.calls).toEqual([[8004], [8005], [8004], [8005]])
    await act(async () => root.render(<TextBlockRedactor noteId="other-limits" blocks={result} onCharacterCountChange={onCharacterCountChange} editable={false} />))
    expect(onCharacterCountChange.mock.calls).toEqual([[8004], [8005], [8004], [8005], [8005]])
    drafts.open('restored-limits').write(result)
    await act(async () => root.render(<TextBlockRedactor noteId="restored-limits" blocks={source} {...{ storage, deliver, onCharacterCountChange }} />))
    expect(onCharacterCountChange).toHaveBeenLastCalledWith(8005)
    expect(onCharacterCountChange).toHaveBeenCalledTimes(6)
  })
})

async function flushDebounce() {
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
}

function formatButton(label: string) {
  return host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
}

function colorMenu() {
  return host.querySelector<HTMLElement>('[role="menu"][aria-label="Цвета"]')!
}

function colorSection(label: 'Цвет текста' | 'Подложка текста') {
  return [...colorMenu().querySelectorAll<HTMLElement>('[role="group"]')].find(section =>
    document.getElementById(section.getAttribute('aria-labelledby')!)?.textContent === label,
  )!
}

function colorOption(section: ReturnType<typeof colorSection>, label: string) {
  return [...section.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')]
    .find(button => button.textContent?.includes(label))!
}

function linkDialog() {
  return host.querySelector<HTMLElement>('[role="dialog"][aria-label$="ссылку"]')!
}

function cancelLinkForm() {
  return act(async () => document.activeElement?.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
  ))
}

// Both values were captured from the copy event of a mounted BlockNote 0.56.0 editor.
const blockNoteClipboard = {
  html: '<h2 data-level="2">Заголовок</h2><p>Первый <strong>жирный</strong> и <em>курсив</em></p><p>Второй <code>код</code> и <u><s>стили</s></u></p><p>\ufffc</p><ol start="5"><li data-start="5"><p class="bn-inline-content">Родитель</p><ul><li data-nesting-level="1"><p class="bn-inline-content"><em>Вложенный</em></p></li><li data-checked="true" data-nesting-level="1"><input type="checkbox" checked=""><p class="bn-inline-content">Готово</p></li></ul></li><li><p class="bn-inline-content">Следующий</p></li></ol>',
  text: '## Заголовок\n\nПервый **жирный** и *курсив*\n\nВторой `код` и ~~стили~~\n\n\n\n5. Родитель\n   * *Вложенный*\n   * [x] Готово\n6. Следующий\n',
}

async function copyFrom(textbox: HTMLElement) {
  const clipboard = new Map<string, string>()
  const event = new Event('copy', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', { value: {
    clearData: () => clipboard.clear(),
    setData: (type: string, value: string) => clipboard.set(type, value),
  } })
  await act(async () => { textbox.dispatchEvent(event) })
  expect(event.defaultPrevented).toBe(true)
  return clipboard
}

async function shortcut(target: Element, letter: string, key = letter, shiftKey = false, extra: KeyboardEventInit = {}) {
  const code = letter.toUpperCase()
  const event = new KeyboardEvent('keydown', {
    bubbles: true, cancelable: true, ctrlKey: true, shiftKey, key,
    code: 'Key' + code, keyCode: code.charCodeAt(0), ...extra,
  })
  await act(async () => { target.dispatchEvent(event) })
  return event.defaultPrevented
}

describe('editor shortcuts', () => {
  const textbox = () => host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!

  const styles = [
    ['b', 'и', 'Жирный', 'bold'],
    ['i', 'ш', 'Курсив', 'italic'],
    ['u', 'г', 'Подчёркнутый', 'underline'],
    ['s', 'Ы', 'Зачёркнутый', 'strike'],
    ['e', 'у', 'Встроенный код', 'code'],
  ] as const

  it.each(styles)('matches the toolbar and next input for Ctrl %s', async (letter, russian, label, style) => {
    prepareSelection()
    const blocks = [paragraph(firstId, 'abc')]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="hotkeys" blocks={blocks} onChange={onChange} />))
    const box = await selectParagraph(0)
    const editor = textbox().editor
    const shift = letter === 's'
    await act(async () => formatButton(label).click())
    const formatted = onChange.mock.lastCall![0]
    expect(formatted[0]).toMatchObject({ id: firstId, content: [{ styles: { [style]: true } }] })
    await shortcut(box, 'z')
    for (const key of [shift ? 'S' : letter, russian]) {
      expect(await shortcut(box, letter, key, shift)).toBe(true)
      expect(onChange).toHaveBeenLastCalledWith(formatted)
      await shortcut(box, 'z')
      expect(onChange).toHaveBeenLastCalledWith(blocks)
    }
    await shortcut(box, 'y')
    expect(onChange).toHaveBeenLastCalledWith(formatted)
    await shortcut(box, 'z')
    expect(onChange).toHaveBeenCalledTimes(8)
    await act(async () => { editor.commands.setTextSelection(2) })
    await shortcut(box, letter, russian, shift)
    expect(onChange).toHaveBeenCalledTimes(8)
    expect(editor.state.storedMarks?.map(mark => mark.type.name)).toEqual([style])
    await act(async () => { editor.commands.insertContent('x') })
    expect(onChange.mock.lastCall![0][0].content[1]).toMatchObject({ text: 'x', styles: { [style]: true } })
  })

  it('handles mixed styles, code permissions and read-only history without remounting', async () => {
    prepareSelection()
    const blocks = [{ ...paragraph(firstId, ''), content: [
      { type: 'text', text: 'a', styles: { bold: true } }, { type: 'text', text: 'b', styles: {} },
    ] }]
    const onChange = vi.fn()
    const render = (editable: boolean, allowCodeBlockCreation: boolean) => act(async () => root.render(
      <TextBlockRedactor noteId="permissions" {...{ blocks, onChange, editable, allowCodeBlockCreation }} />,
    ))
    await render(true, false)
    const box = await selectParagraph(0)
    await shortcut(box, 'e')
    await shortcut(box, 'b', 'и')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.lastCall![0][0].content).toEqual([{ type: 'text', text: 'ab', styles: { bold: true } }])
    await shortcut(box, 'z')
    await render(false, true)
    for (const [letter, key] of styles) await shortcut(box, letter, key, letter === 's')
    await shortcut(box, 'k')
    await shortcut(box, 'y')
    await shortcut(box, 'z', 'Я', true)
    await shortcut(box, 'z')
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(linkDialog()).toBeNull()
    expect(textbox().editor.state.storedMarks).toBeNull()
    await render(true, true)
    expect(textbox()).toBe(box)
    await shortcut(box, 'y')
    expect(onChange).toHaveBeenCalledTimes(3)
    await selectParagraph(0)
    expect(await shortcut(box, 'e')).toBe(true)
    expect(onChange.mock.lastCall![0][0].content).toEqual([{ type: 'text', text: 'ab', styles: { code: true } }])
  })

  it('keeps shortcuts local and ignores composition and unrelated modifiers', async () => {
    prepareSelection()
    const blocks = [paragraph(firstId, 'abc')]
    const first = vi.fn()
    const second = vi.fn()
    await act(async () => root.render(<>
      <TextBlockRedactor noteId="first" blocks={blocks} onChange={first} />
      <TextBlockRedactor noteId="second" blocks={blocks} onChange={second} />
    </>))
    const box = await selectParagraph(0)
    await shortcut(box, 'b', 'b', false, { isComposing: true })
    await shortcut(box, 'b', 'b', false, { altKey: true })
    await shortcut(box, 's')
    await shortcut(box, 's', 's', false, { ctrlKey: false })
    await shortcut(document.body, 'b')
    expect(await shortcut(box, 'c')).toBe(false)
    expect(await shortcut(box, 'v')).toBe(false)
    expect(await shortcut(box, 'a')).toBe(true)
    expect(textbox().editor.state.selection.from).toBe(0)
    expect(textbox().editor.state.selection.to).toBe(textbox().editor.state.doc.content.size)
    expect(first).not.toHaveBeenCalled()
    await shortcut(box, 'b')
    expect(first).toHaveBeenCalledOnce()
    expect(second).not.toHaveBeenCalled()
  })

  it.each([['y', 'y'], ['y', 'н'], ['z', 'Z'], ['z', 'Я']])('restores an empty block with Ctrl %s (%s)', async (letter, key) => {
    prepareSelection()
    const blocks = [paragraph(firstId, 'a')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="history" blocks={blocks} onChange={onChange} />))
    const box = textbox()
    const redo = () => shortcut(box, letter, key, letter === 'z')
    await act(async () => {
      box.focus()
      box.editor.commands.setTextSelection(2)
      box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    })
    const created = onChange.mock.lastCall![0]
    expect(created).toHaveLength(2)
    expect(version(created[1].id)).toBe(7)
    expect(await shortcut(box, 'z', 'я')).toBe(true)
    expect(onChange).toHaveBeenLastCalledWith(blocks)
    expect(await redo()).toBe(true)
    expect(onChange).toHaveBeenLastCalledWith(created)
    await redo()
    expect(onChange).toHaveBeenCalledTimes(3)
    await shortcut(box, 'z')
    await act(async () => { box.editor.commands.insertContent('b') })
    await redo()
    expect(onChange).toHaveBeenCalledTimes(5)
  })
})

describe('editor clipboard format', () => {
  const note: NoteDocument = [
    { ...paragraph(firstId, ''), content: [
      { type: 'text', text: 'Стиль', styles: { bold: true, italic: true, underline: true, strike: true, textColor: 'red' } },
      { type: 'text', text: 'код', styles: { code: true } },
      { type: 'link', href: 'https://example.test/guide', content: [{ type: 'text', text: 'Ссылка', styles: { backgroundColor: 'yellow' } }] },
    ] },
    { ...paragraph(secondId, ''), content: [{ type: 'text', text: '', styles: {} }] },
    {
      ...heading(thirdId, 'Уровень', 3),
      props: { level: 3, textColor: 'brown', backgroundColor: 'yellow', textAlignment: 'justify' },
    },
    ...([
      ['quote', 'Цитата', { textColor: 'green' }],
      ['bulletListItem', 'Пункт', {}],
      ['numberedListItem', 'Номер', { start: 5 }],
      ['checkListItem', 'Готово', { checked: true }],
      ['checkListItem', 'В очереди', { checked: false }],
    ] as const).map(([type, text, props], index) => ({
      ...paragraph(`019a0000-0000-7000-8000-00000000001${index}`, ''),
      type, props, content: [{ type: 'text' as const, text, styles: { italic: true as const } }],
    })),
    {
      id: '019a0000-0000-7000-8000-000000000020', type: 'codeBlock', props: { language: 'js' }, children: [],
      content: [{ type: 'text', text: '  const a = 1\n\n  a\n', styles: {} }],
    },
  ]

  it.each(['confirmed', 'draft', 'code-disabled'] as const)('copies all supported text blocks and verifies %s', async mode => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'ready-to-paste'
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const onInitialDocument = vi.fn()
    const original = [paragraph(firstId, 'ДоПосле')]
    await act(async () => root.render(<TextBlockRedactor noteId="copy-source" blocks={note} />))
    const source = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
    await act(async () => { source.editor.commands.selectAll() })
    const clipboard = await copyFrom(source)
    const native = clipboard.get(editorClipboardType)
    expect(clipboard.get('text/html')).toContain('<strong>')
    expect(clipboard.get('text/plain')).toContain('\n\n')
    expect(native).not.toContain(firstId)
    expect(JSON.parse(native!)).toMatchObject({ version: 1, kind: 'blocks', openStart: false, openEnd: false })

    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onChange }}
      blocks={original} allowCodeBlockCreation={mode !== 'code-disabled'} />))
    const target = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
    async function pasteAtCursor() {
      await act(async () => { target.editor.commands.setTextSelection(3) })
      await pasteText(target, 'PLAINTEXT', '<p><em>HTML</em></p>', native)
    }
    await pasteAtCursor()
    expect(onChange).toHaveBeenCalledTimes(1)
    const [snapshot] = onChange.mock.lastCall!
    const [, ...rest] = snapshot
    const { content: ending } = rest.at(-1) as ParagraphBlock
    expect(ending).toEqual([{ type: 'text', text: 'После', styles: {} }])
    expect(snapshot[0]).toEqual(paragraph(firstId, 'До'))
    const inserted = rest.slice(0, -1)
    expect(inserted.map(block => block.children)).toEqual(note.map(() => []))
    expect(inserted.every(block => validate(block.id) && version(block.id) === 7 && note.every(item => block.id !== item.id))).toBe(true)
    expect(new Set(snapshot.map(block => block.id)).size).toBe(snapshot.length)

    const contentOnly = (blocks: NoteDocument) => blocks.map(({ type, props, ...block }) => ({
      type, props, content: 'content' in block ? block.content : undefined,
    }))
    if (mode === 'code-disabled') {
      const last = inserted.at(-1)
      expect(last).toMatchObject({ type: 'paragraph', content: [{ text: '  const a = 1\n\n  a\n', styles: {} }] })
      expect(inserted[0]).toMatchObject({ content: [{}, { text: 'код', styles: {} }, {}] })
      return
    }

    expect(contentOnly(inserted)).toEqual(contentOnly(note))
    await act(async () => target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'z', ctrlKey: true })))
    expect(onChange.mock.lastCall?.[0]).toEqual(original)
    await pasteAtCursor()
    const [saved] = onChange.mock.lastCall!
    if (mode === 'confirmed') {
      await flushDebounce()
      expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, { kind: 'range', deletedIds: [firstId], blocks: saved, after: null, before: null })
      expect(drafts.read(noteId)).toEqual([])
    } else {
      expect(drafts.read(noteId)[0]?.document).toEqual(saved)
      expect(deliver).not.toHaveBeenCalled()
    }
    await act(async () => root.render(<TextBlockRedactor noteId="other" blocks={[]} />))
    const blocks = mode === 'confirmed' ? saved : original
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onInitialDocument, blocks }} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(saved)
  })

  it.each([{ from: 1, to: 7 }, { from: 2, to: 5 }])('copies an inline selection without its parent type (%o)', async range => {
    prepareSelection()
    const styled = { ...heading(firstId, '', 4), content: [{ type: 'text', text: 'Начало', styles: { bold: true } }] }
    const destination = heading(secondId, 'ДоПосле', 2)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="only-text-source" blocks={[styled]} />))
    const source = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
    await act(async () => { source.editor.commands.setTextSelection(range) })
    const clipboard = await copyFrom(source)
    const native = clipboard.get(editorClipboardType)!
    expect(JSON.parse(native)).toMatchObject({ kind: 'inline' })

    await act(async () => root.render(<TextBlockRedactor noteId="only-text-target" blocks={[destination]} onChange={onChange} />))
    const target = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
    await act(async () => { target.editor.commands.setTextSelection(3) })
    await pasteText(target, clipboard.get('text/plain')!, clipboard.get('text/html'), native)
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{
      ...destination, content: [
        { type: 'text', text: 'До', styles: {} },
        { type: 'text', text: 'Начало'.slice(range.from - 1, range.to - 1), styles: { bold: true } },
        { type: 'text', text: 'После', styles: {} },
      ],
    }])
  })

  it('copies a node-selected heading with its level and formatting', async () => {
    prepareSelection()
    const styled = { ...heading(firstId, '', 4), content: [{ type: 'text', text: 'Уровень', styles: { bold: true } }] }
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="selected-heading" blocks={[styled]} />))
    const source = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
    await act(async () => { source.editor.commands.setNodeSelection(0) })
    const native = (await copyFrom(source)).get(editorClipboardType)!
    expect(JSON.parse(native)).toMatchObject({ kind: 'blocks', openStart: false, openEnd: false })
    await act(async () => root.render(<TextBlockRedactor noteId="selected-heading-target" blocks={[]} onChange={onChange} />))
    await pasteText(await selectParagraph(0), 'plain', '', native)
    expect(onChange.mock.lastCall?.[0]).toMatchObject([{ type: 'heading', props: { level: 4 }, content: styled.content }])
    expect(onChange.mock.lastCall?.[0][0].id).not.toBe(firstId)
  })

  it('only merges open source edges and keeps the selected portion of each block', async () => {
    prepareSelection()
    const onChange = vi.fn()
    const blocks = [paragraph(firstId, 'Убрать Лево'), paragraph(secondId, 'Право убрать')]
    await act(async () => root.render(<TextBlockRedactor noteId="open-source" blocks={blocks} />))
    const source = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
    const second = source.editor.state.doc.child(0).nodeSize + 1
    await act(async () => { source.editor.commands.setTextSelection({ from: 1 + 'Убрать '.length, to: second + 'Право'.length }) })
    const native = (await copyFrom(source)).get(editorClipboardType)!
    expect(JSON.parse(native)).toMatchObject({ openStart: true, openEnd: true })
    await act(async () => root.render(<TextBlockRedactor noteId="open-target" blocks={[paragraph(thirdId, 'ДоПосле')]} onChange={onChange} />))
    const target = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
    await act(async () => { target.editor.commands.setTextSelection(3) })
    await pasteText(target, 'fallback', '', native)
    expect(onChange.mock.lastCall?.[0]).toMatchObject([
      { id: thirdId, content: [{ text: 'ДоЛево' }] },
      { content: [{ text: 'ПравоПосле' }] },
    ])
  })

  it.each(['', '{broken', '{"version":99,"kind":"inline"}', '{"version":1,"kind":"inline","content":[null]}'])('falls through invalid or absent native data (%j)', async native => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="clipboard-fallback" blocks={[]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    await pasteText(textbox, 'PLAINTEXT', '<p><em>HTML</em></p>', native)
    expect(onChange.mock.lastCall?.[0][0].content).toEqual([{ type: 'text', text: 'HTML', styles: { italic: true } }])
    await selectParagraph(0)
    await pasteText(textbox, 'PLAINTEXT', '', native)
    expect(onChange.mock.lastCall?.[0][0].content).toEqual([{ type: 'text', text: 'PLAINTEXT', styles: {} }])
  })
})

describe('editor appearance and read-only mode', () => {
  it('applies an explicit font to a single editor and returns to inheritance when it is cleared', async () => {
    const blocks = [paragraph(firstId, 'Текст')]
    const render = (fontFamily?: string) => act(async () => root.render(
      <div style={{ fontFamily: 'Georgia, serif' }}>
        <TextBlockRedactor noteId="custom-font" blocks={blocks} fontFamily={fontFamily} />
        <TextBlockRedactor noteId="inherited-font" blocks={blocks} />
      </div>,
    ))
    const editors = () => [...host.querySelectorAll<HTMLElement>('[data-tbr-theme]')]
    const font = 'Roboto, -apple-system, sans-serif'
    await render(font)
    const [custom, inherited] = editors()
    expect(custom.style.fontFamily).toBe(font)
    expect(inherited.style.fontFamily).toBe('')
    expect(getComputedStyle(inherited.parentElement!.parentElement!).fontFamily).toBe('Georgia, serif')

    await render()
    expect(editors()).toEqual([custom, inherited])
    expect(custom.style.fontFamily).toBe('')
  })

  it('resolves an explicit theme, the nearest valid ancestor and the light default per instance', async () => {
    host.dataset.colorScheme = 'dark'
    const blocks = [paragraph(firstId, 'Текст')]
    const render = (theme?: 'light' | 'dark', ancestor?: 'light' | 'dark') => act(async () => root.render(
      <>
        <div data-color-scheme={ancestor}>
          <div data-color-scheme="system">
            <TextBlockRedactor noteId="themed" blocks={blocks} theme={theme} background="transparent" />
          </div>
        </div>
        <TextBlockRedactor noteId="other" blocks={blocks} theme="dark" />
      </>,
    ))
    const schemes = () => [...host.querySelectorAll<HTMLElement>('[data-tbr-theme]')].map(node => node.dataset.tbrTheme)
    await render('light', 'dark')
    expect(schemes()).toEqual(['light', 'dark'])
    expect(host.querySelector('[data-tbr-background="transparent"]')).not.toBeNull()
    await render(undefined, 'light')
    expect(schemes()).toEqual(['light', 'dark'])
    await render(undefined)
    expect(schemes()).toEqual(['dark', 'dark'])
    await act(async () => { delete host.dataset.colorScheme })
    expect(schemes()).toEqual(['light', 'dark'])
    expect(host.querySelector('[data-tbr-background="surface"]')).not.toBeNull()
  })

  it('anchors one pair to top-level blocks without changing the selection or clipboard on hover', async () => {
    prepareSelection()
    const headingId = '019a0000-0000-7000-8000-000000000004'
    const updateSizes = new Set<() => void>()
    vi.stubGlobal('ResizeObserver', class {
      private update: () => void
      constructor(update: () => void) { this.update = update; updateSizes.add(update) }
      observe() {}
      unobserve() {}
      disconnect() { updateSizes.delete(this.update) }
    })
    const source: NoteDocument = [
      { ...paragraph(firstId, ''), content: [
        { type: 'text', text: 'Текст ', styles: {} },
        { type: 'link', href: 'https://example.test/', content: [{ type: 'text', text: 'Ссылка', styles: {} }] },
      ] },
      heading(headingId, 'Заголовок', 1),
      { id: secondId, type: 'checkListItem', children: [], props: { checked: true },
        content: [{ type: 'text', text: 'Пункт', styles: {} }] },
      table(thirdId),
    ]
    const onChange = vi.fn()
    const render = (theme: 'light' | 'dark', editable = true, fontFamily?: string) => act(async () => root.render(
      <TextBlockRedactor noteId="block-handles" blocks={source} background="transparent" {...{ theme, editable, fontFamily, onChange }} />,
    ))
    await render('light')
    const textbox = host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
    const rail = host.getElementsByClassName(handlesStyles.rail)[0]
    const canvas = rail.parentElement!
    const viewport = canvas.parentElement!
    const handle = () => canvas.querySelector<HTMLElement>('[data-tbr-block-handles]')
    const bounds = (top: number, height: number, width: number) => ({
      ...rect, top, bottom: top + height, y: top, height, width, right: width,
    })
    const railBounds = vi.spyOn(rail, 'getBoundingClientRect').mockReturnValue(bounds(50, 500, 56))
    const viewportBounds = vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(bounds(50, 350, 680))
    const p = textbox.querySelector<HTMLElement>(`[data-block-id="${firstId}"]`)!
    const title = textbox.querySelector<HTMLElement>(`[data-block-id="${headingId}"]`)!
    const item = textbox.querySelector<HTMLElement>(`[data-block-id="${secondId}"]`)!
    const tableBlock = textbox.querySelector<HTMLElement>(`[data-block-id="${thirdId}"]`)!
    const lineStyles = document.createElement('style')
    lineStyles.textContent = `
      [data-block-id="${firstId}"] { line-height: 26px; }
      [data-block-id="${headingId}"] { line-height: 48px; }
      [data-block-id="${secondId}"] { line-height: 24px; }
      [data-block-id="${thirdId}"] { line-height: 20px; padding-top: 2px; }
    `
    host.append(lineStyles)
    vi.spyOn(p, 'getBoundingClientRect').mockReturnValue(bounds(50, 26, 590))
    vi.spyOn(title, 'getBoundingClientRect').mockReturnValue(bounds(80, 48, 590))
    vi.spyOn(item, 'getBoundingClientRect').mockReturnValue(bounds(136, 80, 590))
    const tableBounds = vi.spyOn(tableBlock, 'getBoundingClientRect').mockReturnValue(bounds(216, 100, 590))
    const probe = vi.fn((_x: number, y: number) => [p, title, item, tableBlock].find(block => {
      const { top, bottom } = block.getBoundingClientRect()
      return y >= top && y < bottom
    }) ?? textbox)
    Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: probe })
    const move = (element: Element, clientY = 0) => act(async () => {
      element.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientY }))
    })
    const { editor } = textbox
    await act(async () => editor.commands.setTextSelection({ from: 1, to: 5 }))
    const snapshot = editor.state.doc
    const selection = editor.state.selection

    expect(handle()).toBeNull()
    await move(rail, 63)
    expect(probe).toHaveBeenLastCalledWith(1, 63)
    expect(handle()?.dataset.tbrBlockHandles).toBe(firstId)
    expect(handle()?.style.top).toBe('13px')
    await move(rail, 104)
    expect(handle()?.dataset.tbrBlockHandles).toBe(headingId)
    expect(handle()?.style.top).toBe('54px')
    await move(rail, 130)
    expect(handle()).toBeNull()
    await move(p.querySelector('a')!)
    expect(handle()?.dataset.tbrBlockHandles).toBe(firstId)
    await move(item.querySelector('input')!)
    expect(handle()?.dataset.tbrBlockHandles).toBe(secondId)
    expect(handle()?.style.top).toBe('98px')
    await move(tableBlock.querySelector('td')!)
    expect(handle()?.dataset.tbrBlockHandles).toBe(thirdId)
    expect(handle()?.style.top).toBe('178px')
    await move(rail, 228)
    await move(handle()!.querySelector('svg')!)
    expect(canvas.querySelectorAll('[data-tbr-block-handles]')).toHaveLength(1)
    expect(handle()?.dataset.tbrBlockHandles).toBe(thirdId)
    expect(handle()?.querySelectorAll('svg')).toHaveLength(2)
    expect(handle()?.querySelector('button')?.getAttribute('aria-label')).toBe('Добавить блок')
    expect(handle()?.querySelector('[tabindex], [draggable]')).toBeNull()
    expect(textbox.contains(handle())).toBe(false)
    expect(handle()?.querySelector<HTMLButtonElement>('button[aria-label="Открыть меню блока"]')?.tabIndex).toBe(0)

    await render('dark')
    expect(canvas.closest('[data-tbr-theme]')?.getAttribute('data-tbr-theme')).toBe('dark')
    expect(handle()?.style.top).toBe('178px')
    tableBounds.mockReturnValue(bounds(196, 100, 310))
    await render('dark', true, 'Georgia, serif')
    expect(handle()?.style.top).toBe('158px')
    railBounds.mockReturnValue(bounds(50, 540, 44))
    viewportBounds.mockReturnValue(bounds(50, 350, 390))
    tableBounds.mockReturnValue(bounds(235, 135, 310))
    await act(async () => { for (const update of updateSizes) update() })
    expect(handle()?.style.top).toBe('197px')

    const active = handle()!
    await act(async () => {
      active.click()
      active.dispatchEvent(new Event('dragstart', { bubbles: true }))
    })
    expect(editor.state.doc.eq(snapshot)).toBe(true)
    expect(editor.state.selection.eq(selection)).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    const copied = await copyFrom(textbox)
    expect(copied.get('text/plain')).toBe('Текс')
    expect(copied.get('text/html')).not.toContain('data-tbr-block-handles')

    await act(async () => viewport.dispatchEvent(new Event('scroll')))
    expect(handle()).toBeNull()
    await move(rail, 63)
    expect(handle()?.dataset.tbrBlockHandles).toBe(firstId)
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Shift' })))
    expect(handle()).toBeNull()
    await move(p)
    await act(async () => canvas.dispatchEvent(new MouseEvent('mouseleave')))
    expect(handle()).toBeNull()

    await move(tableBlock.querySelector('td')!)
    await act(async () => editor.commands.deleteRange({
      from: editor.state.doc.content.size - editor.state.doc.lastChild!.nodeSize,
      to: editor.state.doc.content.size,
    }))
    expect(handle()).toBeNull()
    await move(p)
    await render('dark', false)
    await move(p)
    expect(handle()).toBeNull()
  })

  it('blocks input, paste, direct mutations and history while retaining read-only content and restoring editing', async () => {
    prepareSelection()
    const source: NoteDocument = [
      paragraph(firstId, 'Текст'),
      { id: secondId, type: 'checkListItem', children: [], props: { checked: true },
        content: [{ type: 'text', text: 'Пункт', styles: {} }] },
      table(thirdId),
    ]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const render = (editable?: boolean) => act(async () => root.render(
      <TextBlockRedactor noteId="view" blocks={source} onChange={onChange} editable={editable} />,
    ))
    await render()
    const textbox = host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
    const { editor } = textbox
    const press = async (key: string, ctrlKey = false) => {
      await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key, ctrlKey })))
    }
    await act(async () => {
      editor.commands.setTextSelection(1)
      editor.commands.insertContent('!')
      editor.commands.setTextSelection({ from: 1, to: 4 })
    })
    await act(async () => formatButton('Создать ссылку').click())
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(host.querySelector('button[aria-expanded="true"]')).not.toBeNull()
    const lastEdit = editor.state.doc
    await render(false)
    expect(host.querySelector('[role="textbox"]')).toBe(textbox)
    expect(textbox.getAttribute('contenteditable')).toBe('false')
    expect(textbox.getAttribute('aria-readonly')).toBe('true')
    expect(host.querySelector('select[aria-label="Тип блока"]')).toBeNull()
    expect(host.querySelector('button[aria-expanded="true"]')).toBeNull()
    const checkbox = host.querySelector<HTMLInputElement>('input[type=checkbox]')!
    expect(checkbox.disabled).toBe(true)
    await act(async () => {
      checkbox.click()
      editor.view.dispatch(editor.state.tr.insertText('попытка', 1))
    })
    await pasteText(textbox, '## Не вставляется', '<h2>Проверка</h2>')
    await press('z', true)
    await press('Enter')
    const cell = editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize + 4
    await act(async () => { editor.commands.setTextSelection(cell) })
    await pasteText(textbox, 'В ячейку')
    expect(editor.state.doc.eq(lastEdit)).toBe(true)
    expect(checkbox.checked).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(1)

    await render(true)
    expect(host.querySelector('[role="textbox"]')).toBe(textbox)
    expect(textbox.getAttribute('contenteditable')).toBe('true')
    expect(checkbox.disabled).toBe(false)
    await press('z', true)
    expect(onChange).toHaveBeenLastCalledWith(source)
  })

  it('preserves pending edits and history when only appearance or editability changes', async () => {
    vi.useFakeTimers()
    prepareSelection()
    const source = [paragraph(firstId, 'Начало')]
    const storage = memoryStorage()
    const write = vi.spyOn(storage, 'setItem')
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const onInitialDocument = vi.fn()
    const render = (dark: boolean, editable: boolean, fontFamily?: string) => act(async () => root.render(
      <TextBlockRedactor noteId="presentation" blocks={source} {...{ storage, deliver, onChange, onInitialDocument, editable }}
        theme={dark ? 'dark' : 'light'} background={dark ? 'transparent' : 'surface'} fontFamily={fontFamily} />,
    ))
    await render(false, true)
    const textbox = host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
    const { editor } = textbox
    await act(async () => { editor.commands.insertContent('!') })
    const edited = editor.state.doc
    const snapshot = onChange.mock.lastCall![0]
    const writes = write.mock.calls.length
    await render(true, false, 'Georgia, serif')
    await render(false, true, 'Arial, sans-serif')
    expect(host.querySelector('[role="textbox"]')).toBe(textbox)
    expect(textbox.editor).toBe(editor)
    expect(editor.state.doc.eq(edited)).toBe(true)
    expect(onInitialDocument).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledExactlyOnceWith(snapshot)
    expect(write).toHaveBeenCalledTimes(writes)
    expect(deliver).not.toHaveBeenCalled()
    await flushDebounce()
    expect(deliver).toHaveBeenCalledTimes(1)
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true, cancelable: true, key: 'z', ctrlKey: true,
    })))
    expect(onChange).toHaveBeenLastCalledWith(source)
  })
})

describe('shared formatting toolbar', () => {
  const toolbar = () => host.querySelector<HTMLElement>('[role="toolbar"][data-tbr-menu-view]')
  const textbox = () => host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
  const box = (left: number, top: number, width: number, height: number) => ({
    ...rect, left, top, width, height, right: left + width, bottom: top + height, x: left, y: top,
  })

  function mockSelectionGeometry() {
    prepareSelection()
    vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined)
    let selected = box(55, 125, 105, 18)
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => [selected] })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.dataset.tbrMenuView ? box(0, 0, 230, 34) : box(20, 50, 320, 280)
    })
    return (top: number) => { selected = box(55, top, 105, 18) }
  }

  it.each(['header', 'floating'] as const)('opens link shortcuts in %s and restores dismissed controls', async menuView => {
    mockSelectionGeometry()
    const blocks = [paragraph(firstId, 'abc')]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="link-keys" {...{ blocks, onChange, menuView }} />))
    const box = textbox()
    await act(async () => box.focus())
    await shortcut(box, 'k')
    expect(linkDialog()).toBeNull()
    const p = box.querySelector('p')!
    await selectTextRange(p, 0, p, 2)
    if (menuView === 'floating') {
      await cancelLinkForm()
      expect(toolbar()).toBeNull()
    }
    expect(await shortcut(box, 'k', 'л')).toBe(true)
    const input = linkDialog().querySelector('input')!
    expect(document.activeElement).toBe(input)
    expect(await shortcut(input, 'z')).toBe(false)
    expect(await shortcut(input, 'y')).toBe(false)
    expect(await shortcut(input, 'b')).toBe(false)
    await submitLinkForm('')
    expect(linkDialog().querySelector('[role="alert"]')).not.toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    await submitLinkForm('https://one.test')
    expect(onChange).toHaveBeenCalledOnce()
    await selectTextRange(p, 0, p, 2)
    expect(await shortcut(box, 'k')).toBe(true)
    expect(linkDialog().querySelector('input')?.value).toBe('https://one.test')
    await submitLinkForm('https://two.test')
    expect(onChange.mock.lastCall![0][0].content[0].href).toBe('https://two.test')
    await selectParagraph(0)
    await shortcut(box, 'k')
    await submitLinkForm('https://row.test')
    if (menuView === 'header') await act(async () => { box.editor.commands.setTextSelection(2) })
    else await selectParagraph(0)
    await shortcut(box, 'k', 'л')
    expect(linkDialog().querySelectorAll('input')).toHaveLength(2)
    await cancelLinkForm()
    expect(document.activeElement).toBe(box)
    expect(onChange).toHaveBeenCalledTimes(3)
    await shortcut(box, 'k')
    await submitLinkForm('https://edited.test', 'Edited')
    const edited = onChange.mock.lastCall![0]
    expect(edited[0]).toMatchObject({ id: firstId, content: [{ href: 'https://edited.test', content: [{ text: 'Edited' }] }] })
    await shortcut(box, 'z')
    expect(onChange.mock.lastCall![0][0].content[0].href).toBe('https://row.test')
    await shortcut(box, 'y')
    expect(onChange).toHaveBeenLastCalledWith(edited)
  })

  it('keeps the native type labels and uses accessible link icons in the floating layout', async () => {
    mockSelectionGeometry()
    const blocks: NoteDocument = [{
      ...paragraph(firstId, ''),
      content: [{ type: 'link', href: 'https://example.test', content: [{ type: 'text', text: 'Текст ссылки', styles: {} }] }],
    }]
    const onChange = vi.fn()
    const render = (menuView: 'header' | 'floating') => act(async () => root.render(
      <TextBlockRedactor noteId="compact-formatting" {...{ blocks, onChange, menuView }} />,
    ))
    const select = () => toolbar()!.querySelector<HTMLSelectElement>('select[aria-label="Тип блока"]')!
    const open = () => toolbar()!.querySelector<HTMLAnchorElement>('a[aria-label="Открыть ссылку"]')!
    const edit = () => toolbar()!.querySelector<HTMLButtonElement>('button[aria-label="Редактировать ссылку"]')!
    const names = () => [...toolbar()!.querySelectorAll('select, [data-toolbar-control]')].map(control =>
      control.getAttribute('aria-label'),
    )

    await render('header')
    await selectParagraph(0)
    const headerNames = names()
    const options = Array.from(select().options, option => option.text)
    expect(open().textContent).toBe('Открыть ссылку')
    expect(edit().textContent).toBe('Редактировать ссылку')

    await render('floating')
    expect(names()).toEqual(headerNames)
    expect(select().selectedOptions[0].text).toBe('Абзац')
    expect(options).toContain('Маркированный список')
    expect(Array.from(select().options, option => option.text)).toEqual(options)
    expect(open().textContent).toBe('↗')
    expect(open().href).toBe('https://example.test/')
    expect(open().title).toBe('Открыть ссылку')
    expect(edit().textContent).toBe('✎')
    expect(edit().title).toBe('Редактировать ссылку')
    await act(async () => edit().click())
    const dialog = linkDialog()
    expect(dialog.getAttribute('aria-label')).toBe('Редактировать ссылку')
    expect(edit().getAttribute('aria-controls')).toBe(dialog.id)
    const address = dialog.querySelector<HTMLInputElement>('input[aria-label="Адрес ссылки"]')!
    expect(address.value).toBe('https://example.test')
    expect(address).toBe(document.activeElement)
    expect(dialog.querySelector('input[aria-label="Текст ссылки"]')).not.toBeNull()
    expect(dialog.querySelectorAll('button')).toHaveLength(1)
    expect(dialog.querySelector('button')?.tabIndex).toBe(-1)
    await cancelLinkForm()
    expect(linkDialog()).toBeNull()
    expect(onChange).not.toHaveBeenCalled()

    const dropdown = select()
    await act(async () => {
      dropdown.value = 'numberedListItem'
      dropdown.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(select().selectedOptions[0].text).toBe('Нумерованный список')
    expect(names()).toContain('Создать ссылку')
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{ ...blocks[0], type: 'numberedListItem' }])
  })

  it.each([
    ['Создать ссылку', linkDialog, 40, '-44px'],
    ['Цвета', colorMenu, 510, '-238px'],
  ] as const)('clamps the %s popover to the editor and follows its button when the row scrolls', async (label, getPopup, height, above) => {
    mockSelectionGeometry()
    const source = [paragraph(firstId, 'Текст для ссылки')]
    const renderRect = vi.mocked(HTMLElement.prototype.getBoundingClientRect).getMockImplementation()!
    let toolbarTop = 60
    let anchorLeft = 290
    vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
      return this === getPopup() ? toolbar()!.firstElementChild as HTMLElement : null
    })
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this === getPopup() ? height : 0
    })
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this === getPopup()) return box(0, 0, 240, height)
      if (this === toolbar()?.firstElementChild) return box(30, toolbarTop, 300, 32)
      if (this === formatButton(label)) return box(anchorLeft, toolbarTop + 2, 26, 26)
      return renderRect.call(this)
    })
    await act(async () => root.render(<TextBlockRedactor noteId="link-popover" blocks={source} menuView="floating" />))
    await selectParagraph(0)
    const trigger = formatButton(label)
    await act(async () => trigger.click())
    const popup = getPopup()
    expect(popup.style.left).toBe('46px')
    expect(popup.style.top).toBe('36px')

    anchorLeft = 82
    toolbarTop = 292
    const row = trigger.parentElement!.parentElement!
    await act(async () => row.dispatchEvent(new Event('scroll')))
    expect(popup.style.left).toBe('-6px')
    expect(popup.style.top).toBe(above)
    expect(popup.style.maxHeight).toBe('234px')

    await act(async () => formatButton('Жирный').focus())
    expect(getPopup()).toBeNull()
    expect(document.activeElement).toBe(formatButton('Жирный'))

    await act(async () => trigger.click())
    await act(async () => formatButton('Жирный').dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(getPopup()).toBeNull()
  })

  it.each(['header', 'floating'] as const)('previews and resets the selection colors independently in %s', async menuView => {
    mockSelectionGeometry()
    const colored: ParagraphBlock = {
      ...paragraph(firstId, 'Текст'),
      content: [{ type: 'text', text: 'Текст', styles: { textColor: 'red', backgroundColor: 'yellow' } }],
    }
    const plain = paragraph(secondId, 'Без цвета')
    const blocks = [colored, plain]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="two-color-sections" {...{ blocks, onChange, menuView }} />))
    await selectParagraph(0)
    const trigger = () => formatButton('Цвета')
    const preview = () => trigger().querySelector('span')!
    expect(preview().style.color).toBe('rgb(224, 62, 62)')
    expect(preview().style.backgroundColor).toBe('var(--tbr-document-background-yellow, #FBF3DB)')
    await act(async () => trigger().click())
    const groups = [...colorMenu().querySelectorAll('[role="group"]')]
    expect(groups.map(group => document.getElementById(group.getAttribute('aria-labelledby')!)?.textContent))
      .toEqual(['Цвет текста', 'Подложка текста'])
    expect(groups.map(group => group.querySelectorAll('[role="menuitemradio"]').length)).toEqual([10, 10])
    const foreground = colorSection('Цвет текста')
    const background = colorSection('Подложка текста')
    expect(colorOption(foreground, 'Красный').getAttribute('aria-checked')).toBe('true')
    expect(colorOption(background, 'Жёлтый').getAttribute('aria-checked')).toBe('true')

    const key = (name: string) => colorMenu().dispatchEvent(new KeyboardEvent('keydown', {
      key: name, bubbles: true, cancelable: true,
    }))
    await act(async () => {
      key('End')
      expect(document.activeElement).toBe(colorOption(background, 'Розовый'))
      key('Home')
      for (const _option of foreground.querySelectorAll('button')) key('ArrowDown')
      expect(document.activeElement).toBe(colorOption(background, 'Авто'))
      key('Enter')
    })
    expect(colorMenu()).toBeNull()
    expect(document.activeElement).toBe(textbox())
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{
      ...colored, content: [{ type: 'text', text: 'Текст', styles: { textColor: 'red' } }],
    }, plain])
    expect(preview().style.color).toBe('rgb(224, 62, 62)')
    expect(preview().style.backgroundColor).toBe('')
    await act(async () => textbox().dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(onChange).toHaveBeenLastCalledWith(blocks)

    await selectParagraph(1)
    expect(preview().style.color).toBe('')
    expect(preview().style.backgroundColor).toBe('')
    await act(async () => trigger().click())
    expect(colorOption(colorSection('Цвет текста'), 'Авто').getAttribute('aria-checked')).toBe('true')
    expect(colorOption(colorSection('Подложка текста'), 'Авто').getAttribute('aria-checked')).toBe('true')
  })

  it('positions one floating toolbar after mouse or keyboard selection and hides it on scroll, Escape and blur', async () => {
    const moveSelection = mockSelectionGeometry()
    const blocks: NoteDocument = [
      paragraph(firstId, 'Текст для панели'),
      { id: thirdId, type: 'codeBlock', props: { language: 'text' }, children: [],
        content: [{ type: 'text', text: 'let x = 1', styles: {} }] },
      paragraph(secondId, ''),
    ]
    const onChange = vi.fn()
    const render = (editable = true) => act(async () => root.render(
      <TextBlockRedactor noteId="floating-toolbar" menuView="floating" {...{ blocks, onChange, editable }} />,
    ))
    await render()
    const { editor } = textbox()
    const viewport = textbox().parentElement!.parentElement!.parentElement!
    await act(async () => {
      textbox().focus()
      editor.commands.setTextSelection(1)
    })
    expect(toolbar()).toBeNull()
    await act(async () => {
      textbox().dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
      editor.commands.setTextSelection({ from: 1, to: 6 })
    })
    expect(toolbar()).toBeNull()
    await act(async () => textbox().dispatchEvent(new MouseEvent('pointerup', { bubbles: true })))
    expect(document.activeElement).toBe(textbox())
    expect(editor.state.selection.empty).toBe(false)
    expect(toolbar()?.dataset.tbrMenuView).toBe('floating')
    expect(toolbar()?.style.top).toBe('37px')
    moveSelection(53)
    await act(async () => viewport.dispatchEvent(new Event('scroll')))
    expect(toolbar()?.style.top).toBe('25px')
    moveSelection(370)
    await act(async () => viewport.dispatchEvent(new Event('scroll')))
    expect(toolbar()?.hasAttribute('data-out-of-view')).toBe(true)
    moveSelection(125)
    await act(async () => viewport.dispatchEvent(new Event('scroll')))
    expect(toolbar()?.hasAttribute('data-out-of-view')).toBe(false)
    await act(async () => textbox().dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })))
    expect(document.activeElement).toBe(toolbar()?.querySelector('select[aria-label="Тип блока"]'))
    await act(async () => document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    expect(document.activeElement).toBe(textbox())
    expect(toolbar()).toBeNull()
    await act(async () => editor.commands.setTextSelection({ from: 1, to: 7 }))
    expect(toolbar()).not.toBeNull()
    await act(async () => textbox().blur())
    expect(toolbar()).toBeNull()
    await act(async () => textbox().focus())
    expect(toolbar()).not.toBeNull()
    const code = textbox().querySelector('pre code')!
    await selectTextRange(code, 0, code, 3)
    expect(toolbar()).toBeNull()
    await act(async () => editor.commands.setTextSelection(editor.state.doc.content.size - 1))
    expect(toolbar()).toBeNull()
    await act(async () => editor.commands.setTextSelection({ from: 1, to: 5 }))
    await render(false)
    expect(toolbar()).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('switches document backgrounds and copies literal colors independently per editor', async () => {
    mockSelectionGeometry()
    const block = paragraph(firstId, 'Текст')
    block.props.backgroundColor = 'red'
    block.content = [{ type: 'text', text: 'Текст', styles: { backgroundColor: 'yellow' } }]
    const onChange = vi.fn()
    const storage = memoryStorage()
    const deliver = vi.fn(async () => undefined)
    const blocks = [block]
    const render = (theme: 'light' | 'dark', editable = true) => act(async () => root.render(
      <>
        <TextBlockRedactor noteId="first-theme" {...{ blocks, theme, editable, onChange, storage, deliver }} />
        <TextBlockRedactor noteId="second-theme" blocks={blocks} theme="light" />
      </>,
    ))
    const roots = () => [...host.querySelectorAll<HTMLElement>('[data-tbr-theme]')]
    const textbox = () => roots()[0].querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
    const backgrounds = () => roots().map(node => node.style.getPropertyValue('--tbr-document-background-red'))
    await render('light')
    expect(backgrounds()).toEqual(['#FBE4E4', '#FBE4E4'])
    const original = textbox()
    await act(async () => { original.editor.commands.setTextSelection({ from: 1, to: 5 }) })
    const selection = original.editor.state.selection
    await render('dark')
    expect(backgrounds()).toEqual(['#642828', '#FBE4E4'])
    expect(roots()[0].style.getPropertyValue('--tbr-document-background-yellow')).toBe('#51420D')
    expect(original.querySelector('p')?.style.backgroundColor).toBe('var(--tbr-document-background-red, #FBE4E4)')
    expect(original.querySelector<HTMLElement>('[data-tbr-color="backgroundColor"]')?.style.backgroundColor)
      .toBe('var(--tbr-document-background-yellow, #FBF3DB)')
    expect(original.editor.state.selection.eq(selection)).toBe(true)
    const copied = await copyFrom(original)
    expect(copied.get('text/html')).toContain('rgb(81, 66, 13)')
    expect(copied.get('text/html')).not.toContain('var(--tbr-document-background')
    expect(copied.get(editorClipboardType)).toContain('"backgroundColor":"yellow"')
    await render('dark', false)
    expect(textbox()).toBe(original)
    expect(backgrounds()).toEqual(['#642828', '#FBE4E4'])
    await render('light')
    expect(textbox()).toBe(original)
    expect(backgrounds()).toEqual(['#FBE4E4', '#FBE4E4'])
    expect(onChange).not.toHaveBeenCalled()
    expect(createLocalDraftStore(storage).read('first-theme')).toEqual([])
    expect(deliver).not.toHaveBeenCalled()
  })

  it('moves the same ordered controls across modes and themes while preserving selection and undo', async () => {
    mockSelectionGeometry()
    vi.useFakeTimers()
    const noteId = 'toolbar-switch'
    const blocks = [paragraph(firstId, 'Текст')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => undefined)
    const onChange = vi.fn()
    const render = (menuView?: 'header' | 'floating', theme: 'light' | 'dark' = 'light') => act(async () => root.render(
      <TextBlockRedactor {...{ noteId, blocks, storage, deliver, onChange, menuView, theme }} background="transparent" />,
    ))
    await render()
    const original = textbox()
    const { editor } = original
    const labels = () => [...toolbar()!.querySelectorAll('[data-toolbar-control], select')].map(element => element.getAttribute('aria-label'))
    const headerLabels = labels()
    expect(toolbar()?.closest('header')).not.toBeNull()

    await act(async () => {
      textbox().focus()
      editor.commands.insertContentAt(1, 'Новый ')
      editor.commands.setTextSelection({ from: 1, to: 6 })
    })
    const selection = editor.state.selection
    expect(onChange).toHaveBeenCalledTimes(1)
    const draft = drafts.read(noteId)
    await render('floating', 'dark')
    expect(textbox()).toBe(original)
    expect(toolbar()?.closest('[data-tbr-theme="dark"][data-tbr-background="transparent"]')).not.toBeNull()
    expect(toolbar()?.closest('header')).toBeNull()
    expect(labels()).toEqual(headerLabels)
    expect(editor.state.selection.eq(selection)).toBe(true)
    expect(drafts.read(noteId)).toEqual(draft)
    expect(deliver).not.toHaveBeenCalled()
    expect(onChange).toHaveBeenCalledTimes(1)

    await act(async () => formatButton('Цвета').click())
    const palette = colorMenu()
    const yellowOption = colorOption(colorSection('Подложка текста'), 'Жёлтый')
    expect(yellowOption.querySelector<HTMLElement>('span')?.style.backgroundColor).toBe('var(--tbr-document-background-yellow, #FBF3DB)')
    expect(palette.closest<HTMLElement>('[data-tbr-theme]')?.style.getPropertyValue('--tbr-document-background-yellow')).toBe('#51420D')
    expect(palette.contains(document.activeElement)).toBe(true)
    expect(editor.state.selection.eq(selection)).toBe(true)
    await act(async () => colorOption(colorSection('Цвет текста'), 'Синий').click())
    expect(textbox().querySelector('[data-tbr-color-value="blue"]')?.textContent).toBe('Новый')
    await act(async () => formatButton('Создать ссылку').click())
    expect(toolbar()?.querySelector('input[type="url"]')).toBe(document.activeElement)
    expect(editor.state.selection.eq(selection)).toBe(true)
    await act(async () => document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    ))
    expect(toolbar()?.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(textbox())

    await render('header', 'dark')
    expect(labels()).toEqual(headerLabels)
    expect(onChange).toHaveBeenCalledTimes(2)
    await act(async () => textbox().dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(textbox().querySelector('[data-tbr-color-value="blue"]')).toBeNull()
    await act(async () => textbox().dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(onChange).toHaveBeenLastCalledWith(blocks)
  })
})

describe('block menus and end of document', () => {
  const textbox = () => host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
  const trailing = () => host.querySelector<HTMLButtonElement>('[data-tbr-trailing-row]')
  const menu = () => host.querySelector<HTMLElement>('[role="menu"][aria-label="Добавить блок"]')
  const item = (label: string) => menu()!.querySelector<HTMLButtonElement>(`[role="menuitem"][aria-label="${label}"]`)!
  const click = (element: HTMLElement) => act(async () => { element.click() })
  const pointerClick = (element: HTMLElement) => act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }))
  })
  const key = (element: Element, value: string, ctrlKey = false) => act(async () => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key: value, ctrlKey, bubbles: true, cancelable: true }))
  })

  async function showAt(target: HTMLElement, width = 280) {
    const rail = host.getElementsByClassName(handlesStyles.rail)[0]
    const viewport = rail.parentElement!.parentElement!
    const size = { ...rect, width, right: width, height: 240, bottom: 240 }
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(size)
    vi.spyOn(viewport.parentElement!, 'getBoundingClientRect').mockReturnValue(size)
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({
      ...size, top: 190, bottom: 220, y: 190, height: 30,
    })
    await act(async () => target.dispatchEvent(new MouseEvent('mousemove', { bubbles: true })))
    return rail
  }

  async function openAt(target: HTMLElement) {
    const rail = await showAt(target)
    const trigger = rail.querySelector<HTMLButtonElement>('button[aria-label="Добавить блок"]')!
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      ...rect, top: 190, bottom: 212, left: 20, right: 42, height: 22, width: 22,
    })
    await click(trigger)
    expect(menu()).not.toBeNull()
    return trigger
  }

  const actionMenu = () => host.querySelector<HTMLElement>('[role="menu"][aria-label="Действия блока"]')
  const palette = () => host.querySelector<HTMLElement>('[role="menu"][aria-label="Цвет фона блока"]')
  const button = (parent: Element, label: string) =>
    [...parent.querySelectorAll<HTMLButtonElement>('button')].find(element =>
      (element.getAttribute('aria-label') ?? element.textContent?.trim()) === label,
    )!
  const blockElement = (id: string) => textbox().querySelector<HTMLElement>(`[data-block-id="${id}"]`)!

  async function openActions(id: string, left = 42) {
    const rail = await showAt(blockElement(id), left > 200 ? 680 : 280)
    const trigger = rail.querySelector<HTMLButtonElement>('button[aria-label="Открыть меню блока"]')!
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      ...rect, top: 190, bottom: 212, left, right: left + 22, height: 22, width: 22,
    })
    await click(trigger)
    expect(actionMenu()).not.toBeNull()
    return trigger
  }

  async function openPalette(id: string) {
    await openActions(id)
    await click(button(actionMenu()!, 'Цвет фона блока'))
    return palette()!
  }

  it.each([
    ['Добавить блок', menu, 'Заголовок 1 уровня', 'Заголовок 6 уровня'],
    ['Открыть меню блока', actionMenu, 'Удалить блок', 'Цвет фона блока'],
  ] as const)('starts %s on its container for pointer input and on its first item for keyboard input', async (label, popup, first, last) => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="block-menu-focus" blocks={[paragraph(firstId, 'Текст')]} onChange={onChange} />))
    const rail = await showAt(blockElement(firstId))
    const trigger = rail.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
    // Keep an editor selection to exercise the programmatic transfer of focus from editable content.
    await selectParagraph(0)
    const selection = textbox().editor.state.selection

    await pointerClick(trigger)
    expect(document.activeElement).toBe(popup())
    await key(popup()!, 'Enter')
    expect(onChange).not.toHaveBeenCalled()
    await key(popup()!, 'ArrowDown')
    expect(document.activeElement).toBe(button(popup()!, first))
    await key(document.activeElement!, 'Escape')
    expect(document.activeElement).toBe(trigger)

    await pointerClick(trigger)
    await key(popup()!, 'ArrowUp')
    expect(document.activeElement).toBe(button(popup()!, last))
    await key(document.activeElement!, 'Escape')

    await click(trigger) // Native button activation from Enter or Space emits a click with detail 0.
    expect(document.activeElement).toBe(button(popup()!, first))
    await key(document.activeElement!, 'Escape')
    expect(document.activeElement).toBe(trigger)
    expect(textbox().editor.state.selection.eq(selection)).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('keeps one ordered menu at the hovered block with attachment items available', async () => {
    prepareSelection()
    const blocks = [paragraph(firstId, 'Текст'), paragraph(secondId, 'Целевой блок')]
    const onChange = vi.fn()
    const render = (editable = true) => act(async () => root.render(
      <TextBlockRedactor noteId="block-menu" blocks={blocks} onChange={onChange} allowCodeBlockCreation={false}
        theme="dark" background="transparent" editable={editable} />,
    ))
    await render()
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400)
    const { editor } = textbox()
    await act(async () => editor.commands.setTextSelection({ from: 1, to: 4 }))
    const original = editor.state.selection
    const target = textbox().querySelector<HTMLElement>(`[data-block-id="${secondId}"]`)!
    const trigger = await openAt(target)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(menu()!.closest('[data-tbr-theme="dark"][data-tbr-background="transparent"]')).not.toBeNull()
    expect(menu()!.style.width).toBe('264px')
    expect(menu()!.style.bottom).toBe('54px')
    expect(menu()!.style.maxHeight).toBe('178px')
    expect([...menu()!.querySelectorAll('[role="menuitem"]')].map(button => button.getAttribute('aria-label'))).toEqual([
      'Заголовок 1 уровня', 'Заголовок 2 уровня', 'Заголовок 3 уровня', 'Цитата', 'Нумерованный список',
      'Маркированный список', 'Чек-лист', 'Абзац', 'Разделитель', 'Таблица', 'Изображение', 'Файл',
      'Заголовок 4 уровня', 'Заголовок 5 уровня', 'Заголовок 6 уровня',
    ])
    expect(item('Изображение').disabled).toBe(false)
    expect(item('Файл').disabled).toBe(false)
    await key(item('Таблица'), 'ArrowDown')
    expect(document.activeElement).toBe(item('Изображение'))
    await key(item('Изображение'), 'ArrowDown')
    expect(document.activeElement).toBe(item('Файл'))
    await key(item('Файл'), 'Escape')
    expect(document.activeElement).toBe(trigger)
    expect(menu()).toBeNull()
    expect(editor.state.selection.eq(original)).toBe(true)
    expect(onChange).not.toHaveBeenCalled()

    await openAt(target)
    await act(async () => host.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(menu()).toBeNull()
    await openAt(target)
    await act(async () => editor.commands.deleteRange({ from: editor.state.doc.firstChild!.nodeSize, to: editor.state.doc.content.size }))
    expect(menu()).toBeNull()
    await openAt(textbox().querySelector<HTMLElement>(`[data-block-id="${firstId}"]`)!)
    await render(false)
    expect(menu()).toBeNull()
    expect(trailing()).toBeNull()
  })

  it.each([
    ['Файл', 'file', 'Добавить файл', false],
    ['Изображение', 'image', 'Добавить изображение', true],
  ] as const)('inserts %s, focuses its placeholder, and undoes creation from the placeholder', async (label, type, placeholderLabel, replace) => {
    prepareSelection()
    const blocks = [replace ? createParagraph(firstId) : paragraph(firstId, 'Текст')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="insert-attachment" blocks={blocks} onChange={onChange} />))
    await openAt(blockElement(firstId))
    await key(item(label), 'Enter')
    await act(async () => { await new Promise(resolve => requestAnimationFrame(resolve)) })

    expect(onChange).toHaveBeenCalledOnce()
    const documentAfterInsert = onChange.mock.lastCall![0]
    const inserted = documentAfterInsert.at(-1)!
    expect(documentAfterInsert).toHaveLength(replace ? 1 : 2)
    expect(inserted).toMatchObject({ type, props: { url: '' }, children: [] })
    expect(version(inserted.id)).toBe(7)
    if (replace) expect(inserted.id).toBe(firstId)
    else expect(inserted.id).not.toBe(firstId)
    const placeholder = button(blockElement(inserted.id), placeholderLabel)
    expect(document.activeElement).toBe(placeholder)
    expect(host.querySelector('[role="dialog"]')).toBeNull()
    expect(await shortcut(placeholder, 'z', replace ? 'я' : 'z')).toBe(true)
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith(blocks)
    expect(await shortcut(textbox(), 'y', 'н')).toBe(true)
    expect(onChange).toHaveBeenLastCalledWith(documentAfterInsert)
  })

  it.each([
    ['Абзац', 'paragraph', undefined],
    ['Заголовок 1 уровня', 'heading', { level: 1 }],
    ['Заголовок 2 уровня', 'heading', { level: 2 }],
    ['Заголовок 3 уровня', 'heading', { level: 3 }],
    ['Заголовок 4 уровня', 'heading', { level: 4 }],
    ['Заголовок 5 уровня', 'heading', { level: 5 }],
    ['Заголовок 6 уровня', 'heading', { level: 6 }],
    ['Цитата', 'quote', undefined],
    ['Нумерованный список', 'numberedListItem', undefined],
    ['Маркированный список', 'bulletListItem', undefined],
    ['Чек-лист', 'checkListItem', { checked: false }],
    ['Блок кода', 'codeBlock', { language: 'text' }],
    ['Разделитель', 'divider', {}],
    ['Таблица', 'table', { textColor: 'default' }],
  ] as const)('inserts %s after the hovered block and undoes it once', async (label, type, props) => {
    prepareSelection()
    const blocks = [paragraph(firstId, 'Курсор здесь'), paragraph(secondId, 'После этого блока'), paragraph(thirdId, 'Дальше')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="insert" blocks={blocks} onChange={onChange} />))
    const { editor } = textbox()
    await openAt(textbox().querySelector<HTMLElement>(`[data-block-id="${secondId}"]`)!)
    await key(item(label), 'Enter')
    expect(menu()).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)
    const [first, second, inserted, last] = onChange.mock.lastCall![0]
    expect([first, second, last]).toEqual(blocks)
    expect(inserted).toMatchObject({ type, children: [], ...(props && { props }) })
    expect(version(inserted.id)).toBe(7)
    expect(blocks.every(block => block.id !== inserted.id)).toBe(true)
    expect(editor.state.selection.$from.parent.type.name).toBe(type === 'table' ? 'tableCellText' : type === 'divider' ? 'paragraph' : type)
    if (type === 'table') {
      expect(editor.state.selection.$from.pos).toBe(editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize + 4)
    }
    await key(textbox(), 'z', true)
    expect(onChange).toHaveBeenLastCalledWith(blocks)
  })

  it('reuses an empty last paragraph and restores it once on undo', async () => {
    prepareSelection()
    const blocks = [createParagraph(firstId)]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="reuse" blocks={blocks} onChange={onChange} />))
    const empty = textbox().querySelector('p')!
    const trigger = await openAt(empty)
    expect(trigger.closest('[data-tbr-block-handles]')?.querySelectorAll('button')).toHaveLength(2)
    await click(item('Абзац'))
    expect(onChange).not.toHaveBeenCalled()
    await openAt(empty)
    await click(item('Таблица'))
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange.mock.lastCall![0]).toMatchObject([{ id: firstId, type: 'table' }])
    const rows = [...textbox().querySelectorAll('tr')]
    expect(rows.map(row => row.children.length)).toEqual([3, 3])
    expect(textbox().editor.state.selection.$from.pos).toBe(4)
    expect(trailing()).not.toBeNull()
    await key(textbox(), 'z', true)
    expect(onChange).toHaveBeenLastCalledWith(blocks)
    expect(trailing()).not.toBeNull()
  })

  it.each([table(firstId), image(firstId), file(firstId, ''), divider(firstId)])(
    'continues below $type, focuses the existing paragraph on repeat, and undoes creation in one step',
    async block => {
      prepareSelection()
      const onChange = vi.fn<(document: NoteDocument) => void>()
      const blocks = [block]
      const render = (editable: boolean) => act(async () => root.render(
        <TextBlockRedactor noteId="trailing-after-atomic" blocks={blocks} onChange={onChange} editable={editable} />,
      ))
      await render(true)
      expect(trailing()).not.toBeNull()
      expect(textbox().editor.state.doc.childCount).toBe(1)
      await render(false)
      expect(trailing()).toBeNull()
      await click(blockElement(firstId).closest('[data-tbr-theme]')!)
      expect(onChange).not.toHaveBeenCalled()
      await render(true)
      const row = trailing()!
      await click(row)
      const added = textbox().editor.state.doc.lastChild!
      expect(version(added.attrs.id)).toBe(7)
      expect(added.attrs.id).not.toBe(firstId)
      expect(textbox().editor.state.selection.$from.parent).toBe(added)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange.mock.lastCall![0]).toEqual([block, createParagraph(added.attrs.id)])
      await act(async () => row.focus())
      await click(row)
      expect(document.activeElement).toBe(textbox())
      expect(textbox().editor.state.selection.$from.parent).toBe(added)
      expect(onChange).toHaveBeenCalledTimes(1)
      await key(textbox(), 'z', true)
      expect(onChange).toHaveBeenLastCalledWith(blocks)
      expect(trailing()).toBe(row)
    },
  )

  it('only saves the new paragraph and never treats the free area as a menu target', async () => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'trailing-row'
    const blocks = [paragraph(firstId, 'Содержимое')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => undefined)
    const onInitialDocument = vi.fn()
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, blocks, storage, deliver, onInitialDocument, onChange }} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(blocks)
    const row = trailing()!
    expect(row).not.toBeNull()
    expect(textbox().contains(row)).toBe(false)
    await selectParagraph(0)
    const clipboard = await copyFrom(textbox())
    expect(clipboard.get('text/html')).not.toContain('data-tbr-trailing-row')
    const trigger = await openAt(blockElement(firstId))
    await key(item('Заголовок 1 уровня'), 'Escape')
    const rail = trigger.closest(`.${handlesStyles.rail}`)!
    const viewport = row.parentElement!.parentElement!
    await act(async () => row.dispatchEvent(new MouseEvent('mousemove', { bubbles: true })))
    expect(rail.querySelector('button')).toBeNull()
    await act(async () => {
      viewport.scrollTop = 500
      viewport.dispatchEvent(new Event('scroll'))
      row.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }))
    })
    expect(rail.querySelector('button')).toBeNull()
    expect(menu()).toBeNull()
    expect(actionMenu()).toBeNull()
    await flushDebounce()
    expect(drafts.read(noteId)).toEqual([])
    expect(deliver).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()

    await click(blockElement(firstId))
    expect(onChange).not.toHaveBeenCalled()
    await click(row)
    expect(textbox().editor.state.selection.$from.parent.type.name).toBe('paragraph')
    await act(async () => textbox().editor.commands.setTextSelection(1))
    await click(row)
    expect(onChange).toHaveBeenCalledTimes(1)
    const saved = onChange.mock.lastCall![0]
    expect(saved).toEqual([blocks[0], createParagraph(saved[1].id)])
    expect(textbox().editor.state.selection.$from.parent.attrs.id).toBe(saved[1].id)
    expect(drafts.read(noteId)[0].document).toEqual(saved)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, { kind: 'range', after: firstId, before: null, deletedIds: [], blocks: saved.slice(1) })
    await click(row)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(drafts.read(noteId)).toEqual([])

    await act(async () => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={saved} />))
    await click(trailing()!)
    expect(textbox().editor.state.doc.lastChild?.attrs.id).toBe(saved[1].id)
    expect(textbox().editor.state.doc.childCount).toBe(2)
  })

  it('focuses the sole empty paragraph in a newly opened note without publishing a change', async () => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="continue-empty" blocks={[]} onChange={onChange} />))
    const empty = textbox().editor.state.doc.firstChild
    await click(trailing()!)
    await click(trailing()!)
    expect(textbox().editor.state.selection.$from.parent).toBe(empty)
    expect(textbox().editor.state.doc.childCount).toBe(1)
    expect(document.activeElement).toBe(textbox())
    expect(onChange).not.toHaveBeenCalled()
  })

  it('pins the actions menu, opens to the left when possible, and switches to insertion without editing', async () => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'block-actions'
    const blocks = [paragraph(firstId, 'Текст'), paragraph(secondId, 'Целевой блок')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => undefined)
    const onChange = vi.fn()
    const render = (editable = true) => act(async () => root.render(
      <TextBlockRedactor {...{ noteId, blocks, storage, deliver, onChange, editable }} />,
    ))
    await render()
    const { editor } = textbox()
    await act(async () => editor.commands.setTextSelection({ from: 1, to: 4 }))
    const selection = editor.state.selection
    const trigger = await openActions(secondId, 300)
    expect(actionMenu()!.style.left).toBe('104px')
    const remove = button(actionMenu()!, 'Удалить блок')
    expect(document.activeElement).toBe(remove)
    await act(async () => blockElement(firstId).dispatchEvent(new MouseEvent('mousemove', { bubbles: true })))
    expect(trigger.closest('[data-tbr-block-handles]')?.getAttribute('data-tbr-block-handles')).toBe(secondId)
    await key(remove, 'ArrowDown')
    expect(document.activeElement).toBe(button(actionMenu()!, 'Цвет фона блока'))
    await key(document.activeElement!, 'Enter')
    expect(palette()).not.toBeNull()
    await key(document.activeElement!, 'ArrowLeft')
    expect(actionMenu()).not.toBeNull()
    await key(document.activeElement!, 'Escape')
    expect(actionMenu()).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(editor.state.selection.eq(selection)).toBe(true)

    await openActions(secondId)
    expect(actionMenu()!.style.left).toBe('42px')
    const add = trigger.parentElement!.querySelector<HTMLButtonElement>('button[aria-label="Добавить блок"]')!
    await act(async () => add.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    await click(add)
    expect(actionMenu()).toBeNull()
    expect(menu()).not.toBeNull()
    await click(trigger)
    expect(menu()).toBeNull()
    expect(actionMenu()).not.toBeNull()
    await act(async () => host.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(actionMenu()).toBeNull()
    await openActions(secondId)
    await render(false)
    expect(actionMenu()).toBeNull()
    expect(host.querySelector('button[aria-label="Открыть меню блока"]')).toBeNull()
    expect(editor.state.selection.eq(selection)).toBe(true)
    await flushDebounce()
    expect(onChange).not.toHaveBeenCalled()
    expect(drafts.read(noteId)).toEqual([])
    expect(deliver).not.toHaveBeenCalled()
  })

  it('deletes only the targeted block and saves the removal with a single undo step', async () => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'remove-block'
    const blocks = [paragraph(firstId, 'Выделение здесь'), table(secondId), paragraph(thirdId, 'Дальше')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => undefined)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, blocks, storage, deliver, onChange }} />))
    await act(async () => textbox().editor.commands.setTextSelection({ from: 1, to: 6 }))
    await openActions(secondId)
    expect(button(actionMenu()!, 'Цвет фона блока')).toBeUndefined()
    await click(button(actionMenu()!, 'Удалить блок'))
    const remaining = [blocks[0], blocks[2]]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(remaining)
    expect(document.activeElement).toBe(textbox())
    expect(drafts.read(noteId)[0].document).toEqual(remaining)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, {
      kind: 'range', deletedIds: [secondId], after: firstId, before: thirdId, blocks: [],
    })
    await key(textbox(), 'z', true)
    expect(onChange).toHaveBeenLastCalledWith(blocks)
  })

  it.each(['caret', 'cell range'])('deletes a table through its menu with a %s inside it', async selection => {
    prepareSelection()
    const blocks = [paragraph(firstId, 'Before'), table(secondId), paragraph(thirdId, 'After')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="remove-active-table" {...{ blocks, onChange }} />))
    const { editor } = textbox()
    await act(async () => {
      const { state, view } = editor
      const start = state.doc.child(0).nodeSize + 1
      const map = TableMap.get(state.doc.child(1))
      if (selection === 'caret') {
        editor.commands.setTextSelection(start + map.map[3] + 2)
      } else {
        view.dispatch(state.tr.setSelection(CellSelection.create(state.doc, start + map.map[4], start + map.map[5])))
      }
    })
    const before = editor.state.selection
    await openActions(secondId)
    expect(editor.state.selection.eq(before)).toBe(true)
    await click(button(actionMenu()!, 'Удалить блок'))
    expect(onChange).toHaveBeenCalledExactlyOnceWith([blocks[0], blocks[2]])
    expect(blockElement(secondId)).toBeNull()
    expect(document.activeElement).toBe(textbox())
    await key(textbox(), 'z', true)
    expect(onChange).toHaveBeenLastCalledWith(blocks)
  })

  it('deletes the table whose menu was opened while the caret is in another table', async () => {
    prepareSelection()
    const blocks = [table(firstId), table(secondId), paragraph(thirdId, 'After')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="remove-other-table" {...{ blocks, onChange }} />))
    const { editor } = textbox()
    await act(async () => editor.commands.setTextSelection(1 + TableMap.get(editor.state.doc.child(0)).map[0] + 2))
    await openActions(secondId)
    await click(button(actionMenu()!, 'Удалить блок'))
    expect(onChange).toHaveBeenCalledExactlyOnceWith([blocks[0], blocks[2]])
    expect(blockElement(firstId)).not.toBeNull()
    expect(blockElement(secondId)).toBeNull()
  })

  it('replaces the sole table from its menu and restores both UUIDs through undo and redo', async () => {
    prepareSelection()
    const blocks = [table(firstId)]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="remove-last-table" {...{ blocks, onChange }} />))
    const { editor } = textbox()
    await act(async () => editor.commands.setTextSelection(1 + TableMap.get(editor.state.doc.child(0)).map[0] + 2))
    await openActions(firstId)
    await click(button(actionMenu()!, 'Удалить блок'))
    expect(onChange).toHaveBeenCalledTimes(1)
    const [replacement] = onChange.mock.lastCall![0]
    expect(replacement).toEqual(createParagraph(replacement.id))
    expect(version(replacement.id)).toBe(7)
    expect(replacement.id).not.toBe(firstId)
    expect(editor.state.selection.$from.parent.attrs.id).toBe(replacement.id)
    expect(document.activeElement).toBe(textbox())
    await key(textbox(), 'z', true)
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith(blocks)
    await key(textbox(), 'y', true)
    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenLastCalledWith([replacement])
  })

  it('replaces the sole removed block with a new paragraph and restores it on undo', async () => {
    prepareSelection()
    const blocks = [divider(firstId)]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="remove-last" {...{ blocks, onChange }} />))
    await openActions(firstId)
    await click(button(actionMenu()!, 'Удалить блок'))
    expect(onChange).toHaveBeenCalledTimes(1)
    const [replacement] = onChange.mock.lastCall![0]
    expect(replacement).toEqual(createParagraph(replacement.id))
    expect(version(replacement.id)).toBe(7)
    expect(replacement.id).not.toBe(firstId)
    expect(textbox().editor.state.selection.$from.parent.attrs.id).toBe(replacement.id)
    await key(textbox(), 'z', true)
    expect(textbox().editor.state.doc.firstChild?.type.name).toBe('divider')
    expect(onChange).toHaveBeenLastCalledWith(blocks)
  })

  it('changes and resets only the whole paragraph background and skips a repeated choice', async () => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'block-background'
    const block: ParagraphBlock = {
      ...paragraph(secondId, 'Подложка'),
      props: { textColor: 'red', backgroundColor: 'default', textAlignment: 'right' },
      content: [{ type: 'text', text: 'Подложка', styles: { bold: true, textColor: 'red', backgroundColor: 'yellow' } }],
    }
    const blocks = [paragraph(firstId, 'Курсор здесь'), block]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => undefined)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, blocks, storage, deliver, onChange }} />))
    await act(async () => textbox().editor.commands.setTextSelection(1))
    const selection = textbox().editor.state.selection
    const redOption = button(await openPalette(secondId), 'Красный')
    expect(redOption.querySelector<HTMLElement>('span')?.style.backgroundColor).toBe('var(--tbr-document-background-red, #FBE4E4)')
    const coloredMarker = blockElement(secondId).querySelector<HTMLElement>('[data-tbr-color="backgroundColor"]')
    expect(coloredMarker?.style.backgroundColor).toBe('var(--tbr-document-background-yellow, #FBF3DB)')
    await click(redOption)
    const colored = { ...block, props: { ...block.props, backgroundColor: 'red' } }
    expect(onChange).toHaveBeenCalledExactlyOnceWith([blocks[0], colored])
    expect(blockElement(secondId).style.backgroundColor).toBe('var(--tbr-document-background-red, #FBE4E4)')
    expect(textbox().editor.state.selection.eq(selection)).toBe(true)
    expect(drafts.read(noteId)[0].document).toEqual([blocks[0], colored])
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, { kind: 'edit', block: colored })

    const red = button(await openPalette(secondId), 'Красный')
    expect(red.getAttribute('aria-checked')).toBe('true')
    await click(red)
    await flushDebounce()
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(drafts.read(noteId)).toEqual([])
    await click(button(await openPalette(secondId), 'По умолчанию'))
    expect(onChange).toHaveBeenLastCalledWith(blocks)
    expect(blockElement(secondId).style.backgroundColor).toBe('')
    await key(textbox(), 'z', true)
    expect(onChange).toHaveBeenLastCalledWith([blocks[0], colored])
    await key(textbox(), 'y', true)
    expect(onChange).toHaveBeenLastCalledWith(blocks)
  })

  const textBlocks: NoteDocument = [
    heading(firstId, 'Заголовок', 4),
    { ...createParagraph(firstId, 'Цитата'), type: 'quote', props: { textColor: 'red' } },
    { ...createParagraph(firstId, 'Пункт'), type: 'bulletListItem', props: undefined },
    { ...createParagraph(firstId, 'Пункт'), type: 'numberedListItem', props: { start: 5 } },
    { ...createParagraph(firstId, 'Задача'), type: 'checkListItem', props: { checked: true } },
  ]

  it.each(textBlocks)('preserves $type properties when coloring the whole block and resetting', async block => {
    prepareSelection()
    const blocks = [block]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="block-color-types" {...{ blocks, onChange }} />))
    await click(button(await openPalette(firstId), 'Розовый'))
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{ ...block, props: { ...block.props, backgroundColor: 'pink' } }])
    expect(blockElement(firstId).style.backgroundColor).toBe('var(--tbr-document-background-pink, #F4DFEB)')
    await click(button(await openPalette(firstId), 'По умолчанию'))
    expect(onChange).toHaveBeenLastCalledWith(blocks)
    expect(blockElement(firstId).style.backgroundColor).toBe('')
  })
})

describe('Markdown clipboard paste', () => {
  const codexSample = [
    "Да. Вот рыба для копирования. Цветные метки обозначают места, где можно задать цвет в исходном редакторе. Реальный цвет текста и сворачиваемые блоки зависят от того, как чат отображает и копирует форматирование.",
    "",
    "# План запуска проекта",
    "",
    "Первый абзац: **жирный текст**, *курсив*, ***жирный курсив*** и ~~зачёркнутый текст~~.",
    "",
    "",
    "Второй абзац: 🟥 красный текст, 🟦 синий текст, 🟨 текст на жёлтой подложке.",
    "",
    "",
    "Третий абзац: строчный код `status = \"ready\"` и [ссылка на документацию](https://example.com/).",
    "",
    "## Порядок работы",
    "",
    "1. **Подготовить материалы**",
    "   - Собрать исходники.",
    "   - Проверить *оформление*.",
    "2. **Проверить результат**",
    "   - Сверить заголовки.",
    "   - Проверить порядок вложенных пунктов.",
    "",
    "## Чек-лист",
    "",
    "- [x] Создать черновик.",
    "- [ ] Проверить цвета текста и подложки.",
    "  - [x] Проверить жирный и курсив.",
    "  - [ ] Проверить ссылку и строчный код.",
    "- [ ] Сохранить и заново открыть документ.",
    "",
    "## Сворачиваемый раздел",
    "",
    "<details>",
    "<summary>Показать детали запуска</summary>",
    "",
    "Внутри сворачиваемого блока есть **важное замечание** и *дополнительный текст*.",
    "",
    "- Первый вложенный пункт.",
    "- Второй вложенный пункт.",
    "",
    "</details>",
  ].join('\n')

  it.each(['confirmed', 'draft'] as const)('pastes the Codex sample and reopens its %s snapshot', async mode => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'codex-markdown'
    const source = [paragraph(firstId, '')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const onInitialDocument = vi.fn()
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onChange }} blocks={source} />))
    const textbox = await selectParagraph(0)
    await pasteText(textbox, codexSample)
    const snapshot = onChange.mock.lastCall![0]
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(snapshot.map(block => block.type)).toEqual([
      'paragraph', 'heading', 'paragraph', 'paragraph', 'paragraph', 'heading',
      'numberedListItem', 'bulletListItem', 'bulletListItem', 'numberedListItem', 'bulletListItem', 'bulletListItem',
      'heading', 'checkListItem', 'checkListItem', 'checkListItem', 'checkListItem', 'checkListItem',
      'heading', 'paragraph', 'paragraph', 'bulletListItem', 'bulletListItem', 'paragraph',
    ])
    expect(snapshot.every(block => validate(block.id) && version(block.id) === 7 && !block.children.length)).toBe(true)
    expect(new Set(snapshot.map(({ id }) => id)).size).toBe(snapshot.length)
    expect(Array.from(textbox.querySelectorAll('h1,h2'), element => element.textContent)).toEqual([
      'План запуска проекта', 'Порядок работы', 'Чек-лист', 'Сворачиваемый раздел',
    ])
    expect(Array.from(textbox.querySelectorAll('[data-list-number]'), item => item.getAttribute('data-list-number')))
      .toEqual(['1', '1'])
    expect(Array.from(textbox.querySelectorAll<HTMLInputElement>('input[type=checkbox]'), input => input.checked))
      .toEqual([true, false, true, false, false])
    expect(snapshot[2]).toMatchObject({ content: [
      { text: 'Первый абзац: ', styles: {} },
      { text: 'жирный текст', styles: { bold: true } },
      { text: ', ', styles: {} },
      { text: 'курсив', styles: { italic: true } },
      { text: ', ', styles: {} },
      { text: 'жирный курсив', styles: { bold: true, italic: true } },
      { text: ' и ', styles: {} },
      { text: 'зачёркнутый текст', styles: { strike: true } },
      { text: '.', styles: {} },
    ] })
    expect(textbox.querySelector('code')?.textContent).toBe('status = "ready"')
    expect(textbox.querySelector('a')?.getAttribute('href')).toBe('https://example.com/')
    expect(textbox.querySelector('details')).toBeNull()
    expect(textbox.textContent).toContain('<summary>Показать детали запуска</summary>')
    expect(renderedParagraphs().every(({ text }) => text)).toBe(true)

    if (mode === 'confirmed') {
      await flushDebounce()
      expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, expect.objectContaining({ blocks: snapshot }))
      expect(drafts.read(noteId)).toEqual([])
    } else {
      expect(drafts.read(noteId)[0]?.document).toEqual(snapshot)
      expect(deliver).not.toHaveBeenCalled()
    }
    await act(async () => root.render(<TextBlockRedactor noteId="other" blocks={[]} />))
    const blocks = mode === 'confirmed' ? snapshot : source
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onInitialDocument, blocks }} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(snapshot)
  })

  it('uses native data, HTML, Markdown and plain text in order and honors paste without formatting', async () => {
    prepareSelection()
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="markdown-priority" blocks={[]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    const native = JSON.stringify({ version: 1, kind: 'inline', content: [{ type: 'text', text: 'Свой', styles: { bold: true } }] })
    await pasteText(textbox, '# Markdown', '<p><em>HTML</em></p>', native)
    expect(textbox.querySelector('strong')?.textContent).toBe('Свой')
    await pasteText(await selectParagraph(0), '# Markdown', '<p><em>HTML</em></p>', 'broken json')
    expect(textbox.querySelector('em')?.textContent).toBe('HTML')
    await pasteText(await selectParagraph(0), '# Markdown', '', 'broken json')
    expect(textbox.querySelector('h1')?.textContent).toBe('Markdown')

    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    await act(async () => { editor.commands.setTextSelection({ from: 1, to: 9 }) })
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true, key: 'V', keyCode: 86, ctrlKey: true, shiftKey: true,
    })))
    await pasteText(textbox, '# Дословно\n\n- [x] Текст')
    expect(onChange.mock.lastCall![0].map(block => 'content' in block && Array.isArray(block.content) &&
      inlineContentText(block.content)))
      .toEqual(['# Дословно', '', '- [x] Текст'])
  })

  it('replaces selections without changing surviving edges and isolates Markdown from adjacent history', async () => {
    prepareSelection()
    const source: NoteDocument = [
      { ...paragraph(firstId, ''), content: [{ type: 'text', text: 'До', styles: { italic: true } }, { type: 'text', text: ' убрать', styles: {} }] },
      { ...paragraph(secondId, ''), content: [{ type: 'text', text: 'убрать ', styles: {} }, { type: 'text', text: 'После', styles: { bold: true } }] },
      paragraph(thirdId, 'Сосед'),
    ]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="markdown-edges" blocks={source} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    const undo = async () => {
      await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'z', ctrlKey: true })))
    }
    await act(async () => { editor.commands.setTextSelection({ from: 3, to: 10 }) })
    await pasteText(textbox, '~~X~~')
    expect(onChange.mock.lastCall![0][0]).toMatchObject({
      id: firstId, type: 'paragraph',
      content: [{ text: 'До', styles: { italic: true } }, { text: 'X', styles: { strike: true } }],
    })
    await undo()
    expect(onChange.mock.lastCall![0]).toEqual(source)

    const to = editor.state.doc.child(0).nodeSize + 1 + 'убрать '.length
    await act(async () => { editor.commands.setTextSelection({ from: 3, to }) })
    await pasteText(textbox, '## Заголовок\n- [x] **Пункт**')
    expect(onChange.mock.lastCall![0]).toMatchObject([
      { id: firstId, content: [{ text: 'До', styles: { italic: true } }] },
      { type: 'heading', props: { level: 2 } },
      { type: 'checkListItem', props: { checked: true }, content: [{ text: 'Пункт', styles: { bold: true } }] },
      { id: secondId, content: [{ text: 'После', styles: { bold: true } }] },
      source[2],
    ])
    await undo()
    expect(onChange.mock.lastCall![0]).toEqual(source)
  })

  it('keeps both paragraph properties when inline Markdown replaces an across-block selection', async () => {
    prepareSelection()
    const source = [
      { ...paragraph(firstId, 'До убрать'), props: { textColor: 'brown', backgroundColor: 'default', textAlignment: 'right' as const } },
      { ...paragraph(secondId, 'убрать После'), props: { textColor: 'default', backgroundColor: 'yellow', textAlignment: 'center' as const } },
    ]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="markdown-appearance" blocks={source} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    const to = editor.state.doc.child(0).nodeSize + 1 + 'убрать '.length
    await act(async () => { editor.commands.setTextSelection({ from: 3, to }) })
    await pasteText(textbox, '**Между**')
    expect(onChange.mock.lastCall![0]).toMatchObject([
      { id: firstId, props: source[0].props, content: [{ text: 'До' }] },
      { type: 'paragraph', content: [{ text: 'Между', styles: { bold: true } }] },
      { id: secondId, props: source[1].props, content: [{ text: 'После' }] },
    ])
  })

  it('keeps Markdown literal in a code block and removes the inline code style when disabled', async () => {
    prepareSelection()
    const source: NoteDocument = [{
      id: firstId, type: 'codeBlock', props: { language: 'text' }, children: [],
      content: [{ type: 'text', text: 'code', styles: {} }],
    }, paragraph(secondId, '')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="markdown-code" blocks={source}
      allowCodeBlockCreation={false} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    await act(async () => { editor.commands.setTextSelection({ from: 1, to: 5 }) })
    await pasteText(textbox, '# H\n- [x] задача')
    expect(onChange.mock.lastCall![0][0]).toMatchObject({
      id: firstId, type: 'codeBlock', content: [{ text: '# H\n- [x] задача', styles: {} }],
    })
    await pasteText(await selectParagraph(0), '`строчный`')
    expect(onChange.mock.lastCall![0][1]).toMatchObject({
      id: secondId, type: 'paragraph', content: [{ text: 'строчный', styles: {} }],
    })
  })
})


describe('formatted HTML clipboard paste', () => {
  it('normalizes legacy colors in confirmed and restored snapshots before delivery', async () => {
    vi.useFakeTimers()
    const noteId = 'legacy-colors'
    const drafts = createLocalDraftStore(memoryStorage())
    const updateBlock = vi.fn(async () => undefined)
    const updateBlocksOperations = vi.fn(async () => undefined)
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const issue = vi.fn()
    const legacy = {
      ...paragraph(firstId, 'Первый'),
      props: { textColor: '#E03E3E', backgroundColor: '#DDEBF1' },
      content: [{ type: 'text' as const, text: 'Первый', styles: { textColor: 'rgb(224, 62, 62)', backgroundColor: '#FBF3DB' } }],
    }
    const canonical = {
      ...legacy, props: { textColor: 'red', backgroundColor: 'blue' },
      content: [{ type: 'text' as const, text: 'Первый', styles: { textColor: 'red', backgroundColor: 'yellow' } }],
    }
    const second = paragraph(secondId, 'Второй')
    const session = createNoteOpening(true, drafts)
    expect(session.checkNoteVersion(noteId, [legacy, second])).toEqual([canonical, second])
    const close = session.connect(deliver, issue)
    await flushDebounce()
    expect(updateBlock).not.toHaveBeenCalled()
    expect(drafts.read(noteId)).toEqual([])
    const edited = paragraph(secondId, 'Правка')
    session.update([canonical, edited])
    await flushDebounce()
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(secondId, { ...edited, noteId })
    close?.()

    const changed = { ...legacy, content: [{ ...legacy.content[0], text: 'Изменено' }] }
    drafts.open(noteId).write([changed, edited])
    const restored = createNoteOpening(true, drafts)
    const result = restored.checkNoteVersion(noteId, [legacy, second])
    expect(result).toEqual([{ ...canonical, content: [{ ...canonical.content[0], text: 'Изменено' }] }, edited])
    const disconnect = restored.connect(deliver, issue)
    await flushDebounce()
    expect(updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId, operations: [
        { operation: 'DELETE', ids: [firstId, secondId] },
        { operation: 'CREATE', blocks: result, position: { after: null, before: null } },
      ],
    })
    expect(issue).not.toHaveBeenCalled()
    disconnect?.()
  })

  it('keeps literal colors and alignment separated from inline marks and source CSS', async () => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="external-appearance" blocks={[]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    await pasteText(textbox, 'fallback', `
      <p style="color: #E03E3E; background-color: #203F60; text-align: center; font-size: 99px">До
        <strong><a href="https://example.test/guide" style="color: #4D6461; background-color: rgba(0, 0, 255, 0.4)">ссылка</a></strong>
        <code style="color: red">код</code> <em style="color: var(--secret); background-color: Canvas">текст</em>
      </p>`)
    const [block] = onChange.mock.lastCall![0]
    expect(block.type).toBe('paragraph')
    expect(block.props).toMatchObject({
      textColor: 'red', backgroundColor: 'blue', textAlignment: 'center',
    })
    expect(block.content).toEqual([
      { type: 'text', text: 'До ', styles: {} },
      { type: 'link', href: 'https://example.test/guide', content: [
        { type: 'text', text: 'ссылка', styles: { bold: true, textColor: 'green' } },
      ] },
      { type: 'text', text: ' ', styles: {} },
      { type: 'text', text: 'код', styles: { code: true } },
      { type: 'text', text: ' ', styles: {} },
      { type: 'text', text: 'текст', styles: { italic: true } },
    ])
    const element = textbox.querySelector('p')!
    expect(element.style.color).toBe('rgb(224, 62, 62)')
    expect(element.style.backgroundColor).toBe('var(--tbr-document-background-blue, #DDEBF1)')
    expect(element.getAttribute('data-text-alignment')).toBe('center')
    expect(element.style.fontSize).toBe('')
  })

  it('keeps appearance on headings, quotes, and nested items with their existing list semantics', async () => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="external-blocks" blocks={[]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    const headings = [1, 2, 3, 4, 5, 6].map(level =>
      `<h${level} style="color: #0B6E99; background-color: transparent; text-align: justify">Заголовок ${level}</h${level}>`,
    ).join('')
    await pasteText(textbox, 'fallback', headings + `
      <blockquote style="background-color: #F4DFEB"><p style="color: #4D6461">Цитата</p></blockquote>
      <ol start="5"><li style="color: #0B6E99; text-align: right">Родитель
        <ul><li style="background-color: #F6E9D9; text-align: center"><em>Вложенный</em></li>
        <li style="color: #4D6461; text-align: justify"><input type="checkbox" checked>Флажок</li></ul>
      </li><li>Сосед</li></ol>`)
    const snapshot: NoteDocument = onChange.mock.lastCall![0]
    expect(snapshot.slice(0, 6)).toMatchObject([1, 2, 3, 4, 5, 6].map(level => ({
      type: 'heading', props: { level, textColor: 'blue', backgroundColor: 'default', textAlignment: 'justify' },
    })))
    expect(snapshot.slice(6)).toMatchObject([
      { type: 'quote', props: { backgroundColor: 'pink' }, content: [{ text: 'Цитата', styles: { textColor: 'green' } }] },
      { type: 'numberedListItem', props: { start: 5, textColor: 'blue', textAlignment: 'right' }, content: [{ text: 'Родитель' }] },
      { type: 'bulletListItem', props: { backgroundColor: 'orange', textAlignment: 'center' }, content: [{ text: 'Вложенный', styles: { italic: true } }] },
      { type: 'checkListItem', props: { checked: true, textColor: 'green', textAlignment: 'justify' }, content: [{ text: 'Флажок' }] },
      { type: 'numberedListItem', content: [{ text: 'Сосед', styles: {} }] },
    ])
    expect(snapshot.every(block => block.children.length === 0)).toBe(true)
    expect(snapshot.at(-1)?.props).toBeUndefined()
    expect(Array.from(textbox.querySelectorAll('[data-list-number]'), item => item.getAttribute('data-list-number'))).toEqual(['5', '1'])
    expect(textbox.querySelector<HTMLInputElement>('input[type=checkbox]')?.checked).toBe(true)
  })

  it.each(['left', 'center', 'right', 'justify'])('keeps explicit %s alignment on an inserted paragraph and preserves styled edges', async textAlignment => {
    prepareSelection()
    const before: ParagraphBlock = {
      ...paragraph(firstId, ''),
      props: { textColor: 'red', backgroundColor: 'yellow', textAlignment: 'center' },
      content: [{ type: 'text', text: 'ДоПосле', styles: { italic: true } }],
    }
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="colored-edges" blocks={[before]} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
    await act(async () => { textbox.editor.commands.setTextSelection(3) })
    await pasteText(textbox, 'fallback', `<p style="text-align: ${textAlignment}"><strong>Абзац</strong></p>`)
    expect(onChange.mock.lastCall?.[0]).toMatchObject([
      { id: firstId, props: before.props, content: [{ text: 'До', styles: { italic: true } }] },
      { type: 'paragraph', props: { textAlignment }, content: [{ text: 'Абзац', styles: { bold: true } }] },
      { props: before.props, content: [{ text: 'После', styles: { italic: true } }] },
    ])
    expect(onChange.mock.lastCall?.[0][2].id).not.toBe(firstId)
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'z', ctrlKey: true })))
    expect(onChange.mock.lastCall?.[0]).toEqual([before])
  })

  it.each(['paragraph', 'heading'] as const)('delivers a color-only edit of a %s and reopens its draft and confirmed snapshot', async type => {
    prepareSelection()
    vi.useFakeTimers()
    const appearance = { textColor: 'red', backgroundColor: 'blue', textAlignment: 'center' as const }
    const source: (ParagraphBlock | HeadingBlock)[] = type === 'heading'
      ? [{ ...heading(firstId, 'Строка', 6), props: { ...appearance, level: 6 } }]
      : [{ ...paragraph(firstId, 'Строка'), props: appearance }]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn()
    const onInitialDocument = vi.fn()
    const noteId = 'imported-color'
    const renderNote = async (blocks: NoteDocument) => {
      await act(async () => root.render(<TextBlockRedactor {...{ noteId, blocks, storage, deliver, onChange, onInitialDocument }} />))
    }
    const renderedColor = () => host.querySelector<HTMLElement>(`.tiptap ${type === 'heading' ? 'h6' : 'p'}`)?.style.color
    await renderNote(source)
    expect(renderedColor()).toBe('rgb(224, 62, 62)')
    const textbox = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor: Editor }
    const { state, view } = textbox.editor
    await act(async () => view.dispatch(state.tr.setNodeMarkup(0, undefined, { ...state.doc.firstChild!.attrs, textColor: 'brown' })))
    const saved = structuredClone(source)
    saved[0].props.textColor = 'brown'
    expect(onChange).toHaveBeenCalledExactlyOnceWith(saved)
    expect(drafts.read(noteId)[0]?.document).toEqual(saved)
    await act(async () => root.render(<TextBlockRedactor noteId="different" blocks={[]} />))
    await renderNote(source)
    expect(onInitialDocument).toHaveBeenLastCalledWith(saved)
    expect(renderedColor()).toBe('rgb(100, 71, 58)')
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, { kind: 'edit', block: saved[0] })
    await act(async () => root.render(<TextBlockRedactor noteId="different" blocks={[]} />))
    await renderNote(saved)
    expect(onInitialDocument).toHaveBeenLastCalledWith(saved)
    expect(renderedColor()).toBe('rgb(100, 71, 58)')
  })

  it.each(['draft', 'confirmed'] as const)('reopens imported formatting from the %s snapshot', async mode => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'imported-snapshot'
    const source = [paragraph(firstId, '')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const onInitialDocument = vi.fn()
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onChange }} blocks={source} />))
    const textbox = await selectParagraph(0)
    await pasteText(textbox, 'fallback', `
      <h2 style="text-align: center; background-color: #DDEBF1"><span style="color: #DFAB01">Заголовок</span></h2>
      <ul><li style="text-align: right; color: #E03E3E">Родитель<ul><li style="background-color: #F4DFEB">Пункт</li></ul></li></ul>
    `)
    const [snapshot] = onChange.mock.lastCall!
    expect(snapshot).toMatchObject([
      { type: 'heading', props: { level: 2, backgroundColor: 'blue', textAlignment: 'center' },
        content: [{ text: 'Заголовок', styles: { textColor: 'yellow' } }] },
      { type: 'bulletListItem', props: { textColor: 'red', textAlignment: 'right' }, children: [] },
      { type: 'bulletListItem', props: { backgroundColor: 'pink' }, children: [] },
    ])
    if (mode === 'confirmed') {
      await flushDebounce()
      expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, { kind: 'range', deletedIds: [firstId], blocks: snapshot, after: null, before: null })
      expect(drafts.read(noteId)).toEqual([])
    } else {
      expect(drafts.read(noteId)[0]?.document).toEqual(snapshot)
      expect(deliver).not.toHaveBeenCalled()
    }

    await act(async () => root.render(<TextBlockRedactor noteId="other" blocks={[]} />))
    const blocks = mode === 'confirmed' ? snapshot : source
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onInitialDocument, blocks }} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(snapshot)
    expect(host.querySelector('h2')?.style.backgroundColor).toBe('var(--tbr-document-background-blue, #DDEBF1)')
  })

  it.each([true, false])('keeps styled neighbors and code whitespace with allowCodeBlockCreation=%s', async allowCodeBlockCreation => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="clipboard-code" blocks={[]} {...{ allowCodeBlockCreation, onChange }} />))
    const textbox = await selectParagraph(0)
    await pasteText(textbox, 'plain\n\nplain\n\nplain', '<p><strong>До</strong></p><pre><code data-language="js">  a\n\n  b\n</code></pre><blockquote>Начало <em>цитата</em></blockquote><p><u>После</u></p>')
    expect(onChange.mock.lastCall?.[0]).toMatchObject([
      { type: 'paragraph', content: [{ text: 'До', styles: { bold: true } }] },
      { type: allowCodeBlockCreation ? 'codeBlock' : 'paragraph', content: [{ text: '  a\n\n  b\n', styles: {} }],
        ...(allowCodeBlockCreation && { props: { language: 'js' } }) },
      { type: 'quote', content: [{ text: 'Начало ' }, { text: 'цитата', styles: { italic: true } }] },
      { type: 'paragraph', content: [{ text: 'После', styles: { underline: true } }] },
    ])
  })

  it('retains the styled label of invalid and oversized external links', async () => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="clipboard-links" blocks={[]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    const long = 'https://example.test/'.padEnd(1001, 'a')
    await pasteText(textbox, 'fallback', `<blockquote><a href="/relative"><strong>минимум</strong></a> <a href="${long}"><em>максимум</em></a></blockquote>`)
    expect(onChange.mock.lastCall?.[0]).toMatchObject([{ type: 'quote', content: [
      { type: 'text', text: 'минимум', styles: { bold: true } },
      { type: 'text', text: ' ', styles: {} },
      { type: 'text', text: 'максимум', styles: { italic: true } },
    ] }])
  })

  it.each(['confirmed', 'draft'] as const)('pastes real BlockNote clipboard data and reopens the %s snapshot', async mode => {
    prepareSelection()
    vi.useFakeTimers()
    const noteId = 'rich-clipboard'
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const onInitialDocument = vi.fn()
    const source = [paragraph(firstId, '')]
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onChange }} blocks={source} />))
    const textbox = await selectParagraph(0)
    await pasteText(textbox, blockNoteClipboard.text, blockNoteClipboard.html)

    expect(onChange).toHaveBeenCalledTimes(1)
    const [snapshot] = onChange.mock.lastCall!
    const text = (value: string, styles = {}) => ({ type: 'text', text: value, styles })
    expect(snapshot).toMatchObject([
      { type: 'heading', props: { level: 2 }, content: [text('Заголовок')] },
      { type: 'paragraph', content: [text('Первый '), text('жирный', { bold: true }), text(' и '), text('курсив', { italic: true })] },
      { type: 'paragraph', content: [text('Второй '), text('код', { code: true }), text(' и '), text('стили', { underline: true, strike: true })] },
      { type: 'paragraph', content: [text('')] },
      { type: 'numberedListItem', props: { start: 5 }, content: [text('Родитель')] },
      { type: 'bulletListItem', content: [text('Вложенный', { italic: true })] },
      { type: 'checkListItem', props: { checked: true }, content: [text('Готово')] },
      { type: 'numberedListItem', content: [text('Следующий')] },
    ])
    expect(snapshot.every(block => !block.children.length && validate(block.id) && version(block.id) === 7)).toBe(true)
    expect(new Set(snapshot.map(block => block.id)).size).toBe(snapshot.length)
    expect(Array.from(textbox.querySelectorAll('[data-list-number]'), item => item.getAttribute('data-list-number'))).toEqual(['5', '1'])

    if (mode === 'confirmed') {
      await flushDebounce()
      expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, {
        kind: 'range', deletedIds: [firstId], blocks: snapshot, after: null, before: null,
      })
      expect(drafts.read(noteId)).toEqual([])
    } else {
      expect(drafts.read(noteId)[0]?.document).toEqual(snapshot)
      expect(deliver).not.toHaveBeenCalled()
    }

    await act(async () => root.render(<TextBlockRedactor noteId="other" blocks={[]} />))
    const blocks = mode === 'confirmed' ? snapshot : source
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, storage, deliver, onInitialDocument, blocks }} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(snapshot)
    expect(host.querySelector('h2')?.textContent).toBe('Заголовок')
    expect(host.querySelector('strong')?.textContent).toBe('жирный')
    expect(host.querySelector('em')?.textContent).toBe('курсив')
  })

  it('uses the editor schema for headings, literal text, soft breaks and all inline styles', async () => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="styles" blocks={[paragraph(firstId, '')]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    const headings = [1, 2, 3, 4, 5, 6].map(level => `<h${level} level="99" id="${secondId}"><b>Раздел ${level}</b></h${level}>`).join('')
    await pasteText(textbox, '# fallback', headings + '<p><b><i><u><del>аб</del></u></i></b> <a href="https://example.test"><i>метка</i></a><br><b><code>в</code></b><code><i>г</i></code><span style="font-weight: bold" data-tbr-color="textColor" data-tbr-color-value="red">д</span></p>')
    const snapshot: NoteDocument = onChange.mock.lastCall![0]
    expect(snapshot.slice(0, 6)).toMatchObject(
      [1, 2, 3, 4, 5, 6].map(level => ({ type: 'heading', props: { level } })),
    )
    expect(snapshot.find(block => block.id === secondId)).toBeUndefined()
    expect(textbox.querySelector('h6 strong')?.textContent).toBe('Раздел 6')
    expect(snapshot[6]).toMatchObject({ content: [
      { type: 'text', text: 'аб', styles: { bold: true, italic: true, underline: true, strike: true } },
      { type: 'text', text: ' ', styles: {} },
      { type: 'link', href: 'https://example.test', content: [{ type: 'text', text: 'метка', styles: { italic: true } }] },
      { type: 'text', text: '\n', styles: {} },
      { type: 'text', text: 'вг', styles: { code: true } },
      { type: 'text', text: 'д', styles: {} },
    ] })
  })

  it('handles unchecked nested checkboxes without turning the parent into a checklist item', async () => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="checklist" blocks={[]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    await pasteText(textbox, 'fallback', '<ol start="9"><li>Первый<ul><li><input type="checkbox"><b>Флажок</b></li></ul></li><li>Второй</li></ol>')
    expect(onChange.mock.lastCall?.[0]).toMatchObject([
      { type: 'numberedListItem', props: { start: 9 }, content: [{ text: 'Первый' }] },
      { type: 'checkListItem', props: { checked: false }, content: [{ text: 'Флажок', styles: { bold: true } }] },
      { type: 'numberedListItem', content: [{ text: 'Второй' }] },
    ])
  })

  it('preserves the code flag, the plain paste shortcut, and bare URL detection', async () => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="paste-modes" blocks={[]} allowCodeBlockCreation={false} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    await pasteText(textbox, '`code`', '<p><code>code</code></p>')
    expect(onChange.mock.lastCall?.[0][0].content).toEqual([{ type: 'text', text: 'code', styles: {} }])
    await selectParagraph(0)
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', {
      bubbles: true, key: 'V', keyCode: 86, ctrlKey: true, shiftKey: true,
    })))
    const native = JSON.stringify({ version: 1, kind: 'inline', content: [{ type: 'text', text: 'наш формат', styles: { bold: true } }] })
    await pasteText(textbox, 'без\n\nоформления', '<p><strong>оформленный</strong></p>', native)
    expect(onChange.mock.lastCall?.[0].map((block: ParagraphBlock) => block.content)).toEqual([
      [{ type: 'text', text: 'без', styles: {} }],
      [{ type: 'text', text: '', styles: {} }],
      [{ type: 'text', text: 'оформления', styles: {} }],
    ])
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Shift', keyCode: 16 })))
    await selectParagraph(2)
    const href = 'https://example.test/'
    await pasteText(textbox, href, `<p><a href="${href}">${href}</a></p>`)
    expect(onChange.mock.lastCall?.[0][2].content[0]).toMatchObject({ type: 'link', href })
  })

  it('preserves styled edges and isolates the paste from previous typing', async () => {
    prepareSelection()
    const source: NoteDocument = [
      { ...paragraph(firstId, ''), content: [{ type: 'text', text: 'До', styles: { italic: true } }, { type: 'text', text: ' удалить', styles: {} }] },
      { ...paragraph(secondId, ''), content: [{ type: 'text', text: 'удалить ', styles: {} }, { type: 'text', text: 'После', styles: { bold: true } }] },
      paragraph(thirdId, 'Сосед'),
    ]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="rich-edges" blocks={source} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    await act(async () => { editor.view.dispatch(editor.state.tr.insertText('!', 2)) })
    const beforePaste = onChange.mock.lastCall![0]
    const from = 4
    const to = editor.state.doc.child(0).nodeSize + 1 + 'удалить '.length
    await act(async () => { editor.commands.setTextSelection({ from, to }) })
    await pasteText(textbox, 'fallback', '<h2>Заголовок</h2><ul><li><em>Пункт</em></li></ul>')
    const [snapshot] = onChange.mock.lastCall!
    expect(snapshot).toMatchObject([
      { id: firstId, content: [{ text: 'Д!о', styles: { italic: true } }] },
      { type: 'heading', content: [{ text: 'Заголовок' }] },
      { type: 'bulletListItem', content: [{ text: 'Пункт', styles: { italic: true } }] },
      { id: secondId, content: [{ text: 'После', styles: { bold: true } }] },
      source[2],
    ])
    expect(editor.state.selection.$from.parent.textContent).toBe('Пункт')
    expect(editor.state.selection.$from.parentOffset).toBe('Пункт'.length)
    expect(onChange).toHaveBeenCalledTimes(2)
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'z', ctrlKey: true })))
    expect(onChange.mock.lastCall?.[0]).toEqual(beforePaste)
  })

  it('inserts inline formatting inside a heading without changing its UUID or surrounding marks', async () => {
    prepareSelection()
    const source: HeadingBlock = {
      ...heading(firstId, '', 3),
      content: [{ type: 'text', text: 'ДоПосле', styles: { bold: true } }],
    }
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="single-inline" blocks={[source]} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    await act(async () => { editor.commands.setTextSelection(3) })
    await pasteText(textbox, '*X*', '<em>X</em>')
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{
      ...source,
      content: [
        { type: 'text', text: 'До', styles: { bold: true } },
        { type: 'text', text: 'X', styles: { italic: true } },
        { type: 'text', text: 'После', styles: { bold: true } },
      ],
    }])
    expect(editor.state.selection.from).toBe(4)
  })

  it('splits a single paragraph at the cursor around structural HTML', async () => {
    prepareSelection()
    const source = paragraph(firstId, 'ДоПосле')
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="block-split" blocks={[source]} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    await act(async () => { editor.commands.setTextSelection(3) })
    await pasteText(textbox, 'fallback', '<h2>Заголовок</h2><ol><li>Пункт</li></ol>')
    const [snapshot] = onChange.mock.lastCall!
    expect(snapshot).toMatchObject([
      { id: firstId, type: 'paragraph', content: [{ text: 'До' }] },
      { type: 'heading', content: [{ text: 'Заголовок' }] },
      { type: 'numberedListItem', content: [{ text: 'Пункт' }] },
      { type: 'paragraph', content: [{ text: 'После' }] },
    ])
    expect(snapshot[3].id).not.toBe(firstId)
    expect(editor.state.selection.$from.parentOffset).toBe('Пункт'.length)
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'z', ctrlKey: true })))
    expect(onChange.mock.lastCall?.[0]).toEqual([source])
  })

  it('uses the existing text fallback for HTML with an image and no upload handler', async () => {
    prepareSelection()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="image-fallback" blocks={[]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    await pasteText(textbox, 'Текст из буфера', '<p><b>Подпись</b><img src="https://example.test/a.png"></p>')
    expect(onChange.mock.lastCall?.[0]).toMatchObject([
      { type: 'paragraph', content: [{ text: 'Текст из буфера', styles: {} }] },
    ])
  })
})

async function submitLinkForm(url: string, caption?: string) {
  const dialog = linkDialog()
  const [address, label] = dialog.querySelectorAll('input')
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setValue.call(address, url)
    address.dispatchEvent(new Event('input', { bubbles: true }))
    if (label && caption !== undefined) {
      setValue.call(label, caption)
      label.dispatchEvent(new Event('input', { bubbles: true }))
    }
  })
  // JSDOM does not dispatch the implicit form submission on Enter.
  await act(async () => dialog.querySelector('form')!.requestSubmit())
  return { dialog, address }
}

describe('TextBlockRedactor', () => {
  it('adds a link to the original styled selection, preserves the draft and saves an edit with the same UUID', async () => {
    const noteId = 'add-link'
    const formatted: ParagraphBlock = {
      ...paragraph(firstId, ''),
      content: [
        { type: 'text', text: 'До ', styles: {} },
        { type: 'text', text: 'Документ', styles: { bold: true } },
        { type: 'text', text: ' после', styles: {} },
      ],
    }
    const source = [formatted, paragraph(secondId, 'Второй')]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const updateBlock = vi.fn(async () => undefined)
    const updateBlocksOperations = vi.fn(async () => undefined)
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor blocks={source} {...{ noteId, onChange, deliver, storage }} />))
    expect(formatButton('Создать ссылку').disabled).toBe(true)
    const text = host.querySelector('p strong')!
    const textbox = await selectTextRange(text, 0, text, 'Документ'.length)
    await act(async () => formatButton('Создать ссылку').click())
    expect(linkDialog().querySelectorAll('input')).toHaveLength(1)
    const href = 'https://example.test/'.padEnd(1001, 'a')
    const form = await submitLinkForm(href)
    expect(form.dialog.querySelector('[role="alert"]')?.textContent).toContain('1000')
    expect(form.address.value).toBe(href)
    expect(document.activeElement).toBe(form.address)
    expect(onChange).not.toHaveBeenCalled()
    await cancelLinkForm()
    expect(host.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(textbox)
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => formatButton('Создать ссылку').click())
    const address = 'https://example.test/'.padEnd(1000, 'a')
    await submitLinkForm(address)
    const edited: ParagraphBlock = { ...formatted, content: [
      formatted.content[0],
      { type: 'link', href: address, content: [{ type: 'text', text: 'Документ', styles: { bold: true } }] },
      formatted.content[2],
    ] }
    const snapshot = [edited, source[1]]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(snapshot)
    expect(textbox.querySelector('a strong')?.textContent).toBe('Документ')
    expect(drafts.read(noteId)[0].document).toEqual(snapshot)
    await flushDebounce()
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(firstId, { ...edited, noteId })
    expect(updateBlocksOperations).not.toHaveBeenCalled()
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(onChange).toHaveBeenLastCalledWith(source)

    await act(async () => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<TextBlockRedactor blocks={snapshot} noteId="reopen-created-link" />))
    expect(host.querySelector('p a strong')?.textContent).toBe('Документ')
    expect(host.querySelector('p a')?.getAttribute('href')).toBe(address)
  })

  it('does not redirect a link when the original selection becomes stale', async () => {
    prepareSelection()
    const source = [paragraph(firstId, 'Первая строка'), paragraph(secondId, 'Вторая строка')]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="stale-link" blocks={source} onChange={onChange} />))
    const textbox = await selectParagraph(0) as HTMLElement & { editor: Editor }
    await act(async () => formatButton('Создать ссылку').click())
    await act(async () => textbox.editor.commands.setTextSelection(1))
    const form = await submitLinkForm('https://example.test')
    expect(form.dialog.querySelector('[role="alert"]')).not.toBeNull()
    expect(textbox.querySelector('p a')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('links only supported characters in a selection spanning several blocks', async () => {
    prepareSelection()
    const before = paragraph(firstId, 'АБВ')
    const middle = table(secondId)
    const after = heading(thirdId, 'ГДЕ', 2)
    const onChange = vi.fn<(document: NoteDocument) => void>()
    await act(async () => root.render(<TextBlockRedactor noteId="link-several-blocks" blocks={[before, middle, after]} onChange={onChange} />))
    await selectTextRange(host.querySelector('p')!, 1, host.querySelector('h2[data-block-id]')!, 2)
    await act(async () => formatButton('Создать ссылку').click())
    const href = 'https://example.test/guides'
    await submitLinkForm(href)
    const text = (value: string) => ({ type: 'text', text: value, styles: {} })
    const link = (value: string) => ({ type: 'link', href, content: [text(value)] })
    expect(onChange).toHaveBeenCalledExactlyOnceWith([
      { ...before, content: [text('А'), link('БВ')] },
      middle,
      { ...after, content: [link('ГД'), text('Е')] },
    ])
  })

  it('saves an address-only edit with its UUID, position and styled caption and reopens it', async () => {
    const noteId = 'edit-link'
    const label = [
      { type: 'text' as const, text: 'Док', styles: { bold: true as const } },
      { type: 'text' as const, text: 'умент', styles: { textColor: 'red' } },
    ]
    const before = paragraph(firstId, 'До')
    const link: ParagraphBlock = {
      ...paragraph(secondId, ''), content: [{ type: 'link', href: 'https://example.test/old', content: label }],
    }
    let server = { ...link, noteId, position: 1 }
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const onChange = vi.fn()
    const updateBlock = vi.fn(async (_id: string, block: NoteDocument[number] & { noteId: string }) => {
      if (block.type !== 'paragraph') throw new Error('Expected a paragraph')
      server = { ...block, position: 1 }
    })
    const updateBlocksOperations = vi.fn(async () => undefined)
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const renderNote = () => root.render(<TextBlockRedactor blocks={[before, server]} {...{ noteId, onChange, deliver, storage }} />)
    const reopen = async () => {
      await act(async () => root.unmount())
      root = createRoot(host)
      await act(async () => renderNote())
    }
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => renderNote())
    const textbox = await selectParagraph(1)
    const open = [...host.querySelectorAll('a')].find(anchor => anchor.textContent === 'Открыть ссылку')
    expect(open?.getAttribute('href')).toBe('https://example.test/old')
    expect(open?.rel).toBe('noopener noreferrer')
    open?.addEventListener('click', event => event.preventDefault(), { once: true })
    await act(async () => open?.click())
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => formatButton('Редактировать ссылку').click())
    const invalid = await submitLinkForm('некорректный адрес', 'Новая подпись')
    expect(invalid.address.value).toBe('некорректный адрес')
    expect(invalid.dialog.querySelector<HTMLInputElement>('input[aria-label="Текст ссылки"]')?.value).toBe('Новая подпись')
    expect(invalid.dialog.querySelector('[role="alert"]')).not.toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    await submitLinkForm('https://example.test/new', 'Документ')
    const edited: ParagraphBlock = { ...link, content: [{ type: 'link', href: 'https://example.test/new', content: label }] }
    expect(onChange).toHaveBeenCalledExactlyOnceWith([before, edited])
    expect(document.activeElement).toBe(textbox)
    expect(drafts.read(noteId)[0].document).toEqual([before, edited])
    await reopen()
    expect(host.querySelector('p a[href="https://example.test/new"] strong')?.textContent).toBe('Док')
    await flushDebounce()
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(secondId, { ...edited, noteId })
    expect(updateBlocksOperations).not.toHaveBeenCalled()
    await reopen()
    const reopenedEditor = await selectParagraph(1)
    expect(reopenedEditor.querySelector('p a[href="https://example.test/new"]')?.textContent).toBe('Документ')
    await act(async () => formatButton('Редактировать ссылку').click())
    await submitLinkForm('https://example.test/new', 'Новая подпись')
    expect(reopenedEditor.querySelector('p a')?.textContent).toBe('Новая подпись')
    await act(async () => reopenedEditor.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(onChange.mock.lastCall?.[0]).toEqual([before, edited])
  })

  it('opens a styled inline link on click, preserves drag selection and keeps invalid addresses inert', async () => {
    const long = 'https://example.test/'.padEnd(1001, 'a')
    const label = [{ type: 'text' as const, text: 'Подпись', styles: { bold: true as const } }]
    const before: ParagraphBlock = {
      ...paragraph(firstId, ''),
      content: [
        { type: 'text', text: 'До ', styles: {} },
        { type: 'link', href: 'https://example.test', content: label },
        { type: 'text', text: ' после', styles: {} },
      ],
    }
    const after: ParagraphBlock = {
      ...paragraph(secondId, ''),
      content: [
        { type: 'link', href: long, content: label },
        { type: 'link', href: 'mailto:hi@example.test', content: label },
      ],
    }
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="stored-links" blocks={[before, after]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    expect(textbox.querySelectorAll('a')).toHaveLength(1)
    const caption = textbox.querySelector('a strong')!
    expect(caption.textContent).toBe('Подпись')
    const longParagraph = textbox.querySelector(`[data-block-id="${secondId}"]`)!
    expect(longParagraph.textContent).toContain(`Подпись — ${long}`)
    expect(longParagraph.querySelector('a')).toBeNull()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    const mouse = (type: string, clientX = 0) =>
      new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, clientX })
    const click = mouse('click')
    await act(async () => { caption.dispatchEvent(click) })
    expect(click.defaultPrevented).toBe(true)
    expect(open).toHaveBeenCalledExactlyOnceWith('https://example.test', '_blank', 'noopener,noreferrer')

    await act(async () => { caption.dispatchEvent(mouse('pointerdown')) })
    await selectTextRange(caption, 0, caption, 4)
    const dragClick = mouse('click', 20)
    await act(async () => {
      caption.dispatchEvent(mouse('pointermove', 20))
      caption.dispatchEvent(dragClick)
      longParagraph.querySelector('span[data-tbr-link]')!.dispatchEvent(mouse('click'))
    })
    expect(dragClick.defaultPrevented).toBe(true)
    expect(window.getSelection()?.toString()).toBe('Подп')
    expect(open).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
    for (const type of ['2', 'quote', 'paragraph']) {
      await chooseBlockType(type)
      expect(onChange.mock.lastCall?.[0][0]).toMatchObject({ id: firstId, content: before.content })
      expect(textbox.querySelector('a strong')?.textContent).toBe('Подпись')
    }
  })

  it('pastes a 1000-character URL, isolates undo and reopens the link from draft and delivery', async () => {
    const noteId = 'paste-link'
    const prefix = { type: 'text' as const, text: 'До ', styles: { bold: true as const } }
    const suffix = { type: 'text' as const, text: ' после', styles: { italic: true as const } }
    const original: ParagraphBlock = {
      ...paragraph(secondId, ''), content: [prefix, { type: 'text', text: 'замена', styles: {} }, suffix],
    }
    const first = paragraph(firstId, 'Первый')
    const href = 'https://www.youtube.com/watch?v='.padEnd(1000, 'a')
    const edited: ParagraphBlock = {
      ...original, content: [prefix, { type: 'link', href, content: [{ type: 'text', text: href, styles: {} }] }, suffix],
    }
    let server = { ...original, noteId, position: 1 }
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const onChange = vi.fn()
    const updateBlock = vi.fn(async (_id: string, block: NoteDocument[number] & { noteId: string }) => {
      if (block.type !== 'paragraph') throw new Error('Expected a paragraph')
      server = { ...block, position: 1 }
    })
    const updateBlocksOperations = vi.fn(async () => undefined)
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const renderNote = () => root.render(<TextBlockRedactor blocks={[first, server]} {...{ noteId, onChange, deliver, storage }} />)
    const reopen = async () => {
      await act(async () => root.unmount())
      root = createRoot(host)
      await act(async () => renderNote())
      expect(renderedParagraphs().map(block => block.id)).toEqual([firstId, secondId])
      expect(host.querySelector('p a')?.getAttribute('href')).toBe(href)
      expect(host.querySelector('p a')?.textContent).toBe(href)
    }
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => renderNote())
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    const pasteURL = async () => {
      const from = editor.state.doc.firstChild!.nodeSize + 1 + prefix.text.length
      await act(async () => { editor.commands.setTextSelection({ from, to: from + 'замена'.length }) })
      await pasteText(textbox, `  ${href}  `)
    }
    const undo = () => act(async () => {
      textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }))
    })
    await pasteURL()
    expect(onChange).toHaveBeenCalledExactlyOnceWith([first, edited])
    await act(async () => editor.view.dispatch(editor.state.tr.insertText('!')))
    expect(textbox.querySelector('p a')?.textContent).toBe(href)
    expect(renderedParagraphs()[1].text).toBe(`До ${href}! после`)
    await undo()
    expect(onChange.mock.lastCall?.[0]).toEqual([first, edited])
    await undo()
    expect(onChange.mock.lastCall?.[0]).toEqual([first, original])

    await pasteURL()
    expect(drafts.read(noteId)[0].document).toEqual([first, edited])
    await reopen()
    await flushDebounce()
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(secondId, { ...edited, noteId })
    expect(updateBlocksOperations).not.toHaveBeenCalled()
    expect(drafts.read(noteId)).toHaveLength(0)
    await reopen()
  })

  it.each([
    ['a 1001-character URL', 'https://example.test/'.padEnd(1001, 'a')],
    ['an invalid URL', 'https://'],
    ['an unsupported scheme', 'mailto:hi@example.test'],
    ['text with an URL', 'See https://example.test'],
    ['multiple URLs', 'https://example.test https://example.org'],
  ])('pastes %s as the complete original text', async (_, text) => {
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="plain-link-paste" blocks={[paragraph(firstId, 'Текст')]} />))
    await pasteIntoParagraph(0, text)
    expect(renderedParagraphs()).toEqual([{ id: firstId, text }])
    expect(host.querySelector('p a')).toBeNull()
  })

  it('keeps URL paste plain in code blocks and across block boundaries', async () => {
    const href = 'https://example.test'
    const code: CodeBlock = {
      id: thirdId, type: 'codeBlock', props: { language: 'text' }, children: [],
      content: [{ type: 'text', text: 'Код', styles: {} }],
    }
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor
      noteId="plain-link-contexts" blocks={[paragraph(firstId, 'Один'), paragraph(secondId, 'Два'), code]}
    />))
    const cell = host.querySelector('pre code')!
    const textbox = await selectTextRange(cell, 0, cell, 3)
    await pasteText(textbox, href)
    expect(cell.textContent).toBe(href)
    const [first, second] = textbox.querySelectorAll('p')
    await selectTextRange(first, 1, second, 1)
    await pasteText(textbox, href)
    expect(renderedParagraphs()[0].text).toBe(`О${href}ва`)
    expect(textbox.querySelector('a')).toBeNull()
  })

  it('resets one color across blocks from the keyboard, skips inline code and undoes the batch', async () => {
    const first: ParagraphBlock = {
      ...paragraph(firstId, ''),
      content: [
        { type: 'text', text: 'Один', styles: { bold: true, textColor: 'red', backgroundColor: 'yellow' } },
        { type: 'text', text: 'code', styles: { code: true } },
      ],
    }
    const last: HeadingBlock = {
      ...heading(thirdId, '', 2),
      content: [{ type: 'text', text: 'Два', styles: { textColor: 'blue', backgroundColor: 'yellow' } }],
    }
    const source = [first, divider(secondId), last]
    const onChange = vi.fn()
    const updateBlock = vi.fn(async () => undefined)
    const updateBlocksOperations = vi.fn(async () => undefined)
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const noteId = 'mixed-inline-colors'
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor blocks={source} {...{ noteId, deliver, onChange }} />))
    const code = host.querySelector('code')!
    await selectTextRange(code, 1, code, 2)
    const trigger = formatButton('Цвета')
    expect(trigger.disabled).toBe(true)
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    await act(async () => { editor.commands.selectAll() })
    const { from, to } = editor.state.selection
    await act(async () => { trigger.focus(); trigger.click() })
    const menu = colorMenu()
    const preview = trigger.querySelector('span')!
    expect(preview.style.color).toBe('')
    expect(preview.style.backgroundColor).toBe('var(--tbr-document-background-yellow, #FBF3DB)')
    expect(colorSection('Цвет текста').textContent).toContain('Разные цвета')
    expect(colorSection('Цвет текста').querySelector('[aria-checked="true"]')).toBeNull()
    expect(colorOption(colorSection('Подложка текста'), 'Жёлтый').getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(colorOption(colorSection('Цвет текста'), 'Авто'))
    await act(async () => menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })))
    expect(document.activeElement?.textContent).toContain('Серый')
    await act(async () => menu.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(host.querySelector('[role="menu"]')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => trigger.click())
    await act(async () => colorMenu().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    const expected = [
      { ...first, content: [{ ...first.content[0], styles: { bold: true, backgroundColor: 'yellow' } }, first.content[1]] },
      source[1],
      { ...last, content: [{ ...last.content[0], styles: { backgroundColor: 'yellow' } }] },
    ]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(expected)
    expect(editor.state.selection).toMatchObject({ from, to })
    expect(document.activeElement).toBe(textbox)
    await flushDebounce()
    expect(updateBlock).not.toHaveBeenCalled()
    expect(updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId,
      operations: [
        { operation: 'DELETE', ids: [firstId, secondId, thirdId] },
        { operation: 'CREATE', blocks: expected, position: { before: null, after: null } },
      ],
    })
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(onChange.mock.lastCall?.[0]).toEqual(source)
  })

  it('saves only the selected color and roundtrips both colors through a draft and PUT', async () => {
    const source: ParagraphBlock = {
      ...paragraph(firstId, 'Текст'),
      content: [{ type: 'text', text: 'Текст', styles: { textColor: 'future-ink', backgroundColor: '#DDEBF1' } }],
    }
    const noteId = 'saved-inline-colors'
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const onChange = vi.fn()
    let server = { ...source, noteId, position: 0 }
    const updateBlock = vi.fn(async (_id: string, block: typeof source & { noteId: string }) => {
      server = { ...block, position: 0 }
    })
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations: vi.fn(async () => undefined) })
    const reopen = async () => {
      await act(async () => root.unmount())
      root = createRoot(host)
      await act(async () => root.render(<TextBlockRedactor blocks={[server]} {...{ noteId, storage, deliver, onChange }} />))
    }
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor blocks={[server]} {...{ noteId, storage, deliver, onChange }} />))
    expect(host.querySelector('[data-tbr-color="textColor"]')).toBeNull()
    const background = host.querySelector<HTMLElement>('[data-tbr-color="backgroundColor"]')!
    expect(background.style.backgroundColor).toBe('var(--tbr-document-background-blue, #DDEBF1)')
    expect(onChange).not.toHaveBeenCalled()
    await selectParagraph(0)
    const trigger = formatButton('Цвета')
    const preview = trigger.querySelector('span')!
    expect(preview.style.color).toBe('')
    expect(preview.style.backgroundColor).toBe('var(--tbr-document-background-blue, #DDEBF1)')
    await act(async () => {
      expect(trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false)
      trigger.click()
    })
    expect(colorSection('Цвет текста').textContent).toContain('Авто')
    expect(colorOption(colorSection('Подложка текста'), 'Синий').getAttribute('aria-checked')).toBe('true')
    const red = colorOption(colorSection('Цвет текста'), 'Красный')
    await act(async () => red.click())
    const saved: ParagraphBlock = {
      ...source, content: [{ type: 'text', text: 'Текст', styles: { textColor: 'red', backgroundColor: 'blue' } }],
    }
    expect(drafts.read(noteId)[0].document).toEqual([saved])
    await reopen()
    expect(host.querySelector<HTMLElement>('[data-tbr-color="textColor"]')?.style.color).toBe('rgb(224, 62, 62)')
    host.dataset.colorScheme = 'dark'
    expect(host.querySelector<HTMLElement>('[data-tbr-color="textColor"]')?.style.color).toBe('rgb(224, 62, 62)')
    expect(onChange).toHaveBeenCalledExactlyOnceWith([saved])
    await flushDebounce()
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(firstId, { ...saved, noteId })
    await reopen()
    await selectParagraph(0)
    await chooseBlockType('2')
    expect(onChange.mock.lastCall?.[0][0]).toMatchObject({ id: firstId, type: 'heading', content: saved.content })
  })

  it('sets the next typed color without changing the existing snapshot', async () => {
    const source = [paragraph(firstId, 'Текст')]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="cursor-color" blocks={source} onChange={onChange} />))
    const p = host.querySelector('p')!
    const textbox = await selectTextRange(p, 1, p, 1)
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    await act(async () => formatButton('Цвета').click())
    const yellow = colorOption(colorSection('Подложка текста'), 'Жёлтый')
    await act(async () => yellow.click())
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => editor.view.dispatch(editor.state.tr.insertText('!')))
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{
      ...source[0], content: [
        { type: 'text', text: 'Т', styles: {} },
        { type: 'text', text: '!', styles: { backgroundColor: 'yellow' } },
        { type: 'text', text: 'екст', styles: {} },
      ],
    }])
    const mark = host.querySelector<HTMLElement>('[data-tbr-color="backgroundColor"]')
    expect(mark?.style.backgroundColor).toBe('var(--tbr-document-background-yellow, #FBF3DB)')
  })

  it('aligns a mixed selection beginning in a quote and sends one batch', async () => {
    const fourthId = '019a0000-0000-7000-8000-000000000004'
    const lastId = '019a0000-0000-7000-8000-000000000005'
    const quote = { id: firstId, type: 'quote', content: paragraph(firstId, 'Цитата').content, children: [] }
    const text = {
      ...paragraph(secondId, 'Текст'),
      content: [{ type: 'text', text: 'Текст', styles: { bold: true } }],
    }
    const title = { ...heading(fourthId, 'Заголовок', 2), props: { ...heading(fourthId, '', 2).props, textAlignment: 'right' } }
    const source = [quote, text, table(thirdId), title, divider(lastId)]
    const noteId = 'mixed-alignment'
    const onChange = vi.fn()
    const updateBlock = vi.fn(async () => undefined)
    const updateBlocksOperations = vi.fn(async () => undefined)
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, deliver, onChange }} blocks={source} />))
    const first = host.querySelector('blockquote')!
    const last = host.querySelector('h2')!
    await selectTextRange(first, 1, first, 1)
    const buttons = ['По левому краю', 'По центру', 'По правому краю'].map(formatButton)
    expect(buttons.every(button => button.disabled)).toBe(true)
    const textbox = await selectTextRange(first, 1, last, 2)
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    const { from, to } = editor.state.selection
    expect(buttons.every(button => !button.disabled && button.getAttribute('aria-pressed') === 'false')).toBe(true)
    const center = buttons[1]
    await act(async () => {
      expect(center.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false)
      center.click()
    })
    const expected = [
      quote, { ...text, props: { ...text.props, textAlignment: 'center' } }, source[2],
      { ...title, props: { ...title.props, textAlignment: 'center' } }, source[4],
    ]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(expected)
    expect(editor.state.selection).toMatchObject({ from, to })
    expect(center.getAttribute('aria-pressed')).toBe('true')
    expect(host.querySelector('p[data-text-alignment="center"] strong')?.textContent).toBe('Текст')
    expect(host.querySelector('h2')?.getAttribute('data-text-alignment')).toBe('center')
    await act(async () => { center.focus(); center.click() })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(document.activeElement).toBe(textbox)
    await flushDebounce()
    expect(updateBlock).not.toHaveBeenCalled()
    expect(updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId,
      operations: [
        { operation: 'DELETE', ids: [secondId, thirdId, fourthId] },
        { operation: 'CREATE', blocks: expected.slice(1, 4), position: { after: firstId, before: lastId } },
      ],
    })
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.lastCall?.[0]).toEqual(source)
  })

  it('roundtrips alignment-only PUT through draft and server snapshots and preserves alignment when switching types', async () => {
    const noteId = 'saved-alignment'
    const first: ParagraphBlock = {
      ...paragraph(firstId, 'Текст'),
      props: { textColor: 'default', backgroundColor: 'default' },
      content: [{ type: 'text', text: 'Текст', styles: { italic: true } }],
    }
    const title: HeadingBlock = {
      ...heading(secondId, 'Заголовок', 2), props: { ...heading(secondId, '', 2).props, textAlignment: 'justify' },
    }
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const updateBlock = vi.fn(async () => undefined)
    const updateBlocksOperations = vi.fn(async () => undefined)
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const onChange = vi.fn()
    const renderNote = (blocks: readonly unknown[], id = noteId) => root.render(
      <TextBlockRedactor noteId={id} blocks={blocks} {...{ storage, deliver, onChange }} />,
    )
    const reopen = async (blocks: readonly unknown[], id = noteId) => {
      await act(async () => root.unmount())
      root = createRoot(host)
      await act(async () => renderNote(blocks, id))
    }
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => renderNote([first, title]))
    expect(onChange).not.toHaveBeenCalled()
    const h2 = host.querySelector('h2')!
    expect(h2.getAttribute('data-text-alignment')).toBe('justify')
    await selectTextRange(h2, 1, h2, 1)
    const buttons = ['По левому краю', 'По центру', 'По правому краю'].map(formatButton)
    expect(buttons.every(button => button.getAttribute('aria-pressed') === 'false' && !button.disabled)).toBe(true)
    await selectParagraph(0)
    await act(async () => buttons[0].click())
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => buttons[2].click())
    const saved: ParagraphBlock = { ...first, props: { ...first.props, textAlignment: 'right' } }
    expect(onChange).toHaveBeenCalledExactlyOnceWith([saved, title])
    expect(drafts.read(noteId)[0].document).toEqual([saved, title])
    await reopen([first, title])
    expect(host.querySelector('p[data-text-alignment="right"] em')?.textContent).toBe('Текст')
    await flushDebounce()
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(firstId, { ...saved, noteId })
    expect(updateBlocksOperations).not.toHaveBeenCalled()
    await reopen([saved, title])
    expect(host.querySelector('p[data-text-alignment="right"] em')?.textContent).toBe('Текст')
    expect(host.querySelector('h2')?.getAttribute('data-text-alignment')).toBe('justify')
    await selectParagraph(0)
    for (const type of ['3', '6', 'bulletListItem', 'paragraph']) {
      await chooseBlockType(type)
      expect(onChange.mock.lastCall?.[0][0]).toMatchObject(saved.type === type ? saved : {
        id: firstId, content: saved.content, props: { textAlignment: 'right' },
      })
    }
    await act(async () => formatButton('По левому краю').click())
    expect(onChange.mock.lastCall?.[0][0].props.textAlignment).toBe('left')

    await reopen([first, title], 'absent-alignment')
    await selectParagraph(0)
    for (const type of ['3', 'checkListItem', 'paragraph']) {
      await chooseBlockType(type)
      expect(onChange.mock.lastCall?.[0][0].props).not.toHaveProperty('textAlignment')
    }
  })

  it('publishes a list boundary merge and a list reset as separate undoable changes', async () => {
    prepareSelection()
    const noteId = 'keyboard-list-boundary'
    const item = { ...paragraph(firstId, 'Пункт'), type: 'checkListItem' as const, props: { checked: true } }
    const next = paragraph(secondId, 'Абзац')
    const source = [item, next]
    const merged = [{ ...item, content: paragraph(firstId, 'ПунктАбзац').content }]
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={source} {...{ onChange, storage, deliver }} />))
    const textbox = host.querySelector<HTMLElement & { editor: Editor }>('[role="textbox"]')!
    const { editor } = textbox
    const press = (key: string, ctrlKey = false) => act(async () => {
      textbox.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true }))
    })
    await act(async () => { editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize + 1) })
    await press('Backspace')
    expect(onChange).toHaveBeenCalledExactlyOnceWith(merged)
    expect(drafts.read(noteId)[0].document).toEqual(merged)
    expect(editor.state.selection.$from.parentOffset).toBe('Пункт'.length)

    await act(async () => { editor.commands.setTextSelection(1) })
    await press('Backspace')
    expect(onChange).toHaveBeenCalledTimes(2)
    const reset = [createParagraph(firstId, 'ПунктАбзац', null)]
    expect(onChange).toHaveBeenLastCalledWith(reset)
    expect(drafts.read(noteId)[0].document).toEqual(reset)
    await press('z', true)
    expect(onChange).toHaveBeenLastCalledWith(merged)
    await press('z', true)
    expect(onChange).toHaveBeenLastCalledWith(source)
  })

  it('applies list alignment through the same block while retaining numbering and checkbox behavior', async () => {
    const nextNumberId = '019a0000-0000-7000-8000-000000000004'
    const source = [
      { ...createParagraph(firstId, '', 'justify'), type: 'bulletListItem' },
      { ...paragraph(secondId, 'Длинный пункт списка '.repeat(15)), type: 'numberedListItem', props: { start: 98 } },
      { ...paragraph(nextNumberId, 'Следующий пункт'), type: 'numberedListItem' },
      { ...paragraph(thirdId, 'Флажок'), type: 'checkListItem', props: { checked: true } },
    ]
    const onChange = vi.fn()
    prepareSelection()
    const render = (editable: boolean) => act(async () => root.render(
      <TextBlockRedactor noteId="list-alignment" blocks={source} onChange={onChange} editable={editable} />,
    ))
    await render(true)
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    const numbers = () => [...textbox.querySelectorAll('[data-list-number]')].map(item => item.getAttribute('data-list-number'))
    const checkbox = () => textbox.querySelector<HTMLInputElement>(`[data-block-id="${thirdId}"] > input[type=checkbox]`)!
    expect(textbox.querySelector(`[data-block-id="${firstId}"]`)?.getAttribute('data-text-alignment')).toBe('justify')
    for (const [label, alignment] of [['По центру', 'center'], ['По правому краю', 'right'], ['По левому краю', 'left']]) {
      await act(async () => { editor.commands.selectAll(); formatButton(label).click() })
      expect(onChange).toHaveBeenLastCalledWith(source.map(block => ({
        ...block, props: { ...block.props, textAlignment: alignment },
      })))
      for (const block of source) {
        const after = textbox.querySelector(`[data-block-id="${block.id}"]`)!
        expect(after.getAttribute('data-text-alignment')).toBe(alignment)
        expect(after.textContent).toBe(inlineContentText(block.content))
      }
      expect(numbers()).toEqual(['98', '99'])
      expect(checkbox().checked).toBe(true)
    }
    expect(onChange).toHaveBeenCalledTimes(3)
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'z', ctrlKey: true })))
    expect(numbers()).toEqual(['98', '99'])
    expect(checkbox().parentElement?.getAttribute('data-text-alignment')).toBe('right')
    await act(async () => checkbox().click())
    expect(onChange.mock.lastCall?.[0][3]).toMatchObject({ props: { textAlignment: 'right', checked: false } })
    await render(false)
    expect(checkbox().disabled).toBe(true)
    expect(checkbox().checked).toBe(false)
    expect(checkbox().parentElement?.getAttribute('data-text-alignment')).toBe('right')
  })

  it('keeps marks between text block types and undoes conversion to plain code', async () => {
    const source = {
      ...paragraph(firstId, 'Текст'),
      content: [{
        type: 'text' as const, text: '\tТекст\n',
        styles: { bold: true as const, italic: true as const, textColor: 'red', backgroundColor: 'yellow' },
      }],
    }
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="styled-conversion" blocks={[source]} onChange={onChange} />))
    const textbox = await selectParagraph(0)
    for (const type of ['2', '6', 'quote', 'checkListItem']) {
      await chooseBlockType(type)
      expect(onChange.mock.lastCall?.[0][0]).toMatchObject({ id: firstId, content: source.content })
      expect(textbox.querySelector('strong em, em strong')?.textContent).toBe('\tТекст\n')
    }
    const previous = onChange.mock.lastCall?.[0]
    await chooseBlockType('codeBlock')
    expect(onChange.mock.lastCall?.[0]).toEqual([{
      id: firstId, type: 'codeBlock', props: { language: 'text' }, children: [],
      content: [{ type: 'text', text: '\tТекст\n', styles: {} }],
    }])
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(onChange.mock.lastCall?.[0]).toEqual(previous)

    await act(async () => formatButton('Встроенный код').click())
    expect(textbox.querySelector('code')?.textContent).toBe('\tТекст\n')
    expect(textbox.querySelector('strong, em')).toBeNull()
    expect(textbox.querySelector('[data-tbr-color]')).toBeNull()
    expect(formatButton('Жирный').disabled).toBe(true)
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(onChange.mock.lastCall?.[0]).toEqual(previous)
  })

  it('formats a mixed selection in one undo step and sends one batch', async () => {
    const source = [{
      ...paragraph(firstId, 'abcd'),
      content: [{ type: 'text', text: 'ab', styles: {} }, { type: 'text', text: 'cd', styles: { bold: true } }],
    }, table(secondId), {
      id: '019a0000-0000-7000-8000-000000000004', type: 'codeBlock', children: [],
      content: [{ type: 'text', text: 'keep', styles: {} }],
    }, heading(thirdId, 'wxyz', 1)]
    const updateBlock = vi.fn(async () => undefined)
    const updateBlocksOperations = vi.fn(async () => undefined)
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const onChange = vi.fn()
    const noteId = 'mixed-styles'
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor {...{ noteId, deliver, onChange }} blocks={source} />))
    const first = host.querySelector(`[data-block-id="${firstId}"]`)!
    const last = host.querySelector('h1')!
    const textbox = await selectTextRange(first, 1, last, 2)
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    const { from, to } = editor.state.selection
    const button = formatButton('Жирный')
    expect(button.getAttribute('aria-pressed')).toBe('mixed')
    await act(async () => {
      expect(button.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))).toBe(false)
      button.click()
    })
    const styled = [
      { ...source[0], content: [{ type: 'text', text: 'a', styles: {} }, { type: 'text', text: 'bcd', styles: { bold: true } }] },
      source[1], source[2],
      { ...source[3], content: [{ type: 'text', text: 'wx', styles: { bold: true } }, { type: 'text', text: 'yz', styles: {} }] },
    ]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(styled)
    expect(editor.state.selection).toMatchObject({ from, to })
    expect(button.getAttribute('aria-pressed')).toBe('true')

    await act(async () => { button.focus(); button.click() })
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(first.querySelector('strong')).toBeNull()
    expect(last.querySelector('strong')).toBeNull()
    expect(editor.state.selection).toMatchObject({ from, to })
    expect(document.activeElement).toBe(textbox)
    await act(async () => textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })))
    expect(onChange).toHaveBeenCalledTimes(3)
    expect(onChange.mock.lastCall?.[0]).toEqual(styled)
    await flushDebounce()
    expect(updateBlock).not.toHaveBeenCalled()
    expect(updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId,
      operations: [
        { operation: 'DELETE', ids: source.map(block => block.id) },
        { operation: 'CREATE', blocks: styled, position: { before: null, after: null } },
      ],
    })

    await act(async () => { editor.commands.selectAll() })
    await act(async () => formatButton('Курсив').click())
    expect(first.querySelector('em')).not.toBeNull()
    expect(last.querySelector('em')).not.toBeNull()
    expect(textbox.querySelector('table em, pre em')).toBeNull()
  })

  it('uses stored marks and stops creating inline code when the flag is turned off', async () => {
    const source = [paragraph(firstId, 'ab')]
    const onChange = vi.fn()
    const renderNote = (allowCodeBlockCreation: boolean) => root.render(
      <TextBlockRedactor noteId="style-cursor" blocks={source} {...{ allowCodeBlockCreation, onChange }} />,
    )
    prepareSelection()
    await act(async () => renderNote(true))
    const text = host.querySelector('p')!
    const textbox = await selectTextRange(text, 1, text, 1)
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    await act(async () => formatButton('Курсив').click())
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => editor.view.dispatch(editor.state.tr.insertText('i')))
    expect(text.querySelector('em')?.textContent).toBe('i')
    await act(async () => formatButton('Встроенный код').click())
    expect(editor.state.storedMarks?.map(mark => mark.type.name)).toEqual(['code'])
    expect(onChange).toHaveBeenCalledTimes(1)
    await act(async () => renderNote(false))
    expect(formatButton('Встроенный код').disabled).toBe(true)
    expect(editor.state.storedMarks?.map(mark => mark.type.name)).not.toContain('code')
    await act(async () => editor.view.dispatch(editor.state.tr.insertText('x')))
    expect(text.querySelector('code')).toBeNull()

    const paste = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', { value: { getData: (type: string) => type === 'text/plain' ? 'P' : '' } })
    await selectTextRange(text.querySelector('em')!, 0, text.querySelector('em')!, 1)
    await act(async () => textbox.dispatchEvent(paste))
    expect(text.textContent).toBe('aPxb')
    expect(text.querySelector('em')).toBeNull()
  })

  it('roundtrips all five styles in the Notes block DTO with inline code creation disabled', async () => {
    const source: ParagraphBlock = {
      ...paragraph(firstId, ''),
      content: [
        { type: 'text', text: 'code', styles: { code: true } },
        { type: 'text', text: 'txt', styles: { italic: true, underline: true, strike: true } },
      ],
    }
    const noteId = '019a0000-0000-7000-8000-000000000010'
    let serverBlock: NoteDocument[number] & { noteId: string; position: number; version: number } = {
      ...source, noteId, position: 0, version: 1,
    }
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const updateBlock = vi.fn(async (_id: string, block: NoteDocument[number] & { noteId: string }) => {
      serverBlock = { ...block, position: serverBlock.position, version: serverBlock.version + 1 }
      return serverBlock
    })
    const updateBlocksOperations = vi.fn(async () => undefined)
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const renderNote = (blocks: readonly unknown[]) => root.render(
      <TextBlockRedactor blocks={blocks} {...{ noteId, storage, deliver }} allowCodeBlockCreation={false} />,
    )
    const reopen = async (blocks: readonly unknown[]) => {
      await act(async () => root.unmount())
      root = createRoot(host)
      await act(async () => renderNote(blocks))
    }
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => renderNote([serverBlock]))
    const code = host.querySelector<HTMLElement>('[role="textbox"] code')!
    const textbox = await selectTextRange(code, 1, code, 1)
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    await act(async () => editor.view.dispatch(editor.state.tr.insertText('X')))
    expect(code.textContent).toBe('cXode')
    await selectTextRange(code, 5, code, 5)
    await act(async () => editor.view.dispatch(editor.state.tr.insertText('!')))
    expect(code.textContent).toBe('cXode')
    await flushDebounce()
    const confirmed: ParagraphBlock = {
      ...source,
      content: [
        { type: 'text', text: 'cXode', styles: { code: true } },
        { type: 'text', text: '!', styles: {} },
        source.content[1],
      ],
    }
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(firstId, { ...confirmed, noteId })
    updateBlock.mockClear()

    const struckText = host.querySelector('[role="textbox"] s')!
    await selectTextRange(struckText, 0, struckText, 3)
    expect(formatButton('Встроенный код').disabled).toBe(true)
    await act(async () => formatButton('Жирный').click())
    const formatted: ParagraphBlock = {
      ...source,
      content: [
        ...confirmed.content.slice(0, 2),
        { type: 'text', text: 'txt', styles: { italic: true, underline: true, strike: true, bold: true } },
      ],
    }
    expect(drafts.read(noteId)[0].document).toEqual([formatted])
    await reopen([serverBlock])
    expect(host.querySelector('[role="textbox"] code')?.textContent).toBe('cXode')
    expect(host.querySelector('[role="textbox"] strong')?.textContent).toBe('txt')
    await flushDebounce()
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(firstId, { ...formatted, noteId })
    expect(updateBlocksOperations).not.toHaveBeenCalled()
    await reopen([serverBlock])
    expect(host.querySelector('[role="textbox"] code')?.textContent).toBe('cXode')
    for (const tag of ['strong', 'em', 'u', 's']) {
      expect(host.querySelector(`[role="textbox"] ${tag}`)?.textContent).toBe('txt')
    }
  })

  it.each([
    ['first', [divider(firstId), paragraph(secondId, 'После')]],
    ['last', [paragraph(firstId, 'До'), divider(secondId)]],
    ['only', [divider(firstId)]],
  ] as const)('opens a divider %s without inserting a paragraph or publishing an edit', async (_case, source) => {
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId={`divider-${_case}`} blocks={[...source]} onInitialDocument={onInitialDocument} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    expect([...textbox.querySelectorAll(':scope > [data-block-id]')].map(element => element.tagName.toLowerCase()))
      .toEqual(source.map(block => block.type === 'divider' ? 'hr' : 'p'))
    expect(textbox.querySelector('hr')?.getAttribute('data-block-id')).toBe(source.find(block => block.type === 'divider')?.id)
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(source)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('opens a server divider without props, edits adjacent text, and reopens the confirmed snapshot', async () => {
    const source = [
      paragraph(firstId, 'До'),
      { id: secondId, type: 'divider', children: [], content: [], noteId: 'divider-server', position: 2 },
      paragraph(thirdId, 'После'),
    ]
    const normalized = [paragraph(firstId, 'До'), divider(secondId), paragraph(thirdId, 'После')]
    const original = structuredClone(source)
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => undefined)
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="divider-server" blocks={source} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    expect([...textbox.querySelectorAll(':scope > [data-block-id]')].map(element => element.tagName.toLowerCase()))
      .toEqual(['p', 'hr', 'p'])
    expect(textbox.querySelector('hr')?.getAttribute('data-block-id')).toBe(secondId)
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(normalized)
    expect(onChange).not.toHaveBeenCalled()
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'Изменено')
    const edited = [paragraph(firstId, 'Изменено'), divider(secondId), paragraph(thirdId, 'После')]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(edited)
    expect(drafts.read('divider-server')[0].document).toEqual(edited)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('divider-server', { kind: 'edit', block: edited[0] })
    expect(drafts.read('divider-server')).toEqual([])
    await act(async () => root.unmount())
    root = createRoot(host)
    onInitialDocument.mockClear()
    onChange.mockClear()
    await act(async () => root.render(<TextBlockRedactor noteId="divider-server" blocks={edited} onInitialDocument={onInitialDocument} onChange={onChange} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(edited)
    expect(host.querySelector('hr')?.getAttribute('data-block-id')).toBe(secondId)
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Изменено' }, { id: thirdId, text: 'После' }])
    expect(onChange).not.toHaveBeenCalled()
    expect(source).toEqual(original)
  })

  it('restores a divider and adjacent text from a draft against the server base', async () => {
    const server = [paragraph(firstId, 'До'), divider(secondId), paragraph(thirdId, 'После')]
    const restored = [paragraph(firstId, 'Правка'), divider(secondId), paragraph(thirdId, 'После')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const writeId = drafts.open('divider-draft').write(restored)
    const deliver = vi.fn(async () => undefined)
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="divider-draft" blocks={server} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} />))
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Правка' }, { id: thirdId, text: 'После' }])
    expect(host.querySelector('hr')?.getAttribute('data-block-id')).toBe(secondId)
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(restored)
    expect(onChange).not.toHaveBeenCalled()
    expect(drafts.read('divider-draft')[0]).toMatchObject({ writeId, document: restored })
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('divider-draft', { kind: 'edit', block: restored[0] })
    expect(drafts.read('divider-draft')).toEqual([])
  })
  it('shows an accessible native type selector with all supported text types', async () => {
    await act(async () => root.render(<TextBlockRedactor noteId="selector" blocks={[paragraph(firstId, 'Текст')]} />))
    const select = blockTypeSelect()
    expect([...select.options].map(option => [option.value, option.textContent])).toEqual([
      ['paragraph', 'Абзац'],
      ...Array.from({ length: 6 }, (_, index) => [String(index + 1), `Заголовок ${index + 1}`]),
      ['quote', 'Цитата'],
      ['bulletListItem', 'Маркированный список'],
      ['numberedListItem', 'Нумерованный список'],
      ['checkListItem', 'Чек-лист'],
      ['codeBlock', 'Блок кода'],
    ])
    expect(select.value).toBe('paragraph')
    expect(select.closest('header')?.nextElementSibling?.contains(host.querySelector('[role="textbox"]'))).toBe(true)
  })

  it('edits saved code with creation disabled and reopens the delivered block', async () => {
    const block: CodeBlock = {
      id: firstId, type: 'codeBlock', props: { language: 'text' },
      content: [{ type: 'text', text: 'line', styles: {} }], children: [],
    }
    const noteId = '019a0000-0000-7000-8000-000000000010'
    const serverBlock = {
      ...block, noteId, version: 1,
      createdAt: '2026-12-10T12:15:56+03:00', updatedAt: '2026-12-10T12:15:56+03:00',
    }
    const ending = paragraph(secondId, 'После')
    const onChange = vi.fn()
    const onInitialDocument = vi.fn()
    const client = {
      updateBlock: vi.fn(async () => {}),
      updateBlocksOperations: vi.fn(async () => {}),
    }
    prepareSelection()
    vi.useFakeTimers()
    host.dataset.colorScheme = 'light'
    await act(async () => root.render(<TextBlockRedactor
      noteId={noteId} blocks={[serverBlock, ending]} allowCodeBlockCreation={false}
      deliver={createRestDelivery(client)} onChange={onChange} onInitialDocument={onInitialDocument}
    />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith([block, ending])
    const code = host.querySelector('pre > code')!
    const textbox = await selectTextRange(code, 4, code, 4)
    const editor = (textbox as HTMLElement & { editor: Editor }).editor
    const { from, to } = editor.state.selection
    const transaction = vi.fn()
    editor.on('transaction', transaction)
    expect(blockTypeSelect().selectedOptions[0].disabled).toBe(true)
    host.dataset.colorScheme = 'dark'
    expect(host.querySelector('pre > code')).toBe(code)
    expect(editor.state.selection).toMatchObject({ from, to })
    expect(transaction).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()

    const paste = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', { value: {
      getData: (type: string) => type === 'text/plain' ? '\r\n\tsecond\r\n' : '<table><tr><td>second</td></tr></table>',
    } })
    await act(async () => { textbox.dispatchEvent(paste) })
    const text = 'line\n\tsecond\n'
    const saved: CodeBlock = { ...block, content: [{ type: 'text', text, styles: {} }] }
    expect(onChange).toHaveBeenCalledExactlyOnceWith([saved, ending])
    await flushDebounce()
    expect(client.updateBlock).toHaveBeenCalledExactlyOnceWith(firstId, { ...saved, noteId })
    expect(client.updateBlocksOperations).not.toHaveBeenCalled()
    await act(async () => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={[saved, ending]} />))
    expect(host.querySelector(`pre[data-block-id="${firstId}"] code`)?.textContent).toBe(text)
    expect(host.querySelector('pre code')?.getAttribute('data-language')).toBe('text')
  })

  it('opens, edits and reopens a mixed note with optional text-block props', async () => {
    const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`
    const make = (n: number, type: 'quote' | 'bulletListItem' | 'numberedListItem' | 'checkListItem') => ({
      id: id(n), type, content: paragraph(id(n), `Блок ${n}`).content, children: [],
    })
    const input = [
      { ...make(1, 'numberedListItem'), props: { start: 4 } },
      make(2, 'numberedListItem'),
      { ...make(3, 'quote'), props: { textColor: 'red' } },
      make(4, 'numberedListItem'),
      make(5, 'bulletListItem'),
      make(6, 'checkListItem'),
      make(7, 'quote'),
    ]
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn()
    const initial = vi.fn()
    const noteId = 'mixed-text-blocks'
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor
      noteId={noteId} blocks={input} deliver={deliver} onChange={onChange} onInitialDocument={initial}
    />))
    expect(initial).toHaveBeenCalledExactlyOnceWith(input)
    expect(onChange).not.toHaveBeenCalled()
    expect([...host.querySelectorAll('[data-list-number]')].map(node => node.getAttribute('data-list-number')))
      .toEqual(['4', '5', '1'])

    const checkbox = host.querySelector<HTMLInputElement>('input[type=checkbox]')!
    expect(checkbox.checked).toBe(false)
    await act(async () => checkbox.click())
    const updated = input.map(block => block.id === id(6) ? { ...block, props: { checked: true } } : block)
    expect(onChange).toHaveBeenCalledExactlyOnceWith(updated)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, { kind: 'edit', block: updated[5] })

    await act(async () => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={updated} onChange={onChange} />))
    expect(host.querySelector<HTMLInputElement>('input[type=checkbox]')!.checked).toBe(true)
    const first = host.querySelector(`[data-block-id="${id(2)}"]`)!
    const last = host.querySelector(`[data-block-id="${id(4)}"]`)!
    const textbox = await selectTextRange(first, 1, last, 3)
    expect(blockTypeSelect().value).toBe('mixed')
    await chooseBlockType('bulletListItem')
    const converted = updated.map((block, index) => index >= 1 && index <= 3
      ? { ...block, type: 'bulletListItem' }
      : block)
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenLastCalledWith(converted)
    await chooseBlockType('bulletListItem')
    expect(onChange).toHaveBeenCalledTimes(2)
    await act(async () => {
      textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true }))
    })
    expect(onChange).toHaveBeenLastCalledWith(updated)
  })

  it('switches one block between paragraph, heading and code without changing its ID or text', async () => {
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="switch-one" blocks={[paragraph(firstId, 'Текст')]} onChange={onChange} />))
    await selectParagraph(0)
    for (const [value, expected] of [
      ['2', heading(firstId, 'Текст', 2)],
      ['4', heading(firstId, 'Текст', 4)],
      ['codeBlock', { ...paragraph(firstId, 'Текст'), type: 'codeBlock', props: { language: 'text' } }],
      ['paragraph', paragraph(firstId, 'Текст')],
    ] as const) {
      await chooseBlockType(value)
      expect(onChange.mock.lastCall?.[0]).toEqual([expected])
      const tag = value === 'paragraph' ? 'P' : value === 'codeBlock' ? 'PRE' : `H${value}`
      expect(host.querySelector(`[data-block-id="${firstId}"]`)?.tagName).toBe(tag)
    }
    expect(onChange).toHaveBeenCalledTimes(4)
    await chooseBlockType('paragraph')
    expect(onChange).toHaveBeenCalledTimes(4)
  })

  it('converts only intersected top-level text blocks through image and table in one undoable change', async () => {
    const source = [paragraph(firstId, 'Первый'), image(secondId, 'file-123'), table(),
      heading(thirdId, 'Заголовок', 6), paragraph('019a0000-0000-7000-8000-000000000004', 'Последний')]
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="group-heading" blocks={source} onChange={onChange} />))
    const first = host.querySelector(`p[data-block-id="${firstId}"]`)!
    const last = host.querySelector(`h6[data-block-id="${thirdId}"]`)!
    const textbox = await selectTextRange(first, 1, last, 3)
    expect(blockTypeSelect().value).toBe('mixed')
    expect(blockTypeSelect().selectedOptions[0].textContent).toBe('Разные типы')

    await chooseBlockType('1')
    const changed = [heading(firstId, 'Первый', 1), source[1], source[2], heading(thirdId, 'Заголовок', 1), source[4]]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(changed)
    expect(host.querySelector(`h1[data-block-id="${firstId}"]`)).not.toBeNull()
    expect(host.querySelector(`h1[data-block-id="${thirdId}"]`)).not.toBeNull()
    expect(host.querySelector(`p[data-block-id="${source[4].id}"]`)).not.toBeNull()

    await act(async () => {
      textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true }))
    })
    expect(onChange).toHaveBeenCalledTimes(2)
    expect(onChange.mock.lastCall?.[0]).toEqual(source)
  })

  it('excludes a text block at the untouched selection boundary and disables the selector in a table cell', async () => {
    const source = [paragraph(firstId, 'Первый'), heading(secondId, 'Средний', 2),
      paragraph(thirdId, 'Последний'), table()]
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="heading-boundary" blocks={source} onChange={onChange} />))
    const first = host.querySelector(`p[data-block-id="${firstId}"]`)!
    const middle = host.querySelector(`h2[data-block-id="${secondId}"]`)!
    await selectTextRange(first, 1, middle, 0)
    expect(blockTypeSelect().value).toBe('paragraph')
    await chooseBlockType('3')
    expect(onChange).toHaveBeenCalledExactlyOnceWith([heading(firstId, 'Первый', 3), ...source.slice(1)])
    const cell = host.querySelector('td p, th p')!
    await selectTextRange(cell, 1, cell, 1)
    expect(blockTypeSelect().disabled).toBe(true)
  })

  it('converts a reverse selection and undoes only the conversion after an earlier text edit', async () => {
    const source = [paragraph(firstId, 'Первый'), heading(secondId, 'Второй', 2)]
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="reverse-heading" blocks={source} onChange={onChange} />))
    await pasteIntoParagraph(0, 'Изменённый')
    const first = host.querySelector(`p[data-block-id="${firstId}"]`)!
    const second = host.querySelector(`h2[data-block-id="${secondId}"]`)!
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    await act(async () => {
      textbox.focus()
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.setBaseAndExtent(second.firstChild!, 3, first.firstChild!, 1)
      document.dispatchEvent(new Event('selectionchange'))
      textbox.dispatchEvent(new Event('mouseup', { bubbles: true }))
    })
    expect(blockTypeSelect().value).toBe('mixed')
    await chooseBlockType('4')
    expect(onChange.mock.lastCall?.[0]).toEqual([
      heading(firstId, 'Изменённый', 4), heading(secondId, 'Второй', 4),
    ])
    await act(async () => {
      textbox.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true }))
    })
    expect(onChange.mock.lastCall?.[0]).toEqual([paragraph(firstId, 'Изменённый'), source[1]])
  })

  it('restores a heading draft over a server paragraph and delivers the new type', async () => {
    const server = [paragraph(firstId, 'Текст')]
    const restored = [heading(firstId, 'Текст', 6)]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    drafts.open('heading-draft').write(restored)
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="heading-draft" blocks={server} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} />))
    expect(host.querySelector(`h6[data-block-id="${firstId}"]`)?.textContent).toBe('Текст')
    expect(blockTypeSelect().value).toBe('6')
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(restored)
    expect(onChange).not.toHaveBeenCalled()
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('heading-draft', { kind: 'edit', block: restored[0] })
    expect(drafts.read('heading-draft')).toEqual([])
    expect(server).toEqual([paragraph(firstId, 'Текст')])
  })

  it('opens a server heading, saves a changed level, and reopens its confirmed snapshot', async () => {
    const source = [paragraph(firstId, 'До'), heading(secondId, 'Раздел', 1), paragraph(thirdId, 'После')]
    const initial = vi.fn()
    const onChange = vi.fn()
    const api = { updateBlock: vi.fn(async () => {}), updateBlocksOperations: vi.fn(async () => {}) }
    const deliver = createRestDelivery(api)
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="heading-reopen" blocks={source} deliver={deliver} onInitialDocument={initial} onChange={onChange} />))
    expect(initial).toHaveBeenCalledExactlyOnceWith(source)
    expect(host.querySelector(`h1[data-block-id="${secondId}"]`)?.textContent).toBe('Раздел')
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const element = host.querySelector(`h1[data-block-id="${secondId}"]`)!
    await selectTextRange(element, 2, element, 2)
    vi.useFakeTimers()
    await chooseBlockType('5')
    const saved = [source[0], heading(secondId, 'Раздел', 5), source[2]]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(saved)
    expect(blockTypeSelect().value).toBe('5')
    await flushDebounce()
    expect(api.updateBlock).toHaveBeenCalledExactlyOnceWith(secondId, { ...saved[1], noteId: 'heading-reopen' })
    expect(api.updateBlocksOperations).not.toHaveBeenCalled()
    await act(async () => root.unmount())
    root = createRoot(host)
    initial.mockClear()
    await act(async () => root.render(<TextBlockRedactor noteId="heading-reopen" blocks={saved} onInitialDocument={initial} />))
    expect(initial).toHaveBeenCalledExactlyOnceWith(saved)
    expect(host.querySelector(`h5[data-block-id="${secondId}"]`)?.textContent).toBe('Раздел')
    expect(textbox.isConnected).toBe(false)
  })

  it('opens a file-only document without a paragraph or file requests', async () => {
    const source = [file(firstId, 'file-123', 'Report.pdf', 'Quarterly report')]
    const upload = vi.fn(async () => ({ id: 'unused' }))
    const download = vi.fn(async () => new Blob(['unused']))
    const fileService = { upload: () => ({ result: upload() }), download: () => ({ result: download() }) }
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="file-only" blocks={source} fileService={fileService} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} />))
    expect(renderedParagraphs()).toHaveLength(0)
    expect(blockTypeSelect().disabled).toBe(true)
    expect(host.querySelector('[data-block-id]')?.getAttribute('data-block-id')).toBe(firstId)
    expect(host.textContent).toContain('Report.pdf')
    expect(host.textContent).toContain('Quarterly report')
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(source)
    await flushDebounce()
    expect(upload).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()
  })

  it('shows both file placeholders without writing display text into the document', async () => {
    const source = [file(firstId, 'file-123'), file(secondId, '', 'Unused name', 'An empty attachment')]
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    const render = (editable: boolean) => act(async () => root.render(
      <TextBlockRedactor noteId="file-placeholders" blocks={source} onInitialDocument={onInitialDocument} onChange={onChange} editable={editable} />,
    ))
    await render(true)
    expect(host.querySelector(`[data-block-id="${firstId}"]`)?.textContent).toBe('Файл')
    expect(host.querySelector(`[data-block-id="${secondId}"]`)?.textContent).toBe('Добавить файл')
    await render(false)
    expect(host.querySelector(`[data-block-id="${secondId}"]`)?.textContent).toBe('Файл не прикреплёнAn empty attachment')
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(source)
    expect(onChange).not.toHaveBeenCalled()
    expect(source[0].props.name).toBeUndefined()
  })

  it('normalizes a server file and preserves its position and props while editing a neighboring paragraph', async () => {
    const attachment = file(secondId, 'file-456', 'notes.txt', 'Reference')
    const source = [paragraph(firstId, 'Before'), { ...attachment, noteId: 'mixed-file', content: [], createdAt: 'server-only' }, paragraph(thirdId, 'After')]
    const normalized = [paragraph(firstId, 'Before'), attachment, paragraph(thirdId, 'After')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="mixed-file" blocks={source} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(normalized)
    expect(host.textContent).toContain('notes.txt')
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Before' }, { id: thirdId, text: 'After' }])
    expect(onChange).not.toHaveBeenCalled()
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'Changed')
    const edited = [paragraph(firstId, 'Changed'), attachment, paragraph(thirdId, 'After')]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(edited)
    expect(drafts.read('mixed-file')[0].document).toEqual(edited)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('mixed-file', { kind: 'edit', block: paragraph(firstId, 'Changed') })
    expect(source[1]).toHaveProperty('createdAt', 'server-only')
  })

  it('restores a changed file block from the draft and delivers it without publishing an open edit', async () => {
    const server = [paragraph(firstId, 'Text'), file(secondId, 'file-789', 'old.pdf', 'Old caption')]
    const restored = [paragraph(firstId, 'Text'), file(secondId, 'file-789', 'new.pdf', 'New caption')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const writeId = drafts.open('restored-file').write(restored)
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="restored-file" blocks={server} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} />))
    expect(host.textContent).toContain('new.pdf')
    expect(host.textContent).toContain('New caption')
    expect(host.textContent).not.toContain('old.pdf')
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(restored)
    expect(onChange).not.toHaveBeenCalled()
    expect(drafts.read('restored-file')[0]).toMatchObject({ writeId, document: restored })
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('restored-file', { kind: 'edit', block: restored[1] })
    expect(drafts.read('restored-file')).toEqual([])
  })
  it('resolves saved image file IDs for display without changing or saving the mixed document', async () => {
    const source = [paragraph(firstId, 'До'), image(secondId, 'file-123'), paragraph(thirdId, 'После')]
    const resolveImageSrc = vi.fn((fileId: string) => fileId === 'file-123' ? '/files/file-123' : undefined)
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    const onInitialDocument = vi.fn()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="image-display" blocks={source} resolveImageSrc={resolveImageSrc} onChange={onChange} onInitialDocument={onInitialDocument} deliver={deliver} />))

    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'До' }, { id: thirdId, text: 'После' }])
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/files/file-123')
    expect(resolveImageSrc).toHaveBeenCalledWith('file-123')
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(source)
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()

    await act(async () => { host.querySelector('img')!.dispatchEvent(new Event('error')) })
    expect(host.querySelector('img')).toBeNull()
    expect(host.querySelector('[role="img"][aria-label="Картинка недоступна"]')).not.toBeNull()
    await flushDebounce()
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()
  })

  it('shows a placeholder for an empty or unresolved image without creating an edit', async () => {
    const source = [image(firstId), image(secondId, 'missing')]
    const resolveImageSrc = vi.fn(() => undefined)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="image-placeholder" blocks={source} resolveImageSrc={resolveImageSrc} onChange={onChange} />))

    expect(host.querySelectorAll('img')).toHaveLength(0)
    expect(resolveImageSrc).not.toHaveBeenCalledWith('')
    expect(resolveImageSrc).toHaveBeenCalledWith('missing')
    expect(onChange).not.toHaveBeenCalled()
    expect(renderedParagraphs()).toHaveLength(0)
  })

  it('writes an image command to draft immediately, restores after reopening, then PUTs and clears it', async () => {
    const source = [paragraph(firstId, 'До'), image(secondId), paragraph(thirdId, 'После')]
    const restored = [paragraph(firstId, 'До'), image(secondId, 'file-123'), paragraph(thirdId, 'После')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    vi.useFakeTimers()

    await act(async () => root.render(<TextBlockRedactor noteId="image-restore" blocks={source} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} resolveImageSrc={fileId => `/files/${fileId}`} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(source)
    expect(onChange).not.toHaveBeenCalled()
    expect(drafts.read('image-restore')).toEqual([])

    const mounted = host.querySelector<HTMLElement>('.tiptap') as (HTMLElement & { editor?: Editor }) | null
    expect(mounted?.editor).toBeDefined()
    await act(async () => { expect(mounted!.editor!.commands.updateImageFileId(secondId, 'file-123')).toBe(true) })
    expect(onChange).toHaveBeenCalledExactlyOnceWith(restored)
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/files/file-123')
    const writeId = drafts.read('image-restore')[0].writeId
    expect(drafts.read('image-restore')[0]).toMatchObject({ writeId, document: restored })

    await act(async () => root.render(<TextBlockRedactor noteId="other-note" blocks={[paragraph(firstId, 'Другая')]} storage={storage} deliver={deliver} />))
    await flushDebounce()
    expect(updateBlock).not.toHaveBeenCalled()
    expect(drafts.read('image-restore')[0]).toMatchObject({ writeId, document: restored })

    await act(async () => root.render(<TextBlockRedactor noteId="image-restore" blocks={source} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} resolveImageSrc={fileId => `/files/${fileId}`} />))
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/files/file-123')
    expect(onInitialDocument).toHaveBeenNthCalledWith(2, restored)
    expect(onChange).toHaveBeenCalledTimes(1)
    await flushDebounce()
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(secondId, { ...restored[1], noteId: 'image-restore' })
    expect(updateBlocksOperations).not.toHaveBeenCalled()
    expect(drafts.read('image-restore')).toEqual([])
  })

  it('mounts the real text editor with multiple paragraphs and an empty paragraph', async () => {
    const source = [paragraph(firstId, 'Привет'), paragraph(secondId, ''), paragraph(thirdId, 'Мир')]
    await act(async () => root.render(<TextBlockRedactor noteId="first" blocks={source} />))
    expect(renderedParagraphs()).toEqual([
      { id: firstId, text: 'Привет' }, { id: secondId, text: '' }, { id: thirdId, text: 'Мир' },
    ])
  })

  it('renders the first and last blocks of a long note inside the scroll wrapper with a natural-height parent', async () => {
    const source = Array.from({ length: 30 }, (_, index) =>
      paragraph(`019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`, `Абзац ${index + 1}`))
    await act(async () => root.render(<div><TextBlockRedactor noteId="long-natural" blocks={source} /></div>))

    const scroll = scrollRegion()
    expect(scroll).not.toBeNull()
    expect(scroll!.contains(host.querySelector('[role="textbox"]'))).toBe(true)
    expect(renderedParagraphs()).toHaveLength(source.length)
    expect(renderedParagraphs()[0]).toEqual({ id: source[0].id, text: 'Абзац 1' })
    expect(renderedParagraphs().at(-1)).toEqual({ id: source.at(-1)!.id, text: 'Абзац 30' })
  })

  it.each([false, true])('keeps an edited note mounted through parent height and scroll changes (delivery: %s)', async withDelivery => {
    const noteId = withDelivery ? 'scroll-delivery' : 'scroll-local'
    const source = Array.from({ length: 12 }, (_, index) =>
      paragraph(`019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`, `Абзац ${index + 1}`))
    const storage = memoryStorage()
    const write = vi.spyOn(storage, 'setItem')
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn()
    const onInitialDocument = vi.fn()
    const renderAtHeight = (height: number) => root.render(
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, height }}>
        <header style={{ flex: 'none' }}>Заметка</header>
        <div style={{ flex: 'none' }}>Счётчик</div>
        <TextBlockRedactor noteId={noteId} blocks={source} storage={storage}
          deliver={withDelivery ? deliver : undefined} onChange={onChange} onInitialDocument={onInitialDocument} />
      </div>,
    )
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => renderAtHeight(500))

    const parent = host.firstElementChild as HTMLElement
    const scroll = scrollRegion()!
    const viewport = scroll.querySelector<HTMLElement>('[data-tbr-editor-viewport]')!
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    const editor = (host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor?: Editor }).editor
    expect(editor).toBeDefined()
    expect(parent.style.height).toBe('500px')
    expect(scroll.parentElement).toBe(parent)
    expect(scroll.previousElementSibling?.textContent).toBe('Счётчик')
    expect(renderedParagraphs()).toHaveLength(source.length)
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(source)

    await pasteIntoParagraph(source.length - 1, 'Исправлено')
    const edited = [...source.slice(0, -1), paragraph(source.at(-1)!.id, 'Исправлено')]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(edited)
    expect(write).toHaveBeenCalledTimes(withDelivery ? 1 : 0)
    expect(deliver).not.toHaveBeenCalled()
    const pendingDraft = drafts.read(noteId)

    await act(async () => renderAtHeight(280))
    await act(async () => { viewport.scrollTop = 100; viewport.dispatchEvent(new Event('scroll')) })
    expect(host.firstElementChild).toBe(parent)
    expect(parent.style.height).toBe('280px')
    expect(scrollRegion()).toBe(scroll)
    expect(scroll.querySelector('[data-tbr-editor-viewport]')).toBe(viewport)
    expect(host.querySelector('[role="textbox"]')).toBe(textbox)
    expect((host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor?: Editor }).editor).toBe(editor)
    expect(renderedParagraphs()).toEqual(edited.map(block => ({ id: block.id, text: inlineContentText(block.content) })))
    expect(onInitialDocument).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledTimes(withDelivery ? 1 : 0)
    expect(drafts.read(noteId)).toEqual(pendingDraft)
    expect(deliver).not.toHaveBeenCalled()

    await flushDebounce()
    expect(deliver).toHaveBeenCalledTimes(withDelivery ? 1 : 0)
    if (withDelivery) {
      expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, { kind: 'edit', block: edited.at(-1) })
    }
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenCalledTimes(withDelivery ? 1 : 0)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledTimes(withDelivery ? 1 : 0)
    expect(write).toHaveBeenCalledTimes(withDelivery ? 1 : 0)
  })

  it('shows one editable paragraph for an empty source without writing into it', async () => {
    const source: ParagraphBlock[] = []
    await act(async () => root.render(<TextBlockRedactor noteId="empty" blocks={source} />))
    expect(renderedParagraphs()).toHaveLength(1)
    expect(renderedParagraphs()[0].text).toBe('')
    expect(source).toEqual([])
  })

  it('holds its mount snapshot on rerender and reads another note without an external key', async () => {
    let source = [paragraph(firstId, 'Первая')]
    await act(async () => root.render(<TextBlockRedactor noteId="one" blocks={source} />))
    source = [paragraph(secondId, 'Изменено позже')]
    await act(async () => root.render(<TextBlockRedactor noteId="one" blocks={source} />))
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Первая' }])

    await act(async () => root.render(<TextBlockRedactor noteId="two" blocks={source} />))
    expect(renderedParagraphs()).toEqual([{ id: secondId, text: 'Изменено позже' }])
    expect(source).toEqual([paragraph(secondId, 'Изменено позже')])
  })

  it('publishes a separate initial snapshot before edits and protects editor and transfer from observer mutation', async () => {
    const blocks = [paragraph(firstId, 'Исходный')]
    const onInitialDocument = vi.fn((document: NoteDocument) => {
      if (document[0].type !== 'paragraph') throw new Error('Expected a paragraph')
      document[0].id = secondId
      const first = document[0].content[0]
      if (first.type !== 'text') throw new Error('Expected text')
      first.text = 'Изменено наблюдателем'
    })
    const onChange = vi.fn()
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    prepareSelection()

    await act(async () => root.render(<TextBlockRedactor noteId="snapshot" blocks={blocks} onInitialDocument={onInitialDocument} onChange={onChange} deliver={deliver} />))
    expect(onInitialDocument).toHaveBeenCalledTimes(1)
    expect(onChange).not.toHaveBeenCalled()
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Исходный' }])
    expect(blocks).toEqual([paragraph(firstId, 'Исходный')])
    expect(window.localStorage.length).toBe(0)

    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'Правка')
    await flushDebounce()
    expect(onChange).toHaveBeenCalledExactlyOnceWith([paragraph(firstId, 'Правка')])
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(firstId, { ...paragraph(firstId, 'Правка'), noteId: 'snapshot' })
    expect(updateBlocksOperations).not.toHaveBeenCalled()
  })

  it('notifies once per note opening even when StrictMode replays effects', async () => {
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    await act(async () => root.render(<StrictMode><TextBlockRedactor noteId="strict-one" blocks={[paragraph(firstId, 'Один')]} onInitialDocument={onInitialDocument} onChange={onChange} /></StrictMode>))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith([paragraph(firstId, 'Один')])
    expect(onChange).not.toHaveBeenCalled()

    await act(async () => root.render(<StrictMode><TextBlockRedactor noteId="strict-one" blocks={[paragraph(secondId, 'Игнорировать')] } onInitialDocument={onInitialDocument} onChange={onChange} /></StrictMode>))
    expect(onInitialDocument).toHaveBeenCalledTimes(1)
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Один' }])

    await act(async () => root.render(<StrictMode><TextBlockRedactor noteId="strict-two" blocks={[paragraph(secondId, 'Два')]} onInitialDocument={onInitialDocument} onChange={onChange} /></StrictMode>))
    expect(onInitialDocument).toHaveBeenCalledTimes(2)
    expect(onInitialDocument).toHaveBeenNthCalledWith(2, [paragraph(secondId, 'Два')])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('keeps a local paste away from source data and application callback', async () => {
    const source = [paragraph(firstId, 'Начало')]
    const original = structuredClone(source)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="local" blocks={source} onChange={onChange} />))
    const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
    prepareSelection()
    textbox.focus()
    const paste = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', { value: { getData: (type: string) => type === 'text/plain' ? ' локально' : '' } })
    await act(async () => { textbox.dispatchEvent(paste) })

    expect(renderedParagraphs()).toEqual([{ id: firstId, text: ' локальноНачало' }])
    expect(source).toEqual(original)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(window.localStorage.length).toBe(0)
  })

  it('only publishes changes after an edit, with current paragraph IDs and order', async () => {
    const source = [paragraph(firstId, 'Первый'), paragraph(secondId, 'Второй')]
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="changes" blocks={source} onChange={onChange} />))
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
    expect(source).toEqual([paragraph(firstId, 'Первый'), paragraph(secondId, 'Второй')])
  })

  it('opens an injected draft, publishes it once, and sends its difference from server blocks', async () => {
    const source = [paragraph(firstId, 'Привет')]
    const restored = [paragraph(firstId, 'Привет Мир')]
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const writeId = drafts.open('restored').write(restored)
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    let published: NoteDocument | undefined
    const onInitialDocument = vi.fn((document: NoteDocument) => {
      published = structuredClone(document)
      if (document[0].type !== 'paragraph') throw new Error('Expected a paragraph')
      const first = document[0].content[0]
      if (first.type !== 'text') throw new Error('Expected text')
      first.text = 'Изменено наблюдателем'
    })
    const onChange = vi.fn()
    vi.useFakeTimers()

    await act(async () => root.render(<TextBlockRedactor noteId="restored" blocks={source} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} />))
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Привет Мир' }])
    expect(onInitialDocument).toHaveBeenCalledTimes(1)
    expect(published).toEqual(restored)
    expect(onChange).not.toHaveBeenCalled()
    expect(drafts.read('restored')[0]).toMatchObject({ writeId, document: restored })
    expect(source).toEqual([paragraph(firstId, 'Привет')])
    await act(async () => { await vi.advanceTimersByTimeAsync(999) })
    expect(updateBlock).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(updateBlock).toHaveBeenCalledExactlyOnceWith(firstId, { ...restored[0], noteId: 'restored' })
    expect(updateBlocksOperations).not.toHaveBeenCalled()
    expect(drafts.read('restored')).toEqual([])
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Привет Мир' }])
    expect(onChange).not.toHaveBeenCalled()
  })

  it('coalesces an edit made before the restored draft is sent', async () => {
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    drafts.open('coalesce').write([paragraph(firstId, 'Привет Мир')])
    const deliver = vi.fn(async () => {})
    prepareSelection()
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="coalesce" blocks={[paragraph(firstId, 'Привет')]} storage={storage} deliver={deliver} />))
    await act(async () => { await vi.advanceTimersByTimeAsync(700) })
    await pasteIntoParagraph(0, 'Привет Мир!')
    expect(drafts.read('coalesce')[0].document).toEqual([paragraph(firstId, 'Привет Мир!')])
    await act(async () => { await vi.advanceTimersByTimeAsync(999) })
    expect(deliver).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(deliver).toHaveBeenCalledExactlyOnceWith('coalesce', { kind: 'edit', block: paragraph(firstId, 'Привет Мир!') })
  })

  it('restores an empty draft over server text and sends the deletion', async () => {
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    drafts.open('deleted').write([])
    const onInitialDocument = vi.fn()
    const deliver = vi.fn(async () => {})
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="deleted" blocks={[paragraph(firstId, 'Привет')]} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} />))
    expect(renderedParagraphs()).toHaveLength(1)
    expect(renderedParagraphs()[0].text).toBe('')
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith([])
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('deleted', {
      kind: 'range',
      deletedIds: [firstId],
      blocks: [],
      after: null,
      before: null,
    })
  })

  it('uses the browser draft when no store was supplied', async () => {
    const drafts = createLocalDraftStore(window.localStorage)
    drafts.open('default-restore').write([paragraph(firstId, 'Локально')])
    const onInitialDocument = vi.fn()
    const deliver = vi.fn(async () => {})
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="default-restore" blocks={[paragraph(firstId, 'Сервер')]} deliver={deliver} onInitialDocument={onInitialDocument} />))
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Локально' }])
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith([paragraph(firstId, 'Локально')])
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('default-restore', { kind: 'edit', block: paragraph(firstId, 'Локально') })
  })

  it('sends a restored draft once when StrictMode replays effects', async () => {
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    drafts.open('strict-restored').write([paragraph(firstId, 'Привет Мир')])
    const onInitialDocument = vi.fn()
    const onChange = vi.fn()
    const deliver = vi.fn(async () => {})
    vi.useFakeTimers()
    await act(async () => root.render(
      <StrictMode><TextBlockRedactor noteId="strict-restored" blocks={[paragraph(firstId, 'Привет')]} storage={storage} deliver={deliver} onInitialDocument={onInitialDocument} onChange={onChange} /></StrictMode>,
    ))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith([paragraph(firstId, 'Привет Мир')])
    expect(onChange).not.toHaveBeenCalled()
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('strict-restored', { kind: 'edit', block: paragraph(firstId, 'Привет Мир') })
    await flushDebounce()
    expect(deliver).toHaveBeenCalledTimes(1)
  })

  it('cancels the restored draft timer when another note opens', async () => {
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const restored = [paragraph(firstId, 'Привет Мир')]
    drafts.open('old-restored').write(restored)
    const deliver = vi.fn(async () => {})
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="old-restored" blocks={[paragraph(firstId, 'Привет')]} storage={storage} deliver={deliver} />))
    await act(async () => { await vi.advanceTimersByTimeAsync(500) })
    await act(async () => root.render(<TextBlockRedactor noteId="new-note" blocks={[paragraph(secondId, 'Новая')]} storage={storage} deliver={deliver} />))
    expect(renderedParagraphs()).toEqual([{ id: secondId, text: 'Новая' }])
    await flushDebounce()
    expect(deliver).not.toHaveBeenCalled()
    expect(drafts.read('old-restored')[0].document).toEqual(restored)
  })

  it('keeps local editing independent of the draft store', async () => {
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    drafts.open('local-only').write([paragraph(firstId, 'Локально')])
    const read = vi.spyOn(storage, 'getItem')
    const write = vi.spyOn(storage, 'setItem')
    const remove = vi.spyOn(storage, 'removeItem')
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="local-only" blocks={[paragraph(firstId, 'Сервер')]} storage={storage} />))
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Сервер' }])
    await pasteIntoParagraph(0, 'Локальная правка')
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Локальная правка' }])
    expect(read).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
  })

  it('reports a draft read error and opens the server blocks', async () => {
    const failure = new Error('storage denied')
    const storage = {
      ...memoryStorage(),
      getItem: () => { throw failure },
    }
    const browserAccess = vi.spyOn(globalThis, 'localStorage', 'get')
    const onIssue = vi.fn()
    const deliver = vi.fn(async () => {})
    await act(async () => root.render(<TextBlockRedactor noteId="unavailable" blocks={[paragraph(firstId, 'Сервер')]} storage={storage} deliver={deliver} onIssue={onIssue} />))
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Сервер' }])
    expect(onIssue).toHaveBeenCalledExactlyOnceWith({ kind: 'storage', error: failure })
    expect(deliver).not.toHaveBeenCalled()
    expect(browserAccess).not.toHaveBeenCalled()
  })

  it.each(['', '{'])('reports malformed draft data %j without discarding it', async value => {
    const noteId = 'malformed-draft'
    const key = `text-block-redactor:draft:${noteId}`
    const storage = memoryStorage()
    storage.setItem(key, value)
    const onIssue = vi.fn()
    const deliver = vi.fn(async () => {})

    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={[paragraph(firstId, 'Сервер')]}
      storage={storage} deliver={deliver} onIssue={onIssue} />))

    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Сервер' }])
    expect(onIssue).toHaveBeenCalledExactlyOnceWith({ kind: 'storage', error: expect.any(SyntaxError) })
    expect(storage.getItem(key)).toBe(value)
    expect(deliver).not.toHaveBeenCalled()
  })

  it('creates the editor-assigned paragraph from an empty server document after the pause', async () => {
    const source: ParagraphBlock[] = []
    const drafts = createLocalDraftStore(window.localStorage)
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(async () => {})
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    prepareSelection()
    {
      await act(async () => root.render(<TextBlockRedactor noteId="empty-note" blocks={source} deliver={deliver} />))
      const editorId = renderedParagraphs()[0].id
      expect(editorId).toBeTruthy()
      expect(editorId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
      expect(updateBlocksOperations).not.toHaveBeenCalled()
      expect(renderedParagraphs()).toEqual([{ id: editorId, text: '' }])
      expect(drafts.read('empty-note')).toEqual([])
      expect(window.localStorage.length).toBe(0)
      await selectParagraph(0)
      expect(window.localStorage.length).toBe(0)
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
      expect(source).toEqual([])
    }
  })

  it('sends one replacement for edits to blocks 2 and 6 and keeps typing during its response', async () => {
    const ids = Array.from({ length: 10 }, (_, index) =>
      `019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`)
    const original = ids.map((id, index) => paragraph(id, `Текст ${index + 1}`))
    const source = structuredClone(original)
    let resolveRequest!: () => void
    const updateBlock = vi.fn(async () => {})
    const updateBlocksOperations = vi.fn(() => new Promise<void>(resolve => { resolveRequest = resolve }))
    const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })
    prepareSelection()
    {
      await act(async () => root.render(<TextBlockRedactor noteId="ten-blocks" blocks={source} storage={window.localStorage} deliver={deliver} />))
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
      expect(source).toEqual(original)
    }
  })

  it('uses browser storage by default and does not save or notify on open or cursor movement', async () => {
    const source = [paragraph(firstId, 'Исходный')]
    const deliver = vi.fn(async () => {})
    const onChange = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="browser" blocks={source} deliver={deliver} onChange={onChange} />))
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
    expect(source).toEqual([paragraph(firstId, 'Исходный')])
  })

  it('uses the supplied storage and cancels a pending send on note switch and unmount', async () => {
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const deliver = vi.fn(async () => {})
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="one" blocks={[paragraph(firstId, 'Один')]} storage={storage} deliver={deliver} />))
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'Правка один')
    expect(drafts.read('one')[0].document).toEqual([paragraph(firstId, 'Правка один')])
    expect(window.localStorage.length).toBe(0)

    await act(async () => root.render(<TextBlockRedactor noteId="two" blocks={[paragraph(secondId, 'Два')]} storage={storage} deliver={deliver} />))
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
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    let confirmOld!: () => void
    const deliver = vi.fn((noteId: string) => noteId === 'old'
      ? new Promise<void>(resolve => { confirmOld = resolve })
      : Promise.resolve())
    const onChange = vi.fn()
    const onIssue = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="old" blocks={[paragraph(firstId, 'Старый')]} storage={storage} deliver={deliver} onChange={onChange} onIssue={onIssue} />))
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'Отправлено')
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('old', { kind: 'edit', block: paragraph(firstId, 'Отправлено') })

    await act(async () => root.render(<TextBlockRedactor noteId="new" blocks={[paragraph(secondId, 'Новый')]} storage={storage} deliver={deliver} onChange={onChange} onIssue={onIssue} />))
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
    const storage = {
      ...memoryStorage(),
      setItem: () => { throw failure },
    }
    const browserAccess = vi.spyOn(globalThis, 'localStorage', 'get')
    const deliver = vi.fn(async () => {})
    const onIssue = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="storage" blocks={[paragraph(firstId, 'До')]} storage={storage} deliver={deliver} onIssue={onIssue} />))
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'После')
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'После' }])
    expect(onIssue).toHaveBeenCalledExactlyOnceWith({ kind: 'storage', error: failure })
    expect(onIssue.mock.calls[0][0].error).toBe(failure)
    await flushDebounce()
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(browserAccess).not.toHaveBeenCalled()
  })

  it('sends a corrected edit after a rejected delivery and the ordinary debounce', async () => {
    const failure = new DeliveryRejected('invalid character')
    const deliver = vi.fn()
      .mockRejectedValueOnce(failure)
      .mockResolvedValue(undefined)
    const onIssue = vi.fn()
    prepareSelection()
    await act(async () => root.render(
      <TextBlockRedactor noteId="corrected" blocks={[paragraph(firstId, 'Привет')]} deliver={deliver} onIssue={onIssue} />,
    ))
    vi.useFakeTimers()

    await pasteIntoParagraph(0, 'Привет Мир§')
    await flushDebounce()
    expect(deliver).toHaveBeenCalledExactlyOnceWith('corrected', {
      kind: 'edit', block: paragraph(firstId, 'Привет Мир§'),
    })
    expect(onIssue).toHaveBeenCalledExactlyOnceWith({ kind: 'rejected', error: failure })

    await pasteIntoParagraph(0, 'Привет Мир')
    expect(renderedParagraphs()).toEqual([{ id: firstId, text: 'Привет Мир' }])
    await act(async () => { await vi.advanceTimersByTimeAsync(999) })
    expect(deliver).toHaveBeenCalledTimes(1)
    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    expect(deliver).toHaveBeenNthCalledWith(2, 'corrected', {
      kind: 'edit', block: paragraph(firstId, 'Привет Мир'),
    })
    expect(onIssue).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['rejected', new DeliveryRejected('not applied')],
    ['reconcile', new Error('unknown outcome')],
  ] as const)('forwards the original %s delivery error', async (kind, failure) => {
    const deliver = vi.fn(async () => { throw failure })
    const onIssue = vi.fn()
    prepareSelection()
    await act(async () => root.render(<TextBlockRedactor noteId="failure" blocks={[paragraph(firstId, 'До')]} deliver={deliver} onIssue={onIssue} />))
    vi.useFakeTimers()
    await pasteIntoParagraph(0, 'После')
    await flushDebounce()
    expect(onIssue).toHaveBeenCalledExactlyOnceWith({ kind, error: failure })
    expect(onIssue.mock.calls[0][0].error).toBe(failure)
  })
})
