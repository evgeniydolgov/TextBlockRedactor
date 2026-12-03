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
}

export function createDocumentTransfer({
  noteId, confirmed: initial, restored, deliver, drafts = createLocalDraftStore(), onIssue,
}: TransferOptions) {
  const draft = drafts.open(noteId)
  let confirmed = structuredClone(initial)
  let latest: PendingSnapshot = restored ? structuredClone(restored) : { document: confirmed }
  let phase: 'idle' | 'sending' | 'rejected' | 'reconcile' = 'idle'
  let closed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function accessDraft<T>(action: () => T): T | undefined {
    try {
      return action()
    } catch (error) {
      onIssue({ kind: 'storage', error })
    }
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

  // An outstanding request and a running debounce each hold the next send.
  // Whichever finishes last calls this with the latest document and base.
  async function sendWhenReady(): Promise<void> {
    if (closed || phase !== 'idle' || timer !== undefined) return
    const sent = latest
    const change = diffBlocks(confirmed, sent.document)
    if (!change) {
      clearDraft(sent)
      return
    }

    phase = 'sending'
    try {
      await deliver(noteId, change)
    } catch (error) {
      if (closed) return
      phase = error instanceof DeliveryRejected ? 'rejected' : 'reconcile'
      onIssue({ kind: phase, error })
      return
    }
    if (closed) return

    confirmed = sent.document
    phase = 'idle'
    if (latest === sent) {
      clearDraft(sent)
    } else {
      void sendWhenReady()
    }
  }

  if (restored) scheduleSend()

  return {
    update(document: NoteDocument) {
      if (closed) return
      const snapshot: PendingSnapshot = { document: structuredClone(document) }
      latest = snapshot
      scheduleSend()
      snapshot.writeId = accessDraft(() => draft.write(snapshot.document))
    },
    retry() {
      if (phase !== 'rejected' || closed) return
      phase = 'idle'
      void sendWhenReady()
    },
    reconcile(freshConfirmed: NoteDocument) {
      if (phase !== 'reconcile' || closed) return
      confirmed = structuredClone(freshConfirmed)
      phase = 'idle'
      void sendWhenReady()
    },
    close() {
      closed = true
      clearTimeout(timer)
    },
  }
}

export type DocumentTransfer = ReturnType<typeof createDocumentTransfer>
