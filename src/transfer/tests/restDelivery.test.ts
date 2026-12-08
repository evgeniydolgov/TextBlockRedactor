import { describe, expect, it, vi } from 'vitest'
import { createParagraph, type FileBlock, type ImageBlock, type NoteDocument } from '../../editor/model/noteDocument'
import { createRestDelivery, diffBlocks } from '../index'

const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`
const block = (n: number, text = `text ${n}`) => createParagraph(id(n), text)
const image = (n: number, url = ''): ImageBlock => ({
  id: id(n), type: 'image', props: { url, width: 640, alt: 'Диаграмма' }, children: [],
})
const file = (n: number): FileBlock => ({
  id: id(n), type: 'file',
  props: { url: 'file-123', name: 'Документ.pdf', caption: 'Подпись', metadata: { size: 12, tags: ['важно', null] } },
  children: [],
})

function client() {
  return { updateBlock: vi.fn(async () => undefined), updateBlocksOperations: vi.fn(async () => undefined) }
}

async function deliver(base: NoteDocument, latest: NoteDocument, api = client()) {
  const change = diffBlocks(base, latest)
  expect(change).not.toBeNull()
  await createRestDelivery(api)('note-1', change!)
  return api
}

describe('REST delivery (1.2)', () => {
  it('skips equal file props even when nested object keys have a different order', () => {
    const base: NoteDocument = [block(1), file(2), block(3)]
    const latest: NoteDocument = [block(1), {
      ...file(2), props: {
        metadata: { tags: ['важно', null], size: 12 }, caption: 'Подпись', name: 'Документ.pdf', url: 'file-123',
      },
    }, block(3)]
    expect(diffBlocks(base, latest)).toBeNull()
  })

  it('PUTs only the changed neighboring paragraph and leaves the file out of the request', async () => {
    const base: NoteDocument = [block(1), file(2), block(3)]
    const latest: NoteDocument = [base[0], base[1], block(3, 'changed')]
    const api = await deliver(base, latest)
    expect(latest[1]).toEqual(file(2))
    expect(api.updateBlock).toHaveBeenCalledExactlyOnceWith(id(3), { ...latest[2], noteId: 'note-1' })
    expect(api.updateBlocksOperations).not.toHaveBeenCalled()
  })

  it('retains the unchanged file exactly inside a mixed replacement range', async () => {
    const attachment = file(3)
    const base: NoteDocument = [block(1), block(2), attachment, block(4), block(5)]
    const latest: NoteDocument = [base[0], block(2, 'before file'), attachment, block(4, 'after file'), base[4]]
    const api = await deliver(base, latest)
    expect(api.updateBlock).not.toHaveBeenCalled()
    expect(api.updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId: 'note-1', operations: [
        { operation: 'DELETE', ids: [id(2), id(3), id(4)] },
        { operation: 'CREATE', blocks: [latest[1], attachment, latest[3]], position: { after: id(1), before: id(5) } },
      ],
    })
  })

  it('CREATEs a complete empty image block in a mixed document', async () => {
    const api = await deliver([block(1), block(3)], [block(1), image(2), block(3)])
    expect(api.updateBlock).not.toHaveBeenCalled()
    expect(api.updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId: 'note-1', operations: [
        { operation: 'CREATE', blocks: [image(2)], position: { after: id(1), before: id(3) } },
      ],
    })
  })

  it('PUTs the complete image with updated file ID and metadata', async () => {
    const base: NoteDocument = [block(1), image(2), block(3)]
    const latest: NoteDocument = [base[0], image(2, 'file-123'), base[2]]
    const api = await deliver(base, latest)
    expect(api.updateBlock).toHaveBeenCalledExactlyOnceWith(id(2), { ...latest[1], noteId: 'note-1' })
    expect(api.updateBlocksOperations).not.toHaveBeenCalled()
  })

  it('PUTs the complete changed block with noteId', async () => {
    const base = [block(1), block(2), block(3)]
    const latest = [base[0], block(2, 'final text'), base[2]]
    const api = await deliver(base, latest)
    expect(api.updateBlock).toHaveBeenCalledExactlyOnceWith(id(2), { ...latest[1], noteId: 'note-1' })
    expect(api.updateBlocksOperations).not.toHaveBeenCalled()
  })

  it('sends one DELETE and CREATE for edits 2 and 6 of 10', async () => {
    const base = Array.from({ length: 10 }, (_, n) => block(n + 1))
    const latest = base.map((item, n) => n === 1 || n === 5 ? block(n + 1, `changed ${n + 1}`) : item)
    const api = await deliver(base, latest)
    expect(api.updateBlock).not.toHaveBeenCalled()
    expect(api.updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId: 'note-1',
      operations: [
        { operation: 'DELETE', ids: base.slice(1, 6).map((item) => item.id) },
        { operation: 'CREATE', blocks: latest.slice(1, 6), position: { after: id(1), before: id(7) } },
      ],
    })
  })

  it('omits DELETE for pure insertion', async () => {
    const api = await deliver([block(1)], [block(1), block(2)])
    expect(api.updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({ noteId: 'note-1', operations: [
      { operation: 'CREATE', blocks: [block(2)], position: { after: id(1), before: null } },
    ] })
  })

  it('omits CREATE for pure deletion', async () => {
    const api = await deliver([block(1), block(2)], [block(1)])
    expect(api.updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({ noteId: 'note-1', operations: [
      { operation: 'DELETE', ids: [id(2)] },
    ] })
  })

  it('uses null anchors for a full replacement', async () => {
    const api = await deliver([block(1), block(2)], [block(3)])
    expect(api.updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({ noteId: 'note-1', operations: [
      { operation: 'DELETE', ids: [id(1), id(2)] },
      { operation: 'CREATE', blocks: [block(3)], position: { after: null, before: null } },
    ] })
  })
})
