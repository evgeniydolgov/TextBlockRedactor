import { exampleDocument } from './exampleDocument'

const plainBlocks = exampleDocument.map((block, index) => ({
  ...block,
  noteId: '019f0000-0000-7000-8000-000000000010',
  position: index,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: null,
}))

export const exampleNotes = [
  {
    id: 'paragraphs',
    label: 'Текстовые абзацы',
    blocks: [
      {
        ...plainBlocks[0],
        content: [
          { type: 'text', text: 'Текст из ', styles: {} },
          { type: 'text', text: 'массива блоков.', styles: {} },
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
  { id: 'empty', label: 'Пустая заметка', blocks: [] },
  {
    id: 'another',
    label: 'Другая заметка',
    blocks: [{
      ...plainBlocks[0],
      id: '019f0000-0000-7000-8000-000000000004',
      noteId: '019f0000-0000-7000-8000-000000000020',
      content: [{ type: 'text', text: 'Текст другой заметки.', styles: {} }],
    }],
  },
] satisfies { id: string; label: string; blocks: readonly unknown[] }[]
