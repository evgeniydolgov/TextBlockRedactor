import { exampleDocument } from './exampleDocument'
import type { EditorDocumentSource } from './integration'

const plainBlocks = exampleDocument.map((block, index) => ({
  ...block,
  noteId: '019f0000-0000-7000-8000-000000000010',
  position: index,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: null,
}))

/** Local fixtures with the same readable document property as a BlockNote instance. */
export const exampleEditors = [
  {
    id: 'paragraphs',
    label: 'Текстовые абзацы',
    editor: {
      document: [
        {
          ...plainBlocks[0],
          content: [
            { type: 'text', text: 'Текст из ', styles: {} },
            { type: 'text', text: 'editor.document.', styles: {} },
          ],
        },
        {
          ...plainBlocks[0],
          id: '019f0000-0000-7000-8000-000000000003',
          position: 1,
          content: [],
        },
        { ...plainBlocks[1], position: 2 },
      ],
    },
  },
  { id: 'empty', label: 'Пустая заметка', editor: { document: [] } },
  {
    id: 'another',
    label: 'Другая заметка',
    editor: {
      document: [{
        ...plainBlocks[0],
        id: '019f0000-0000-7000-8000-000000000004',
        noteId: '019f0000-0000-7000-8000-000000000020',
        content: [{ type: 'text', text: 'Текст другой заметки.', styles: {} }],
      }],
    },
  },
] satisfies { id: string; label: string; editor: EditorDocumentSource }[]
