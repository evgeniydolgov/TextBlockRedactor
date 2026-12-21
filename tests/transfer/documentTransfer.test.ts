import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createParagraph, type HeadingBlock, type ImageBlock, type NoteDocument } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { createDocumentTransfer, createLocalDraftStore, DeliveryRejected, type DraftStore } from '../../src/TextBlockEditor/transfer/index'
import { memoryStorage } from '../../src/demo/memoryStorage'

const id = '019a0000-0000-7000-8000-000000000001'
const doc = (text: string): NoteDocument => [createParagraph(id, text)]
const heading = (blockId: string, level: 1 | 2 | 3 | 4 | 5 | 6, text: string): HeadingBlock => ({
  id: blockId, type: 'heading',
  props: { level, textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
  content: [{ type: 'text', text, styles: {} }], children: [],
})
const imageId = '019a0000-0000-7000-8000-000000000002'
const image = (url = ''): ImageBlock => ({
  id: imageId, type: 'image', props: { url, width: 640, alt: 'Диаграмма' }, children: [],
})
const mixed = (url = ''): NoteDocument => [createParagraph(id, 'До'), image(url)]

function deferred() {
  let resolve!: () => void
  let reject!: (error: unknown) => void
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => vi.useFakeTimers())
afterEach(() => { vi.useRealTimers() })

describe('document transfer debounce and drafts (2.2)', () => {
  it('coalesces two separate type changes into one replacement after the ordinary pause', async () => {
    const thirdId = '019a0000-0000-7000-8000-000000000003'
    const confirmed: NoteDocument = [createParagraph(id, 'A'), image(), createParagraph(thirdId, 'C')]
    const drafts = createLocalDraftStore(memoryStorage())
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({ noteId: 'headings', confirmed, drafts, deliver, onIssue: vi.fn() })
    session.update([heading(id, 1, 'A'), confirmed[1], confirmed[2]])
    await tick(700)
    const changed: NoteDocument = [heading(id, 1, 'A'), confirmed[1], heading(thirdId, 6, 'C')]
    session.update(changed)
    expect(drafts.read('headings')[0].document).toEqual(changed)
    await tick(999)
    expect(deliver).not.toHaveBeenCalled()
    await tick(1)
    expect(deliver).toHaveBeenCalledExactlyOnceWith('headings', {
      kind: 'range', deletedIds: [id, imageId, thirdId], blocks: changed,
      after: null, before: null,
    })
    expect(drafts.read('headings')).toEqual([])
    session.close()
  })

  it('writes a mixed image edit immediately, restores the same UUID, and clears only its delivered writeId', async () => {
    const storage = memoryStorage()
    const drafts = createLocalDraftStore(storage)
    const initial = createDocumentTransfer({
      noteId: 'mixed', confirmed: mixed(), drafts, deliver: vi.fn(async () => undefined), onIssue: vi.fn(),
    })
    initial.update(mixed('file-123'))
    const written = drafts.read('mixed')[0]
    expect(written.document).toEqual(mixed('file-123'))
    expect(written.document[1].id).toBe(imageId)
    initial.close()

    const reopenedDrafts = createLocalDraftStore(storage)
    const restored = reopenedDrafts.read('mixed')[0]
    expect(restored).toEqual(written)
    const deliver = vi.fn(async () => undefined)
    const reopened = createDocumentTransfer({
      noteId: 'mixed', confirmed: mixed(), restored, drafts: reopenedDrafts, deliver, onIssue: vi.fn(),
    })
    await tick(999)
    expect(deliver).not.toHaveBeenCalled()
    await tick(1)
    expect(deliver).toHaveBeenCalledExactlyOnceWith('mixed', { kind: 'edit', block: image('file-123') })
    expect(reopenedDrafts.read('mixed')).toEqual([])
    reopened.close()
  })

  it('does not send an older draft on open and replaces it on the next edit', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    drafts.open('n').write(doc('older draft'))
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('server'), drafts, deliver, onIssue: vi.fn() })
    await tick(2000)
    expect(deliver).not.toHaveBeenCalled()
    expect(drafts.read('n').map((entry) => entry.document)).toEqual([doc('older draft')])
    session.update(doc('current'))
    expect(drafts.read('n').map((entry) => entry.document)).toEqual([doc('current')])
    await tick(999)
    expect(deliver).not.toHaveBeenCalled()
    await tick(1)
    expect(deliver).toHaveBeenCalledExactlyOnceWith('n', { kind: 'edit', block: doc('current')[0] })
    expect(drafts.read('n')).toEqual([])
    session.close()
  })

  it('writes each snapshot immediately and waits 1000 ms after the last edit', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts, deliver, onIssue: vi.fn() })
    expect(drafts.read('n')).toEqual([])
    expect(deliver).not.toHaveBeenCalled()
    session.update(doc('first'))
    expect(drafts.read('n')[0].document).toEqual(doc('first'))
    await tick(700)
    session.update(doc('second'))
    expect(drafts.read('n')[0].document).toEqual(doc('second'))
    expect(drafts.read('n')).toHaveLength(1)
    await tick(999)
    expect(deliver).not.toHaveBeenCalled()
    await tick(1)
    expect(deliver).toHaveBeenCalledExactlyOnceWith('n', { kind: 'edit', block: doc('second')[0] })
    expect(drafts.read('n')).toEqual([])
    session.close()
  })

  it('does not send if edits return to the confirmed document before the pause expires', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts, deliver, onIssue: vi.fn() })
    session.update(doc('changed'))
    await tick(700)
    session.update(doc('base'))
    await tick(1000)
    expect(deliver).not.toHaveBeenCalled()
    expect(drafts.read('n')).toEqual([])
    session.close()
  })

  it('keeps accepting input and reports a storage failure', async () => {
    const error = new Error('storage denied')
    const drafts: DraftStore = { open: () => ({ write: () => { throw error }, clear: () => { throw error } }), read: () => [] }
    const onIssue = vi.fn()
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts, deliver, onIssue })
    session.update(doc('first'))
    session.update(doc('second'))
    expect(onIssue).toHaveBeenCalledWith({ kind: 'storage', error })
    await tick(1000)
    expect(deliver).toHaveBeenCalledExactlyOnceWith('n', { kind: 'edit', block: doc('second')[0] })
    session.close()
  })
})

describe('confirmed document notifications', () => {
  it('publishes the initial base and exactly the sent snapshot, isolated from observer mutation', async () => {
    const first = deferred()
    const deliver = vi.fn(() => first.promise)
    const observed: NoteDocument[] = []
    const onConfirmed = vi.fn((document: NoteDocument) => {
      observed.push(structuredClone(document))
      if (observed.length === 1) document[0].id = imageId
    })
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), deliver, onIssue: vi.fn(), onConfirmed,
      drafts: createLocalDraftStore(memoryStorage()),
    })
    expect(observed).toEqual([doc('base')])
    session.update(doc('S1'))
    expect(onConfirmed).toHaveBeenCalledTimes(1)
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    session.update(doc('S2'))
    first.resolve()
    await Promise.resolve()
    expect(onConfirmed).toHaveBeenCalledTimes(2)
    expect(observed[1]).toEqual(doc('S1'))
    await tick(1000)
    expect(observed.at(-1)).toEqual(doc('S2'))
    session.close()
  })

  it('publishes the accepted reconcile base, never the unknown sent result', async () => {
    const failure = new Error('unknown outcome')
    const onConfirmed = vi.fn()
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'),
      deliver: vi.fn(async () => { throw failure }), onIssue: vi.fn(), onConfirmed,
      drafts: createLocalDraftStore(memoryStorage()),
    })
    session.update(doc('local'))
    await tick(1000)
    expect(onConfirmed).toHaveBeenCalledTimes(1)
    session.reconcile(doc('server'))
    expect(onConfirmed).toHaveBeenCalledTimes(2)
    expect(onConfirmed.mock.calls[1][0]).toEqual(doc('server'))
    session.close()
  })

  it('does not publish a late delivery after close', async () => {
    const pending = deferred()
    const onConfirmed = vi.fn()
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), deliver: vi.fn(() => pending.promise),
      onIssue: vi.fn(), onConfirmed, drafts: createLocalDraftStore(memoryStorage()),
    })
    session.update(doc('edit'))
    await tick(1000)
    session.close()
    pending.resolve()
    await Promise.resolve()
    expect(onConfirmed).toHaveBeenCalledTimes(1)
  })
})

describe('restored draft delivery', () => {
  it('sends a restored edit after the pause without rewriting its storage record', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    const writeId = drafts.open('n').write(doc('Привет Мир'))
    const restored = drafts.read('n')[0]
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('Привет'), restored, drafts, deliver, onIssue: vi.fn(),
    })

    expect(drafts.read('n')[0].writeId).toBe(writeId)
    await tick(999)
    expect(deliver).not.toHaveBeenCalled()
    await tick(1)
    expect(deliver).toHaveBeenCalledExactlyOnceWith('n', { kind: 'edit', block: doc('Привет Мир')[0] })
    expect(drafts.read('n')).toEqual([])
    session.close()
  })

  it('clears a restored snapshot already confirmed by the server without a request', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    drafts.open('n').write(doc('Привет'))
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('Привет'), restored: drafts.read('n')[0],
      drafts, deliver, onIssue: vi.fn(),
    })

    await tick(1000)
    expect(deliver).not.toHaveBeenCalled()
    expect(drafts.read('n')).toEqual([])
    session.close()
  })

  it('keeps a replacement from another session while clearing a restored snapshot', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    drafts.open('n').write(doc('Привет'))
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('Привет'), restored: drafts.read('n')[0],
      drafts, deliver: vi.fn(async () => undefined), onIssue: vi.fn(),
    })
    drafts.open('n').write(doc('Другая правка'))

    await tick(1000)
    expect(drafts.read('n')[0].document).toEqual(doc('Другая правка'))
    session.close()
  })

  it('leaves the restored record available after a rejected delivery', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    drafts.open('n').write(doc('Привет Мир'))
    const error = new DeliveryRejected('not applied')
    const onIssue = vi.fn()
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('Привет'), restored: drafts.read('n')[0],
      drafts, deliver: vi.fn(async () => { throw error }), onIssue,
    })

    await tick(1000)
    expect(onIssue).toHaveBeenCalledWith({ kind: 'rejected', error })
    expect(drafts.read('n')[0].document).toEqual(doc('Привет Мир'))
    session.close()
  })

  it('sends an edit made before the restored snapshot reaches the network', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    drafts.open('n').write(doc('Привет Мир'))
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('Привет'), restored: drafts.read('n')[0],
      drafts, deliver, onIssue: vi.fn(),
    })

    await tick(700)
    session.update(doc('Привет Мир!'))
    expect(drafts.read('n')[0].document).toEqual(doc('Привет Мир!'))
    await tick(999)
    expect(deliver).not.toHaveBeenCalled()
    await tick(1)
    expect(deliver).toHaveBeenCalledExactlyOnceWith('n', { kind: 'edit', block: doc('Привет Мир!')[0] })
    session.close()
  })

  it('confirms the restored request, then delivers an edit typed while it was in flight', async () => {
    const pending = deferred()
    const drafts = createLocalDraftStore(memoryStorage())
    drafts.open('n').write(doc('Привет Мир'))
    const deliver = vi.fn().mockImplementationOnce(() => pending.promise).mockResolvedValue(undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('Привет'), restored: drafts.read('n')[0],
      drafts, deliver, onIssue: vi.fn(),
    })

    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    session.update(doc('Привет Мир!'))
    const latestWriteId = drafts.read('n')[0].writeId
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    pending.resolve()
    await Promise.resolve()
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('Привет Мир!')[0] })
    expect(drafts.read('n')[0].writeId).toBe(latestWriteId)
    await Promise.resolve()
    expect(drafts.read('n')).toEqual([])
    session.close()
  })

  it('does not clear the restored writeId when saving a new edit fails', async () => {
    const backing = memoryStorage()
    const storageError = new Error('storage full')
    let writes = 0
    const storage: Storage = {
      get length() { return backing.length },
      clear: () => backing.clear(),
      getItem: key => backing.getItem(key),
      key: index => backing.key(index),
      removeItem: key => backing.removeItem(key),
      setItem: (key, value) => {
        if (++writes === 2) throw storageError
        backing.setItem(key, value)
      },
    }
    const drafts = createLocalDraftStore(storage)
    drafts.open('n').write(doc('Привет Мир'))
    const onIssue = vi.fn()
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('Привет'), restored: drafts.read('n')[0],
      drafts, deliver, onIssue,
    })

    session.update(doc('Привет Мир!'))
    expect(onIssue).toHaveBeenCalledWith({ kind: 'storage', error: storageError })
    await tick(1000)
    expect(deliver).toHaveBeenCalledExactlyOnceWith('n', { kind: 'edit', block: doc('Привет Мир!')[0] })
    expect(drafts.read('n')[0].document).toEqual(doc('Привет Мир'))
    session.close()
  })
})

describe('draft ownership during confirmation', () => {
  it('keeps another session’s newer draft after late confirmation', async () => {
    const pending = deferred()
    const drafts = createLocalDraftStore(memoryStorage())
    const first = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), drafts,
      deliver: vi.fn(() => pending.promise), onIssue: vi.fn(),
    })
    first.update(doc('sent'))
    await tick(1000)
    const second = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), drafts,
      deliver: vi.fn(async () => undefined), onIssue: vi.fn(),
    })
    second.update(doc('newer'))
    expect(drafts.read('n').map(entry => entry.document)).toEqual([doc('newer')])
    pending.resolve()
    await Promise.resolve()
    expect(drafts.read('n').map(entry => entry.document)).toEqual([doc('newer')])
    first.close()
    second.close()
  })

  it('does not clear an older write after its replacement failed', async () => {
    const backing = memoryStorage()
    let writes = 0
    const failure = new Error('storage full')
    const storage: Storage = {
      get length() { return backing.length },
      clear: () => backing.clear(),
      getItem: key => backing.getItem(key),
      key: index => backing.key(index),
      removeItem: key => backing.removeItem(key),
      setItem: (key, value) => { if (++writes === 2) throw failure; backing.setItem(key, value) },
    }
    const drafts = createLocalDraftStore(storage)
    const onIssue = vi.fn()
    const deliver = vi.fn(async () => undefined)
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts, deliver, onIssue })
    session.update(doc('first'))
    session.update(doc('base'))
    expect(onIssue).toHaveBeenCalledWith({ kind: 'storage', error: failure })
    await tick(1000)
    expect(deliver).not.toHaveBeenCalled()
    expect(drafts.read('n').map(entry => entry.document)).toEqual([doc('first')])
    session.close()
  })
})

describe('serial delivery (2.3)', () => {
  it('confirms the sent snapshot, then sends the latest edit without overlapping requests', async () => {
    const first = deferred()
    const second = deferred()
    const deliver = vi.fn().mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise)
    const drafts = createLocalDraftStore(memoryStorage())
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts, deliver, onIssue: vi.fn() })
    session.update(doc('sent'))
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    session.update(doc('latest'))
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(drafts.read('n')[0].document).toEqual(doc('latest'))
    first.resolve()
    await Promise.resolve()
    expect(deliver).toHaveBeenCalledTimes(2)
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('latest')[0] })
    expect(drafts.read('n')).toHaveLength(1)
    second.resolve()
    await Promise.resolve()
    expect(drafts.read('n')).toEqual([])
    session.close()
  })

  it('delivers a return to the old base after the in-flight change confirms', async () => {
    const first = deferred()
    const deliver = vi.fn().mockImplementationOnce(() => first.promise).mockResolvedValue(undefined)
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts: createLocalDraftStore(memoryStorage()), deliver, onIssue: vi.fn() })
    session.update(doc('sent'))
    await tick(1000)
    session.update(doc('base'))
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    first.resolve()
    await Promise.resolve()
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('base')[0] })
    session.close()
  })
})

describe('errors and closure (2.4)', () => {
  it('sends a corrected edit after a known rejection and the ordinary pause', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    const deliver = vi.fn().mockRejectedValueOnce(new DeliveryRejected('not applied')).mockResolvedValue(undefined)
    const onIssue = vi.fn()
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts, deliver, onIssue })
    session.update(doc('Привет Мир§'))
    await tick(1000)
    expect(deliver).toHaveBeenNthCalledWith(1, 'n', { kind: 'edit', block: doc('Привет Мир§')[0] })
    expect(onIssue).toHaveBeenCalledWith({ kind: 'rejected', error: expect.any(DeliveryRejected) })
    await tick(5000)
    expect(deliver).toHaveBeenCalledTimes(1)
    session.update(doc('Привет Мир'))
    expect(drafts.read('n')[0].document).toEqual(doc('Привет Мир'))
    await tick(999)
    expect(deliver).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('Привет Мир')[0] })
    expect(drafts.read('n')).toEqual([])
    session.close()
  })

  it('uses the last corrected edit and resets the pause after a rejection', async () => {
    const deliver = vi.fn().mockRejectedValueOnce(new DeliveryRejected('not applied')).mockResolvedValue(undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), drafts: createLocalDraftStore(memoryStorage()), deliver, onIssue: vi.fn(),
    })
    session.update(doc('bad'))
    await tick(1000)
    session.update(doc('first correction'))
    await tick(700)
    session.update(doc('last correction'))
    await tick(999)
    expect(deliver).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('last correction')[0] })
    session.close()
  })

  it('waits after a rejected document is edited and then restored to the same content', async () => {
    const deliver = vi.fn().mockRejectedValueOnce(new DeliveryRejected('not applied')).mockResolvedValue(undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), drafts: createLocalDraftStore(memoryStorage()), deliver, onIssue: vi.fn(),
    })
    session.update(doc('bad'))
    await tick(1000)
    session.update(doc('correction'))
    session.update(doc('bad'))
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    session.update(doc('good'))
    await tick(1000)
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('good')[0] })
    session.close()
  })

  it('clears the current draft without another request when the edit returns to the confirmed base', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    const deliver = vi.fn().mockRejectedValueOnce(new DeliveryRejected('not applied')).mockResolvedValue(undefined)
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts, deliver, onIssue: vi.fn() })
    session.update(doc('bad'))
    await tick(1000)
    session.update(doc('base'))
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(drafts.read('n')).toEqual([])
    session.close()
  })

  it('requires another edit after each known rejection', async () => {
    const deliver = vi.fn()
      .mockRejectedValueOnce(new DeliveryRejected('first refusal'))
      .mockRejectedValueOnce(new DeliveryRejected('second refusal'))
      .mockResolvedValue(undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), drafts: createLocalDraftStore(memoryStorage()), deliver, onIssue: vi.fn(),
    })
    session.update(doc('bad'))
    await tick(1000)
    session.update(doc('still bad'))
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(2)
    await tick(5000)
    expect(deliver).toHaveBeenCalledTimes(2)
    session.update(doc('good'))
    await tick(1000)
    expect(deliver).toHaveBeenNthCalledWith(3, 'n', { kind: 'edit', block: doc('good')[0] })
    session.close()
  })

  it('allows explicit retry of the same rejected document', async () => {
    const deliver = vi.fn().mockRejectedValueOnce(new DeliveryRejected('not applied')).mockResolvedValue(undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), drafts: createLocalDraftStore(memoryStorage()), deliver, onIssue: vi.fn(),
    })
    session.update(doc('same'))
    await tick(1000)
    await tick(5000)
    expect(deliver).toHaveBeenCalledTimes(1)
    session.retry()
    await Promise.resolve()
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('same')[0] })
    session.close()
  })

  it('sends an edit made during a request after its debounce and rejection finish', async () => {
    const pending = deferred()
    const deliver = vi.fn().mockImplementationOnce(() => pending.promise).mockResolvedValue(undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), drafts: createLocalDraftStore(memoryStorage()), deliver, onIssue: vi.fn(),
    })
    session.update(doc('bad'))
    await tick(1000)
    session.update(doc('corrected'))
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    pending.reject(new DeliveryRejected('not applied'))
    await Promise.resolve()
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('corrected')[0] })
    session.close()
  })

  it('waits out the remaining debounce when a request rejects after a newer edit', async () => {
    const pending = deferred()
    const deliver = vi.fn().mockImplementationOnce(() => pending.promise).mockResolvedValue(undefined)
    const session = createDocumentTransfer({
      noteId: 'n', confirmed: doc('base'), drafts: createLocalDraftStore(memoryStorage()), deliver, onIssue: vi.fn(),
    })
    session.update(doc('bad'))
    await tick(1000)
    session.update(doc('corrected'))
    await tick(400)
    pending.reject(new DeliveryRejected('not applied'))
    await Promise.resolve()
    expect(deliver).toHaveBeenCalledTimes(1)
    await tick(599)
    expect(deliver).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('corrected')[0] })
    session.close()
  })

  it('does not send a pending correction after a late rejection closes the session', async () => {
    const pending = deferred()
    const drafts = createLocalDraftStore(memoryStorage())
    const deliver = vi.fn(() => pending.promise)
    const onIssue = vi.fn()
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts, deliver, onIssue })
    session.update(doc('bad'))
    await tick(1000)
    session.update(doc('corrected'))
    session.close()
    pending.reject(new DeliveryRejected('not applied'))
    await Promise.resolve()
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(drafts.read('n')[0].document).toEqual(doc('corrected'))
    expect(onIssue).not.toHaveBeenCalled()
  })

  it('suspends on uncertain outcome and recomputes from fresh server blocks', async () => {
    const failure = new Error('connection lost')
    const deliver = vi.fn().mockRejectedValueOnce(failure).mockResolvedValue(undefined)
    const onIssue = vi.fn()
    const session = createDocumentTransfer({ noteId: 'n', confirmed: [], drafts: createLocalDraftStore(memoryStorage()), deliver, onIssue })
    session.update(doc('sent'))
    await tick(1000)
    expect(deliver).toHaveBeenNthCalledWith(1, 'n', {
      kind: 'range', deletedIds: [], blocks: doc('sent'), after: null, before: null,
    })
    expect(onIssue).toHaveBeenCalledWith({ kind: 'reconcile', error: failure })
    session.update(doc('latest'))
    await tick(1000)
    session.retry()
    expect(deliver).toHaveBeenCalledTimes(1)
    session.reconcile(doc('server applied create'))
    await Promise.resolve()
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('latest')[0] })
    session.close()
  })

  it('cancels the timer on close and ignores a late result while another note remains active', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    const oldRequest = deferred()
    const oldDeliver = vi.fn(() => oldRequest.promise)
    const old = createDocumentTransfer({ noteId: 'old', confirmed: doc('base'), drafts, deliver: oldDeliver, onIssue: vi.fn() })
    old.update(doc('first'))
    old.close()
    await tick(1000)
    expect(oldDeliver).not.toHaveBeenCalled()
    expect(drafts.read('old')[0].document).toEqual(doc('first'))

    const inFlight = createDocumentTransfer({ noteId: 'old', confirmed: doc('base'), drafts, deliver: oldDeliver, onIssue: vi.fn() })
    inFlight.update(doc('second'))
    await tick(1000)
    expect(oldDeliver).toHaveBeenCalledTimes(1)
    inFlight.close()
    const nextDeliver = vi.fn(async () => undefined)
    const next = createDocumentTransfer({ noteId: 'new', confirmed: doc('base'), drafts, deliver: nextDeliver, onIssue: vi.fn() })
    next.update(doc('new text'))
    oldRequest.resolve()
    await Promise.resolve()
    expect(drafts.read('old').map(entry => entry.document)).toEqual([doc('second')])
    expect(drafts.read('new')[0].document).toEqual(doc('new text'))
    await tick(1000)
    expect(nextDeliver).toHaveBeenCalledTimes(1)
    next.close()
  })
})
