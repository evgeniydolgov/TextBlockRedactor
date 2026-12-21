import type { NoteDocument } from '../TextBlockEditor'

export const exampleDocument: NoteDocument = [
  {
    id: '019f0000-0000-7000-8000-000000000001',
    type: 'paragraph',
    props: {
      textColor: 'default',
      backgroundColor: 'default',
      textAlignment: 'left',
    },
    content: [{ type: 'text', text: 'Здесь можно просто писать текст.', styles: {} }],
    children: [],
  },
  {
    id: '019f0000-0000-7000-8000-000000000002',
    type: 'paragraph',
    props: {
      textColor: 'default',
      backgroundColor: 'default',
      textAlignment: 'left',
    },
    content: [{ type: 'text', text: 'Enter разделяет абзац, Backspace объединяет.', styles: {} }],
    children: [],
  },
]
