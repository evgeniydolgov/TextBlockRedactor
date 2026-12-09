import { describe, expect, it } from 'vitest'
import { createParagraph, normalizeNoteDocument, sameBlock } from '../../model/noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../../model/noteDocumentConverter'
import { diffBlocks } from '../../../transfer'
import { cell, table, tableId } from './tableFixture'

const firstId = '019a0000-0000-7000-8000-000000000001'
const lastId = '019a0000-0000-7000-8000-000000000002'

describe('table block model', () => {
  it('roundtrips ID, empty cells, line breaks, and both span dimensions', () => {
    const blocks = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const tiptap = noteDocumentToTiptap(blocks)
    expect(tiptap.content?.map(node => node.type)).toEqual(['paragraph', 'table', 'paragraph'])
    expect(tiptapToNoteDocument(tiptap)).toEqual(blocks)
    expect(normalizeNoteDocument(structuredClone(blocks))).toEqual(blocks)
  })

  it('compares table text and geometry while ignoring object identity', () => {
    const original = table()
    const equal = structuredClone(original)
    expect(sameBlock(original, equal)).toBe(true)
    expect(diffBlocks([original], [equal])).toBeNull()

    const changedText = structuredClone(original)
    changedText.content.rows[2].cells[0].content[0].text = 'Другой текст'
    expect(sameBlock(original, changedText)).toBe(false)
    expect(diffBlocks([original], [changedText])).toEqual({ kind: 'edit', block: changedText })

    const changedSpan = structuredClone(original)
    changedSpan.content.rows[0].cells[0].props.colspan = 2
    expect(sameBlock(original, changedSpan)).toBe(false)
  })

  it.each([
    ['invalid ID', { ...table(), id: 'invalid' }],
    ['nested child', { ...table(), children: [createParagraph(firstId)] }],
    ['styled text', { ...table(), content: { ...table().content, rows: [{ cells: [{ ...cell('bold'), content: [{ type: 'text', text: 'bold', styles: { bold: true } }] }] }] } }],
    ['overlap', { ...table(), content: { type: 'tableContent', columnWidths: [], rows: [
      { cells: [cell('A'), cell('B', 1, 2)] },
      { cells: [cell('C', 2)] },
    ] } }],
    ['too many rows', { ...table(), content: { type: 'tableContent', columnWidths: [], rows: Array.from({ length: 51 }, () => ({ cells: [cell('x')] })) } }],
    ['too many columns', { ...table(), content: { type: 'tableContent', columnWidths: [], rows: [{ cells: Array.from({ length: 51 }, () => cell('x')) }] } }],
  ])('rejects %s with block position and reason', (_name, invalid) => {
    expect(() => normalizeNoteDocument([createParagraph(firstId), invalid])).toThrow(/Блок 2: .+/)
  })

  it('preserves a table across a range with edits on either side', () => {
    const original = [createParagraph(firstId, 'До'), table(tableId), createParagraph(lastId, 'После')]
    const latest = [createParagraph(firstId, 'Изменено до'), original[1], createParagraph(lastId, 'Изменено после')]
    expect(diffBlocks(original, latest)).toEqual({
      kind: 'range', deletedIds: [firstId, tableId, lastId], blocks: latest, after: null, before: null,
    })
  })
})
