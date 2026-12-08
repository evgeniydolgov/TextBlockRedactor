import { ImageSourceContext, TextEditor, type NoteDocument, type ResolveImageSrc } from '../editor'
import { ImagePasteContext } from '../editor/image/imagePasteFeature'
import { ImageFileSourceContext } from '../editor/image/imageSource'
import type { DeliverBlocks, DraftStore, TransferIssue } from '../transfer'
import type { EditorFileService, ImageSourceStorage, UploadImage } from './images'
import { useNoteOpening } from './useNoteOpening'
import styles from './noteScroll.module.css'

export type TextBlockRedactorProps = {
  noteId: string
  blocks: readonly unknown[]
  deliver?: DeliverBlocks
  drafts?: DraftStore
  imageSourceStorage?: ImageSourceStorage
  fileService?: EditorFileService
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
  const { initialContent, onChange, imagePaste, imageDisplay } = useNoteOpening(props)
  return (
    <ImageSourceContext.Provider value={props.resolveImageSrc}>
      <ImageFileSourceContext.Provider value={imageDisplay}>
        <ImagePasteContext.Provider value={imagePaste}>
          <div className={styles.scroll}>
            <TextEditor initialContent={initialContent} onChange={onChange} />
          </div>
        </ImagePasteContext.Provider>
      </ImageFileSourceContext.Provider>
    </ImageSourceContext.Provider>
  )
}
