// @vitest-environment jsdom

import { act, StrictMode } from 'react'
import type { Editor } from '@tiptap/core'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImageBlock, NoteDocument, ParagraphBlock } from '../../editor'
import { createLocalDraftStore, type DeliverBlocks } from '../../transfer'
import { TextBlockRedactor, type EditorFileService } from '../index'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const source = 'https://example.test/original.png'
const rect = { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }

function paragraph(text = ''): ParagraphBlock {
  return {
    id: firstId, type: 'paragraph',
    props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
    content: text ? [{ type: 'text', text, styles: {} }] : [], children: [],
  }
}

function image(id: string, fileId: string): ImageBlock {
  return { id, type: 'image', props: { url: fileId, width: 640, alt: '' }, children: [] }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function service(upload = vi.fn(async (_file: File) => ({ id: 'uploaded' })), download = vi.fn(async (_id: string) => new Blob(['image'], { type: 'image/png' }))) {
  const fileService: EditorFileService = {
    upload(file) { return { result: upload(file) } },
    download(fileId) { return { result: download(fileId) } },
  }
  return { fileService, upload, download }
}

let host: HTMLDivElement
let root: Root
let fetchMock: ReturnType<typeof vi.fn>
let createUrl = vi.fn((_blob: Blob | MediaSource): string => '')
let revokeUrl = vi.fn((_url: string): void => {})

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })
  window.localStorage.clear()
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: () => ({ length: 1, item: () => rect, 0: rect }) })
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: () => rect })
  fetchMock = vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/png' } }))
  vi.stubGlobal('fetch', fetchMock)
  createUrl = vi.fn((_blob: Blob | MediaSource) => `blob:test-${createUrl.mock.calls.length}`)
  revokeUrl = vi.fn((_url: string) => {})
  vi.stubGlobal('URL', class MockURL extends URL {
    static createObjectURL(blob: Blob | MediaSource) { return createUrl(blob) }
    static revokeObjectURL(url: string) { revokeUrl(url) }
  })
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
})

async function pasteImage(plain = 'fallback') {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  textbox.focus()
  const range = document.createRange()
  range.selectNodeContents(textbox.querySelector('p')!)
  window.getSelection()!.removeAllRanges()
  window.getSelection()!.addRange(range)
  document.dispatchEvent(new Event('selectionchange'))
  await act(async () => { textbox.dispatchEvent(new Event('mouseup', { bubbles: true })) })
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (type: string) => type === 'text/html' ? `<img src="${source}">` : type === 'text/plain' ? plain : '' },
  })
  await act(async () => { textbox.dispatchEvent(event) })
}

async function advance() {
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
}

function loadingStatus() {
  return [...host.querySelectorAll('[role="status"]')].find(element => element.textContent?.includes('Загрузка картинки'))
}

function editor(): Editor {
  return (host.querySelector('.tiptap') as HTMLElement & { editor?: Editor }).editor!
}

async function removeImage(blockId: string) {
  let position = -1
  editor().state.doc.forEach((node, offset) => {
    if (node.type.name === 'image' && node.attrs.id === blockId) position = offset
  })
  expect(position).toBeGreaterThanOrEqual(0)
  await act(async () => { editor().commands.deleteRange({ from: position, to: position + 1 }) })
}

describe('EditorFileService through TextBlockRedactor', () => {
  it('keeps an inserted image loading through download and browser load without extra changes or delivery', async () => {
    const pendingUpload = deferred<{ id: string }>()
    const pendingDownload = deferred<Blob>()
    const { fileService, upload, download } = service(vi.fn(() => pendingUpload.promise), vi.fn(() => pendingDownload.promise))
    const onChange = vi.fn()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="insert-loading" blocks={[paragraph()]} fileService={fileService} onChange={onChange} deliver={deliver} />))
    vi.useFakeTimers()
    await pasteImage()
    await advance()

    expect(upload).toHaveBeenCalledOnce()
    expect(download).not.toHaveBeenCalled()
    expect(loadingStatus()).toBeDefined()
    expect(deliver).toHaveBeenCalledOnce()

    await act(async () => { pendingUpload.resolve({ id: 'uploaded' }); await Promise.resolve() })
    expect(download).toHaveBeenCalledExactlyOnceWith('uploaded')
    expect(loadingStatus()).toBeDefined()
    expect(host.querySelector('[role="img"][aria-label="Картинка недоступна"]')).toBeNull()
    const changes = onChange.mock.calls.length
    expect(deliver).toHaveBeenCalledOnce()

    await act(async () => { pendingDownload.resolve(new Blob(['image'], { type: 'image/png' })); await Promise.resolve() })
    const preview = host.querySelector('img')
    expect(preview?.getAttribute('src')).toBe('blob:test-1')
    expect(preview?.hidden).toBe(true)
    expect(loadingStatus()).toBeDefined()
    expect(host.querySelector('[role="img"][aria-label="Картинка недоступна"]')).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(changes)
    expect(deliver).toHaveBeenCalledOnce()

    await act(async () => { preview!.dispatchEvent(new Event('load')) })
    expect(loadingStatus()).toBeUndefined()
    expect(preview?.hidden).toBe(false)
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:test-1')
    expect(onChange).toHaveBeenCalledTimes(changes)
    expect(deliver).toHaveBeenCalledOnce()

    await advance()
    expect(deliver).toHaveBeenCalledTimes(2)
    expect(deliver.mock.calls[1][1]).toEqual(expect.objectContaining({ kind: 'edit', block: expect.objectContaining({ type: 'image', props: expect.objectContaining({ url: 'uploaded' }) }) }))
    await advance()
    expect(deliver).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenCalledTimes(changes)
  })

  it('keeps a saved image loading until the browser loads it without publishing a change', async () => {
    const pendingDownload = deferred<Blob>()
    const { fileService, download } = service(undefined, vi.fn(() => pendingDownload.promise))
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="saved-loading" blocks={[image(firstId, 'saved')]} fileService={fileService} onChange={onChange} deliver={deliver} />))

    expect(download).toHaveBeenCalledExactlyOnceWith('saved')
    expect(loadingStatus()).toBeDefined()
    expect(host.querySelector('[role="img"][aria-label="Картинка недоступна"]')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()

    await act(async () => { pendingDownload.resolve(new Blob(['image'], { type: 'image/png' })); await Promise.resolve() })
    const preview = host.querySelector('img')
    expect(preview?.getAttribute('src')).toBe('blob:test-1')
    expect(preview?.hidden).toBe(true)
    expect(loadingStatus()).toBeDefined()
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()

    await act(async () => { preview!.dispatchEvent(new Event('load')) })
    expect(loadingStatus()).toBeUndefined()
    expect(preview?.hidden).toBe(false)
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:test-1')
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()
  })

  it('shows the unavailable placeholder when a pending download fails', async () => {
    const pendingDownload = deferred<Blob>()
    const { fileService } = service(undefined, vi.fn(() => pendingDownload.promise))
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="download-error" blocks={[image(firstId, 'missing')]} fileService={fileService} onChange={onChange} deliver={deliver} />))
    expect(loadingStatus()).toBeDefined()

    await act(async () => { pendingDownload.reject(new Error('download failed')); await Promise.resolve() })
    expect(loadingStatus()).toBeUndefined()
    expect(host.querySelector('[role="img"][aria-label="Картинка недоступна"]')).not.toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()
  })

  it('shows the unavailable placeholder when the browser rejects a downloaded image', async () => {
    const { fileService } = service()
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="browser-error" blocks={[image(firstId, 'invalid')]} fileService={fileService} onChange={onChange} deliver={deliver} />))
    const preview = host.querySelector('img')
    expect(preview?.getAttribute('src')).toBe('blob:test-1')
    expect(loadingStatus()).toBeDefined()

    await act(async () => { preview!.dispatchEvent(new Event('error')) })
    expect(loadingStatus()).toBeUndefined()
    expect(host.querySelector('[role="img"][aria-label="Картинка недоступна"]')).not.toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()
  })

  it('uploads only after confirmation, displays the returned file, and saves through the ordinary draft', async () => {
    const confirmation = deferred<void>()
    const pendingUpload = deferred<{ id: string }>()
    const { fileService, upload, download } = service(vi.fn(() => pendingUpload.promise))
    const deliver = vi.fn(() => confirmation.promise)
    await act(async () => root.render(<TextBlockRedactor noteId="file-cycle" blocks={[paragraph()]} fileService={fileService} deliver={deliver} />))
    vi.useFakeTimers()
    await pasteImage()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    await advance()
    expect(deliver).toHaveBeenCalledOnce()
    expect(fetchMock).not.toHaveBeenCalled()
    await act(async () => { confirmation.resolve(); await Promise.resolve() })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(source, expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(upload).toHaveBeenCalledOnce()
    expect(upload.mock.calls[0][0]).toBeInstanceOf(File)
    expect(upload.mock.calls[0][0].type).toBe('image/png')
    expect(upload.mock.calls[0][0].size).toBeGreaterThan(0)
    await act(async () => { pendingUpload.resolve({ id: 'file-123' }); await Promise.resolve() })
    expect(createLocalDraftStore(window.localStorage).read('file-cycle').at(-1)?.document.some(block => block.type === 'image' && block.props.url === 'file-123')).toBe(true)
    expect(download).toHaveBeenCalledExactlyOnceWith('file-123')
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:test-1')
  })

  it('shows saved files without delivery or callbacks, skips empty IDs, and leaves the document untouched', async () => {
    const { fileService, upload, download } = service()
    const blocks = [paragraph(), image(secondId, 'saved'), image('019a0000-0000-7000-8000-000000000003', '')]
    await act(async () => root.render(<TextBlockRedactor noteId="preview-only" blocks={blocks} fileService={fileService} />))
    expect(download).toHaveBeenCalledExactlyOnceWith('saved')
    expect(upload).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:test-1')
    expect(host.querySelector('[role="img"][aria-label="Картинка недоступна"]')).not.toBeNull()
    await pasteImage('plain without delivery')
    expect(upload).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(host.textContent).toContain('plain without delivery')
  })

  it('shares one download and object URL until the last block is deleted', async () => {
    const { fileService, download } = service()
    await act(async () => root.render(<StrictMode><TextBlockRedactor noteId="shared-file" blocks={[image(firstId, 'shared'), image(secondId, 'shared')]} fileService={fileService} /></StrictMode>))
    expect(download).toHaveBeenCalledExactlyOnceWith('shared')
    expect(createUrl).toHaveBeenCalledTimes(1)
    expect(host.querySelectorAll('img')).toHaveLength(2)
    await removeImage(firstId)
    expect(revokeUrl).not.toHaveBeenCalled()
    expect(host.querySelectorAll('img')).toHaveLength(1)
    await removeImage(secondId)
    expect(revokeUrl).toHaveBeenCalledExactlyOnceWith('blob:test-1')
  })

  it('keeps a failed file as a placeholder while another file displays', async () => {
    const download = vi.fn((id: string) => id === 'missing'
      ? Promise.reject(new Error('download failed'))
      : Promise.resolve(new Blob(['image'], { type: 'image/png' })))
    const { fileService } = service(undefined, download)
    const onChange = vi.fn()
    const deliver = vi.fn(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="partial-preview" blocks={[image(firstId, 'missing'), image(secondId, 'available')]} fileService={fileService} onChange={onChange} deliver={deliver} />))
    expect(download).toHaveBeenCalledTimes(2)
    expect(host.querySelectorAll('img')).toHaveLength(1)
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:test-1')
    expect(host.querySelector('[role="img"][aria-label="Картинка недоступна"]')).not.toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()
  })

  it('ignores late downloads after deletion, note switch, and service replacement', async () => {
    const deleted = deferred<Blob>()
    const switched = deferred<Blob>()
    const replaced = deferred<Blob>()
    const first = service(vi.fn(async () => ({ id: 'unused' })), vi.fn((id: string) => id === 'deleted' ? deleted.promise : id === 'switched' ? switched.promise : replaced.promise))
    await act(async () => root.render(<TextBlockRedactor noteId="delete-file" blocks={[image(firstId, 'deleted')]} fileService={first.fileService} />))
    await removeImage(firstId)
    await act(async () => { deleted.resolve(new Blob(['old'])); await Promise.resolve() })
    expect(createUrl).not.toHaveBeenCalled()
    await act(async () => root.render(<TextBlockRedactor noteId="old-file" blocks={[image(firstId, 'switched')]} fileService={first.fileService} />))
    await act(async () => root.render(<TextBlockRedactor noteId="new-file" blocks={[paragraph('New')]} fileService={first.fileService} />))
    await act(async () => { switched.resolve(new Blob(['old'])); await Promise.resolve() })
    expect(createUrl).not.toHaveBeenCalled()
    await act(async () => root.render(<TextBlockRedactor noteId="replace-file" blocks={[image(firstId, 'replaced')]} fileService={first.fileService} />))
    const next = service()
    await act(async () => root.render(<TextBlockRedactor noteId="replace-file" blocks={[image(firstId, 'replaced')]} fileService={next.fileService} />))
    await act(async () => { replaced.resolve(new Blob(['old'])); await Promise.resolve() })
    expect(next.download).toHaveBeenCalledExactlyOnceWith('replaced')
    expect(createUrl).toHaveBeenCalledTimes(1)
    expect(host.querySelector('img')?.getAttribute('src')).toBe('blob:test-1')
  })

  it('keeps explicit overrides independent, including an unresolved display result', async () => {
    const { fileService, upload, download } = service()
    const uploadImage = vi.fn(async () => 'explicit-file')
    const resolveImageSrc = vi.fn(() => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="overrides" blocks={[paragraph(), image(secondId, 'saved')]} fileService={fileService} resolveImageSrc={resolveImageSrc} deliver={vi.fn(async () => undefined)} />))
    expect(resolveImageSrc).toHaveBeenCalledWith('saved')
    expect(download).not.toHaveBeenCalled()
    vi.useFakeTimers()
    await pasteImage()
    await advance()
    expect(upload).toHaveBeenCalledOnce()
    expect(download).not.toHaveBeenCalled()
    await act(async () => root.render(<TextBlockRedactor noteId="explicit-upload" blocks={[paragraph()]} fileService={fileService} uploadImage={uploadImage} deliver={vi.fn(async () => undefined)} />))
    await pasteImage()
    await advance()
    expect(uploadImage).toHaveBeenCalledOnce()
    expect(upload).toHaveBeenCalledOnce()
  })

  it('uses the existing retry state for fetch, upload, and missing ID failures', async () => {
    const responses = [
      new Response('failed', { status: 503 }),
      new Response(new Uint8Array([1]), { headers: { 'content-type': 'text/plain' } }),
      new Response(new Uint8Array(), { headers: { 'content-type': 'image/png' } }),
      new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/png' } }),
    ]
    fetchMock.mockImplementation(async () => responses.shift()!)
    const upload = vi.fn(async () => ({ id: '' }))
    const { fileService } = service(upload)
    await act(async () => root.render(<TextBlockRedactor noteId="file-errors" blocks={[paragraph()]} fileService={fileService} deliver={vi.fn(async () => undefined)} />))
    vi.useFakeTimers()
    await pasteImage()
    await advance()
    for (let attempt = 0; attempt < 4; attempt++) {
      expect(host.querySelector('button')?.textContent).toContain('Повторить')
      if (attempt < 3) await act(async () => { host.querySelector('button')!.click() })
    }
    expect(fetchMock).toHaveBeenCalledTimes(4)
    expect(upload).toHaveBeenCalledOnce()
  })

  it('passes AbortSignal to fetch and ignores a late upload after deleting its block', async () => {
    const pending = deferred<{ id: string }>()
    const { fileService, upload } = service(vi.fn(() => pending.promise))
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="late-upload" blocks={[paragraph()]} fileService={fileService} deliver={vi.fn(async () => undefined)} onChange={onChange} />))
    vi.useFakeTimers()
    await pasteImage()
    await advance()
    expect(upload).toHaveBeenCalledOnce()
    const signal = fetchMock.mock.calls[0][1].signal as AbortSignal
    expect(signal.aborted).toBe(false)
    const document = onChange.mock.lastCall![0] as NoteDocument
    const blockId = document.find(block => block.type === 'image')!.id
    await removeImage(blockId)
    expect(signal.aborted).toBe(true)
    const changes = onChange.mock.calls.length
    await act(async () => { pending.resolve({ id: 'late-file' }); await Promise.resolve() })
    expect(onChange).toHaveBeenCalledTimes(changes)
    expect(host.querySelector('img')).toBeNull()
  })

  it('aborts a pending fetch before upload when its block is deleted', async () => {
    const fetched = deferred<Response>()
    fetchMock.mockImplementation(() => fetched.promise)
    const { fileService, upload } = service()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="abort-fetch" blocks={[paragraph()]} fileService={fileService} deliver={vi.fn(async () => undefined)} onChange={onChange} />))
    vi.useFakeTimers()
    await pasteImage()
    await advance()
    expect(fetchMock).toHaveBeenCalledOnce()
    const signal = fetchMock.mock.calls[0][1].signal as AbortSignal
    expect(signal.aborted).toBe(false)
    const document = onChange.mock.lastCall![0] as NoteDocument
    await removeImage(document.find(block => block.type === 'image')!.id)
    expect(signal.aborted).toBe(true)
    await act(async () => { fetched.resolve(new Response(new Uint8Array([1]), { headers: { 'content-type': 'image/png' } })); await Promise.resolve() })
    expect(upload).not.toHaveBeenCalled()
    expect(host.querySelector('img')).toBeNull()
  })

  it('ignores the old upload result and starts the replacement service for the same block', async () => {
    const oldResult = deferred<{ id: string }>()
    const old = service(vi.fn(() => oldResult.promise))
    const nextResult = deferred<{ id: string }>()
    const next = service(vi.fn(() => nextResult.promise))
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="replace-upload" blocks={[paragraph()]} fileService={old.fileService} deliver={vi.fn(async () => undefined)} onChange={onChange} />))
    vi.useFakeTimers()
    await pasteImage()
    await advance()
    expect(old.upload).toHaveBeenCalledOnce()
    await act(async () => root.render(<TextBlockRedactor noteId="replace-upload" blocks={[paragraph()]} fileService={next.fileService} deliver={vi.fn(async () => undefined)} onChange={onChange} />))
    expect(next.upload).toHaveBeenCalledOnce()
    const changes = onChange.mock.calls.length
    await act(async () => { oldResult.resolve({ id: 'old-file' }); await Promise.resolve() })
    expect(onChange).toHaveBeenCalledTimes(changes)
    await act(async () => { nextResult.resolve({ id: 'new-file' }); await Promise.resolve() })
    expect((onChange.mock.lastCall![0] as NoteDocument).some(block => block.type === 'image' && block.props.url === 'new-file')).toBe(true)
  })
})
