import type { PastedImageSource } from '../../editor/image/imagePasteFeature'
import { readImageSourceUrl } from '../../editor/image/sourceUrl'

export function createImageSourceStore(noteId: string) {
  const key = `text-block-redactor:image-sources:${encodeURIComponent(noteId)}`

  function read(): Map<string, string> {
    const value = globalThis.localStorage.getItem(key)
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

  return {
    read,
    put(entries: PastedImageSource[]) {
      const sources = read()
      for (const { blockId, sourceUrl } of entries) sources.set(blockId, sourceUrl)
      globalThis.localStorage.setItem(key, JSON.stringify([...sources]))
    },
    remove(entries: PastedImageSource[]) {
      const sources = read()
      let changed = false
      for (const { blockId, sourceUrl } of entries) {
        if (sources.get(blockId) === sourceUrl) changed = sources.delete(blockId) || changed
      }
      if (!changed) return
      if (sources.size === 0) globalThis.localStorage.removeItem(key)
      else globalThis.localStorage.setItem(key, JSON.stringify([...sources]))
    },
  }
}
