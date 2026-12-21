export const minimalExample = `import { TextBlockRedactor } from 'src/TextBlockEditor'

export function EmptyNote() {
  return <TextBlockRedactor noteId="example" blocks={[]} />
}`

export const fullExample = `import { useMemo } from 'react'
import {
  TextBlockRedactor, createRestDelivery,
  type BlocksClient, type EditorStorage, type EditorFileService, type TransferIssue,
} from 'src/TextBlockEditor'

type Props = {
  noteId: string
  blocks: readonly unknown[]
  client: BlocksClient
  storage: EditorStorage
  fileService: EditorFileService
  onIssue: (issue: TransferIssue) => void
}

export function WritableNote({ client, ...props }: Props) {
  const deliver = useMemo(() => createRestDelivery(client), [client])
  return <TextBlockRedactor {...props} deliver={deliver} />
}`

export const directExample = `import {
  TextBlockRedactor, createRestDelivery,
  type EditorBlockUpdate, type EditorBlocksOperations,
  type EditorFileService, type EditorStorage, type BlocksClient,
} from 'src/TextBlockEditor'

type Block = { id: string; type: string }
type BlocksOperationsRequest = { noteId: string; operations: { operation: 'DELETE' }[] }

declare function updateBlock(id: string, data: Block | EditorBlockUpdate): Promise<unknown>
declare function updateBlocksOperations(data: BlocksOperationsRequest | EditorBlocksOperations): Promise<unknown>
declare const previousClient: BlocksClient
export const previousDeliver = createRestDelivery(previousClient)

const deliver = createRestDelivery({ updateBlock, updateBlocksOperations })

export function WritableNote({
  activeNote, isEditable, storage, fileService,
}: {
  activeNote: { id: string; blocks: readonly unknown[] }
  isEditable: boolean
  storage: EditorStorage
  fileService: EditorFileService
}) {
  return <TextBlockRedactor
    noteId={activeNote.id}
    blocks={activeNote.blocks}
    editable={isEditable}
    deliver={deliver}
    storage={storage}
    fileService={fileService}
  />
}`
