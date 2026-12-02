import type { NoteDocument } from '../editor'
import { createParagraph } from '../editor/model/noteDocument'
import { validateParagraphBlocks } from './validateParagraphBlocks'

export function blocksToNoteDocument(blocks: unknown): NoteDocument {
  return validateParagraphBlocks(blocks).map(({ id, content }) =>
    createParagraph(id, content.map(part => part.text).join('')),
  )
}
