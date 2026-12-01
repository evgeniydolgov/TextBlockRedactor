import { describe, expect, it } from 'vitest'
import { createParagraph } from '../../editor/model/noteDocument'
import { createLocalDraftStore } from '../index'
import { memoryStorage } from '../../demo/memoryStorage'

const id = '019a0000-0000-7000-8000-000000000001'

describe('local drafts (2.1)', () => {
  it('reads a draft after reopening the store and isolates notes', () => {
    const storage = memoryStorage()
    const first = createLocalDraftStore(storage)
    const document = [createParagraph(id, 'draft')]
    first.open('note-A').write(document)
    const reopened = createLocalDraftStore(storage)
    expect(reopened.read('note-A')).toEqual([{ sessionId: expect.any(String), document }])
    expect(reopened.read('note-B')).toEqual([])
  })

  it('preserves the prior session draft when the new session writes and clears', () => {
    const store = createLocalDraftStore(memoryStorage())
    const oldDocument = [createParagraph(id, 'old')]
    const newDocument = [createParagraph(id, 'new')]
    store.open('same-note').write(oldDocument)
    const current = store.open('same-note')
    current.write(newDocument)
    expect(store.read('same-note')).toHaveLength(2)
    current.clear()
    expect(store.read('same-note')).toEqual([{ sessionId: expect.any(String), document: oldDocument }])
  })
})
