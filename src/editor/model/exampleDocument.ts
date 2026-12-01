import { createParagraph } from './noteDocument'
import type { NoteDocument } from './noteDocument'

export const exampleDocument: NoteDocument = [
  createParagraph('019f0000-0000-7000-8000-000000000001', 'Здесь можно просто писать текст.'),
  createParagraph('019f0000-0000-7000-8000-000000000002', 'Enter разделяет абзац, Backspace объединяет.'),
]
