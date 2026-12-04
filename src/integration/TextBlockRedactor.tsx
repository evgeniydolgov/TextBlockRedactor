import { ImageSourceContext, TextEditor, type NoteDocument, type ResolveImageSrc } from '../editor'
import type { DeliverBlocks, DraftStore, TransferIssue } from '../transfer'
import { useNoteOpening } from './useNoteOpening'

export type TextBlockRedactorProps = {
  noteId: string
  blocks: readonly unknown[]
  deliver?: DeliverBlocks
  drafts?: DraftStore
  resolveImageSrc?: ResolveImageSrc
  onInitialDocument?: (document: NoteDocument) => void
  onChange?: (document: NoteDocument) => void
  onIssue?: (issue: TransferIssue) => void
}

export function TextBlockRedactor(props: TextBlockRedactorProps) {
  return <NoteEditor key={props.noteId} {...props} />
}

function NoteEditor(props: TextBlockRedactorProps) {
  const { initialContent, onChange } = useNoteOpening(props)
  return (
    <ImageSourceContext.Provider value={props.resolveImageSrc}>
      <TextEditor initialContent={initialContent} onChange={onChange} />
    </ImageSourceContext.Provider>
  )
}
