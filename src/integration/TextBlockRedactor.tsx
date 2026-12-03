import { TextEditor, type NoteDocument } from '../editor'
import type { DeliverBlocks, DraftStore, TransferIssue } from '../transfer'
import { useNoteOpening } from './useNoteOpening'

export type TextBlockRedactorProps = {
  noteId: string
  blocks: readonly unknown[]
  deliver?: DeliverBlocks
  drafts?: DraftStore
  onInitialDocument?: (document: NoteDocument) => void
  onChange?: (document: NoteDocument) => void
  onIssue?: (issue: TransferIssue) => void
}

export function TextBlockRedactor(props: TextBlockRedactorProps) {
  return <NoteEditor key={props.noteId} {...props} />
}

function NoteEditor(props: TextBlockRedactorProps) {
  const { initialContent, onChange } = useNoteOpening(props)
  return <TextEditor initialContent={initialContent} onChange={onChange} />
}
