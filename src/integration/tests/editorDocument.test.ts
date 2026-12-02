import { describe, expect, it } from 'vitest'
import { createParagraph } from '../../editor/model/noteDocument'
import { blocksToNoteDocument } from '../blocksToNoteDocument'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'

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
    expect(snapshot[0].content).not.toBe(blocks[0].content)
    snapshot[0].content[0].text = 'локальная правка'
    expect(blocks).toEqual(original)
  })

  it('keeps an empty block array empty for the editor to normalize', () => {
    const blocks: unknown[] = []
    expect(blocksToNoteDocument(blocks)).toEqual([])
    expect(blocks).toEqual([])
  })

  it.each([
    ['missing array', undefined, /массив/i],
    ['object instead of array', { blocks: [] }, /массив/i],
    ['table', [{ ...paragraph(firstId), type: 'table' }], /paragraph/i],
    ['formatted text', [{ ...paragraph(firstId), content: [{ type: 'text', text: 'bold', styles: { bold: true } }] }], /styles/i],
    ['non-default props', [{ ...paragraph(firstId), props: { ...paragraph(firstId).props, textAlignment: 'center' } }], /props/i],
    ['nested blocks', [{ ...paragraph(firstId), children: [paragraph(secondId)] }], /вложенные/i],
    ['invalid content', [{ ...paragraph(firstId), content: 'text' }], /content/i],
    ['invalid block', [null], /структура/i],
    ['invalid id', [paragraph('not-uuid')], /UUID v7/i],
    ['duplicate ids', [paragraph(firstId), paragraph(firstId)], /повторяющийся id/i],
  ])('rejects %s with a useful error', (_name, blocks, message) => {
    expect(() => blocksToNoteDocument(blocks)).toThrow(message as RegExp)
  })
})
