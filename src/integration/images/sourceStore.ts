import type { PastedImageSource } from '../../editor/attachments/uploadFeature'
import { readImageSourceUrl } from '../../editor/image/sourceUrl'
import { decodeLocalFile, type LocalFileRecord } from './fileRecord'
import type { ImageSourceStorage } from './types'

export function createSourceStore(noteId: string, storage?: ImageSourceStorage) {
  const note = encodeURIComponent(noteId)
  const urlKey = `text-block-redactor:image-sources:${note}`
  const indexKey = `text-block-redactor:image-file-index:${note}`
  const fileKey = (blockId: string) => `text-block-redactor:image-files:${note}:${encodeURIComponent(blockId)}`
  const getStorage = () => storage ?? globalThis.localStorage

  function readUrls(): Map<string, string> {
    const value = getStorage().getItem(urlKey)
    if (value === null) return new Map()
    const parsed: unknown = JSON.parse(value)
    if (!Array.isArray(parsed)) throw new Error('Неверный формат источников картинок.')

    const sources = new Map<string, string>()
    for (const entry of parsed) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string' || typeof entry[1] !== 'string') {
        throw new Error('Неверная запись источника картинки.')
      }
      const sourceUrl = readImageSourceUrl(entry[1])
      if (!sourceUrl) throw new Error('Неподдерживаемый адрес картинки.')
      sources.set(entry[0], sourceUrl)
    }
    return sources
  }

  function fileIds(): string[] {
    const value = getStorage().getItem(indexKey)
    if (value === null) return []
    const ids: unknown = JSON.parse(value)
    if (!Array.isArray(ids) || !ids.every(id => typeof id === 'string')) {
      throw new Error('Неверный список сохранённых файлов.')
    }
    return ids
  }

  function removeFiles(blockIds: readonly string[]) {
    if (!blockIds.length) return new Set<string>()
    const backend = getStorage()
    const failed = new Set<string>()
    for (const id of blockIds) {
      try {
        backend.removeItem(fileKey(id))
      } catch {
        failed.add(id)
      }
    }
    const removed = new Set(blockIds.filter(id => !failed.has(id)))
    const indexed = fileIds()
    const remaining = indexed.filter(id => !removed.has(id))
    if (!remaining.length && indexed.length) backend.removeItem(indexKey)
    else if (remaining.length !== indexed.length) backend.setItem(indexKey, JSON.stringify(remaining))
    return failed
  }

  return {
    readUrls,
    putUrls(entries: PastedImageSource[]) {
      const sources = readUrls()
      for (const { blockId, sourceUrl } of entries) sources.set(blockId, sourceUrl)
      getStorage().setItem(urlKey, JSON.stringify([...sources]))
    },
    removeUrls(entries: PastedImageSource[]) {
      if (!entries.length) return
      const sources = readUrls()
      let changed = false
      for (const { blockId, sourceUrl } of entries) {
        if (sources.get(blockId) === sourceUrl) changed = sources.delete(blockId) || changed
      }
      if (!changed) return
      if (sources.size === 0) getStorage().removeItem(urlKey)
      else getStorage().setItem(urlKey, JSON.stringify([...sources]))
    },
    fileIds,
    hasFile(blockId: string) {
      return getStorage().getItem(fileKey(blockId)) !== null
    },
    readFile(blockId: string) {
      const value = getStorage().getItem(fileKey(blockId))
      return value === null ? undefined : decodeLocalFile(value)
    },
    putFiles(entries: ReadonlyArray<{ blockId: string; record: LocalFileRecord }>) {
      const backend = getStorage()
      const ids = entries.map(({ blockId }) => blockId)
      const indexed = fileIds()
      try {
        // Записываем индекс первым, чтобы найти остатки партии после повторного открытия.
        backend.setItem(indexKey, JSON.stringify([...new Set([...indexed, ...ids])]))
        for (const { blockId, record } of entries) backend.setItem(fileKey(blockId), JSON.stringify(record))
      } catch (error) {
        try {
          removeFiles(ids)
        } catch {
          // Leave remaining index entries for cleanup the next time the note opens.
        }
        throw error
      }
    },
    removeFiles,
  }
}
