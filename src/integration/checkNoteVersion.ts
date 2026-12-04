import type { NoteDocument } from '../editor'
import {
  createDocumentTransfer,
  createLocalDraftStore,
  type DeliverBlocks,
  type DocumentTransfer,
  type TransferIssue,
  type TransferOptions,
} from '../transfer'
import { blocksToNoteDocument } from './blocksToNoteDocument'

type SessionInput = Pick<TransferOptions, 'noteId' | 'confirmed' | 'restored'>

export function createNoteOpening(restoreDraft: boolean, drafts = createLocalDraftStore()) {
  let input: SessionInput | undefined
  let readIssue: TransferIssue | undefined
  let transfer: DocumentTransfer | undefined

  function checkNoteVersion(noteId: string, blocks: readonly unknown[]): NoteDocument {
    const confirmed = blocksToNoteDocument(blocks)
    input = { noteId, confirmed }
    if (!restoreDraft) return confirmed

    try {
      const [draft] = drafts.read(noteId)
      if (!draft) return confirmed

      const document = blocksToNoteDocument(draft.document)
      input.restored = { document, writeId: draft.writeId }
      return document
    } catch (error) {
      readIssue = { kind: 'storage', error }
      return confirmed
    }
  }

  function connect(
    deliver: DeliverBlocks,
    onIssue: (issue: TransferIssue) => void,
    onConfirmed?: TransferOptions['onConfirmed'],
  ) {
    const prepared = input
    if (!prepared) return

    const issue = readIssue
    readIssue = undefined
    if (issue) onIssue(issue)

    const session = createDocumentTransfer({
      ...prepared,
      drafts,
      onIssue,
      onConfirmed,
      deliver: (noteId, change) => {
        prepared.restored = undefined
        return deliver(noteId, change)
      },
    })
    transfer = session
    return () => {
      session.close()
      transfer = undefined
    }
  }

  function update(document: NoteDocument) {
    if (input) input.restored = undefined
    transfer?.update(document)
  }

  return { checkNoteVersion, connect, update }
}
