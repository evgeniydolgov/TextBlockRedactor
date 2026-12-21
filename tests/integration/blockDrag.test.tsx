// @vitest-environment jsdom

import { act } from 'react'
import { AllSelection, TextSelection } from '@tiptap/pm/state'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TextBlockRedactor } from '../../src/TextBlockEditor/integration/TextBlockRedactor'
import type { CodeBlock, NoteDocument } from '../../src/TextBlockEditor/editor'
import { createParagraph } from '../../src/TextBlockEditor/editor/paragraph'
import { table } from '../editor/table/tableFixture'
import { memoryStorage } from '../../src/demo/memoryStorage'
import { createLocalDraftStore, createRestDelivery } from '../../src/TextBlockEditor/transfer'
import type { BlocksClient } from '../../src/TextBlockEditor/transfer/restDelivery'
import styles from '../../src/TextBlockEditor/editor/blockDrag/blockDrag.module.css'

const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`
const base = Array.from({ length: 7 }, (_, index) => createParagraph(id(index + 1), String(index + 1)))
const noteId = 'drag-note'

let host: HTMLDivElement
let root: Root
let storage: ReturnType<typeof memoryStorage>
let onChange: ReturnType<typeof vi.fn<(document: NoteDocument) => void>>
let send: ReturnType<typeof vi.fn<BlocksClient['updateBlocksOperations']>>
let viewport: HTMLElement
let canvas: HTMLElement
let column: HTMLElement
let editor: HTMLElement

const deliver = (...args: Parameters<ReturnType<typeof createRestDelivery>>) =>
  createRestDelivery({ updateBlock: vi.fn(), updateBlocksOperations: send })(...args)
const box = (left: number, top: number, right: number, bottom: number) => new DOMRect(left, top, right - left, bottom - top)
const drafts = () => createLocalDraftStore(storage).read(noteId)
const order = () => [...editor.children].map(element => (element as HTMLElement).dataset.blockId)

async function render(editable = true, key = noteId, blocks: NoteDocument = base, allowCodeBlockCreation = true) {
  await act(async () => root.render(<TextBlockRedactor noteId={key} blocks={blocks} editable={editable}
    storage={storage} deliver={deliver} onChange={onChange} allowCodeBlockCreation={allowCodeBlockCreation} />))
  viewport = host.querySelector<HTMLElement>('[data-tbr-editor-viewport]')!
  canvas = viewport.firstElementChild as HTMLElement
  editor = host.querySelector<HTMLElement>('[role="textbox"]')!
  column = editor.parentElement!
}

function geometry(height = 290) {
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(box(0, 0, 300, height))
  vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(() => box(0, -viewport.scrollTop, 300, 290 - viewport.scrollTop))
  vi.spyOn(column, 'getBoundingClientRect').mockReturnValue(box(30, 0, 300, 220))
  for (const [index, node] of [...editor.children].entries()) {
    vi.spyOn(node, 'getBoundingClientRect').mockImplementation(() => box(30, 10 + index * 30 - viewport.scrollTop, 300, 40 + index * 30 - viewport.scrollTop))
  }
}

async function pointer(target: EventTarget, name: string, y: number, x = 70) {
  const event = new MouseEvent(name, { bubbles: true, cancelable: true, clientX: x, clientY: y, ctrlKey: true })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  await act(async () => { target.dispatchEvent(event) })
}

async function press(index: number) {
  const block = editor.children[index]
  const y = block.getBoundingClientRect().top + 8
  await pointer(block, 'mousemove', y)
  const handle = host.querySelector<HTMLButtonElement>('[aria-label="Открыть меню блока"]')!
  expect(handle).toBeTruthy()
  await pointer(handle, 'pointerdown', y, 15)
  return { handle, y }
}

async function drag(index: number, y: number) {
  await press(index)
  await pointer(canvas, 'pointermove', y)
  await pointer(canvas, 'pointerup', y)
}

beforeEach(() => {
  vi.useFakeTimers()
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  Object.defineProperties(Range.prototype, {
    getClientRects: { configurable: true, value: () => [box(0, 0, 0, 0)] },
    getBoundingClientRect: { configurable: true, value: () => box(0, 0, 0, 0) },
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  storage = memoryStorage()
  onChange = vi.fn()
  send = vi.fn<BlocksClient['updateBlocksOperations']>().mockResolvedValue(undefined)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
  delete (Range.prototype as Partial<Range>).getClientRects
  delete (Range.prototype as Partial<Range>).getBoundingClientRect
})

describe('block drag in the editor', () => {
  it.each(['inside', 'all', 'Escape', 'outside', 'readonly', 'new note'])('cancels a group gesture for %s', async reason => {
    await render()
    geometry()
    const view = (editor as HTMLElement & { editor: import('@tiptap/core').Editor }).editor.view
    const selection = reason === 'all' ? new AllSelection(view.state.doc) : TextSelection.create(view.state.doc, 4, 11)
    await act(async () => view.dispatch(view.state.tr.setSelection(selection)))
    await press(2)
    await pointer(canvas, 'pointermove', 190)
    expect(canvas.querySelector(`.${styles.count}`)).toBeTruthy()
    if (reason === 'Escape') {
      await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    } else if (reason === 'readonly') {
      await render(false)
    } else if (reason === 'new note') {
      await render(true, 'another-note')
    }
    await pointer(canvas, 'pointerup', reason === 'inside' ? 85 : 190, reason === 'outside' ? 400 : 70)
    expect(canvas.querySelector(`.${styles.preview}`)).toBeNull()
    expect(order()).toEqual(base.map(block => block.id))
    expect(onChange).not.toHaveBeenCalled()
    expect(drafts()).toEqual([])
    if (reason !== 'new note') expect(view.state.selection.eq(selection)).toBe(true)
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(send).not.toHaveBeenCalled()
  })

  it('cancels when an ungrabbed participant disappears', async () => {
    await render()
    geometry()
    const view = (editor as HTMLElement & { editor: import('@tiptap/core').Editor }).editor.view
    await act(async () => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 4, 11))))
    await press(2)
    await pointer(canvas, 'pointermove', 190)
    await act(async () => view.dispatch(view.state.tr.delete(3, 6)))
    await pointer(canvas, 'pointerup', 190)
    expect(canvas.querySelector(`.${styles.preview}`)).toBeNull()
    expect(onChange).toHaveBeenCalledExactlyOnceWith(base.filter(block => block.id !== id(2)))
  })

  it('drags only the grabbed block outside the selection', async () => {
    await render()
    geometry()
    const view = (editor as HTMLElement & { editor: import('@tiptap/core').Editor }).editor.view
    await act(async () => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 4, 11))))
    await drag(0, 260)
    expect(onChange).toHaveBeenCalledExactlyOnceWith([...base.slice(1), base[0]])
  })
  it('moves a selected group by its middle handle and delivers one range packet', async () => {
    await render()
    geometry()
    const view = (editor as HTMLElement & { editor: import('@tiptap/core').Editor }).editor.view
    await act(async () => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 11, 4))))
    await press(2)
    await pointer(canvas, 'pointermove', 190)
    expect(canvas.querySelector(`.${styles.count}`)?.textContent).toBe('3')
    expect(canvas.querySelectorAll(`.${styles.line}`)).toHaveLength(1)
    expect(onChange).not.toHaveBeenCalled()
    await pointer(canvas, 'pointerup', 190)
    const expected = [base[0], base[4], base[5], ...base.slice(1, 4), base[6]]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(expected)
    expect(view.state.selection.anchor).toBeGreaterThan(view.state.selection.head)
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(send).toHaveBeenCalledExactlyOnceWith({ noteId, operations: [
      { operation: 'DELETE', ids: [2, 3, 4, 5, 6].map(id) },
      { operation: 'CREATE', blocks: expected.slice(1, 6), position: { after: id(1), before: id(7) } },
    ] })
  })
  it('moves second to fifth with one snapshot and one existing range packet', async () => {
    await render()
    geometry()
    await press(1)
    await pointer(canvas, 'pointermove', 155)
    expect(canvas.querySelector(`.${styles.preview}`)?.textContent).toBe('2')
    expect(canvas.querySelector<HTMLElement>(`.${styles.line}`)?.style.top).toBe('160px')
    expect(order()).toEqual(base.map(block => block.id))
    expect(onChange).not.toHaveBeenCalled()
    expect(drafts()).toEqual([])
    expect(send).not.toHaveBeenCalled()
    await pointer(canvas, 'pointerup', 155)
    const expected = [base[0], ...base.slice(2, 5), base[1], ...base.slice(5)]
    expect(onChange).toHaveBeenCalledExactlyOnceWith(expected)
    expect(drafts()[0].document).toEqual(expected)
    await act(async () => vi.advanceTimersByTimeAsync(999))
    expect(send).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTimeAsync(1))
    expect(send).toHaveBeenCalledExactlyOnceWith({ noteId, operations: [
      { operation: 'DELETE', ids: [id(2), id(3), id(4), id(5)] },
      { operation: 'CREATE', blocks: expected.slice(1, 5), position: { after: id(1), before: id(6) } },
    ] })
    expect(canvas.querySelector(`.${styles.preview}`)).toBeNull()
  })

  it.each([
    [6, 8, [7, 1, 2, 3, 4, 5, 6]],
    [0, 260, [2, 3, 4, 5, 6, 7, 1]],
  ])('moves index %i to the opposite edge with both anchors null', async (index, y, expected) => {
    await render()
    geometry()
    await drag(index, y)
    expect(order()).toEqual(expected.map(id))
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(send.mock.calls[0][0].operations).toEqual([
      { operation: 'DELETE', ids: base.map(block => block.id) },
      { operation: 'CREATE', blocks: expected.map(n => base[n - 1]), position: { after: null, before: null } },
    ])
  })

  it('opens the menu after small movement and suppresses only the drag click', async () => {
    await render()
    geometry()
    const { handle, y } = await press(1)
    await pointer(handle, 'pointermove', y + 2, 15)
    await pointer(handle, 'pointerup', y + 2, 15)
    await act(async () => handle.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))
    expect(host.querySelector('[role="menu"]')).toBeTruthy()
    await drag(1, 150)
    await act(async () => canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))
    expect(host.querySelector('[role="menu"]')).toBeNull()
    geometry()
    await pointer(editor.children[0], 'mousemove', 18)
    const nextHandle = host.querySelector<HTMLButtonElement>('[aria-label="Открыть меню блока"]')!
    await act(async () => nextHandle.click())
    expect(host.querySelector('[role="menu"]')).toBeTruthy()
  })

  it.each(['Escape', 'pointercancel', 'lostpointercapture', 'outside', 'same', 'readonly', 'new note'])(
    'cleans up without a draft for %s', async reason => {
      await render()
      geometry()
      await press(1)
      await pointer(canvas, 'pointermove', 155)
      const currentCanvas = canvas
      if (reason === 'Escape') {
        await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
      } else if (reason === 'pointercancel' || reason === 'lostpointercapture') {
        await pointer(canvas, reason, 155)
      } else if (reason === 'readonly') {
        await render(false)
        expect(host.querySelector('[aria-label="Открыть меню блока"]')).toBeNull()
      } else if (reason === 'new note') {
        await render(true, 'another-note')
      }
      await pointer(canvas, 'pointerup', reason === 'same' ? 45 : 155, reason === 'outside' ? 400 : 70)
      expect(currentCanvas.querySelector(`.${styles.preview}`)).toBeNull()
      expect(order()).toEqual(base.map(block => block.id))
      expect(onChange).not.toHaveBeenCalled()
      expect(drafts()).toEqual([])
    },
  )

  it('scrolls at both edges while the pointer is stationary and stops on Escape', async () => {
    await render()
    geometry(120)
    const { handle } = await press(0)
    await pointer(canvas, 'pointermove', 116)
    await act(async () => vi.advanceTimersByTimeAsync(96))
    const down = viewport.scrollTop
    expect(down).toBeGreaterThan(15)
    expect(handle.isConnected).toBe(false)
    await pointer(canvas, 'pointermove', 2)
    await act(async () => vi.advanceTimersByTimeAsync(48))
    expect(viewport.scrollTop).toBeLessThan(down)
    const stopped = viewport.scrollTop
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    await act(async () => vi.advanceTimersByTimeAsync(96))
    expect(viewport.scrollTop).toBe(stopped)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('uses the outer edges of a table and leaves cell contents untouched', async () => {
    const grid = table(id(2))
    await render(true, noteId, [base[0], grid, base[2]])
    geometry()
    vi.mocked(editor.children[1].getBoundingClientRect).mockReturnValue(box(30, 40, 300, 240))
    vi.mocked(editor.children[2].getBoundingClientRect).mockReturnValue(box(30, 240, 300, 270))
    await press(0)
    const cell = editor.querySelector('td')!
    await pointer(cell, 'pointermove', 100)
    expect(canvas.querySelector<HTMLElement>(`.${styles.line}`)?.style.top).toBe('40px')
    await pointer(cell, 'pointermove', 200)
    expect(canvas.querySelector<HTMLElement>(`.${styles.line}`)?.style.top).toBe('240px')
    await pointer(cell, 'pointerup', 200)
    expect(onChange).toHaveBeenCalledExactlyOnceWith([grid, base[0], base[2]])
  })

  it('moves an existing code block when creation of code blocks is disabled', async () => {
    const code: CodeBlock = {
      id: id(2), type: 'codeBlock', props: { language: 'js' },
      children: [], content: [{ type: 'text', text: 'a\nb', styles: {} }],
    }
    await render(true, noteId, [base[0], code, base[2]], false)
    geometry()
    await drag(1, 260)
    expect(onChange).toHaveBeenCalledExactlyOnceWith([base[0], base[2], code])
  })

  it('cancels the gesture when the planned target disappears', async () => {
    await render()
    geometry()
    await press(1)
    await pointer(canvas, 'pointermove', 155)
    const view = (editor as HTMLElement & { editor: import('@tiptap/core').Editor }).editor.view
    // The line after E is anchored to F's leading edge.
    let position = 0
    for (let index = 0; index < 5; index++) position += view.state.doc.child(index).nodeSize
    await act(async () => view.dispatch(view.state.tr.delete(position, position + view.state.doc.child(5).nodeSize)))
    await pointer(canvas, 'pointerup', 155)
    expect(onChange).toHaveBeenCalledExactlyOnceWith(base.filter(block => block.id !== id(6)))
    expect(canvas.querySelector(`.${styles.preview}`)).toBeNull()
  })

  it('rejects a drop on another editor even if the bounds overlap', async () => {
    await render()
    geometry()
    const sibling = document.createElement('div')
    document.body.append(sibling)
    const otherRoot = createRoot(sibling)
    const onOtherChange = vi.fn()
    try {
      await act(async () => otherRoot.render(<TextBlockRedactor noteId="other" blocks={base} onChange={onOtherChange} />))
      const otherEditor = sibling.querySelector<HTMLElement>('[role="textbox"]')!
      Object.defineProperty(document, 'elementFromPoint', { configurable: true, value: () => otherEditor })
      await press(1)
      await pointer(otherEditor, 'pointermove', 155)
      await pointer(otherEditor, 'pointerup', 155)
      expect(onChange).not.toHaveBeenCalled()
      expect(onOtherChange).not.toHaveBeenCalled()
    } finally {
      delete (document as Partial<Document>).elementFromPoint
      await act(async () => otherRoot.unmount())
      sibling.remove()
    }
  })

  it('restores a moved draft when reopened', async () => {
    await render()
    geometry()
    await drag(1, 155)
    await render(true, 'another-note')
    await render()
    expect(order()).toEqual([1, 3, 4, 5, 2, 6, 7].map(id))
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(send).toHaveBeenCalledTimes(1)
  })

  it.each(['н', 'Я'])('replays a drag once via %s', async key => {
    await render()
    geometry()
    await drag(1, 155)
    const moved = [base[0], ...base.slice(2, 5), base[1], ...base.slice(5)]
    const press = async (key: string, keyCode: number, shiftKey = false) => {
      const event = new KeyboardEvent('keydown', { key, keyCode, shiftKey, ctrlKey: true, bubbles: true, cancelable: true })
      await act(async () => { editor.dispatchEvent(event) })
      expect(event.defaultPrevented).toBe(true)
    }
    await press('я', 90)
    await press(key, key === 'Я' ? 90 : 89, key === 'Я')
    expect(onChange.mock.calls.map(([doc]) => doc)).toEqual([moved, base, moved])
    expect(drafts()[0].document).toEqual(moved)
  })

  it('skips delivery when Ctrl+Z restores the baseline before debounce', async () => {
    await render()
    geometry()
    await drag(1, 155)
    await act(async () => editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })))
    expect(order()).toEqual(base.map(block => block.id))
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(send).not.toHaveBeenCalled()
    expect(drafts()).toEqual([])
  })

  it('diffs a second move against the first confirmed request', async () => {
    let confirm!: () => void
    send.mockImplementationOnce(() => new Promise<void>(resolve => { confirm = resolve }))
    await render()
    geometry()
    await drag(1, 155)
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    geometry()
    await drag(4, 260)
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(send).toHaveBeenCalledTimes(1)
    await act(async () => confirm())
    expect(send.mock.calls[1][0].operations).toEqual([
      { operation: 'DELETE', ids: [id(2), id(6), id(7)] },
      { operation: 'CREATE', blocks: [base[5], base[6], base[1]], position: { after: id(5), before: null } },
    ])
  })
})
