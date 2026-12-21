import type { Node } from '@tiptap/pm/model'
import { createContext, useContext, useSyncExternalStore } from 'react'
import type { AttachmentType, UploadFeature } from './uploadFeature'

type Preparation =
  | { type: AttachmentType; controller: AbortController }
  | { type: AttachmentType; source: File | string }

export function createAttachmentPreparation() {
  const entries = new Map<string, Preparation>()
  const listeners = new Set<() => void>()
  const notify = () => listeners.forEach(listener => listener())

  function remove(id: string, entry: Preparation) {
    entries.delete(id)
    if ('controller' in entry) entry.controller.abort()
    notify()
  }

  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    get: (id: string) => entries.get(id),
    async start(feature: UploadFeature, type: AttachmentType, id: string, source: File | string) {
      const current = entries.get(id)
      if (current && 'controller' in current) return
      const controller = new AbortController()
      const entry = { type, controller }
      entries.set(id, entry)
      notify()
      try {
        await feature.attachSource(type, id, source, controller.signal)
        if (entries.get(id) === entry) entries.delete(id)
      } catch {
        if (entries.get(id) === entry) entries.set(id, { type, source })
      } finally {
        notify()
      }
    },
    reconcile(doc: Node) {
      if (!entries.size) return
      const eligible = new Map<string, string>()
      doc.forEach(node => {
        if ((node.type.name === 'file' || node.type.name === 'image') && !node.attrs.props?.url) {
          eligible.set(node.attrs.id, node.type.name)
        }
      })
      for (const [id, entry] of entries) if (eligible.get(id) !== entry.type) remove(id, entry)
    },
    clear() {
      for (const [id, entry] of entries) remove(id, entry)
    },
  }
}

export const AttachmentPreparationContext = createContext<ReturnType<typeof createAttachmentPreparation> | null>(null)
const noSubscription = () => () => {}

export function useAttachmentPreparation(id: string) {
  const preparation = useContext(AttachmentPreparationContext)
  const entry = useSyncExternalStore(preparation?.subscribe ?? noSubscription, () => preparation?.get(id))
  return { preparation, entry }
}
