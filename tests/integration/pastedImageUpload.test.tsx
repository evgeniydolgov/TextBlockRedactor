// @vitest-environment jsdom

import { act, StrictMode } from 'react'
import type { Editor } from '@tiptap/core'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { validate, version } from 'uuid'
import type { NoteDocument, ParagraphBlock } from '../../src/TextBlockEditor/editor'
import { paragraphText } from '../../src/TextBlockEditor/editor/paragraph/model'
import { createLocalDraftStore } from '../../src/TextBlockEditor/transfer'
import { TextBlockRedactor } from '../../src/TextBlockEditor/integration/TextBlockRedactor'

const id = '019a0000-0000-7000-8000-000000000001'
const foreignId = '019a0000-0000-7000-8000-000000000099'
const sourceA = 'https://example.test/a.png'
const sourceB = 'https://example.test/b.png'

function paragraph(text: string): ParagraphBlock {
  return {
    id, type: 'paragraph', props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
    content: text ? [{ type: 'text', text, styles: {} }] : [], children: [],
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

let host: HTMLDivElement
let root: Root
const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.localStorage.clear()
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

async function paste(html: string, plain = 'plain fallback', selectionPosition?: number | { from: number; to: number }) {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  textbox.focus()
  if (selectionPosition !== undefined) {
    const mounted = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor?: Editor }
    await act(async () => { mounted.editor!.commands.setTextSelection(selectionPosition) })
  } else {
    const first = textbox.querySelector('p')!
    const range = document.createRange()
    range.selectNodeContents(first)
    const selection = window.getSelection()!
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event('selectionchange'))
    await act(async () => { textbox.dispatchEvent(new Event('mouseup', { bubbles: true })) })
  }
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (type: string) => type === 'text/html' ? html : type === 'text/plain' ? plain : '' },
  })
  await act(async () => { textbox.dispatchEvent(event) })
}

async function advance(ms = 1000) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

function lastDocument(onChange: ReturnType<typeof vi.fn>): NoteDocument {
  return onChange.mock.lastCall![0] as NoteDocument
}

describe('pasted image upload through TextBlockRedactor', () => {
  it('keeps mixed paste order and IDs, persists source separately, and waits for first confirmation', async () => {
    const confirmation = deferred<void>()
    const uploadResult = deferred<string>()
    const deliver = vi.fn(() => confirmation.promise)
    const uploadImage = vi.fn(() => uploadResult.promise)
    const resolveImageSrc = vi.fn((fileId: string) => `/files/${fileId}`)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="mixed-paste" blocks={[paragraph('Начало')]} deliver={deliver} uploadImage={uploadImage} resolveImageSrc={resolveImageSrc} onChange={onChange} />))
    vi.useFakeTimers()
    await paste(`<span>До</span><img src="${sourceA}" data-block-id="${foreignId}"><span>После</span>`, 'ignored plain', 3)
    const inserted = lastDocument(onChange)
    expect(inserted.map(block => block.type)).toEqual(['paragraph', 'image', 'paragraph'])
    expect(inserted[0].type === 'paragraph' && paragraphText(inserted[0])).toBe('НаДо')
    expect(inserted[2].type === 'paragraph' && paragraphText(inserted[2])).toBe('Послечало')
    expect(inserted[1]).toMatchObject({ type: 'image', props: { url: '' } })
    expect(inserted[1].id).not.toBe(foreignId)
    expect(new Set(inserted.map(block => block.id)).size).toBe(inserted.length)
    expect(inserted.every(block => validate(block.id) && version(block.id) === 7)).toBe(true)
    expect(JSON.stringify(inserted)).not.toContain(sourceA)
    expect(JSON.stringify(createLocalDraftStore(window.localStorage).read('mixed-paste'))).not.toContain(sourceA)
    expect(Object.values(window.localStorage).join(' ')).toContain(sourceA)
    expect(uploadImage).not.toHaveBeenCalled()
    await advance()
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(uploadImage).not.toHaveBeenCalled()
    await act(async () => { confirmation.resolve(); await Promise.resolve() })
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith(sourceA, { signal: expect.any(AbortSignal) })
    await act(async () => { uploadResult.resolve('file-a'); await Promise.resolve() })
    expect(lastDocument(onChange)[1]).toMatchObject({ props: { url: 'file-a' } })
    expect(host.querySelector('img')?.getAttribute('src')).toBe('/files/file-a')
    await advance()
    expect(Object.values(window.localStorage).join(' ')).not.toContain(sourceA)
  })

  it('handles image-only paste and uses plain text when the feature is absent or src is invalid', async () => {
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    const uploadImage = vi.fn(async () => 'file-a')
    await act(async () => root.render(<TextBlockRedactor noteId="image-only" blocks={[paragraph('')]} deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    await paste(`<img src="${sourceA}"><img src="${sourceB}" data-block-id="${foreignId}">`)
    const inserted = lastDocument(onChange)
    const images = inserted.filter(block => block.type === 'image')
    expect(images).toHaveLength(2)
    expect(images[0].id).not.toBe(images[1].id)
    expect(images.map(block => block.id)).not.toContain(foreignId)
    expect(uploadImage).not.toHaveBeenCalled()

    await act(async () => root.render(<TextBlockRedactor noteId="disabled" blocks={[paragraph('')]} deliver={deliver} onChange={onChange} />))
    await paste(`<img src="${sourceA}">`, 'fallback without adapter')
    expect(lastDocument(onChange).filter(block => block.type === 'image')).toHaveLength(0)
    expect(host.textContent).toContain('fallback without adapter')

    await act(async () => root.render(<TextBlockRedactor noteId="invalid" blocks={[paragraph('')]} deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    await paste('<img src="javascript:alert(1)"><img src="/relative.png">', 'fallback invalid src')
    expect(lastDocument(onChange).filter(block => block.type === 'image')).toHaveLength(0)
    expect(host.textContent).toContain('fallback invalid src')
  })

  it('replaces selected text once and honors paragraph, br, and ignored HTML boundaries', async () => {
    const onChange = vi.fn()
    const uploadImage = vi.fn(async () => 'file-a')
    await act(async () => root.render(<TextBlockRedactor noteId="boundaries" blocks={[paragraph('Начало')]} deliver={vi.fn(async () => undefined)} uploadImage={uploadImage} onChange={onChange} />))
    await paste(`<p style="color:red">А<br>Б</p><script>hidden</script><img src="${sourceA}" onerror="x"><style>hidden</style><p>В</p>`, 'ignored plain', { from: 3, to: 5 })
    expect(onChange).toHaveBeenCalledTimes(1)
    const inserted = lastDocument(onChange)
    expect(inserted.map(block => block.type)).toEqual(['paragraph', 'paragraph', 'image', 'paragraph'])
    expect(inserted.filter(block => block.type === 'paragraph').map(paragraphText)).toEqual(['НаА', 'Б', 'Вло'])
    expect(JSON.stringify(inserted)).not.toContain('hidden')
    expect(JSON.stringify(inserted)).not.toContain('onerror')
  })

  it('runs two uploads independently and retries only the failed image after an explicit click', async () => {
    const slow = deferred<string>()
    const fail = deferred<string>()
    const retry = deferred<string>()
    const deliver = vi.fn(async () => undefined)
    const uploadImage = vi.fn((url: string) => url === sourceA ? slow.promise : uploadImage.mock.calls.length === 2 ? fail.promise : retry.promise)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="independent" blocks={[paragraph('')]} deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    vi.useFakeTimers()
    await paste(`<img src="${sourceA}"><img src="${sourceB}">`)
    const before = onChange.mock.calls.length
    await advance()
    expect(uploadImage.mock.calls.map(call => call[0])).toEqual([sourceA, sourceB])
    await act(async () => { fail.reject(new Error('download failed')); await Promise.resolve() })
    expect(onChange).toHaveBeenCalledTimes(before)
    const retryButtons = host.querySelectorAll<HTMLButtonElement>('[role="textbox"] [data-block-id] [role="status"] button')
    expect(retryButtons).toHaveLength(1)
    expect(retryButtons[0].textContent).toBe('Повторить')
    await act(async () => { retryButtons[0].click() })
    expect(uploadImage).toHaveBeenCalledTimes(3)
    expect(uploadImage.mock.calls[2][0]).toBe(sourceB)
    await act(async () => { retry.resolve('file-b'); await Promise.resolve() })
    expect(lastDocument(onChange).some(block => block.type === 'image' && block.props.url === 'file-b')).toBe(true)
    await act(async () => { slow.resolve('file-a'); await Promise.resolve() })
    expect(lastDocument(onChange).filter(block => block.type === 'image').map(block => block.props.url)).toEqual(['file-a', 'file-b'])
  })

  it('resumes a confirmed empty image after reopen without uploading an already restored fileId', async () => {
    const pending = deferred<string>()
    const deliver = vi.fn(async () => undefined)
    const uploadImage = vi.fn(() => pending.promise)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="reopen" blocks={[paragraph('')]} deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    vi.useFakeTimers()
    await paste(`<img src="${sourceA}">`)
    const saved = lastDocument(onChange)
    await advance()
    expect(uploadImage).toHaveBeenCalledTimes(1)
    await act(async () => root.unmount())
    root = createRoot(host)
    uploadImage.mockClear()
    await act(async () => root.render(<TextBlockRedactor noteId="reopen" blocks={saved} deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith(sourceA, { signal: expect.any(AbortSignal) })
    await act(async () => { pending.resolve('file-a'); await Promise.resolve() })
    expect(lastDocument(onChange).some(block => block.type === 'image' && block.props.url === 'file-a')).toBe(true)
    await act(async () => root.unmount())
    root = createRoot(host)
    uploadImage.mockClear()
    await act(async () => root.render(<TextBlockRedactor noteId="reopen" blocks={saved} deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    expect(uploadImage).not.toHaveBeenCalled()
  })

  it('waits for confirmation when an image exists only in the restored draft', async () => {
    const confirmation = deferred<void>()
    const uploadResult = deferred<string>()
    const deliver = vi.fn(() => confirmation.promise)
    const uploadImage = vi.fn(() => uploadResult.promise)
    const onChange = vi.fn()
    const onInitialDocument = vi.fn()
    const server = [paragraph('')]
    await act(async () => root.render(<TextBlockRedactor noteId="draft-only-image" blocks={server} deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    vi.useFakeTimers()
    await paste(`<img src="${sourceA}">`)
    const restored = lastDocument(onChange)
    expect(restored.some(block => block.type === 'image')).toBe(true)
    expect(createLocalDraftStore(window.localStorage).read('draft-only-image')[0].document).toEqual(restored)
    expect(uploadImage).not.toHaveBeenCalled()

    await act(async () => root.unmount())
    root = createRoot(host)
    await act(async () => root.render(
      <StrictMode><TextBlockRedactor noteId="draft-only-image" blocks={server} deliver={deliver} uploadImage={uploadImage} onChange={onChange} onInitialDocument={onInitialDocument} /></StrictMode>,
    ))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(restored)
    expect(onChange).toHaveBeenCalledTimes(1)
    await advance()
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(uploadImage).not.toHaveBeenCalled()
    await act(async () => { confirmation.resolve(); await Promise.resolve() })
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith(sourceA, { signal: expect.any(AbortSignal) })
    expect(onChange).toHaveBeenCalledTimes(1)
    await act(async () => { uploadResult.resolve('file-a'); await Promise.resolve() })
    expect(lastDocument(onChange).some(block => block.type === 'image' && block.props.url === 'file-a')).toBe(true)
  })

  it('ignores a late upload after note switch and keeps one active attempt under StrictMode replay', async () => {
    const pending = deferred<string>()
    const uploadImage = vi.fn(() => pending.promise)
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    await act(async () => root.render(<StrictMode><TextBlockRedactor noteId="old" blocks={[paragraph('')]} deliver={deliver} uploadImage={uploadImage} onChange={onChange} /></StrictMode>))
    vi.useFakeTimers()
    await paste(`<img src="${sourceA}">`)
    await advance()
    expect(uploadImage).toHaveBeenCalledTimes(1)
    const count = onChange.mock.calls.length
    await act(async () => root.render(<StrictMode><TextBlockRedactor noteId="new" blocks={[paragraph('New')]} deliver={deliver} uploadImage={uploadImage} onChange={onChange} /></StrictMode>))
    await act(async () => { pending.resolve('late-file'); await Promise.resolve() })
    expect(onChange).toHaveBeenCalledTimes(count)
    expect(host.textContent).toContain('New')
    expect(host.querySelector('img')).toBeNull()
  })

  it('ignores a late upload after its image is deleted', async () => {
    const pending = deferred<string>()
    const uploadImage = vi.fn(() => pending.promise)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="deleted" blocks={[paragraph('')]} deliver={vi.fn(async () => undefined)} uploadImage={uploadImage} onChange={onChange} />))
    vi.useFakeTimers()
    await paste(`<img src="${sourceA}">`)
    await advance()
    expect(uploadImage).toHaveBeenCalledTimes(1)
    const mounted = host.querySelector<HTMLElement>('.tiptap') as HTMLElement & { editor?: Editor }
    const editor = mounted.editor!
    let position = 0
    editor.state.doc.forEach((node, offset) => {
      if (node.type.name === 'image') position = offset
    })
    await act(async () => { editor.commands.deleteRange({ from: position, to: position + 1 }) })
    expect(lastDocument(onChange).some(block => block.type === 'image')).toBe(false)
    const count = onChange.mock.calls.length
    await act(async () => { pending.resolve('late-file'); await Promise.resolve() })
    expect(onChange).toHaveBeenCalledTimes(count)
    expect(lastDocument(onChange).some(block => block.type === 'image')).toBe(false)
    await advance()
    expect(Object.values(window.localStorage).join(' ')).not.toContain(sourceA)
  })

  it('reports a source storage failure separately and still uploads in the live session', async () => {
    const actualSet = Storage.prototype.setItem
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.includes('image-sources')) throw new Error('source storage denied')
      return actualSet.call(this, key, value)
    })
    const uploadImage = vi.fn(async () => 'file-a')
    const onIssue = vi.fn()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="storage-failure" blocks={[paragraph('')]} deliver={vi.fn(async () => undefined)} uploadImage={uploadImage} onIssue={onIssue} onChange={onChange} />))
    vi.useFakeTimers()
    await paste(`<img src="${sourceA}">`)
    expect(host.textContent).toContain('Не удалось сохранить исходный адрес картинки')
    expect(onIssue).not.toHaveBeenCalled()
    expect(createLocalDraftStore(window.localStorage).read('storage-failure')[0].document).toEqual(lastDocument(onChange))
    await advance()
    expect(uploadImage).toHaveBeenCalledOnce()
    expect(lastDocument(onChange).some(block => block.type === 'image' && block.props.url === 'file-a')).toBe(true)
  })

  it('keeps saved sources isolated by note ID', async () => {
    const pending = deferred<string>()
    const uploadImage = vi.fn(() => pending.promise)
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="source-note" blocks={[paragraph('')]} deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    vi.useFakeTimers()
    await paste(`<img src="${sourceA}">`)
    const imageDocument = lastDocument(onChange)
    await advance()
    expect(uploadImage).toHaveBeenCalledOnce()
    await act(async () => root.render(<TextBlockRedactor noteId="other-note" blocks={imageDocument} deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    uploadImage.mockClear()
    await advance()
    expect(uploadImage).not.toHaveBeenCalled()
  })
})
