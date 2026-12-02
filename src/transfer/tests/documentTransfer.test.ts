import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createParagraph, type NoteDocument } from '../../editor/model/noteDocument'
import { createDocumentTransfer, createLocalDraftStore, DeliveryRejected, type DraftStore } from '../index'
import { memoryStorage } from '../../demo/memoryStorage'

const id = '019a0000-0000-7000-8000-000000000001'
const doc = (text: string): NoteDocument => [createParagraph(id, text)]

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
  it('retries a known rejection only on explicit request, from the latest snapshot', async () => {
    const drafts = createLocalDraftStore(memoryStorage())
    const deliver = vi.fn().mockRejectedValueOnce(new DeliveryRejected('not applied')).mockResolvedValue(undefined)
    const onIssue = vi.fn()
    const session = createDocumentTransfer({ noteId: 'n', confirmed: doc('base'), drafts, deliver, onIssue })
    session.update(doc('first'))
    await tick(1000)
    expect(onIssue).toHaveBeenCalledWith({ kind: 'rejected', error: expect.any(DeliveryRejected) })
    session.update(doc('latest'))
    await tick(1000)
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(drafts.read('n')[0].document).toEqual(doc('latest'))
    session.retry()
    await Promise.resolve()
    expect(deliver).toHaveBeenNthCalledWith(2, 'n', { kind: 'edit', block: doc('latest')[0] })
    session.close()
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
