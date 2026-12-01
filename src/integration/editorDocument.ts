import type { NoteDocument } from '../editor'
import { validateEditorParagraphs } from './validateEditorParagraphs'

/** The part of an existing BlockNote instance needed for the initial render. */
export type EditorDocumentSource = {
  readonly document: unknown
}

/** Reads a detached snapshot; never invokes commands on the supplied editor. */
export function editorDocumentToNoteDocument(editor: EditorDocumentSource): NoteDocument {
  return validateEditorParagraphs(editor).map(({ id, content }) => ({
    id,
    type: 'paragraph',
    props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
    content: [{ type: 'text', text: content.map(part => part.text).join(''), styles: {} }],
    children: [],
  }))
}
