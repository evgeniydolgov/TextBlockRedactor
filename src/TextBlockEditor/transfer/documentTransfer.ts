import type { NoteDocument } from '../editor'
import { diffBlocks, type DeliverBlocks } from './diffBlocks'
import { createLocalDraftStore, type DraftStore } from './localDraftStore'

/** The transport may throw this only if the server definitely applied nothing. */
export class DeliveryRejected extends Error {}

export type TransferIssue = { kind: 'storage' | 'rejected' | 'reconcile'; error: unknown }

type PendingSnapshot = { document: NoteDocument; writeId?: string }

export type TransferOptions = {
  noteId: string
  confirmed: NoteDocument
  restored?: { document: NoteDocument; writeId: string }
  deliver: DeliverBlocks
  drafts?: DraftStore
  onIssue(issue: TransferIssue): void
  onConfirmed?(document: NoteDocument): void
}

export function createDocumentTransfer({
  noteId, confirmed: initial, restored, deliver, drafts = createLocalDraftStore(), onIssue, onConfirmed,
}: TransferOptions) {
  const draft = drafts.open(noteId)
  let confirmed = structuredClone(initial)
  let latest: PendingSnapshot = restored ? structuredClone(restored) : { document: confirmed }
  let phase: 'idle' | 'sending' | 'reconcile' = 'idle'
  let rejectedDocument: NoteDocument | undefined
  let closed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function reportConfirmed() {
    if (!closed && onConfirmed) onConfirmed(structuredClone(confirmed))
  }

  function accessDraft<T>(action: () => T): T | undefined {
    try {
      return action()
    } catch (error) {
      onIssue({ kind: 'storage', error })
    }
    return undefined
  }

  function clearDraft({ writeId }: PendingSnapshot) {
    if (writeId !== undefined) accessDraft(() => draft.clear(writeId))
  }

  function scheduleSend() {
    clearTimeout(timer)
    timer = setTimeout(() => {
      timer = undefined
      void sendWhenReady()
    }, 1000)
  }

  // Both delivery completion and the debounce check the latest document.
  async function sendWhenReady(): Promise<void> {
    if (closed || phase !== 'idle' || timer !== undefined) return
    const sent = latest
    if (rejectedDocument && !diffBlocks(rejectedDocument, sent.document)) return

    rejectedDocument = undefined
    const change = diffBlocks(confirmed, sent.document)
    if (!change) {
      clearDraft(sent)
      reportConfirmed()
      return
    }

    phase = 'sending'
    try {
      await deliver(noteId, change)
    } catch (error) {
      if (closed) return
      if (error instanceof DeliveryRejected) {
        rejectedDocument = sent.document
        phase = 'idle'
        onIssue({ kind: 'rejected', error })
        void sendWhenReady()
      } else {
        phase = 'reconcile'
        onIssue({ kind: 'reconcile', error })
      }
      return
    }
    if (closed) return

    confirmed = sent.document
    phase = 'idle'
    if (latest === sent) {
      clearDraft(sent)
    }
    reportConfirmed()
    if (latest !== sent) void sendWhenReady()
  }

  if (restored) scheduleSend()
  reportConfirmed()

  return {
    update(document: NoteDocument) {
      if (closed) return
      const snapshot: PendingSnapshot = { document: structuredClone(document) }
      latest = snapshot
      scheduleSend()
      snapshot.writeId = accessDraft(() => draft.write(snapshot.document))
    },
    retry() {
      if (!rejectedDocument || closed) return
      rejectedDocument = undefined
      void sendWhenReady()
    },
    reconcile(freshConfirmed: NoteDocument) {
      if (phase !== 'reconcile' || closed) return
      confirmed = structuredClone(freshConfirmed)
      phase = 'idle'
      reportConfirmed()
      void sendWhenReady()
    },
    close() {
      closed = true
      clearTimeout(timer)
    },
  }
}

export type DocumentTransfer = ReturnType<typeof createDocumentTransfer>
