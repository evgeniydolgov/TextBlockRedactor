// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TextBlockRedactor } from '../TextBlockRedactor'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'

function paragraph(id: string, text: string) {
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
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  delete (Range.prototype as Partial<Range>).getClientRects
  delete (Range.prototype as Partial<Range>).getBoundingClientRect
})

function renderedParagraphs() {
  return [...host.querySelectorAll<HTMLElement>('[role="textbox"] > p')].map(element => ({
    id: element.getAttribute('data-block-id'), text: element.textContent,
  }))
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
    const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }
    Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ length: 1, item: () => rect, 0: rect }) })
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect })
    textbox.focus()
    const paste = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', { value: { getData: (type: string) => type === 'text/plain' ? ' локально' : '' } })
    await act(async () => { textbox.dispatchEvent(paste) })

    expect(renderedParagraphs()).toEqual([{ id: firstId, text: ' локальноНачало' }])
    expect(source.document).toEqual(original)
    expect(source.insertBlocks).not.toHaveBeenCalled()
    expect(source.onChangeNote).not.toHaveBeenCalled()
  })
})
