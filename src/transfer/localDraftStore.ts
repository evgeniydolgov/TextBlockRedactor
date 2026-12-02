import { v4 as uuidv4, v7 as uuidv7 } from 'uuid'
import type { NoteDocument } from '../editor'
import { editorDocumentToNoteDocument } from '../integration/editorDocument'

type DraftRecord = { sessionId: string; document: NoteDocument }
type StoredDraft = DraftRecord & { writeId: string }

export type DraftStore = {
  open(noteId: string): { write(document: NoteDocument): void; clear(): void }
  read(noteId: string): DraftRecord[]
}

function draftKey(noteId: string) {
  return `text-block-redactor:draft:${encodeURIComponent(noteId)}`
}

function readStoredDraft(source: Storage, key: string): StoredDraft | undefined {
  const value = source.getItem(key)
  return value === null ? undefined : JSON.parse(value)
}

export function createLocalDraftStore(storage?: Storage): DraftStore {
  // Some browser settings make even reading the localStorage property throw.
  const getStorage = () => storage ?? globalThis.localStorage
  return {
    open(noteId) {
      const key = draftKey(noteId)
      const sessionId = uuidv7()
      let lastWriteId: string | undefined
      return {
        write(document) {
          lastWriteId = undefined
          const record: StoredDraft = { sessionId, writeId: uuidv4(), document }
          getStorage().setItem(key, JSON.stringify(record))
          lastWriteId = record.writeId
        },
        clear() {
          if (lastWriteId === undefined) return
          const source = getStorage()
          if (readStoredDraft(source, key)?.writeId === lastWriteId) source.removeItem(key)
        },
      }
    },
    read(noteId) {
      const current = readStoredDraft(getStorage(), draftKey(noteId))
      if (!current) return []

      const document = editorDocumentToNoteDocument({ document: current.document })
      return [{ sessionId: current.sessionId, document }]
    },
  }
}
