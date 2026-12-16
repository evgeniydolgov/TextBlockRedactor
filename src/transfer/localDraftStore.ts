import { v4 as uuidv4, v7 as uuidv7 } from 'uuid'
import { normalizeNoteDocument, type NoteDocument } from '../editor/model/noteDocument'
import { browserStorage, readStorageItem, type EditorStorage } from '../storage'

type DraftRecord = { sessionId: string; document: NoteDocument; writeId: string }

export type DraftStore = {
  open(noteId: string): { write(document: NoteDocument): string; clear(expectedWriteId: string): void }
  read(noteId: string): DraftRecord[]
}

function draftKey(noteId: string) {
  return `text-block-redactor:draft:${encodeURIComponent(noteId)}`
}

function readStoredDraft(source: EditorStorage, key: string): DraftRecord | undefined {
  const value = readStorageItem(source, key)
  if (value === null) return undefined

  const record = JSON.parse(value)
  if (!record || typeof record.writeId !== 'string' || record.writeId.length === 0) {
    throw new Error('Invalid draft writeId')
  }
  return record
}

export function createLocalDraftStore(storage: EditorStorage = browserStorage): DraftStore {
  return {
    open(noteId) {
      const key = draftKey(noteId)
      const sessionId = uuidv7()
      return {
        write(document) {
          const record: DraftRecord = { sessionId, writeId: uuidv4(), document }
          storage.setItem(key, JSON.stringify(record))
          return record.writeId
        },
        clear(expectedWriteId) {
          if (readStoredDraft(storage, key)?.writeId === expectedWriteId) storage.removeItem(key)
        },
      }
    },
    read(noteId) {
      const current = readStoredDraft(storage, draftKey(noteId))
      if (!current) return []

      const document = normalizeNoteDocument(current.document)
      return [{ sessionId: current.sessionId, writeId: current.writeId, document }]
    },
  }
}
