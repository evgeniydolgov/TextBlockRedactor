import { describe, expect, it, vi } from 'vitest'
import { createParagraph, type NoteDocument } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { memoryStorage } from '../../src/demo/memoryStorage'
import { createLocalDraftStore } from '../../src/TextBlockEditor/transfer/index'

const id = '019a0000-0000-7000-8000-000000000001'
const doc = (text: string): NoteDocument => [createParagraph(id, text)]
const draftKey = (noteId: string) => `text-block-redactor:draft:${encodeURIComponent(noteId)}`

function storageWithoutIteration(): { storage: Storage; backing: Storage } {
  const backing = memoryStorage()
  const storage: Storage = {
    get length(): number { throw new Error('length must not be read') },
    key() { throw new Error('key() must not be called') },
    clear() { throw new Error('global clear() must not be called') },
    getItem: key => backing.getItem(key),
    removeItem: key => backing.removeItem(key),
    setItem: (key, value) => backing.setItem(key, value),
  }
  return { storage, backing }
}

describe('local drafts', () => {
  it.each([null, undefined])('treats a missing record returned as %s as absent', missing => {
    const storage = {
      getItem: () => missing,
      setItem: vi.fn(),
      removeItem: vi.fn(),
    }
    const drafts = createLocalDraftStore(storage)

    expect(drafts.read('missing')).toEqual([])
    drafts.open('missing').clear('previous-write')
    expect(storage.removeItem).not.toHaveBeenCalled()
    expect(storage.setItem).not.toHaveBeenCalled()
  })

  it('reads the note key directly and keeps other notes isolated', () => {
    const { storage, backing } = storageWithoutIteration()
    backing.setItem(draftKey('note/A'), JSON.stringify({
      sessionId: 'session-A', writeId: 'write-A', document: doc('first'),
    }))
    backing.setItem(draftKey('note-B'), JSON.stringify({
      sessionId: 'session-B', writeId: 'write-B', document: doc('other'),
    }))

    const drafts = createLocalDraftStore(storage)
    expect(drafts.read('note/A')).toEqual([{ sessionId: 'session-A', writeId: 'write-A', document: doc('first') }])
    expect(drafts.read('note-B')).toEqual([{ sessionId: 'session-B', writeId: 'write-B', document: doc('other') }])
    expect(drafts.read('missing')).toEqual([])
    expect(backing.length).toBe(2)
  })

  it('overwrites the note key on each edit and reopening', () => {
    const { storage, backing } = storageWithoutIteration()
    const first = createLocalDraftStore(storage)
    const writer = first.open('note/A')
    const firstWriteId = writer.write(doc('first'))
    const secondWriteId = writer.write(doc('second'))
    expect(firstWriteId).toEqual(expect.any(String))
    expect(secondWriteId).not.toBe(firstWriteId)
    first.open('note-B').write(doc('other'))

    const reopened = createLocalDraftStore(storage)
    const latestWriteId = reopened.open('note/A').write(doc('latest'))

    expect(reopened.read('note/A')).toEqual([{ sessionId: expect.any(String), writeId: latestWriteId, document: doc('latest') }])
    expect(reopened.read('note-B')).toEqual([{ sessionId: expect.any(String), writeId: expect.any(String), document: doc('other') }])
    expect(backing.length).toBe(2)
    expect(backing.getItem(draftKey('note/A'))).not.toBeNull()
    expect(backing.getItem(draftKey('note-B'))).not.toBeNull()
  })

  it('clears a restored writeId and preserves a newer write from another session', () => {
    const { storage, backing } = storageWithoutIteration()
    const drafts = createLocalDraftStore(storage)
    const first = drafts.open('note/A')
    const second = drafts.open('note/A')
    const firstWriteId = first.write(doc('first'))
    const restoredWriteId = drafts.read('note/A')[0].writeId
    expect(restoredWriteId).toBe(firstWriteId)
    const secondWriteId = second.write(doc('second'))
    expect(secondWriteId).not.toBe(firstWriteId)
    drafts.open('note-B').write(doc('other'))

    first.clear(restoredWriteId)
    expect(drafts.read('note/A').map(entry => entry.document)).toEqual([doc('second')])
    drafts.open('note/A').clear(secondWriteId)
    expect(drafts.read('note/A')).toEqual([])
    expect(drafts.read('note-B').map(entry => entry.document)).toEqual([doc('other')])
    expect(backing.length).toBe(1)
  })

  it('does not clear a draft when the expected writeId is unknown', () => {
    const drafts = createLocalDraftStore(memoryStorage())
    drafts.open('note/A').write(doc('first'))

    drafts.open('note/A').clear('different-id')

    expect(drafts.read('note/A')[0].document).toEqual(doc('first'))
  })
})
