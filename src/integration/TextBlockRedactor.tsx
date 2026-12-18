import { ImageSourceContext, TextEditor, type EditorAppearanceProps, type MenuView, type NoteDocument, type ResolveImageSrc } from '../editor'
import { UploadContext } from '../editor/attachments/uploadFeature'
import { AttachmentDownloadContext } from '../editor/attachments/attachmentDownload'
import { ImageFileSourceContext } from '../editor/image/imageSource'
import type { EditorStorage } from '../storage'
import type { DeliverBlocks, TransferIssue } from '../transfer'
import type { EditorFileService, UploadImage } from './images'
import { useNoteOpening } from './useNoteOpening'
import styles from './noteScroll.module.css'

export type TextBlockRedactorProps = EditorAppearanceProps & {
  noteId: string
  blocks: readonly unknown[]
  allowCodeBlockCreation?: boolean
  menuView?: MenuView
  deliver?: DeliverBlocks
  storage?: EditorStorage
  fileService?: EditorFileService
  resolveImageSrc?: ResolveImageSrc
  uploadImage?: UploadImage
  onInitialDocument?: (document: NoteDocument) => void
  onChange?: (document: NoteDocument) => void
  onCharacterCountChange?: (count: number) => void
  onIssue?: (issue: TransferIssue) => void
}

export function TextBlockRedactor(props: TextBlockRedactorProps) {
  return <NoteEditor key={props.noteId} {...props} />
}

function NoteEditor(props: TextBlockRedactorProps) {
  const { initialContent, onChange, uploads, download, imageDisplay } = useNoteOpening(props)
  return (
    <ImageSourceContext.Provider value={props.resolveImageSrc}>
      <ImageFileSourceContext.Provider value={imageDisplay}>
        <UploadContext.Provider value={uploads}>
          <AttachmentDownloadContext.Provider value={download}>
            <div className={styles.scroll}>
              <TextEditor
                initialContent={initialContent}
                allowCodeBlockCreation={props.allowCodeBlockCreation}
                menuView={props.menuView}
                theme={props.theme}
                background={props.background}
                fontFamily={props.fontFamily}
                editable={props.editable}
                onChange={onChange}
                onCharacterCountChange={props.onCharacterCountChange}
              />
            </div>
          </AttachmentDownloadContext.Provider>
        </UploadContext.Provider>
      </ImageFileSourceContext.Provider>
    </ImageSourceContext.Provider>
  )
}
