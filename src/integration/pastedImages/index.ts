import type { ImagePasteFeature, ImageUploadStatus, ImageUploadView, PastedImageSource } from '../../editor/image/imagePasteFeature'
import type { NoteDocument } from '../../editor/model/noteDocument'
import { createImageSourceStore } from './sourceStore'

export type UploadImage = (sourceUrl: string, options: { signal: AbortSignal }) => Promise<string>

type Attempt = { controller: AbortController; finished: boolean }

function imageUrls(document: NoteDocument) {
  const urls = new Map<string, string>()
  for (const block of document) {
    if (block.type === 'image') urls.set(block.id, block.props.url)
  }
  return urls
}

export function createPastedImageUpload(noteId: string, initialContent: NoteDocument) {
  const store = createImageSourceStore(noteId)
  const sources = new Map<string, string>()
  const attempts = new Map<string, Attempt>()
  const views = new Map<string, ImageUploadView>()
  const listeners = new Set<() => void>()
  let latest = imageUrls(initialContent)
  let confirmed: Map<string, string> | undefined
  let upload: UploadImage | undefined
  let applyFileId: Parameters<ImagePasteFeature['attachEditor']>[0] | undefined
  let scheduled = false

  function setView(blockId: string, status?: ImageUploadStatus, storageError = views.get(blockId)?.storageError) {
    const previous = views.get(blockId)
    if (previous?.status === status && Boolean(previous?.storageError) === Boolean(storageError)) return
    if (status || storageError) views.set(blockId, { status, storageError })
    else views.delete(blockId)
    for (const listen of listeners) listen()
  }

  function forget(entries: PastedImageSource[]) {
    if (!entries.length) return
    for (const { blockId } of entries) {
      sources.delete(blockId)
      setView(blockId, undefined, false)
    }
    try {
      store.remove(entries)
    } catch {
      for (const { blockId } of entries) setView(blockId, undefined, true)
    }
  }

  function isEligible(blockId: string) {
    return latest.get(blockId) === '' && confirmed?.get(blockId) === ''
  }

  async function run(blockId: string, sourceUrl: string, send: UploadImage) {
    const attempt: Attempt = { controller: new AbortController(), finished: false }
    attempts.set(blockId, attempt)
    setView(blockId, 'uploading')
    const { signal } = attempt.controller
    const stillCurrent = () => !signal.aborted && sources.get(blockId) === sourceUrl && isEligible(blockId)
    try {
      const fileId = await send(sourceUrl, { signal })
      attempt.finished = true
      if (!stillCurrent()) return
      if (typeof fileId !== 'string' || !fileId.trim() || !applyFileId?.(blockId, fileId)) {
        setView(blockId, 'error')
      }
    } catch {
      if (stillCurrent()) setView(blockId, 'error')
    } finally {
      attempts.delete(blockId)
      if (views.get(blockId)?.status === 'uploading') {
        setView(blockId, latest.get(blockId) === '' && sources.has(blockId) ? 'waiting' : undefined)
      }
      schedule()
    }
  }

  function schedule() {
    if (scheduled || !upload || !applyFileId) return
    scheduled = true
    // Let editor attachment and effect replay settle before starting I/O.
    queueMicrotask(() => {
      scheduled = false
      const send = upload
      if (!send || !applyFileId) return
      for (const [blockId, sourceUrl] of sources) {
        if (upload !== send || !applyFileId) break
        if (isEligible(blockId) && !attempts.has(blockId) && views.get(blockId)?.status !== 'error') {
          void run(blockId, sourceUrl, send)
        }
      }
    })
  }

  const feature: ImagePasteFeature = {
    stageSources(entries) {
      for (const { blockId, sourceUrl } of entries) {
        sources.set(blockId, sourceUrl)
        setView(blockId, 'waiting')
      }
      try {
        store.put(entries)
      } catch {
        for (const { blockId } of entries) setView(blockId, 'waiting', true)
      }
      return () => forget(entries)
    },
    attachEditor(updateFileId) {
      applyFileId = updateFileId
      schedule()
      return () => {
        if (applyFileId === updateFileId) applyFileId = undefined
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    getView: blockId => views.get(blockId),
    retry(blockId) {
      if (views.get(blockId)?.status !== 'error') return
      setView(blockId, 'waiting')
      schedule()
    },
  }

  function discardCompleted() {
    if (!confirmed) return
    const completed: PastedImageSource[] = []
    for (const [blockId, sourceUrl] of sources) {
      if (confirmed.get(blockId) || (!confirmed.has(blockId) && !latest.has(blockId))) {
        completed.push({ blockId, sourceUrl })
      }
    }
    forget(completed)
  }

  return {
    feature,
    connect(send: UploadImage) {
      upload = send
      try {
        for (const [blockId, sourceUrl] of store.read()) {
          if (!sources.has(blockId)) sources.set(blockId, sourceUrl)
          if (latest.get(blockId) === '' && !views.get(blockId)?.status) setView(blockId, 'waiting')
        }
      } catch {
        for (const [blockId, url] of latest) {
          if (url === '') setView(blockId, views.get(blockId)?.status, true)
        }
      }
      schedule()
      return () => {
        upload = undefined
        for (const [blockId, attempt] of attempts) {
          if (!attempt.finished) attempt.controller.abort()
          if (latest.get(blockId) === '') setView(blockId, 'waiting')
        }
      }
    },
    update(document: NoteDocument) {
      latest = imageUrls(document)
      for (const [blockId, attempt] of attempts) {
        if (latest.get(blockId) !== '' && !attempt.finished) attempt.controller.abort()
      }
      for (const blockId of sources.keys()) {
        if (latest.get(blockId) !== '') setView(blockId)
        else if (!views.get(blockId)?.status) setView(blockId, 'waiting')
      }
      schedule()
    },
    confirm(document: NoteDocument) {
      confirmed = imageUrls(document)
      discardCompleted()
      schedule()
    },
  }
}
