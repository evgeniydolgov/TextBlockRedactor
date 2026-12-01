import type { NoteDocument } from '../editor'
import { diffBlocks, type DeliverBlocks } from './diffBlocks'
import { createLocalDraftStore, type DraftStore } from './localDraftStore'

/** The transport may throw this only if the server definitely applied nothing. */
export class DeliveryRejected extends Error {}

export type TransferIssue = { kind: 'storage' | 'rejected' | 'reconcile'; error: unknown }

export type TransferOptions = {
  noteId: string
  confirmed: NoteDocument
  deliver: DeliverBlocks
  drafts?: DraftStore
  onIssue(issue: TransferIssue): void
}

export function createDocumentTransfer({
  noteId, confirmed: initial, deliver, drafts = createLocalDraftStore(), onIssue,
}: TransferOptions) {
  const draft = drafts.open(noteId)
  let confirmed = structuredClone(initial)
  let latest = confirmed
  let phase: 'idle' | 'sending' | 'rejected' | 'reconcile' = 'idle'
  let closed = false
  let timer: ReturnType<typeof setTimeout> | undefined

  function accessDraft(action: () => void) {
    try {
      action()
    } catch (error) {
      onIssue({ kind: 'storage', error })
    }
  }

  // An outstanding request and a running debounce each hold the next send.
  // Whichever finishes last calls this with the latest document and base.
  async function sendWhenReady(): Promise<void> {
    if (closed || phase !== 'idle' || timer !== undefined) return
    const sent = latest
    const change = diffBlocks(confirmed, sent)
    if (!change) {
      accessDraft(() => draft.clear())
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

    confirmed = sent
    phase = 'idle'
    if (latest === sent) {
      accessDraft(() => draft.clear())
    } else {
      void sendWhenReady()
    }
  }

  return {
    update(document: NoteDocument) {
      if (closed) return
      latest = structuredClone(document)
      clearTimeout(timer)
      timer = setTimeout(() => {
        timer = undefined
        void sendWhenReady()
      }, 1000)
      accessDraft(() => draft.write(latest))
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
