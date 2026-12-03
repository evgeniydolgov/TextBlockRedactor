import { v4 as uuidv4, v7 as uuidv7 } from 'uuid'
import type { NoteDocument } from '../editor'
import { blocksToNoteDocument } from '../integration/blocksToNoteDocument'

type DraftRecord = { sessionId: string; document: NoteDocument; writeId: string }

export type DraftStore = {
  open(noteId: string): { write(document: NoteDocument): string; clear(expectedWriteId: string): void }
  read(noteId: string): DraftRecord[]
}

function draftKey(noteId: string) {
  return `text-block-redactor:draft:${encodeURIComponent(noteId)}`
}

function readStoredDraft(source: Storage, key: string): DraftRecord | undefined {
  const value = source.getItem(key)
  if (value === null) return undefined

  const record = JSON.parse(value)
  if (!record || typeof record.writeId !== 'string' || record.writeId.length === 0) {
    throw new Error('Invalid draft writeId')
  }
  return record
}

export function createLocalDraftStore(storage?: Storage): DraftStore {
  // Some browser settings make even reading the localStorage property throw.
  const getStorage = () => storage ?? globalThis.localStorage
  return {
    open(noteId) {
      const key = draftKey(noteId)
      const sessionId = uuidv7()
      return {
        write(document) {
          const record: DraftRecord = { sessionId, writeId: uuidv4(), document }
          getStorage().setItem(key, JSON.stringify(record))
          return record.writeId
        },
        clear(expectedWriteId) {
          const source = getStorage()
          if (readStoredDraft(source, key)?.writeId === expectedWriteId) source.removeItem(key)
        },
      }
    },
    read(noteId) {
      const current = readStoredDraft(getStorage(), draftKey(noteId))
      if (!current) return []

      const document = blocksToNoteDocument(current.document)
      return [{ sessionId: current.sessionId, writeId: current.writeId, document }]
    },
  }
}
