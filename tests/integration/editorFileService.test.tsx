// @vitest-environment jsdom

import { act, StrictMode } from 'react'
import type { Editor } from '@tiptap/core'
import { NodeSelection, Plugin } from '@tiptap/pm/state'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CodeBlock, FileBlock, ImageBlock, NoteBlock, NoteDocument, ParagraphBlock } from '../../src/TextBlockEditor/editor'
import { insertBlock } from '../../src/TextBlockEditor/editor/blockType/insertBlock'
import { moveBlock } from '../../src/TextBlockEditor/editor/blockActions/moveBlock'
import { createParagraph } from '../../src/TextBlockEditor/editor/paragraph'
import { table } from '../editor/table/tableFixture'
import { createLocalDraftStore } from '../../src/TextBlockEditor/transfer'
import { TextBlockRedactor, type EditorFileService, type DeliverBlocks } from '../../src/TextBlockEditor'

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

function codeBlock(id = firstId): CodeBlock {
  return {
    id, type: 'codeBlock', props: { language: 'typescript' }, children: [],
    content: [{ type: 'text', text: 'const x = 1', styles: {} }],
  }
}

function image(id: string, fileId: string): ImageBlock {
  return { id, type: 'image', props: { url: fileId, width: 640, alt: '' }, children: [] }
}

function attachment(id: string, fileId: string, name = 'document.pdf'): FileBlock {
  return { id, type: 'file', props: { url: fileId, name }, children: [] }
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

function clipboardFile(name: string, content = name) {
  return new File([content], name, { type: 'image/png', lastModified: 123456789 })
}

function pdfFile(name = 'document.pdf', content = '%PDF-1.7\noriginal bytes') {
  return new File([content], name, { type: 'application/pdf', lastModified: 987654321 })
}

function fileText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsText(file)
  })
}

async function pasteFiles(files: File[], options: { html?: string; plain?: string; from?: number; to?: number } = {}) {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  textbox.focus()
  if (options.from !== undefined) {
    await act(async () => { editor().commands.setTextSelection({ from: options.from!, to: options.to ?? options.from! }) })
  }
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: {
      files,
      getData: (type: string) => type === 'text/html' ? options.html ?? '' : type === 'text/plain' ? options.plain ?? '' : '',
    },
  })
  await act(async () => { textbox.dispatchEvent(event) })
  return event
}

async function dropFiles(files: File[], options: { pos?: number | null; inside?: number; y?: number; types?: string[]; eventType?: 'drop' | 'dragover'; target?: HTMLElement } = {}) {
  const textbox = host.querySelector<HTMLElement>('[role="textbox"]')!
  const position = options.pos === undefined ? 1 : options.pos
  const posAtCoords = vi.spyOn(editor().view, 'posAtCoords').mockReturnValue(position === null ? null : { pos: position, inside: options.inside ?? -1, affinity: 0 })
  const dataTransfer = { types: options.types ?? ['Files'], files, dropEffect: 'none', getData: (type: string) => type === 'text/plain' ? 'dropped text' : '' }
  const event = new Event(options.eventType ?? 'drop', { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    dataTransfer: { value: dataTransfer },
    clientX: { value: 10 },
    clientY: { value: options.y ?? 10 },
  })
  await act(async () => { (options.target ?? textbox).dispatchEvent(event) })
  posAtCoords.mockRestore()
  return { event, dataTransfer }
}

function imagesIn(document: NoteDocument) {
  return document.filter((block): block is ImageBlock => block.type === 'image')
}

function filesIn(document: NoteDocument) {
  return document.filter((block): block is FileBlock => block.type === 'file')
}

async function advance() {
  await act(async () => { await vi.advanceTimersByTimeAsync(1000) })
}

async function waitForDelivery() {
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 1100)) })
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

async function removeFile(blockId: string) {
  let position = -1
  editor().state.doc.forEach((node, offset) => {
    if (node.type.name === 'file' && node.attrs.id === blockId) position = offset
  })
  expect(position).toBeGreaterThanOrEqual(0)
  await act(async () => { editor().commands.deleteRange({ from: position, to: position + 1 }) })
}

function attachmentButton(label: string, scope: ParentNode = host) {
  const button = [...scope.querySelectorAll<HTMLButtonElement>('button')]
    .find(button => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === label)
  expect(button, label).toBeDefined()
  return button!
}

async function clickAttachment(label: string, scope?: ParentNode) {
  await act(async () => { attachmentButton(label, scope).click() })
}

function readyAttachment(id = firstId) {
  return host.querySelector<HTMLElement>(`[data-block-id="${id}"] [data-tbr-ready-attachment]`)!
}

async function chooseAttachment(id = firstId) {
  await act(async () => { readyAttachment(id).click() })
}

async function pointerOn(target: Element, type: string, clientX = 0) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX })
  Object.defineProperty(event, 'pointerId', { value: 1 })
  await act(async () => { target.dispatchEvent(event) })
}

function attachmentPanel() {
  return host.querySelector<HTMLElement>('[role="dialog"]')!
}

async function keyOn(target: Element, key: string, ctrlKey = false) {
  await act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true })) })
}

async function selectAttachmentFile(file?: File) {
  const input = attachmentPanel().querySelector('input[type="file"]')!
  Object.defineProperty(input, 'files', { configurable: true, value: file ? [file] : [] })
  await act(async () => { input.dispatchEvent(new Event('change', { bubbles: true })) })
}

async function submitAttachmentInput(value: string) {
  const input = attachmentPanel().querySelector<HTMLInputElement>('input:not([type="file"])')!
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setValue.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  // JSDOM does not perform native form submission from a synthesized Enter.
  await act(async () => { input.form!.requestSubmit() })
}

function platformStorage(values = new Map<string, string>()) {
  return {
    getItem: vi.fn((key: string) => values.get(key)),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
    removeItem: vi.fn((key: string) => { values.delete(key) }),
  }
}

describe('EditorFileService through TextBlockRedactor', () => {
  it.each(['move', 'close'] as const)('handles %s during preparation of a selected local file', async action => {
    const original = FileReader.prototype.readAsDataURL
    const pending: Array<() => void> = []
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob: Blob) {
      pending.push(() => original.call(this, blob))
    })
    const { fileService, upload } = service()
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const file = attachment(firstId, '')
    const neighbor = { ...paragraph('after'), id: secondId }
    const noteId = 'move-preparing-file'
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const renderNote = (key: string) => act(async () => root.render(<TextBlockRedactor noteId={key}
      blocks={key === noteId ? [file, neighbor] : [neighbor]} fileService={fileService} deliver={deliver} onChange={onChange} />))
    await renderNote(noteId)
    await clickAttachment('Добавить файл')
    await selectAttachmentFile(pdfFile('report.pdf'))
    expect(pending).toHaveLength(1)
    expect(host.textContent).toContain('Подготовка вложения')
    if (action === 'move') {
      await act(async () => { expect(moveBlock(editor().view, firstId, { blockId: secondId, side: 'after' })).toBe(true) })
      expect(host.textContent).toContain('Подготовка вложения')
    } else {
      await renderNote('another-note')
    }
    await act(async () => { pending[0](); await new Promise(resolve => setTimeout(resolve, 0)) })
    if (action === 'move') {
      await vi.waitFor(() => expect(upload).toHaveBeenCalledTimes(1))
      expect(onChange.mock.lastCall?.[0]).toEqual([neighbor, { ...file, props: { ...file.props, url: 'uploaded' } }])
    } else {
      expect(upload).not.toHaveBeenCalled()
      expect(onChange).not.toHaveBeenCalled()
      expect(Object.keys(localStorage).some(key => key.includes(noteId))).toBe(false)
    }
  })

  it('retries a failed upload from the moved file block', async () => {
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const { fileService, upload } = service()
    upload.mockRejectedValueOnce(new Error('upload failed'))
    const file = attachment(firstId, '')
    const neighbor = { ...paragraph('after'), id: secondId }
    await act(async () => root.render(<TextBlockRedactor noteId="retry-moved-file" blocks={[file, neighbor]}
      fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await clickAttachment('Добавить файл')
    await selectAttachmentFile(pdfFile('report.pdf'))
    await vi.waitFor(() => expect(host.textContent).toContain('Не удалось загрузить файл'))
    await act(async () => { expect(moveBlock(editor().view, firstId, { blockId: secondId, side: 'after' })).toBe(true) })
    expect(upload).toHaveBeenCalledTimes(1)
    await clickAttachment('Повторить')
    expect(upload).toHaveBeenCalledTimes(2)
    expect(onChange.mock.lastCall?.[0]).toEqual([neighbor, { ...file, props: { ...file.props, url: 'uploaded' } }])
  })
  it('restores a draft whose image blocks have no sources in platform storage', async () => {
    const noteId = 'draft-without-image-sources'
    const savedImage = image(secondId, 'saved-file-id')
    const restored = [image(firstId, ''), savedImage]
    const storage = platformStorage(new Map([[
      `text-block-redactor:draft:${noteId}`, JSON.stringify({
        sessionId: 'earlier-session', writeId: 'earlier-write', document: restored,
      }),
    ]]))
    const { fileService, upload } = service()
    const onInitialDocument = vi.fn()
    const onIssue = vi.fn()
    vi.useFakeTimers()

    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={[paragraph(), savedImage]}
      storage={storage} deliver={vi.fn<DeliverBlocks>(async () => undefined)} fileService={fileService}
      onInitialDocument={onInitialDocument} onIssue={onIssue} />))

    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(restored)
    expect(attachmentButton('Добавить изображение').disabled).toBe(false)
    expect(host.textContent).not.toContain('Не удалось сохранить исходный адрес картинки')
    expect(onIssue).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    expect(storage.removeItem).not.toHaveBeenCalled()
  })

  it.each(['local file', 'URL'] as const)('uploads the first image from %s with empty platform storage', async input => {
    const noteId = 'first-image'
    const blocks = [createParagraph(firstId)]
    const values = new Map<string, string>()
    const storage = platformStorage(values)
    const browserAccess = vi.spyOn(globalThis, 'localStorage', 'get')
    const saving = deferred<void>()
    const deliver = vi.fn<DeliverBlocks>()
      .mockImplementationOnce(() => saving.promise)
      .mockResolvedValue(undefined)
    const { fileService, upload } = service()
    const onInitialDocument = vi.fn()
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const onIssue = vi.fn()
    const file = clipboardFile('first.png')
    vi.useFakeTimers()

    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={blocks}
      storage={storage} deliver={deliver} fileService={fileService}
      onInitialDocument={onInitialDocument} onChange={onChange} onIssue={onIssue} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(blocks)
    expect(onIssue).not.toHaveBeenCalled()
    expect(values.size).toBe(0)
    await act(async () => { insertBlock(editor().view, 'image', firstId) })
    await clickAttachment('Добавить изображение')

    if (input === 'local file') {
      await selectAttachmentFile(file)
      const fileKey = `text-block-redactor:image-files:${noteId}:${firstId}`
      await act(async () => { await vi.waitFor(() => expect(values.has(fileKey)).toBe(true)) })
      expect(JSON.parse(values.get(fileKey)!)).toMatchObject({ name: file.name, type: file.type })
      expect(JSON.parse(values.get(`text-block-redactor:image-file-index:${noteId}`)!)).toEqual([firstId])
    } else {
      await clickAttachment('По ссылке', attachmentPanel())
      await submitAttachmentInput(source)
      expect(JSON.parse(values.get(`text-block-redactor:image-sources:${noteId}`)!)).toEqual([[firstId, source]])
    }

    expect(host.textContent).toContain('Ожидает сохранения')
    expect(host.textContent).not.toContain('Не удалось')
    expect(upload).not.toHaveBeenCalled()
    await advance()
    expect(deliver).toHaveBeenCalledOnce()
    expect(upload).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    await act(async () => { saving.resolve() })
    expect(upload).toHaveBeenCalledOnce()
    if (input === 'local file') {
      expect(upload).toHaveBeenCalledExactlyOnceWith(file)
    } else {
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(source, expect.objectContaining({ signal: expect.any(AbortSignal) }))
      expect(upload.mock.calls[0][0]).toMatchObject({ name: 'original.png', type: 'image/png' })
    }
    expect(onChange).toHaveBeenLastCalledWith([{ id: firstId, type: 'image', props: { url: 'uploaded' }, children: [] }])
    await advance()
    expect(deliver).toHaveBeenCalledTimes(2)
    expect(values.size).toBe(0)
    expect(onIssue).not.toHaveBeenCalled()
    expect(browserAccess).not.toHaveBeenCalled()
  })

  it.each([
    ['image', 'Добавить изображение', clipboardFile('local.png')],
    ['file', 'Добавить файл', pdfFile('local.pdf')],
  ] as const)('chooses and uploads a local %s to an already confirmed block', async (type, label, file) => {
    const block = type === 'image' ? image(firstId, '') : { ...attachment(firstId, ''), props: { url: '' } }
    const pending = deferred<{ id: string }>()
    const { fileService, upload } = service(vi.fn((_file: File) => pending.promise))
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="choose-local" blocks={[block]}
      fileService={fileService} deliver={deliver} onChange={onChange} />))
    const trigger = attachmentButton(label)
    await clickAttachment(label)
    const panel = attachmentPanel()
    expect(document.activeElement).toBe(attachmentButton('Загрузить', panel))
    const input = panel.querySelector<HTMLInputElement>('input[type="file"]')!
    expect(input.accept).toBe(type === 'image' ? 'image/*' : '')
    expect(input.multiple).toBe(false)
    const picker = vi.spyOn(input, 'click').mockImplementation(() => undefined)
    await clickAttachment('Выбрать файл', panel)
    expect(picker).toHaveBeenCalledOnce()
    await selectAttachmentFile()
    expect(onChange).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    await keyOn(document.activeElement!, 'Escape')
    expect(attachmentPanel()).toBeNull()
    expect(document.activeElement).toBe(trigger)

    await clickAttachment(label)
    if (type === 'image') {
      await selectAttachmentFile(pdfFile())
      expect(host.textContent).toContain('Выберите файл изображения.')
      expect(upload).not.toHaveBeenCalled()
      await clickAttachment(label)
    }
    await selectAttachmentFile(file)
    await act(async () => { await vi.waitFor(() => expect(upload).toHaveBeenCalledExactlyOnceWith(file)) })
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()
    await act(async () => { pending.resolve({ id: 'from-picker' }) })
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{
      ...block, props: { ...block.props, url: 'from-picker', ...(type === 'file' && { name: file.name }) },
    }])
    expect(attachmentPanel()).toBeNull()
  })

  it('waits for confirmation of a new empty block before importing an image via the URL adapter', async () => {
    const saving = deferred<void>()
    const uploading = deferred<string>()
    const uploadImage = vi.fn(() => uploading.promise)
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const deliver = vi.fn<DeliverBlocks>(() => saving.promise)
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId="typed-image" blocks={[paragraph()]}
      deliver={deliver} uploadImage={uploadImage} onChange={onChange} />))
    await act(async () => { insertBlock(editor().view, 'image', firstId) })
    await clickAttachment('Добавить изображение')
    expect(attachmentButton('Загрузить', attachmentPanel()).disabled).toBe(true)
    expect(document.activeElement).toBe(attachmentButton('По ссылке', attachmentPanel()))
    await submitAttachmentInput('relative.png')
    expect(attachmentPanel().textContent).toContain('Введите полный адрес HTTP или HTTPS')
    await submitAttachmentInput(source)
    expect(attachmentPanel()).toBeNull()
    expect(host.textContent).toContain('Ожидает сохранения')
    expect(onChange).toHaveBeenCalledOnce()
    expect(uploadImage).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem('text-block-redactor:image-sources:typed-image')!)).toEqual([[firstId, source]])
    await advance()
    expect(uploadImage).not.toHaveBeenCalled()
    await act(async () => { saving.resolve() })
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith(source, { signal: expect.any(AbortSignal) })
    await act(async () => { uploading.resolve('typed-id') })
    expect(onChange).toHaveBeenLastCalledWith([{ id: firstId, type: 'image', props: { url: 'typed-id' }, children: [] }])
  })

  it('retries a file URL import and restores its typed source after switching notes', async () => {
    const remote = 'https://example.test/Annual%20report.pdf'
    const pending = deferred<{ id: string }>()
    const uploadImage = vi.fn()
    const { fileService, upload } = service(vi.fn((_file: File) => pending.promise))
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const block = { ...attachment(firstId, ''), props: { url: '' } }
    const render = (noteId: string) => act(async () => root.render(<TextBlockRedactor {...{ noteId, fileService, uploadImage, onChange, deliver }}
      blocks={noteId === 'typed-file' ? [block] : [paragraph()]} />))
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }))
    const pdf = () => new Response(new Uint8Array([37, 80, 68, 70]), { headers: { 'content-type': 'application/pdf' } })
    fetchMock.mockImplementation(async () => pdf())
    await render('typed-file')
    await clickAttachment('Добавить файл')
    await keyOn(document.activeElement!, 'ArrowRight')
    expect(document.activeElement).toBe(attachmentButton('По ссылке', attachmentPanel()))
    await submitAttachmentInput(remote)
    expect(host.textContent).toContain('Не удалось загрузить файл')
    expect(upload).not.toHaveBeenCalled()
    expect(JSON.parse(localStorage.getItem('text-block-redactor:image-sources:typed-file')!)).toEqual([[firstId, remote, 'file']])
    await clickAttachment('Повторить')
    expect(upload).toHaveBeenCalledOnce()
    expect(upload.mock.calls[0][0]).toMatchObject({ name: 'Annual report.pdf', type: 'application/pdf', size: 4 })
    expect(uploadImage).not.toHaveBeenCalled()
    await render('other')
    await act(async () => { pending.resolve({ id: 'copied-pdf' }) })
    expect(onChange).not.toHaveBeenCalled()
    await render('typed-file')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(upload).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{ ...block, props: { url: 'copied-pdf', name: 'Annual report.pdf' } }])
    expect(JSON.stringify(onChange.mock.lastCall)).not.toContain(remote)
  })

  it('reads legacy image URLs and typed file URLs from existing records in the supplied storage', async () => {
    const noteId = 'saved-urls'
    const fileUrl = 'https://example.test/report.pdf'
    const sourceKey = `text-block-redactor:image-sources:${noteId}`
    const values = new Map([[sourceKey, JSON.stringify([[firstId, source], [secondId, fileUrl, 'file']])]])
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value) },
      removeItem: (key: string) => { values.delete(key) },
    }
    const uploadImage = vi.fn(async () => 'saved-image-id')
    const { fileService, upload } = service()
    const onChange = vi.fn<(document: NoteDocument) => void>()
    fetchMock.mockResolvedValueOnce(new Response('%PDF', { headers: { 'content-type': 'application/pdf' } }))
    vi.useFakeTimers()
    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={[image(firstId, ''), attachment(secondId, '')]}
      storage={storage} deliver={vi.fn<DeliverBlocks>(async () => undefined)} fileService={fileService} uploadImage={uploadImage} onChange={onChange} />))
    expect(uploadImage).toHaveBeenCalledExactlyOnceWith(source, { signal: expect.any(AbortSignal) })
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(fileUrl, expect.objectContaining({ signal: expect.any(AbortSignal) }))
    expect(upload).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ name: 'report.pdf', type: 'application/pdf' }))
    expect(onChange.mock.lastCall?.[0]).toEqual([image(firstId, 'saved-image-id'), attachment(secondId, 'uploaded')])
    await advance()
    expect(values.has(sourceKey)).toBe(false)
  })

  it('allows a new attempt in the same file block after its source could not be stored', async () => {
    const values = new Map<string, string>()
    const setItem = vi.fn((key: string, value: string) => { values.set(key, value) })
      .mockImplementationOnce(() => { throw new Error('quota') })
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem,
      removeItem: (key: string) => { values.delete(key) },
    }
    const browserAccess = vi.spyOn(globalThis, 'localStorage', 'get')
    const { fileService, upload } = service()
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const block = attachment(firstId, '', 'Keep this filename')
    await act(async () => root.render(<TextBlockRedactor noteId="panel-store-retry" blocks={[block]}
      fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} storage={storage} onChange={onChange} />))
    await clickAttachment('Добавить файл')
    await clickAttachment('По ссылке', attachmentPanel())
    await submitAttachmentInput('https://example.test/file.pdf')
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Не удалось сохранить источник вложения')
    expect(onChange).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    await clickAttachment('Повторить')
    expect(upload).toHaveBeenCalledOnce()
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{ ...block, props: { ...block.props, url: 'uploaded' } }])
    expect(browserAccess).not.toHaveBeenCalled()
  })

  it.each([
    { ...image(firstId, 'saved-image'), props: { url: 'saved-image', caption: 'Старая подпись', name: 'image.png', width: 640 } },
    { ...attachment(firstId, 'saved-file'), props: { url: 'saved-file', caption: 'Старая подпись', name: 'document.pdf' } },
  ])('edits the $type caption, downloads in preview, and undoes separate edits', async block => {
    const blob = new Blob(['download'])
    const { fileService, download } = service(undefined, vi.fn(async (_id: string) => blob))
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const resolveImageSrc = () => '/preview.png'
    const blocks = [block, { ...paragraph('Рядом'), id: secondId }]
    const render = (editable: boolean) => act(async () => root.render(<TextBlockRedactor noteId="attachment-actions"
      {...{ blocks, fileService, deliver, onChange, resolveImageSrc, editable }} />))
    const clicks: Array<{ name: string; href: string }> = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ name: this.download, href: this.href })
    })
    vi.useFakeTimers()
    await render(false)
    expect(host.querySelector('[aria-label="Скачать"]')).toBeNull()
    await chooseAttachment()
    expect(attachmentButton('Скачать').disabled).toBe(false)
    expect(host.querySelector('button[aria-label="Подпись"], button[aria-label="Удалить блок"]')).toBeNull()
    await clickAttachment('Скачать')
    expect(download).toHaveBeenCalledExactlyOnceWith(block.props.url)
    expect(createUrl).toHaveBeenCalledExactlyOnceWith(blob)
    expect(clicks).toEqual([{ name: block.props.name, href: 'blob:test-1' }])
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(revokeUrl).toHaveBeenCalledExactlyOnceWith('blob:test-1')
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()

    await render(true)
    await chooseAttachment()
    const scope = host.querySelector(`[data-block-id="${firstId}"]`)!
    const trigger = attachmentButton('Подпись', scope)
    await clickAttachment('Подпись', scope)
    const field = attachmentPanel().querySelector<HTMLInputElement>('input')!
    expect(field.value).toBe('Старая подпись')
    expect(document.activeElement).toBe(field)
    for (const key of ['z', 'y', 'k', 'b']) {
      const event = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true })
      await act(async () => { field.dispatchEvent(event) })
      expect(event.defaultPrevented).toBe(false)
      expect(document.activeElement).toBe(field)
    }
    await keyOn(field, 'Escape')
    expect(document.activeElement).toBe(trigger)
    expect(onChange).not.toHaveBeenCalled()
    await clickAttachment('Подпись', scope)
    await submitAttachmentInput('Новая подпись')
    const updated = { ...block, props: { ...block.props, caption: 'Новая подпись' } }
    expect(onChange).toHaveBeenCalledExactlyOnceWith([updated, blocks[1]])
    expect(scope.textContent).toContain('Новая подпись')
    expect(document.activeElement).toBe(trigger)
    await clickAttachment('Удалить блок', scope)
    expect(onChange).toHaveBeenLastCalledWith([blocks[1]])
    await keyOn(editor().view.dom, 'z', true)
    expect(onChange).toHaveBeenLastCalledWith([updated, blocks[1]])
    await keyOn(editor().view.dom, 'z', true)
    expect(onChange).toHaveBeenLastCalledWith(blocks)
  })

  it('shows actions only for the current attachment and keeps them in the caption field', async () => {
    const blocks = [image(firstId, 'image-id'), attachment(secondId, 'file-id', 'длинное-имя-'.repeat(20))]
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="choose-attachment" blocks={blocks} onChange={onChange}
      resolveImageSrc={() => '/preview.png'} />))
    const actions = (id: string) => readyAttachment(id).parentElement!.querySelector('[aria-label="Действия вложения"]')
    expect(actions(firstId)).toBeNull()
    expect(actions(secondId)).toBeNull()
    await chooseAttachment()
    expect(editor().state.selection).toBeInstanceOf(NodeSelection)
    expect(actions(firstId)).not.toBeNull()
    expect(actions(secondId)).toBeNull()

    await act(async () => { readyAttachment(secondId).focus() })
    expect(actions(firstId)).toBeNull()
    expect(actions(secondId)).not.toBeNull()
    expect(readyAttachment(secondId).textContent).toBe(blocks[1].props.name)
    await clickAttachment('Подпись')
    expect(attachmentPanel().contains(document.activeElement)).toBe(true)
    expect(actions(secondId)).not.toBeNull()
    await pointerOn(host, 'pointerdown')
    expect(attachmentPanel()).toBeNull()
    expect(actions(secondId)).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
    await chooseAttachment(secondId)
    await keyOn(editor().view.dom, 'Backspace')
    expect(onChange).toHaveBeenLastCalledWith([blocks[0]])
  })

  it.each([
    ['right', 45, 205, 'pointerup'],
    ['left', 300, 64, 'pointerup'],
    ['left', -300, 240, 'pointerup'],
    ['right', 45, 205, 'pointercancel'],
    ['right', 0, 160, 'pointerup'],
  ] as const)('resizes from the %s edge with delta %i (%s px, %s)', async (edge, delta, width, end) => {
    const block = image(firstId, 'image-id')
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="resize" blocks={[block]} onChange={onChange}
      resolveImageSrc={() => '/preview.png'} />))
    const container = readyAttachment()
    const preview = container.querySelector('img')!.parentElement!
    const handle = preview.querySelector<HTMLElement>(`[data-resize-edge="${edge}"]`)!
    expect(preview.style.inlineSize).toBe('')
    expect(preview.querySelectorAll('[data-resize-edge]')).toHaveLength(2)
    vi.spyOn(preview, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 160, 80))
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 240, 150))
    const capture = vi.fn()
    const release = vi.fn()
    Object.assign(handle, { setPointerCapture: capture, hasPointerCapture: () => true, releasePointerCapture: release })
    await pointerOn(handle, 'pointerdown', 320)
    await pointerOn(handle, 'pointermove', 320 + delta)
    expect(preview.style.inlineSize).toBe(`${width}px`)
    expect(onChange).not.toHaveBeenCalled()
    await pointerOn(handle, end, 320 + delta)
    expect(capture).toHaveBeenCalledExactlyOnceWith(1)
    expect(release).toHaveBeenCalledExactlyOnceWith(1)
    if (end === 'pointercancel' || delta === 0) {
      expect(preview.style.inlineSize).toBe('')
      expect(onChange).not.toHaveBeenCalled()
    } else {
      expect(onChange).toHaveBeenCalledExactlyOnceWith([{ ...block, props: { ...block.props, previewWidth: width } }])
      expect(preview.style.inlineSize).toBe(`${width}px`)
      await keyOn(editor().view.dom, 'z', true)
      expect(onChange).toHaveBeenCalledTimes(2)
      expect(onChange).toHaveBeenLastCalledWith([block])
      expect(preview.style.inlineSize).toBe('')
    }
  })

  it('shows a saved image width without resize controls or a document edit in preview', async () => {
    const block = image(firstId, 'image-id')
    block.props.previewWidth = 480
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="saved-width" blocks={[block]}
      editable={false} onChange={onChange} resolveImageSrc={() => '/preview.png'} />))
    const preview = host.querySelector('img')!.parentElement!
    expect(preview.style.inlineSize).toBe('480px')
    expect(preview.querySelector('[data-resize-edge]')).toBeNull()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('shows a service download failure without modifying the block or its draft', async () => {
    const { fileService, download } = service(undefined, vi.fn(async (_id: string): Promise<Blob> => { throw new Error('unavailable') }))
    const onChange = vi.fn()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="attachment-download-failed" blocks={[attachment(firstId, 'file-id')]}
      {...{ fileService, onChange, deliver }} />))
    await chooseAttachment()
    await clickAttachment('Скачать')
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Не удалось скачать вложение.')
    expect(download).toHaveBeenCalledExactlyOnceWith('file-id')
    expect(createUrl).not.toHaveBeenCalled()
    expect(attachmentButton('Скачать').disabled).toBe(false)
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()
    expect(createLocalDraftStore(localStorage).read('attachment-download-failed')).toEqual([])
  })

  it('discards a late explicit download if its block was deleted', async () => {
    const pending = deferred<Blob>()
    const { fileService, download } = service(undefined, vi.fn((_id: string) => pending.promise))
    const save = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="late-explicit-download" fileService={fileService}
      blocks={[paragraph(), attachment(secondId, 'saved-file')]} />))
    await chooseAttachment(secondId)
    await clickAttachment('Скачать')
    await clickAttachment('Удалить блок')
    await act(async () => { pending.resolve(new Blob(['old'])) })
    expect(download).toHaveBeenCalledExactlyOnceWith('saved-file')
    expect(save).not.toHaveBeenCalled()
    expect(createUrl).not.toHaveBeenCalled()
  })

  it.each([
    ['light', 'image', 'Добавить изображение'],
    ['dark', 'image', 'Добавить изображение'],
    ['light', 'file', 'Добавить файл'],
    ['dark', 'file', 'Добавить файл'],
  ] as const)('clamps both attachment panels in the %s theme for a %s placeholder', async (theme, type, placeholder) => {
    const { fileService } = service()
    const empty = type === 'image' ? image(firstId, '') : attachment(firstId, '', '')
    await act(async () => root.render(<TextBlockRedactor noteId="attachment-placement" blocks={[empty, attachment(secondId, 'file-id')]}
      theme={theme} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} />))
    const area = host.querySelector<HTMLElement>('[data-tbr-theme]')!
    const viewport = host.querySelector<HTMLElement>('[data-tbr-editor-viewport]')!
    vi.spyOn(area, 'getBoundingClientRect').mockReturnValue(new DOMRect(30, 30, 160, 200))
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(30, 55, 160, 175))
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(130)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.querySelector('[role="alert"]') ? 84 : 64
    })
    for (const [label, dialogLabel] of [[placeholder, placeholder], ['Подпись', 'Подпись вложения']]) {
      if (label === 'Подпись') await chooseAttachment(secondId)
      const trigger = attachmentButton(label)
      const anchor = vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(new DOMRect(120, 200, 65, 24))
      await clickAttachment(label)
      const panel = attachmentPanel()
      expect(panel.closest(`[data-tbr-theme="${theme}"]`)).toBe(area)
      expect(panel.getAttribute('aria-label')).toBe(dialogLabel)
      expect(panel.style.maxWidth).toBe('152px')
      expect(panel.style.left).toBe('26px')
      expect(panel.style.top).toBe('102px')
      if (label === placeholder) {
        const uploadTab = attachmentButton('Загрузить', panel)
        await keyOn(uploadTab, 'ArrowRight')
        expect(document.activeElement).toBe(attachmentButton('По ссылке', panel))
        expect(panel.style.top).toBe('102px')
        expect(panel.querySelector('[role="alert"]')).toBeNull()
        await submitAttachmentInput('relative.png')
        expect(panel.querySelector('[role="alert"]')?.textContent).toContain('HTTP')
        await act(async () => { viewport.dispatchEvent(new Event('scroll')) })
        expect(panel.style.left).toBe('26px')
        expect(panel.style.top).toBe('82px')
        await keyOn(document.activeElement!, 'ArrowLeft')
        expect(panel.querySelector('[role="alert"]')).toBeNull()
        await act(async () => { viewport.dispatchEvent(new Event('scroll')) })
        expect(panel.style.top).toBe('102px')
      }
      anchor.mockReturnValue(new DOMRect(120, 56, 65, 24))
      await act(async () => { viewport.dispatchEvent(new Event('scroll')) })
      expect(panel.style.top).toBe('54px')
      await keyOn(document.activeElement!, 'Escape')
      expect(document.activeElement).toBe(trigger)
    }
  })

  it('positions selected image actions from the preview and moves them clear of the resize handles', async () => {
    let updatePosition = () => {}
    vi.stubGlobal('ResizeObserver', class {
      constructor(update: () => void) { updatePosition = update }
      observe() {}
      disconnect() {}
    })
    await act(async () => root.render(<TextBlockRedactor noteId="actions-position"
      blocks={[image(firstId, 'image-id'), attachment(secondId, 'file-id')]} resolveImageSrc={() => '/example.png'} />))
    const viewport = host.querySelector<HTMLElement>('[data-tbr-editor-viewport]')!
    const block = readyAttachment().parentElement!
    const preview = block.querySelector('img')!.parentElement!
    const rightHandle = preview.querySelector('[data-resize-edge="right"]')!
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(new DOMRect(30, 50, 450, 450))
    vi.spyOn(block, 'getBoundingClientRect').mockReturnValue(new DOMRect(70, 180, 400, 180))
    const previewRect = vi.spyOn(preview, 'getBoundingClientRect').mockReturnValue(new DOMRect(70, 180, 200, 180))
    const handleRect = vi.spyOn(rightHandle, 'getBoundingClientRect').mockReturnValue(new DOMRect(256, 246, 14, 48))
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(82)
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(30)
    await chooseAttachment()
    const strip = block.querySelector<HTMLElement>('[aria-label="Действия вложения"]')!
    expect(strip.style.left).toBe('113px')
    expect(strip.style.top).toBe('5px')

    previewRect.mockReturnValue(new DOMRect(70, 180, 150, 70))
    handleRect.mockReturnValue(new DOMRect(206, 191, 14, 48))
    updatePosition()
    expect(strip.style.left).toBe('68px')
    expect(strip.style.top).toBe('-35px')

    previewRect.mockReturnValue(new DOMRect(70, 58, 60, 40))
    handleRect.mockReturnValue(new DOMRect(116, 58, 14, 40))
    vi.mocked(block.getBoundingClientRect).mockReturnValue(new DOMRect(70, 58, 400, 40))
    await act(async () => { viewport.dispatchEvent(new Event('scroll')) })
    expect(strip.style.left).toBe('-22px')
    expect(strip.style.top).toBe('45px')
    expect(preview.querySelectorAll('[data-resize-edge]')).toHaveLength(2)

    await act(async () => { readyAttachment(secondId).focus() })
    expect(block.contains(strip)).toBe(false)
    const fileActions = readyAttachment(secondId).parentElement!.querySelector<HTMLElement>('[aria-label="Действия вложения"]')!
    expect(fileActions.style.left).toBe('')
    expect(fileActions.style.top).toBe('')
  })

  it('replaces a selected phrase with a PDF and stores its source through the injected adapter', async () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
      removeItem: vi.fn((key: string) => { values.delete(key) }),
    }
    const onChange = vi.fn()
    const { fileService, upload, download } = service()
    await act(async () => root.render(<TextBlockRedactor noteId="selected-pdf" blocks={[paragraph('before selected after')]} storage={storage} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    const pasted = await pasteFiles([pdfFile('report.pdf')], { from: 8, to: 16 })
    expect(pasted.defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(filesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    expect(onChange).toHaveBeenCalledOnce()
    const document = onChange.mock.lastCall![0] as NoteDocument
    expect(document.map(block => block.type)).toEqual(['paragraph', 'file', 'paragraph'])
    expect(document[0]).toMatchObject({ content: [{ text: 'before ' }] })
    expect(document[2]).toMatchObject({ content: [{ text: ' after' }] })
    expect(filesIn(document)[0]).toMatchObject({ props: { name: 'report.pdf', url: '' }, children: [] })
    expect(filesIn(document)[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
    expect(JSON.stringify(document)).not.toContain('%PDF')
    expect([...values.keys()].filter(key => key.includes('image-files:selected-pdf:'))).toHaveLength(1)
    expect([...values.keys()].filter(key => key.includes('image-file-index:selected-pdf'))).toHaveLength(1)
    expect(JSON.parse(values.get(`text-block-redactor:image-files:selected-pdf:${filesIn(document)[0].id}`)!)).toEqual({
      version: 1,
      base64: btoa('%PDF-1.7\noriginal bytes'),
      name: 'report.pdf',
      type: 'application/pdf',
      lastModified: 987654321,
    })
    expect(upload).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
    expect(host.textContent).toContain('Ожидает сохранения')
    await waitForDelivery()
    expect(upload).toHaveBeenCalledOnce()
    expect(upload.mock.calls[0][0]).toMatchObject({ name: 'report.pdf', type: 'application/pdf', lastModified: 987654321 })
    expect(await fileText(upload.mock.calls[0][0])).toBe('%PDF-1.7\noriginal bytes')
    expect(download).not.toHaveBeenCalled()
    expect(filesIn(onChange.mock.lastCall![0] as NoteDocument)[0].props.url).toBe('uploaded')
    expect(filesIn(onChange.mock.lastCall![0] as NoteDocument)[0].props.name).toBe('report.pdf')
  })

  it('drops at the pointer in a paragraph without replacing a selection elsewhere', async () => {
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="drop-text" blocks={[paragraph('before after')]} fileService={service().fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await act(async () => { editor().commands.setTextSelection({ from: 1, to: 4 }) })
    const { event } = await dropFiles([clipboardFile('point.png')], { pos: 8 })
    expect(event.defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    expect(onChange).toHaveBeenCalledOnce()
    const result = onChange.mock.lastCall![0] as NoteDocument
    expect(result.map(block => block.type)).toEqual(['paragraph', 'image', 'paragraph'])
    expect(result[0]).toMatchObject({ id: firstId, content: [{ text: 'before ' }] })
    expect(result[2]).toMatchObject({ content: [{ text: 'after' }] })
    expect(imagesIn(result)[0].props.url).toBe('')
    expect(imagesIn(result)[0].id).not.toBe(firstId)
  })

  it.each<NoteBlock>([
    { ...paragraph('target'), type: 'heading', props: { ...paragraph().props, level: 2 } },
    { ...paragraph('target'), type: 'quote', props: { textColor: 'red' } },
    { ...paragraph('target'), type: 'bulletListItem', props: { textAlignment: 'right' } },
    { ...paragraph('target'), type: 'numberedListItem', props: { start: 5 } },
    { ...paragraph('target'), type: 'checkListItem', props: { checked: true } },
    codeBlock(),
  ])('inserts files after a $type target on drop and paste', async target => {
    const neighbor = { ...paragraph('after'), id: secondId }
    const { fileService } = service()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const onChange = vi.fn()
    for (const event of ['drop', 'paste'] as const) {
      const last = target.type === 'codeBlock'
      const source = last ? [target] : [target, neighbor]
      onChange.mockClear()
      await act(async () => root.render(<TextBlockRedactor noteId={event} blocks={source} {...{ fileService, deliver, onChange }} />))
      const file = clipboardFile('photo.png')
      if (event === 'drop') await dropFiles([file], { pos: 2, inside: 0 })
      else await pasteFiles([file], { from: 2, to: 4 })
      await act(async () => { await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce()) })
      const result = onChange.mock.lastCall![0] as NoteDocument
      expect(result.map(block => block.type)).toEqual(last ? [target.type, 'image'] : [target.type, 'image', 'paragraph'])
      expect(result.filter(block => block.type !== 'image')).toEqual(source)
      expect(result[1].id).not.toBe(target.id)
    }
  })

  it('drops supported files in order between blocks as one change and uploads after confirmation', async () => {
    const second = { ...paragraph('after'), id: secondId }
    const pending = deferred<{ id: string }>()
    const { fileService, upload } = service(vi.fn(() => pending.promise))
    const onChange = vi.fn()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="drop-boundary" blocks={[paragraph('before'), second]} fileService={fileService} deliver={deliver} onChange={onChange} />))
    const boundary = editor().state.doc.child(0).nodeSize
    await dropFiles([clipboardFile('first.png'), pdfFile('middle.pdf'), clipboardFile('second.png')], { pos: boundary })
    await vi.waitFor(() => expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(2))
    expect(onChange).toHaveBeenCalledOnce()
    const result = onChange.mock.lastCall![0] as NoteDocument
    expect(result.map(block => block.type)).toEqual(['paragraph', 'image', 'file', 'image', 'paragraph'])
    expect(result[2]).toMatchObject({ props: { name: 'middle.pdf', url: '' } })
    expect([result[0].id, result[4].id]).toEqual([firstId, secondId])
    expect(new Set(result.map(block => block.id)).size).toBe(5)
    expect(upload).not.toHaveBeenCalled()
    expect(Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index)).filter(key => key?.includes('image-files:drop-boundary:'))).toHaveLength(3)
    await waitForDelivery()
    expect(deliver).toHaveBeenCalled()
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['first.png', 'middle.pdf', 'second.png'])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('drops a mixed batch after the last table through the continuation button', async () => {
    const pending = deferred<{ id: string }>()
    const { fileService, upload } = service(vi.fn(() => pending.promise))
    const onChange = vi.fn()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const blocks = [paragraph('before'), table()]
    await act(async () => root.render(<TextBlockRedactor noteId="trailing-drop" blocks={blocks} fileService={fileService} deliver={deliver} onChange={onChange} />))
    const target = host.querySelector<HTMLElement>('[data-tbr-trailing-row]')!
    await act(async () => editor().commands.setTextSelection(1))
    const hovering = await dropFiles([], { target, eventType: 'dragover', pos: null })
    expect(hovering.event.defaultPrevented).toBe(true)
    expect(hovering.dataTransfer.dropEffect).toBe('copy')
    expect(onChange).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    const { event } = await dropFiles([clipboardFile('photo.png'), pdfFile('document.pdf')], { target, pos: null })
    expect(event.defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(1))
    const result = onChange.mock.lastCall![0] as NoteDocument
    expect(result.slice(0, 2)).toEqual(blocks)
    expect(result.map(block => block.type)).toEqual(['paragraph', 'table', 'image', 'file'])
    expect(upload).not.toHaveBeenCalled()
    await waitForDelivery()
    expect(deliver).toHaveBeenCalled()
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['photo.png', 'document.pdf'])
  })

  it.each(['empty', 'typed', 'switched', 'read-only'] as const)('resolves a trailing drop after preparation in a %s note', async mode => {
    const original = FileReader.prototype.readAsDataURL
    const pending: Array<() => void> = []
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob: Blob) { pending.push(() => original.call(this, blob)) })
    const onChange = vi.fn()
    const { fileService } = service()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const blocks = [paragraph()]
    const render = (noteId: string, editable = true) => act(async () => root.render(
      <TextBlockRedactor {...{ noteId, editable, blocks, fileService, deliver, onChange }} />))
    await render('trailing-preparation')
    await dropFiles([clipboardFile('photo.png')], { target: host.querySelector<HTMLElement>('[data-tbr-trailing-row]')!, pos: null })
    expect(pending).toHaveLength(1)
    if (mode === 'typed') await act(async () => editor().commands.insertContentAt(1, 'kept'))
    if (mode === 'switched') await render('other-note')
    if (mode === 'read-only') await render('trailing-preparation', false)
    await act(async () => { pending[0](); await new Promise(resolve => setTimeout(resolve, 0)) })
    if (mode === 'switched' || mode === 'read-only') {
      expect(onChange).not.toHaveBeenCalled()
      return
    }
    await vi.waitFor(() => expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    const result = onChange.mock.lastCall![0] as NoteDocument
    expect(result.map(block => block.type)).toEqual(mode === 'typed' ? ['paragraph', 'image'] : ['image'])
    if (mode === 'typed') expect(result[0]).toMatchObject({ content: [{ text: 'kept' }] })
  })

  it('suppresses an unavailable file drop on the continuation button', async () => {
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="trailing-unavailable" blocks={[paragraph('safe')]} onChange={onChange} />))
    const target = host.querySelector<HTMLElement>('[data-tbr-trailing-row]')!
    const hover = await dropFiles([], { target, eventType: 'dragover' })
    expect(hover.event.defaultPrevented).toBe(true)
    expect(hover.dataTransfer.dropEffect).toBe('none')
    expect((await dropFiles([clipboardFile('file.png')], { target })).event.defaultPrevented).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
  })

  it('does not edit on dragover or cancelled drag, and suppresses unsupported file drops', async () => {
    const { fileService, upload } = service()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="drop-rejected" blocks={[paragraph('safe')]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    const hovering = await dropFiles([], { eventType: 'dragover' })
    expect(hovering.event.defaultPrevented).toBe(true)
    expect(hovering.dataTransfer.dropEffect).toBe('copy')
    const rejected = await dropFiles([new File([], 'empty.txt', { type: 'text/plain' })])
    expect(rejected.event.defaultPrevented).toBe(true)
    const noPosition = await dropFiles([clipboardFile('unplaced.png')], { pos: null })
    expect(noPosition.event.defaultPrevented).toBe(true)
    expect(onChange).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    expect(host.textContent).toContain('safe')
  })

  it('suppresses external file navigation without an upload service while leaving text drops to the editor', async () => {
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="drop-no-service" blocks={[paragraph('safe')]} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    const fileDrop = await dropFiles([clipboardFile('unavailable.png'), pdfFile('unavailable.pdf')])
    expect(fileDrop.event.defaultPrevented).toBe(true)
    await pasteFiles([pdfFile('unavailable.pdf')])
    expect(onChange).not.toHaveBeenCalled()
    expect(editor().state.doc.toJSON().content.filter((node: { type: string }) => node.type === 'file')).toHaveLength(0)
    const textDrop = await dropFiles([], { types: ['text/plain'] })
    expect(textDrop.event.defaultPrevented).toBe(true)
    expect(host.textContent).toContain('dropped text')
    expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(0)
  })

  it.each([image(secondId, 'saved'), attachment(secondId, 'saved')])('places a dropped image on the nearest side of an existing $type without replacing it', async target => {
    for (const [side, y] of [['before', 120], ['after', 180]] as const) {
      const onChange = vi.fn()
      const third = { ...paragraph('after'), id: '019a0000-0000-7000-8000-000000000003' }
      await act(async () => root.render(<TextBlockRedactor noteId={`drop-${target.type}-${side}`} blocks={[paragraph('before'), target, third]} fileService={service().fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
      const inside = editor().state.doc.child(0).nodeSize
      const node = editor().view.nodeDOM(inside) as HTMLElement
      expect(node).not.toBeNull()
      vi.spyOn(node, 'getBoundingClientRect').mockReturnValue({ ...rect, top: 100, bottom: 200, height: 100 })
      await dropFiles([clipboardFile(`${side}.png`)], { pos: inside, inside, y, target: node })
      await act(async () => { await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce()) })
      const result = onChange.mock.lastCall![0] as NoteDocument
      const targetIndex = side === 'before' ? 2 : 1
      expect(result[targetIndex]).toEqual(target)
      expect(result[3 - targetIndex]).toMatchObject({ type: 'image', props: { url: '' } })
      expect([result[0].id, result.at(-1)?.id]).toEqual([firstId, third.id])
    }
  })

  it('maps a delayed drop anchor through an earlier edit and ignores later caret movement', async () => {
    const original = FileReader.prototype.readAsDataURL
    const pending: Array<() => void> = []
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob: Blob) { pending.push(() => original.call(this, blob)) })
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="mapped-drop" blocks={[paragraph('before after')]} fileService={service().fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await dropFiles([clipboardFile('delayed.png')], { pos: 8 })
    expect(pending).toHaveLength(1)
    await act(async () => {
      editor().commands.insertContentAt(1, 'X')
      editor().commands.setTextSelection(editor().state.doc.content.size - 1)
    })
    await act(async () => { pending[0](); await new Promise(resolve => setTimeout(resolve, 0)) })
    await vi.waitFor(() => expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    const result = onChange.mock.lastCall![0] as NoteDocument
    expect(result[0]).toMatchObject({ content: [{ text: 'Xbefore ' }] })
    expect(result.at(-1)).toMatchObject({ content: [{ text: 'after' }] })
  })

  it('cancels a delayed drop when its target paragraph is deleted', async () => {
    const original = FileReader.prototype.readAsDataURL
    const pending: Array<() => void> = []
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob: Blob) { pending.push(() => original.call(this, blob)) })
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="deleted-drop" blocks={[paragraph('target'), { ...paragraph('kept'), id: secondId }]} fileService={service().fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await dropFiles([clipboardFile('cancelled.png')], { pos: 3 })
    expect(pending).toHaveLength(1)
    const firstSize = editor().state.doc.child(0).nodeSize
    await act(async () => { editor().commands.deleteRange({ from: 0, to: firstSize }) })
    await act(async () => { pending[0](); await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(imagesIn(onChange.mock.lastCall![0] as NoteDocument)).toHaveLength(0)
    expect(host.textContent).toContain('kept')
    expect(Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index)).some(key => key?.includes('image-files:deleted-drop:'))).toBe(false)
  })

  it.each(['move', 'delete'] as const)('handles a %s of the target block during file preparation', async action => {
    const original = FileReader.prototype.readAsDataURL
    const pending: Array<() => void> = []
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob: Blob) {
      pending.push(() => original.call(this, blob))
    })
    const noteId = `target-${action}`
    const { fileService, upload } = service()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const onChange = vi.fn()
    const target: NoteBlock = { ...paragraph('target'), type: 'quote', props: { textColor: 'red' } }
    const neighbor = { ...paragraph('neighbor'), id: secondId }
    await act(async () => root.render(<TextBlockRedactor blocks={[target, neighbor]} {...{ noteId, fileService, deliver, onChange }} />))
    if (action === 'move') await dropFiles([clipboardFile('delayed.png')], { pos: 2 })
    else await pasteFiles([clipboardFile('cancelled.png')], { from: 2, to: 4 })
    expect(pending).toHaveLength(1)
    await act(async () => {
      const { state, view } = editor()
      if (action === 'move') {
        expect(moveBlock(view, firstId, { blockId: secondId, side: 'after' })).toBe(true)
      } else {
        view.dispatch(state.tr.delete(0, state.doc.child(0).nodeSize))
      }
    })
    await act(async () => { pending[0](); await new Promise(resolve => setTimeout(resolve, 0)) })

    if (action === 'move') {
      await vi.waitFor(() => expect(onChange).toHaveBeenCalledTimes(2))
      const snapshot = onChange.mock.lastCall![0] as NoteDocument
      expect(snapshot.slice(0, 2)).toEqual([neighbor, target])
      expect(snapshot.map(block => block.type)).toEqual(['paragraph', 'quote', 'image'])
    } else {
      await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toContain('после исходного блока'))
      expect(onChange).toHaveBeenCalledExactlyOnceWith([neighbor])
      expect(Object.keys(window.localStorage).some(key => key.includes(`image-files:${noteId}:`))).toBe(false)
      expect(upload).not.toHaveBeenCalled()
    }
  })

  it('ignores a delayed drop after switching notes', async () => {
    const original = FileReader.prototype.readAsDataURL
    const pending: Array<() => void> = []
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob: Blob) { pending.push(() => original.call(this, blob)) })
    const onChange = vi.fn()
    const { fileService, upload } = service()
    await act(async () => root.render(<TextBlockRedactor noteId="old-drop" blocks={[paragraph('Old')]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await dropFiles([clipboardFile('late-drop.png')], { pos: 2 })
    expect(pending).toHaveLength(1)
    await act(async () => root.render(<TextBlockRedactor noteId="new-drop" blocks={[paragraph('New')]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await act(async () => { pending[0](); await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(host.textContent).toContain('New')
    expect(onChange).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
    expect(Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index)).some(key => key?.includes('image-files:old-drop:'))).toBe(false)
  })

  it('rolls back a dropped batch when source storage rejects a later file', async () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        if (key.includes('image-files:') && [...values.keys()].some(item => item.includes('image-files:'))) throw new Error('quota')
        values.set(key, value)
      }),
      removeItem: vi.fn((key: string) => { values.delete(key) }),
    }
    const onChange = vi.fn()
    const { fileService, upload } = service()
    await act(async () => root.render(<TextBlockRedactor noteId="drop-storage-failure" blocks={[paragraph('unchanged')]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} storage={storage} onChange={onChange} />))
    await act(async () => { editor().commands.setTextSelection({ from: 1, to: 5 }) })
    const dropped = await dropFiles([clipboardFile('one.png'), pdfFile('two.pdf')], { pos: 5 })
    expect(dropped.event.defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(host.textContent).toContain('Не удалось сохранить файлы для вставки'))
    expect(onChange).not.toHaveBeenCalled()
    expect(editor().getText()).toContain('unchanged')
    expect([...values.keys()].filter(key => key.includes('image-files:'))).toHaveLength(0)
    expect(storage.removeItem).toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
  })
  it('inserts clipboard files in order as one replacement and uploads their original bytes after confirmation', async () => {
    const uploads = Array.from({ length: 10 }, () => deferred<{ id: string }>())
    const { fileService, upload } = service(vi.fn((_file: File) => uploads[upload.mock.calls.length - 1].promise))
    const onChange = vi.fn()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="file-order" blocks={[paragraph('before selected after')]} fileService={fileService} deliver={deliver} onChange={onChange} />))
    const files = Array.from({ length: 10 }, (_, index) => clipboardFile(`clip-${index}.png`, `bytes-${index}`))
    await pasteFiles(files, { from: 8, to: 16 })
    await vi.waitFor(() => expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(10))
    expect(onChange).toHaveBeenCalledOnce()
    const document = onChange.mock.lastCall![0] as NoteDocument
    expect(document[0]).toMatchObject({ type: 'paragraph', content: [{ text: 'before ' }] })
    expect(document.at(-1)).toMatchObject({ type: 'paragraph', content: [{ text: ' after' }] })
    expect(new Set(imagesIn(document).map(block => block.id)).size).toBe(10)
    expect(imagesIn(document).every(block => block.props.url === '')).toBe(true)
    expect(JSON.stringify(document)).not.toContain('bytes-')
    expect(Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index)).filter(key => key?.includes('image-files:file-order:'))).toHaveLength(10)
    expect(upload).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()

    await waitForDelivery()
    expect(upload).toHaveBeenCalledTimes(3)
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(files.slice(0, 3).map(file => file.name))
    expect(upload.mock.calls[0][0]).toMatchObject({ name: files[0].name, size: files[0].size, type: files[0].type, lastModified: files[0].lastModified })
    await act(async () => { uploads[1].resolve({ id: 'second-file' }); await Promise.resolve() })
    expect(upload).toHaveBeenCalledTimes(4)
    expect(upload.mock.calls[3][0].name).toBe('clip-3.png')
    expect(imagesIn(onChange.mock.lastCall![0] as NoteDocument)[1].props.url).toBe('second-file')
  })

  it('inserts PNG and PDF from one clipboard event in their original order', async () => {
    const pending = deferred<{ id: string }>()
    const { fileService, upload } = service(vi.fn(() => pending.promise))
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="mixed-clipboard" blocks={[paragraph()]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await pasteFiles([clipboardFile('first.png'), pdfFile('second.pdf')])
    await vi.waitFor(() => expect(filesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    expect(onChange).toHaveBeenCalledOnce()
    expect((onChange.mock.lastCall![0] as NoteDocument).map(block => block.type)).toEqual(['image', 'file'])
    await waitForDelivery()
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['first.png', 'second.pdf'])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('pastes files after selected code despite the text fallback, then uploads after confirmation', async () => {
    const noteId = 'files-after-code'
    const code = codeBlock()
    const onChange = vi.fn<(document: NoteDocument) => void>()
    const confirmation = deferred<void>()
    const pending = deferred<{ id: string }>()
    const { fileService, upload } = service(vi.fn(() => pending.promise))
    const deliver = vi.fn<DeliverBlocks>(() => confirmation.promise)
    await act(async () => root.render(<TextBlockRedactor blocks={[code]} {...{ noteId, fileService, deliver, onChange }} />))
    await pasteFiles([clipboardFile('first.png'), pdfFile('second.pdf')], {
      plain: 'first.png\nsecond.pdf', from: 2, to: 5,
    })
    await act(async () => { await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce()) })
    const [original, ...inserted] = onChange.mock.lastCall![0]
    expect(original).toEqual(code)
    expect(inserted.map(block => block.type)).toEqual(['image', 'file'])
    expect(filesIn(inserted)[0].props.name).toBe('second.pdf')
    expect(editor().state.selection.from).toBe(2)
    expect(editor().state.selection.to).toBe(5)
    await waitForDelivery()
    expect(deliver).toHaveBeenCalledExactlyOnceWith(noteId, {
      kind: 'range', deletedIds: [], blocks: inserted, after: code.id, before: null,
    })
    expect(upload).not.toHaveBeenCalled()
    await act(async () => { confirmation.resolve(undefined) })
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['first.png', 'second.pdf'])
  })

  it('keeps multiline text and the plain representation of a standalone table inside code', async () => {
    const code = codeBlock()
    const onChange = vi.fn()
    const { fileService, upload } = service()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="code-text-paste" blocks={[code]} {...{ fileService, deliver, onChange }} />))
    await pasteFiles([], { plain: 'a\r\nb', from: 1, to: 1 + code.content[0].text.length })
    expect(onChange).toHaveBeenCalledExactlyOnceWith([{ ...code, content: [{ type: 'text', text: 'a\nb', styles: {} }] }])

    await pasteFiles([clipboardFile('preview.png')], {
      plain: 'cell', html: '<table><tr><td>cell</td></tr></table>', from: 1, to: 4,
    })
    expect(onChange.mock.lastCall?.[0]).toEqual([{ ...code, content: [{ type: 'text', text: 'cell', styles: {} }] }])
    expect(upload).not.toHaveBeenCalled()
  })

  it.each([undefined, 6])('starts a new numbered group after a dropped file with start %s', async start => {
    const items: NoteDocument = [firstId, secondId].map((id, index) => ({
      id, type: 'numberedListItem', children: [],
      content: [{ type: 'text', text: `item ${index + 1}`, styles: {} }],
      ...(index === 1 && start !== undefined && { props: { start } }),
    }))
    const { fileService } = service()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="list-after-file" blocks={items} {...{ fileService, deliver, onChange }} />))
    const numbers = () => [...host.querySelectorAll('[data-list-number]')].map(node => node.getAttribute('data-list-number'))
    expect(numbers()).toEqual(['1', '2'])
    await dropFiles([clipboardFile('between.png')], { pos: 2 })
    await act(async () => { await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce()) })
    const result = onChange.mock.lastCall![0] as NoteDocument
    expect(result.map(block => block.type)).toEqual(['numberedListItem', 'image', 'numberedListItem'])
    expect([result[0], result[2]]).toEqual(items)
    expect(numbers()).toEqual(['1', String(start ?? 1)])
  })

  it('keeps the existing multi-block file paste through ordinary paragraphs', async () => {
    const before = paragraph('left selected')
    const after = { ...paragraph('selected right'), id: secondId }
    const { fileService } = service()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="multi-block-file-paste" blocks={[before, after]} {...{ fileService, deliver, onChange }} />))
    const end = editor().state.doc.child(0).nodeSize + 1 + 'selected'.length
    await pasteFiles([clipboardFile('between.png')], { from: 1 + 'left '.length, to: end })
    await act(async () => { await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce()) })
    expect(onChange.mock.lastCall?.[0]).toEqual([
      paragraph('left '),
      expect.objectContaining({ type: 'image' }),
      { ...paragraph(' right'), id: secondId },
    ])
  })

  it('limits concurrent PNG and PDF uploads to three shared tasks', async () => {
    const pending = Array.from({ length: 4 }, () => deferred<{ id: string }>())
    const { fileService, upload } = service(vi.fn(() => pending[upload.mock.calls.length - 1].promise))
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="shared-upload-limit" blocks={[paragraph()]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await pasteFiles([clipboardFile('one.png'), pdfFile('two.pdf'), clipboardFile('three.png'), pdfFile('four.pdf')])
    await vi.waitFor(() => expect(filesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(2))
    await waitForDelivery()
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['one.png', 'two.pdf', 'three.png'])
    await act(async () => { pending[1].resolve({ id: 'second-id' }); await Promise.resolve() })
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['one.png', 'two.pdf', 'three.png', 'four.pdf'])
  })

  it('uses the file once for matching HTML, but retains mixed HTML order when text accompanies an image', async () => {
    const { fileService, upload } = service()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="file-html" blocks={[paragraph()]} fileService={fileService} deliver={deliver} onChange={onChange} />))
    await pasteFiles([clipboardFile('same.png')], { html: `<img src="${source}">` })
    await vi.waitFor(() => expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    expect(fetchMock).not.toHaveBeenCalled()
    await waitForDelivery()
    expect(upload).toHaveBeenCalledOnce()
    expect(upload.mock.calls[0][0].name).toBe('same.png')
    expect(fetchMock).not.toHaveBeenCalled()

    await act(async () => root.render(<TextBlockRedactor noteId="mixed-html" blocks={[paragraph()]} fileService={fileService} deliver={deliver} onChange={onChange} />))
    onChange.mockClear()
    await pasteFiles([clipboardFile('ignored.png'), pdfFile('included.pdf')], { html: `<p>first<img src="${source}">last</p>` })
    await vi.waitFor(() => expect(onChange).toHaveBeenCalled())
    expect(imagesIn(onChange.mock.lastCall![0] as NoteDocument)).toHaveLength(1)
    expect((onChange.mock.lastCall![0] as NoteDocument).map(block => block.type)).toEqual(['paragraph', 'image', 'paragraph', 'file'])
    expect(filesIn(onChange.mock.lastCall![0] as NoteDocument)[0].props.name).toBe('included.pdf')
    expect(fetchMock).not.toHaveBeenCalled()
    await waitForDelivery()
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(upload).toHaveBeenCalledTimes(3)
    expect(upload.mock.calls.map(([file]) => file.name)).toContain('included.pdf')
    expect(upload.mock.calls.slice(1).map(([file]) => file.name)).not.toContain('ignored.png')
  })

  it('retries only the failed clipboard file while another file remains active', async () => {
    const active = deferred<{ id: string }>()
    const upload = vi.fn((file: File) => file.name === 'failed.pdf' && upload.mock.calls.length === 1
      ? Promise.reject(new Error('upload failed'))
      : file.name === 'active.png' ? active.promise : Promise.resolve({ id: 'retried-file' }))
    const { fileService } = service(upload)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="file-retry" blocks={[paragraph()]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await pasteFiles([pdfFile('failed.pdf'), clipboardFile('active.png')])
    await vi.waitFor(() => expect(filesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    await waitForDelivery()
    expect(upload).toHaveBeenCalledTimes(2)
    expect(upload.mock.calls.map(([file]) => file.name)).toEqual(['failed.pdf', 'active.png'])
    const retryButton = host.querySelector<HTMLButtonElement>('[role="textbox"] button')
    expect(retryButton?.textContent).toBe('Повторить')
    await act(async () => { retryButton!.click() })
    expect(upload).toHaveBeenCalledTimes(3)
    expect(upload.mock.calls[2][0].name).toBe('failed.pdf')
    const current = onChange.mock.lastCall![0] as NoteDocument
    expect(filesIn(current)[0].props.url).toBe('retried-file')
    expect(imagesIn(current)[0].props.url).toBe('')
    await act(async () => { active.resolve({ id: 'active-file' }); await Promise.resolve() })
    expect(filesIn(onChange.mock.lastCall![0] as NoteDocument)[0].props.url).toBe('retried-file')
    expect(imagesIn(onChange.mock.lastCall![0] as NoteDocument)[0].props.url).toBe('active-file')
  })

  it('blocks new attachments and retries in read-only mode while completing a previously accepted attachment', async () => {
    const active = deferred<{ id: string }>()
    const upload = vi.fn((file: File) => file.name === 'failed.pdf'
      ? Promise.reject(new Error('upload failed'))
      : active.promise)
    const { fileService } = service(upload)
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const onChange = vi.fn()
    const blocks = [paragraph('Текст')]
    const renderNote = (editable: boolean) => act(async () => root.render(
      <TextBlockRedactor noteId="read-only-attachments" {...{ blocks, fileService, deliver, onChange, editable }} />,
    ))
    await renderNote(true)
    await pasteFiles([pdfFile('failed.pdf'), clipboardFile('active.png')])
    await vi.waitFor(() => expect(filesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    await waitForDelivery()
    expect(upload).toHaveBeenCalledTimes(2)
    expect(host.querySelector('[role="textbox"] button')?.textContent).toBe('Повторить')
    const calls = onChange.mock.calls.length
    await renderNote(false)
    expect(host.querySelector('[role="textbox"] button')).toBeNull()
    await pasteFiles([pdfFile('new.pdf')])
    await dropFiles([clipboardFile('new.png')])
    expect(upload).toHaveBeenCalledTimes(2)
    expect(onChange).toHaveBeenCalledTimes(calls)

    await act(async () => { active.resolve({ id: 'active-file' }); await Promise.resolve() })
    expect(filesIn(onChange.mock.lastCall![0] as NoteDocument)).toHaveLength(1)
    expect(imagesIn(onChange.mock.lastCall![0] as NoteDocument)[0].props.url).toBe('active-file')
    await chooseAttachment(imagesIn(onChange.mock.lastCall![0] as NoteDocument)[0].id)
    expect([...host.querySelectorAll('[role="textbox"] button')].map(button => button.getAttribute('aria-label'))).toEqual(['Скачать'])
  })

  it('routes clipboard files through File Service when URL uploads have an explicit handler', async () => {
    const { fileService, upload } = service()
    const uploadImage = vi.fn(async () => 'url-file')
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="file-override" blocks={[paragraph()]} fileService={fileService} uploadImage={uploadImage} deliver={deliver} onChange={onChange} />))
    await pasteFiles([clipboardFile('direct.png')])
    await vi.waitFor(() => expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    await waitForDelivery()
    expect(upload).toHaveBeenCalledOnce()
    expect(upload.mock.calls[0][0].name).toBe('direct.png')
    expect(uploadImage).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('ignores empty clipboard files', async () => {
    const { fileService, upload } = service()
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="filtered-files" blocks={[paragraph()]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await pasteFiles([new File([], 'empty.txt', { type: 'text/plain' }), new File([], 'empty.png', { type: 'image/png' }), clipboardFile('valid.png')])
    await vi.waitFor(() => expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    await waitForDelivery()
    expect(upload).toHaveBeenCalledOnce()
    expect(upload.mock.calls[0][0].name).toBe('valid.png')
  })

  it('rejects a partial source storage write without replacing selected text', async () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        if (key.includes('image-files:') && [...values.keys()].filter(item => item.includes('image-files:')).length === 1) throw new Error('quota')
        values.set(key, value)
      }),
      removeItem: vi.fn((key: string) => { values.delete(key) }),
    }
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="storage-failure" blocks={[paragraph('before selected after')]} fileService={service().fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} storage={storage} onChange={onChange} />))
    await pasteFiles([clipboardFile('one.png'), pdfFile('two.pdf')], { from: 8, to: 16 })
    await vi.waitFor(() => expect(host.textContent).toContain('Не удалось сохранить файлы для вставки'))
    expect(onChange).not.toHaveBeenCalled()
    expect(editor().getText()).toContain('before selected after')
    expect([...values.keys()].filter(key => key.includes('image-files:'))).toHaveLength(0)
    expect(storage.removeItem).toHaveBeenCalled()
    expect(Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index)).some(key => key?.includes('image-files:storage-failure:'))).toBe(false)
  })

  it('cleans a prepared mixed batch when ProseMirror rejects its insertion', async () => {
    const values = new Map<string, string>()
    const storage = {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
      removeItem: vi.fn((key: string) => { values.delete(key) }),
    }
    const onChange = vi.fn()
    const { fileService, upload } = service()
    await act(async () => root.render(<TextBlockRedactor noteId="rejected-transaction" blocks={[paragraph('unchanged')]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} storage={storage} onChange={onChange} />))
    editor().registerPlugin(new Plugin({ filterTransaction: transaction => transaction.getMeta('uiEvent') !== 'paste' }))
    await pasteFiles([clipboardFile('one.png'), pdfFile('two.pdf')], { from: 1, to: 5 })
    await vi.waitFor(() => expect(storage.removeItem).toHaveBeenCalled())
    expect(onChange).not.toHaveBeenCalled()
    expect(editor().getText()).toBe('unchanged')
    expect([...values.keys()].filter(key => key.includes('image-files:rejected-transaction:'))).toHaveLength(0)
    expect([...values.keys()].filter(key => key.includes('image-file-index:rejected-transaction'))).toHaveLength(0)
    expect(upload).not.toHaveBeenCalled()
  })

  it('restores the draft and pending file through one storage adapter and clears them after their confirmations', async () => {
    const noteId = 'restore-file'
    const values = new Map<string, string>()
    const storage = {
      getItem: vi.fn((key: string) => values.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => { values.set(key, value) }),
      removeItem: vi.fn((key: string) => { values.delete(key) }),
    }
    const browserAccess = vi.spyOn(globalThis, 'localStorage', 'get')
    const firstConfirmation = deferred<void>()
    const drafts = createLocalDraftStore(storage)
    const first = service()
    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={[paragraph()]} fileService={first.fileService} storage={storage} deliver={vi.fn<DeliverBlocks>(() => firstConfirmation.promise)} />))
    await pasteFiles([pdfFile('restored.pdf', '%PDF-original bytes')])
    await vi.waitFor(() => expect(drafts.read(noteId)).toHaveLength(1))
    const [savedDraft] = drafts.read(noteId)
    const [block] = filesIn(savedDraft.document)
    expect(block.props).toMatchObject({ url: '', name: 'restored.pdf' })
    const draftKey = `text-block-redactor:draft:${noteId}`
    const fileKey = `text-block-redactor:image-files:${noteId}:${block.id}`
    const indexKey = `text-block-redactor:image-file-index:${noteId}`
    expect(JSON.parse(values.get(draftKey)!)).toEqual(savedDraft)
    expect(JSON.parse(values.get(indexKey)!)).toEqual([block.id])
    expect(JSON.parse(values.get(fileKey)!)).toMatchObject({ version: 1, base64: btoa('%PDF-original bytes') })
    vi.useFakeTimers()
    await advance()
    expect(first.upload).not.toHaveBeenCalled()
    await act(async () => root.unmount())
    root = createRoot(host)

    const pendingUpload = deferred<{ id: string }>()
    const reopened = service(vi.fn(() => pendingUpload.promise))
    const onInitialDocument = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId={noteId} blocks={[paragraph()]} fileService={reopened.fileService}
      storage={storage} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onInitialDocument={onInitialDocument} />))
    expect(onInitialDocument).toHaveBeenCalledExactlyOnceWith(savedDraft.document)
    expect(drafts.read(noteId)).toEqual([savedDraft])
    await advance()
    expect(storage.removeItem).toHaveBeenCalledExactlyOnceWith(draftKey)
    expect(values.has(fileKey)).toBe(true)
    expect(values.has(indexKey)).toBe(true)
    expect(reopened.upload).toHaveBeenCalledOnce()
    const restored = reopened.upload.mock.calls[0][0]
    expect(restored).toMatchObject({ name: 'restored.pdf', type: 'application/pdf', size: '%PDF-original bytes'.length, lastModified: 987654321 })
    await act(async () => { pendingUpload.resolve({ id: 'uploaded' }) })
    expect(filesIn(drafts.read(noteId)[0].document)[0]).toMatchObject({ id: block.id, props: { url: 'uploaded' } })
    expect(values.has(fileKey)).toBe(true)
    await advance()
    expect(values.size).toBe(0)
    expect(browserAccess).not.toHaveBeenCalled()
    vi.useRealTimers()
    expect(await fileText(restored)).toBe('%PDF-original bytes')
  })

  it('ignores a file batch whose preparation finishes after switching notes', async () => {
    const original = FileReader.prototype.readAsDataURL
    const pending: Array<() => void> = []
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob: Blob) {
      pending.push(() => original.call(this, blob))
    })
    const onChange = vi.fn()
    const { fileService, upload } = service()
    await act(async () => root.render(<TextBlockRedactor noteId="slow-file" blocks={[paragraph('Old')]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await pasteFiles([clipboardFile('slow.png')])
    expect(pending).toHaveLength(1)
    await act(async () => root.render(<TextBlockRedactor noteId="new-note" blocks={[paragraph('New')]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await act(async () => { pending[0](); await new Promise(resolve => setTimeout(resolve, 0)) })
    expect(host.textContent).toContain('New')
    expect(host.querySelectorAll('[data-type="image"]')).toHaveLength(0)
    expect(onChange).not.toHaveBeenCalled()
    expect(upload).not.toHaveBeenCalled()
  })

  it('inserts a delayed file at the mapped selection after an earlier edit and caret movement', async () => {
    const original = FileReader.prototype.readAsDataURL
    const pending: Array<() => void> = []
    vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader, blob: Blob) {
      pending.push(() => original.call(this, blob))
    })
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="mapped-file" blocks={[paragraph('before selected after')]} fileService={service().fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await pasteFiles([clipboardFile('mapped.png')], { from: 8, to: 16 })
    expect(pending).toHaveLength(1)
    await act(async () => {
      editor().commands.insertContentAt(1, 'X')
      editor().commands.setTextSelection(editor().state.doc.content.size - 1)
    })
    await act(async () => { pending[0](); await new Promise(resolve => setTimeout(resolve, 0)) })
    await vi.waitFor(() => expect(imagesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    const result = onChange.mock.lastCall![0] as NoteDocument
    expect(result[0]).toMatchObject({ type: 'paragraph', content: [{ text: 'Xbefore ' }] })
    expect(result.at(-1)).toMatchObject({ type: 'paragraph', content: [{ text: ' after' }] })
    expect(JSON.stringify(result)).not.toContain('selected')
  })

  it('restores a confirmed empty file block after its draft was cleared and the tab closed', async () => {
    const pending = deferred<{ id: string }>()
    const first = service(vi.fn(() => pending.promise))
    const drafts = createLocalDraftStore(window.localStorage)
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="confirmed-empty" blocks={[paragraph()]} fileService={first.fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await pasteFiles([pdfFile('still-pending.pdf')])
    await vi.waitFor(() => expect(filesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    const confirmedBlocks = onChange.mock.lastCall![0] as NoteDocument
    await waitForDelivery()
    expect(first.upload).toHaveBeenCalledOnce()
    expect(drafts.read('confirmed-empty')).toHaveLength(0)
    expect(Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index)).some(key => key?.includes('image-files:confirmed-empty:'))).toBe(true)
    await act(async () => root.unmount())
    root = createRoot(host)

    const reopened = service()
    await act(async () => root.render(<TextBlockRedactor noteId="confirmed-empty" blocks={confirmedBlocks} fileService={reopened.fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} />))
    await vi.waitFor(() => expect(reopened.upload).toHaveBeenCalledOnce())
    expect(reopened.upload.mock.calls[0][0].name).toBe('still-pending.pdf')
  })

  it('keeps a fileId already saved in a draft without uploading again and removes its source after confirmation', async () => {
    const secondDelivery = deferred<void>()
    const drafts = createLocalDraftStore(window.localStorage)
    const onChange = vi.fn()
    const first = service()
    let deliveryCount = 0
    const deliver = vi.fn<DeliverBlocks>(() => ++deliveryCount === 1 ? Promise.resolve() : secondDelivery.promise)
    await act(async () => root.render(<TextBlockRedactor noteId="draft-file-id" blocks={[paragraph()]} fileService={first.fileService} deliver={deliver} onChange={onChange} />))
    await pasteFiles([pdfFile('already-uploaded.pdf')])
    await vi.waitFor(() => expect(filesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    const confirmedBlocks = onChange.mock.lastCall![0] as NoteDocument
    await waitForDelivery()
    expect(first.upload).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(filesIn(drafts.read('draft-file-id').at(-1)?.document ?? [])[0]?.props.url).toBe('uploaded'))
    expect(deliver).toHaveBeenCalledOnce()
    await act(async () => root.unmount())
    root = createRoot(host)

    const reopened = service()
    const initial = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="draft-file-id" blocks={confirmedBlocks} fileService={reopened.fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onInitialDocument={initial} />))
    expect(filesIn(initial.mock.lastCall![0] as NoteDocument)[0].props.url).toBe('uploaded')
    expect(reopened.upload).not.toHaveBeenCalled()
    await waitForDelivery()
    expect(reopened.upload).not.toHaveBeenCalled()
    expect(Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index)).filter(key => key?.includes('image-files:draft-file-id:'))).toHaveLength(0)
  })

  it('removes a file source after its block is deleted and that deletion is confirmed', async () => {
    const pending = deferred<{ id: string }>()
    const { fileService, upload } = service(vi.fn(() => pending.promise))
    const onChange = vi.fn()
    await act(async () => root.render(<TextBlockRedactor noteId="deleted-file-source" blocks={[paragraph()]} fileService={fileService} deliver={vi.fn<DeliverBlocks>(async () => undefined)} onChange={onChange} />))
    await pasteFiles([pdfFile('deleted.pdf')])
    await vi.waitFor(() => expect(filesIn(onChange.mock.lastCall?.[0] ?? [])).toHaveLength(1))
    const id = filesIn(onChange.mock.lastCall![0] as NoteDocument)[0].id
    await waitForDelivery()
    expect(upload).toHaveBeenCalledOnce()
    expect(window.localStorage.getItem(`text-block-redactor:image-files:deleted-file-source:${id}`)).not.toBeNull()
    await removeFile(id)
    await waitForDelivery()
    expect(window.localStorage.getItem(`text-block-redactor:image-files:deleted-file-source:${id}`)).toBeNull()
    await act(async () => { pending.resolve({ id: 'late-file' }); await Promise.resolve() })
    expect(filesIn(onChange.mock.lastCall![0] as NoteDocument)).toHaveLength(0)
  })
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
    expect(host.querySelector('button[aria-label="Добавить изображение"]')).not.toBeNull()
    await pasteImage('plain without delivery')
    await pasteFiles([clipboardFile('without-delivery.png')])
    await pasteFiles([pdfFile('without-delivery.pdf')])
    expect(upload).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(host.textContent).toContain('plain without delivery')
    expect(editor().state.doc.toJSON().content.filter((node: { type: string }) => node.type === 'image')).toHaveLength(2)
    expect(editor().state.doc.toJSON().content.filter((node: { type: string }) => node.type === 'file')).toHaveLength(0)
  })

  it('displays saved and empty attachments without fetching or publishing a change', async () => {
    const { fileService, upload, download } = service()
    const onChange = vi.fn()
    const deliver = vi.fn<DeliverBlocks>(async () => undefined)
    await act(async () => root.render(<TextBlockRedactor noteId="saved-attachment" blocks={[attachment(firstId, 'saved-pdf', 'saved.pdf'), attachment(secondId, '', 'empty.pdf')]} fileService={fileService} deliver={deliver} onChange={onChange} />))
    expect(host.textContent).toContain('saved.pdf')
    expect(host.textContent).toContain('Добавить файл')
    expect(upload).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
    expect(onChange).not.toHaveBeenCalled()
    expect(deliver).not.toHaveBeenCalled()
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
      const retryButton = host.querySelector<HTMLButtonElement>('[role="textbox"] button')
      expect(retryButton?.textContent).toBe('Повторить')
      if (attempt < 3) await act(async () => { retryButton!.click() })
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
