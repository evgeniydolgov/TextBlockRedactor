import { describe, expect, it } from 'vitest'
import { createParagraph, normalizeNoteDocument, sameBlock } from '../../../src/TextBlockEditor/editor/model/noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../../../src/TextBlockEditor/editor/model/noteDocumentConverter'
import { diffBlocks } from '../../../src/TextBlockEditor/transfer'
import { cell, table, tableId } from './tableFixture'

const firstId = '019a0000-0000-7000-8000-000000000001'
const lastId = '019a0000-0000-7000-8000-000000000002'

describe('table block model', () => {
  it('roundtrips ID, empty cells, line breaks, and both span dimensions', () => {
    const blocks = [createParagraph(firstId, 'До'), table(), createParagraph(lastId, 'После')]
    const tiptap = noteDocumentToTiptap(blocks)
    expect(tiptap.content?.map(node => node.type)).toEqual(['paragraph', 'table', 'paragraph'])
    const tableNode = tiptap.content?.[1]
    expect(tableNode?.content?.map(node => node.type)).toEqual(['tableRow', 'tableRow', 'tableRow'])
    expect(tableNode?.content?.[1].content?.map(node => node.type)).toEqual(['tableCell', 'tableCell', 'tableCell'])
    expect(tableNode?.content?.[2].content?.[0].content).toEqual([
      { type: 'tableCellText', content: [{ type: 'text', text: 'Перенос\nстроки' }] },
    ])
    expect(tableNode?.content?.[1].content?.[2].content).toEqual([{ type: 'tableCellText', content: [] }])
    expect(tiptapToNoteDocument(tiptap)).toEqual(blocks)
    expect(normalizeNoteDocument(structuredClone(blocks))).toEqual(blocks)
  })

  it('roundtrips leading and trailing line breaks, ragged rows, and a row covered from above', () => {
    const special = table()
    special.content.rows = [
      { cells: [cell('\nНачало\n', 2, 2), cell('Right', 1, 2)] },
      { cells: [] },
      { cells: [cell('One'), cell('Two')] },
    ]
    const normalized = normalizeNoteDocument([special])
    const node = noteDocumentToTiptap(normalized)
    expect(node.content?.[0].content?.[0].content?.[0].content).toEqual([
      { type: 'tableCellText', content: [{ type: 'text', text: '\nНачало\n' }] },
    ])
    expect(tiptapToNoteDocument(node)).toEqual(normalized)
  })

  it('compares table text and geometry while ignoring object identity', () => {
    const original = table()
    const equal = structuredClone(original)
    expect(sameBlock(original, equal)).toBe(true)
    expect(diffBlocks([original], [equal])).toBeNull()

    const changedText = structuredClone(original)
    changedText.content.rows[2].cells[0].content = [{ type: 'text', text: 'Другой текст', styles: {} }]
    expect(sameBlock(original, changedText)).toBe(false)
    expect(diffBlocks([original], [changedText])).toEqual({ kind: 'edit', block: changedText })

    const changedSpan = structuredClone(original)
    changedSpan.content.rows[0].cells[0].props.colspan = 2
    expect(sameBlock(original, changedSpan)).toBe(false)
  })

  it.each([
    ['invalid ID', { ...table(), id: 'invalid' }],
    ['nested child', { ...table(), children: [createParagraph(firstId)] }],
    ['unknown style', { ...table(), content: { ...table().content, rows: [{ cells: [{ ...cell('bold'), content: [{ type: 'text', text: 'bold', styles: { unknown: true } }] }] }] } }],
    ['overlap', { ...table(), content: { type: 'tableContent', columnWidths: [], rows: [
      { cells: [cell('A'), cell('B', 1, 2)] },
      { cells: [cell('C', 2)] },
    ] } }],
    ['too many rows', { ...table(), content: { type: 'tableContent', columnWidths: [], rows: Array.from({ length: 51 }, () => ({ cells: [cell('x')] })) } }],
    ['too many columns', { ...table(), content: { type: 'tableContent', columnWidths: [], rows: [{ cells: Array.from({ length: 51 }, () => cell('x')) }] } }],
  ])('rejects %s with block position and reason', (_name, invalid) => {
    expect(() => normalizeNoteDocument([createParagraph(firstId), invalid])).toThrow(/Блок 2: .+/)
  })

  it('roundtrips headings, partial widths, colored cells and styled links', () => {
    const original = table()
    original.props.textColor = 'gray'
    original.content.headerRows = 1
    original.content.headerCols = 1
    original.content.columnWidths = [null, 160, 120]
    original.content.rows[0].cells[0].props.backgroundColor = 'yellow'
    original.content.rows[0].cells[0].props.textAlignment = 'center'
    original.content.rows[0].cells[0].content = [
      { type: 'link', href: 'https://example.com', content: [{ type: 'text', text: 'Link', styles: { bold: true } }] },
    ]
    expect(tiptapToNoteDocument(noteDocumentToTiptap([original]))).toEqual([original])
    const changed = structuredClone(original)
    changed.content.columnWidths[1] = 170
    expect(sameBlock(original, changed)).toBe(false)
    changed.content.columnWidths[1] = -1
    expect(() => normalizeNoteDocument([changed])).toThrow()
    const automatic = table()
    automatic.content.columnWidths = [null, null, null]
    automatic.content.headerRows = 0
    expect(normalizeNoteDocument([automatic])).toEqual([table()])
  })

  it('preserves a table across a range with edits on either side', () => {
    const original = [createParagraph(firstId, 'До'), table(tableId), createParagraph(lastId, 'После')]
    const latest = [createParagraph(firstId, 'Изменено до'), original[1], createParagraph(lastId, 'Изменено после')]
    expect(diffBlocks(original, latest)).toEqual({
      kind: 'range', deletedIds: [firstId, tableId, lastId], blocks: latest, after: null, before: null,
    })
  })
})
