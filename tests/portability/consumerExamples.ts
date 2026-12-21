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
