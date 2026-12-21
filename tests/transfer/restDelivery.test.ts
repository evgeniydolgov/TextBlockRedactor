import { describe, expect, it, vi } from 'vitest'
import { createParagraph, type DividerBlock, type FileBlock, type HeadingBlock, type ImageBlock, type NoteDocument } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { createRestDelivery, diffBlocks } from '../../src/TextBlockEditor/transfer/index'

const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`
const block = (n: number, text = `text ${n}`) => createParagraph(id(n), text)
const heading = (n: number, level: 1 | 2 | 3 | 4 | 5 | 6, text = `text ${n}`): HeadingBlock => ({
  id: id(n), type: 'heading',
  props: { level, textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
  content: [{ type: 'text', text, styles: {} }], children: [],
})
const image = (n: number, url = ''): ImageBlock => ({
  id: id(n), type: 'image', props: { url, width: 640, alt: 'Диаграмма' }, children: [],
})
const file = (n: number): FileBlock => ({
  id: id(n), type: 'file',
  props: { url: 'file-123', name: 'Документ.pdf', caption: 'Подпись', metadata: { size: 12, tags: ['важно', null] } },
  children: [],
})
const divider = (n: number): DividerBlock => ({ id: id(n), type: 'divider', props: {}, children: [] })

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
  it('skips an equal divider and PUTs only the adjacent changed paragraph', async () => {
    const base: NoteDocument = [block(1), divider(2), block(3)]
    expect(diffBlocks(base, structuredClone(base))).toBeNull()
    const latest: NoteDocument = [block(1, 'changed'), base[1], base[2]]
    const api = await deliver(base, latest)
    expect(api.updateBlock).toHaveBeenCalledExactlyOnceWith(id(1), { ...latest[0], noteId: 'note-1' })
    expect(api.updateBlocksOperations).not.toHaveBeenCalled()
  })

  it('includes the unchanged divider in a single replacement POST for changes on both sides', async () => {
    const base: NoteDocument = [block(1), block(2), divider(3), block(4), block(5)]
    const latest: NoteDocument = [base[0], block(2, 'before'), divider(3), block(4, 'after'), base[4]]
    const api = await deliver(base, latest)
    expect(api.updateBlock).not.toHaveBeenCalled()
    expect(api.updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId: 'note-1', operations: [
        { operation: 'DELETE', ids: [id(2), id(3), id(4)] },
        { operation: 'CREATE', blocks: latest.slice(1, 4), position: { after: id(1), before: id(5) } },
      ],
    })
    expect(latest[2]).toEqual({ id: id(3), type: 'divider', props: {}, children: [] })
  })
  it('PUTs a complete block when its type or heading level changes at the same position', async () => {
    for (const [before, after] of [
      [block(2), heading(2, 2)],
      [heading(2, 2), heading(2, 5)],
      [heading(2, 5), block(2)],
    ] as const) {
      const base: NoteDocument = [block(1), before, block(3)]
      const latest: NoteDocument = [base[0], after, base[2]]
      const api = await deliver(base, latest)
      expect(api.updateBlock).toHaveBeenCalledExactlyOnceWith(id(2), { ...after, noteId: 'note-1' })
      expect(api.updateBlocksOperations).not.toHaveBeenCalled()
    }
  })

  it('sends one replacement range for two converted blocks and retains an unchanged block between them', async () => {
    const unchanged = image(3, 'file-123')
    const base: NoteDocument = [block(1), block(2), unchanged, heading(4, 6), block(5)]
    const latest: NoteDocument = [base[0], heading(2, 1), unchanged, heading(4, 1), base[4]]
    const api = await deliver(base, latest)
    expect(api.updateBlock).not.toHaveBeenCalled()
    expect(api.updateBlocksOperations).toHaveBeenCalledExactlyOnceWith({
      noteId: 'note-1', operations: [
        { operation: 'DELETE', ids: [id(2), id(3), id(4)] },
        { operation: 'CREATE', blocks: latest.slice(1, 4), position: { after: id(1), before: id(5) } },
      ],
    })
  })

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
