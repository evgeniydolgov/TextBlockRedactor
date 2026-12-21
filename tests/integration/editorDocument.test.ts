import { describe, expect, it } from 'vitest'
import { createParagraph } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { blocksToNoteDocument } from '../../src/TextBlockEditor/integration/blocksToNoteDocument'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'

function image(id: string, url = '') {
  return { id, type: 'image', props: { url, width: 640, alt: 'Диаграмма' }, children: [] }
}

function paragraph(id: string, text = '') {
  return {
    id,
    type: 'paragraph',
    props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
    content: text ? [{ type: 'text', text, styles: {} }] : [],
    children: [],
  }
}

describe('blocks to note document boundary', () => {
  it('normalizes a server divider and removes only its server fields and empty content', () => {
    const source = [paragraph(firstId, 'До'), {
      id: secondId, type: 'divider', props: {}, content: [], children: [],
      noteId: 'note', position: 2, createdAt: 'yesterday', updatedAt: 'today',
    }, paragraph(thirdId, 'После')]
    const original = structuredClone(source)
    expect(blocksToNoteDocument(source)).toEqual([
      createParagraph(firstId, 'До'), { id: secondId, type: 'divider', props: {}, children: [] }, createParagraph(thirdId, 'После'),
    ])
    expect(source).toEqual(original)
  })
  it('preserves order and IDs, joins text fragments, and excludes server fields without mutating input', () => {
    const blocks = [
      { ...paragraph(secondId), position: 99, noteId: 'other', createdAt: 'yesterday', updatedAt: 'today', content: [
        { type: 'text', text: 'При', styles: {} },
        { type: 'text', text: 'вет, мир', styles: {} },
      ] },
      { ...paragraph(firstId), position: 1 },
    ]
    const original = structuredClone(blocks)

    const snapshot = blocksToNoteDocument(blocks)

    expect(snapshot).toEqual([createParagraph(secondId, 'Привет, мир'), createParagraph(firstId)])
    expect(blocks).toEqual(original)
    expect(snapshot[0]).not.toBe(blocks[0])
    if (snapshot[0].type !== 'paragraph' || blocks[0].type !== 'paragraph') throw new Error('Expected a paragraph')
    expect(snapshot[0].content).not.toBe(blocks[0].content)
    const first = snapshot[0].content[0]
    if (first.type !== 'text') throw new Error('Expected text')
    first.text = 'локальная правка'
    expect(blocks).toEqual(original)
  })

  it('keeps an empty block array empty for the editor to normalize', () => {
    const blocks: unknown[] = []
    expect(blocksToNoteDocument(blocks)).toEqual([])
    expect(blocks).toEqual([])
  })

  it('normalizes mixed server blocks, strips server fields, and preserves image metadata', () => {
    const blocks = [paragraph(firstId, 'До'), {
      ...image(secondId, 'file-123'), position: 2, noteId: 'n', content: [],
    }, paragraph(thirdId, 'После')]
    const original = structuredClone(blocks)

    const snapshot = blocksToNoteDocument(blocks)

    expect(snapshot).toEqual([createParagraph(firstId, 'До'), image(secondId, 'file-123'), createParagraph(thirdId, 'После')])
    expect(blocks).toEqual(original)
    expect(snapshot[1]).not.toBe(blocks[1])
  })

  it('accepts a legacy image without content and an image-only document', () => {
    expect(blocksToNoteDocument([image(firstId)])).toEqual([image(firstId)])
  })

  it.each([
    ['duplicate ID across types', [paragraph(firstId), image(firstId)], /повторяющийся id/i],
    ['invalid image ID', [image('invalid')], /UUID v7/i],
    ['image text content', [{ ...image(firstId), content: [{ type: 'text', text: 'lost', styles: {} }] }], /content/i],
    ['image children', [{ ...image(firstId), children: [paragraph(secondId)] }], /children|вложенные/i],
    ['missing file ID', [{ ...image(firstId), props: { url: 42 } }], /props|url/i],
  ])('rejects %s at the block position', (_name, blocks, message) => {
    expect(() => blocksToNoteDocument([paragraph(thirdId), ...blocks])).toThrow(message as RegExp)
    expect(() => blocksToNoteDocument([paragraph(thirdId), ...blocks])).toThrow(/блок|block|позици|index|\[1\]/i)
  })

  it.each([
    ['missing array', undefined, /массив/i],
    ['object instead of array', { blocks: [] }, /массив/i],
    ['malformed table', [{ ...paragraph(firstId), type: 'table' }], /таблиц|table|props|content/i],
    ['unsupported color value', [{ ...paragraph(firstId), content: [{ type: 'text', text: 'red', styles: { textColor: false } }] }], /стил/i],
    ['invalid text alignment', [{ ...paragraph(firstId), props: { ...paragraph(firstId).props, textAlignment: 'middle' } }], /props.textAlignment/i],
    ['nested blocks', [{ ...paragraph(firstId), children: [paragraph(secondId)] }], /вложенные/i],
    ['invalid content', [{ ...paragraph(firstId), content: 'text' }], /content/i],
    ['invalid block', [null], /структура/i],
    ['invalid id', [paragraph('not-uuid')], /UUID v7/i],
    ['duplicate ids', [paragraph(firstId), paragraph(firstId)], /повторяющийся id/i],
  ])('rejects %s with a useful error', (_name, blocks, message) => {
    expect(() => blocksToNoteDocument(blocks)).toThrow(message as RegExp)
  })
})
