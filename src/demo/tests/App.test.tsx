// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NoteDocument } from '../../editor/model/noteDocument'
import { exampleDocument } from '../../exampleDocument'
import App from '../../App'

let publish: ((document: NoteDocument) => void) | undefined

vi.mock('../../editor', () => ({
  TextEditor: ({ onChange }: { onChange: (document: NoteDocument) => void }) => {
    publish = onChange
    return <div data-testid="main-editor" />
  },
}))
vi.mock('../../integration', () => ({ TextBlockRedactor: () => null }))

let host: HTMLDivElement
let root: Root

beforeEach(async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<App />))
  vi.useFakeTimers()
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  publish = undefined
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function mainPreview() {
  const heading = host.querySelector('#document-preview-title')
  expect(heading?.textContent).toBe('Документ')
  const section = heading!.closest('section')!
  return JSON.parse(section.querySelector('pre')!.textContent!) as NoteDocument
}

function requestPanel() {
  const heading = [...host.querySelectorAll('h2')]
    .find(element => element.textContent === 'Последний запрос после паузы')
  expect(heading).toBeTruthy()
  return heading!.closest('section')!
}

function displayedRequest() {
  const panel = requestPanel()
  const pre = panel.querySelector('pre')
  expect(pre).toBeTruthy()
  return { text: panel.textContent!, body: JSON.parse(pre!.textContent!) }
}

async function change(document: NoteDocument) {
  await act(async () => publish!(document))
}

async function advance(ms: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

function withText(text: string): NoteDocument {
  const blocks = structuredClone(exampleDocument)
  blocks[0].content = [{ type: 'text', text, styles: {} }]
  return blocks
}

describe('main demo transfer preview', () => {
  it('shows the initial document and keeps the previous request until a full second after the latest edit', async () => {
    expect(mainPreview()).toEqual(exampleDocument)
    expect(requestPanel().textContent).toContain('Запросов пока нет')
    expect(requestPanel().querySelector('pre')).toBeNull()

    const first = withText('Первая правка')
    const latest = withText('Последняя правка')
    await change(first)
    expect(mainPreview()).toEqual(first)
    expect(requestPanel().textContent).toContain('Запросов пока нет')
    await advance(600)
    await change(latest)
    expect(mainPreview()).toEqual(latest)
    await advance(999)
    expect(requestPanel().textContent).toContain('Запросов пока нет')
    await advance(1)

    const delivered = displayedRequest()
    expect(delivered.text).toContain(`PUT /blocks/${exampleDocument[0].id}`)
    expect(delivered.body).toEqual({ ...latest[0], noteId: 'demo-note' })
    expect(requestPanel().querySelector('pre')).not.toBe(
      host.querySelector('#document-preview-title')!.closest('section')!.querySelector('pre'),
    )

    const pending = withText('Ещё одна правка')
    await change(pending)
    expect(mainPreview()).toEqual(pending)
    expect(displayedRequest()).toEqual(delivered)
    await change(latest)
    await advance(1000)
    expect(mainPreview()).toEqual(latest)
    expect(displayedRequest()).toEqual(delivered)
  })

  it('shows the actual POST body, then computes the next PUT against the confirmed replacement', async () => {
    const replacement = structuredClone(exampleDocument[0])
    replacement.id = '019f0000-0000-7000-8000-000000000099'
    replacement.content = [{ type: 'text', text: 'Новый абзац', styles: {} }]
    await change([replacement])
    expect(mainPreview()).toEqual([replacement])
    await advance(1000)
    const post = displayedRequest()
    expect(post.text).toContain('POST /blocks/operations')
    expect(post.body).toEqual({
      noteId: 'demo-note',
      operations: [
        { operation: 'DELETE', ids: exampleDocument.map(block => block.id) },
        { operation: 'CREATE', blocks: [replacement], position: { after: null, before: null } },
      ],
    })

    const typed = structuredClone(replacement)
    typed.content = [{ type: 'text', text: 'Новый абзац после подтверждения', styles: {} }]
    await change([typed])
    expect(mainPreview()).toEqual([typed])
    expect(displayedRequest()).toEqual(post)
    await advance(1000)
    const put = displayedRequest()
    expect(put.text).toContain(`PUT /blocks/${replacement.id}`)
    expect(put.body).toEqual({ ...typed, noteId: 'demo-note' })
  })

  it('cancels a pending delivery on unmount', async () => {
    await change(withText('Временная правка'))
    await change(structuredClone(exampleDocument))
    await advance(1000)
    expect(mainPreview()).toEqual(exampleDocument)
    expect(requestPanel().textContent).toContain('Запросов пока нет')
    expect(requestPanel().querySelector('pre')).toBeNull()

    await change(withText('Несохранённая правка'))
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    await act(async () => root.unmount())
    expect(vi.getTimerCount()).toBe(0)
    await advance(1000)
  })
})
