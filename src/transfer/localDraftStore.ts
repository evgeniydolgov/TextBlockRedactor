import { v7 as uuidv7 } from 'uuid'
import type { NoteDocument } from '../editor'
import { editorDocumentToNoteDocument } from '../integration/editorDocument'

export type DraftStore = {
  open(noteId: string): { write(document: NoteDocument): void; clear(): void }
  read(noteId: string): { sessionId: string; document: NoteDocument }[]
}

function notePrefix(noteId: string) {
  return `text-block-redactor:drafts:${encodeURIComponent(noteId)}:`
}

export function createLocalDraftStore(storage?: Storage): DraftStore {
  // Some browser settings make even reading the localStorage property throw.
  const getStorage = () => storage ?? globalThis.localStorage
  return {
    open(noteId) {
      const key = notePrefix(noteId) + uuidv7()
      return {
        write(document) { getStorage().setItem(key, JSON.stringify(document)) },
        clear() { getStorage().removeItem(key) },
      }
    },
    read(noteId) {
      const prefix = notePrefix(noteId)
      const records = []
      const source = getStorage()
      for (let index = 0; index < source.length; index++) {
        const key = source.key(index)
        if (!key?.startsWith(prefix)) continue
        const value = source.getItem(key)
        if (value !== null) {
          const document = editorDocumentToNoteDocument({ document: JSON.parse(value) })
          records.push({ sessionId: key.slice(prefix.length), document })
        }
      }
      return records
    },
  }
}
