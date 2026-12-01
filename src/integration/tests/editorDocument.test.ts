import { describe, expect, it } from 'vitest'
import { createParagraph } from '../../editor/model/noteDocument'
import { editorDocumentToNoteDocument } from '../editorDocument'
import type { EditorDocumentSource } from '../editorDocument'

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

describe('editor document boundary', () => {
  it('accepts a class instance with a document getter and extra methods, preserving order and text', () => {
    const blocks = [
      { ...paragraph(secondId), position: 99, noteId: 'other', createdAt: 'yesterday', updatedAt: 'today', content: [
        { type: 'text', text: 'При', styles: {} },
        { type: 'text', text: 'вет, мир', styles: {} },
      ] },
      { ...paragraph(firstId), position: 1 },
    ]
    class ExistingEditor {
      get document() { return blocks }
      insertBlocks() { throw new Error('source command must not run') }
    }
    const editor: EditorDocumentSource = new ExistingEditor()
    const original = structuredClone(blocks)

    const snapshot = editorDocumentToNoteDocument(editor)

    expect(snapshot).toEqual([createParagraph(secondId, 'Привет, мир'), createParagraph(firstId)])
    expect(blocks).toEqual(original)
    expect(snapshot[0]).not.toBe(blocks[0])
    expect(snapshot[0].content).not.toBe(blocks[0].content)
    snapshot[0].content[0].text = 'локальная правка'
    expect(blocks).toEqual(original)
  })

  it('keeps an empty source document empty for the editor to normalize', () => {
    const source = { document: [] }
    expect(editorDocumentToNoteDocument(source)).toEqual([])
    expect(source.document).toEqual([])
  })

  it.each([
    ['missing document', {}, /массив.*document/i],
    ['non-array document', { document: {} }, /массив.*document/i],
    ['table', { document: [{ ...paragraph(firstId), type: 'table' }] }, /paragraph/i],
    ['formatted text', { document: [{ ...paragraph(firstId), content: [{ type: 'text', text: 'bold', styles: { bold: true } }] }] }, /styles/i],
    ['non-default props', { document: [{ ...paragraph(firstId), props: { ...paragraph(firstId).props, textAlignment: 'center' } }] }, /props/i],
    ['nested blocks', { document: [{ ...paragraph(firstId), children: [paragraph(secondId)] }] }, /вложенные/i],
    ['invalid content', { document: [{ ...paragraph(firstId), content: 'text' }] }, /content/i],
    ['invalid block', { document: [null] }, /структура/i],
    ['invalid id', { document: [paragraph('not-uuid')] }, /UUID v7/i],
    ['duplicate ids', { document: [paragraph(firstId), paragraph(firstId)] }, /повторяющийся id/i],
  ])('rejects %s with a useful error', (_name, source, message) => {
    expect(() => editorDocumentToNoteDocument(source as EditorDocumentSource)).toThrow(message as RegExp)
  })
})
