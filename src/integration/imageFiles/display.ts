import type { ImageFileSnapshot, ImageFileSource } from '../../editor/image/imageSource'
import type { EditorFileService } from './types'

type Entry = { listeners: Set<() => void>; snapshot: ImageFileSnapshot }

const loading: ImageFileSnapshot = { status: 'loading' }

export function createImageFileSource(service: EditorFileService) {
  const entries = new Map<string, Entry>()
  let connected = false

  function release(fileId: string, entry: Entry) {
    entries.delete(fileId)
    if (entry.snapshot.status === 'ready') URL.revokeObjectURL(entry.snapshot.src)
  }

  async function load(fileId: string, entry: Entry) {
    const isCurrent = () => connected && entries.get(fileId) === entry && entry.listeners.size > 0
    try {
      const blob = await service.download(fileId).result
      if (!isCurrent()) return
      entry.snapshot = { status: 'ready', src: URL.createObjectURL(blob) }
    } catch {
      if (!isCurrent()) return
      entry.snapshot = { status: 'error' }
    }
    for (const listener of entry.listeners) listener()
  }

  const source: ImageFileSource = {
    subscribe(fileId, listener) {
      let entry = entries.get(fileId)
      if (!entry) {
        entry = { listeners: new Set([listener]), snapshot: loading }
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
    getSnapshot(fileId) {
      return (connected ? entries.get(fileId)?.snapshot : undefined) ?? loading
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
