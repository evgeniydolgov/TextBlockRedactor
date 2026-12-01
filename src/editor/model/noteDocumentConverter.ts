import type { JSONContent } from '@tiptap/core'
import { v7 as uuidv7 } from 'uuid'
import { createParagraph } from './noteDocument'
import type { NoteDocument } from './noteDocument'

export function noteDocumentToTiptap(
  blocks: NoteDocument,
  createId: () => string = uuidv7,
): JSONContent {
  const paragraphs = blocks.length ? blocks : [createParagraph(createId())]

  return {
    type: 'doc',
    content: paragraphs.map(block => {
      const text = block.content.map(part => part.text).join('')
      return {
        type: 'paragraph',
        attrs: { id: block.id },
        content: text ? [{ type: 'text', text }] : [],
      }
    }),
  }
}

export function tiptapToNoteDocument(document: JSONContent): NoteDocument {
  return (document.content ?? []).map(paragraph => {
    const id: unknown = paragraph.attrs?.id
    if (typeof id !== 'string' || !id) {
      throw new Error('Paragraph ID must be assigned before export')
    }
    const text = (paragraph.content ?? []).map(part => part.text ?? '').join('')
    return createParagraph(id, text)
  })
}
