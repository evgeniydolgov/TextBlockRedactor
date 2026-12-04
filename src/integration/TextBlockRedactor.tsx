import { ImageSourceContext, TextEditor, type NoteDocument, type ResolveImageSrc } from '../editor'
import { ImagePasteContext } from '../editor/image/imagePasteFeature'
import type { DeliverBlocks, DraftStore, TransferIssue } from '../transfer'
import { useNoteOpening } from './useNoteOpening'
import type { UploadImage } from './pastedImages'

export type TextBlockRedactorProps = {
  noteId: string
  blocks: readonly unknown[]
  deliver?: DeliverBlocks
  drafts?: DraftStore
  resolveImageSrc?: ResolveImageSrc
  uploadImage?: UploadImage
  onInitialDocument?: (document: NoteDocument) => void
  onChange?: (document: NoteDocument) => void
  onIssue?: (issue: TransferIssue) => void
}

export function TextBlockRedactor(props: TextBlockRedactorProps) {
  return <NoteEditor key={props.noteId} {...props} />
}

function NoteEditor(props: TextBlockRedactorProps) {
  const { initialContent, onChange, imagePaste } = useNoteOpening(props)
  return (
    <ImageSourceContext.Provider value={props.resolveImageSrc}>
      <ImagePasteContext.Provider value={imagePaste}>
        <TextEditor initialContent={initialContent} onChange={onChange} />
      </ImagePasteContext.Provider>
    </ImageSourceContext.Provider>
  )
}
