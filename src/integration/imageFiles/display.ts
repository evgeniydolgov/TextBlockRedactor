import type { ImageFileSource } from '../../editor/image/imageSource'
import type { EditorFileService } from './types'

type Entry = { listeners: Set<() => void>; url?: string }

export function createImageFileSource(service: EditorFileService) {
  const entries = new Map<string, Entry>()
  let connected = false

  function release(fileId: string, entry: Entry) {
    entries.delete(fileId)
    if (entry.url) URL.revokeObjectURL(entry.url)
  }

  async function load(fileId: string, entry: Entry) {
    try {
      const blob = await service.download(fileId).result
      if (!connected || entries.get(fileId) !== entry) return
      if (!entry.listeners.size) {
        release(fileId, entry)
        return
      }
      entry.url = URL.createObjectURL(blob)
    } catch {
      return // The unresolved source keeps the image placeholder visible.
    }
    for (const listener of entry.listeners) listener()
  }

  const source: ImageFileSource = {
    subscribe(fileId, listener) {
      let entry = entries.get(fileId)
      if (!entry) {
        entry = { listeners: new Set([listener]) }
        entries.set(fileId, entry)
        void load(fileId, entry)
      } else {
        entry.listeners.add(listener)
      }
      const subscribed = entry
      return () => {
        subscribed.listeners.delete(listener)
        // Keep the entry across synchronous effect cleanup and reattachment.
        queueMicrotask(() => {
          if (!subscribed.listeners.size && entries.get(fileId) === subscribed) release(fileId, subscribed)
        })
      }
    },
    getSrc(fileId) {
      return connected ? entries.get(fileId)?.url : undefined
    },
  }

  return {
    source,
    connect() {
      connected = true
      return () => {
        connected = false
        queueMicrotask(() => {
          if (connected) return
          for (const [fileId, entry] of entries) release(fileId, entry)
        })
      }
    },
  }
}
