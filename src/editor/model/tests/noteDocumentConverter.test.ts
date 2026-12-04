import { describe, expect, it } from 'vitest'
import { version } from 'uuid'
import { createParagraph, type ImageBlock } from '../noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../noteDocumentConverter'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'

const image = (id: string, url = ''): ImageBlock => ({
  id, type: 'image', props: { url, width: 640, alt: 'Диаграмма' }, children: [],
})

describe('NoteDocument ↔ Tiptap JSON', () => {
  it('loads and exports prepared paragraphs with their text, IDs and order', () => {
    const blocks = [createParagraph(firstId, 'Привет'), createParagraph(secondId, 'Мир')]
    const document = noteDocumentToTiptap(blocks)

    expect(document).toEqual({
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { id: firstId }, content: [{ type: 'text', text: 'Привет' }] },
        { type: 'paragraph', attrs: { id: secondId }, content: [{ type: 'text', text: 'Мир' }] },
      ],
    })
    expect(tiptapToNoteDocument(document)).toEqual(blocks)
  })

  it('combines input text fragments into one canonical output fragment', () => {
    const blocks = [{
      ...createParagraph(firstId),
      content: [
        { type: 'text' as const, text: 'При', styles: {} },
        { type: 'text' as const, text: 'вет', styles: {} },
      ],
    }]

    expect(tiptapToNoteDocument(noteDocumentToTiptap(blocks))).toEqual([
      createParagraph(firstId, 'Привет'),
    ])
  })

  it('exports empty content as one empty text fragment with standard fields', () => {
    const blocks = [{ ...createParagraph(firstId), content: [] }]

    expect(noteDocumentToTiptap(blocks)).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { id: firstId }, content: [] }],
    })
    expect(tiptapToNoteDocument(noteDocumentToTiptap(blocks))).toEqual([{
      id: firstId,
      type: 'paragraph',
      props: {
        textColor: 'default',
        backgroundColor: 'default',
        textAlignment: 'left',
      },
      content: [{ type: 'text', text: '', styles: {} }],
      children: [],
    }])
  })

  it('normalizes an empty document to one editable paragraph with a UUID v7', () => {
    const document = noteDocumentToTiptap([])
    const blocks = tiptapToNoteDocument(document)

    expect(document.type).toBe('doc')
    expect(document.content).toHaveLength(1)
    expect(blocks).toHaveLength(1)
    expect(version(blocks[0].id)).toBe(7)
    expect(blocks[0]).toEqual(createParagraph(blocks[0].id, ''))
    expect(tiptapToNoteDocument(document)[0].id).toBe(blocks[0].id)
  })

  it('roundtrips mixed blocks and preserves image metadata, IDs, and order', () => {
    const blocks = [createParagraph(firstId, 'До'), image(secondId, 'file-123'), createParagraph(thirdId, 'После')]
    const tiptap = noteDocumentToTiptap(blocks)

    expect(tiptap.content?.map(node => node.type)).toEqual(['paragraph', 'image', 'paragraph'])
    expect(tiptapToNoteDocument(tiptap)).toEqual(blocks)
  })

  it('roundtrips an empty image as the only block without inserting a paragraph', () => {
    const blocks = [image(firstId)]
    expect(tiptapToNoteDocument(noteDocumentToTiptap(blocks))).toEqual(blocks)
  })
})
