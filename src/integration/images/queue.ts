import type { ImagePasteFeature, ImageUploadStatus, ImageUploadView, PastedImageSource } from '../../editor/image/imagePasteFeature'
import type { NoteDocument } from '../../editor/model/noteDocument'
import { encodeImageFile } from './fileRecord'
import { createImageSourceStore } from './sourceStore'
import type { ImageSourceStorage, UploadImage, UploadImageFile } from './types'

type Source = { kind: 'url'; url: string } | { kind: 'file'; file: File }
type Attempt = { controller: AbortController; finished: boolean }
type Connection = {
  url?: UploadImage
  file?: UploadImageFile
  attempts: Map<string, Attempt>
}

const maxActiveUploads = 3

function imageUrls(document: NoteDocument) {
  const urls = new Map<string, string>()
  for (const block of document) {
    if (block.type === 'image') urls.set(block.id, block.props.url)
  }
  return urls
}

export function createImageQueue(noteId: string, initialContent: NoteDocument, storage?: ImageSourceStorage) {
  const store = createImageSourceStore(noteId, storage)
  const sources = new Map<string, Source>()
  const storedFiles = new Set<string>()
  const ready = new Set<string>()
  const views = new Map<string, ImageUploadView>()
  const listeners = new Set<() => void>()
  let latest = imageUrls(initialContent)
  let confirmed: Map<string, string> | undefined
  let connection: Connection | undefined
  let applyFileId: Parameters<ImagePasteFeature['attachEditor']>[0] | undefined
  let scheduled = false

  function setView(blockId: string, status?: ImageUploadStatus, storageError = views.get(blockId)?.storageError) {
    const previous = views.get(blockId)
    if (previous?.status === status && Boolean(previous?.storageError) === Boolean(storageError)) return
    if (status || storageError) views.set(blockId, { status, storageError })
    else views.delete(blockId)
    for (const listen of listeners) listen()
  }

  function register(blockId: string, source: Source) {
    sources.set(blockId, source)
    setView(blockId, 'waiting')
  }

  function forget(blockIds: readonly string[]) {
    const urls: PastedImageSource[] = []
    const files: string[] = []
    for (const blockId of blockIds) {
      const source = sources.get(blockId)
      if (source?.kind === 'url') urls.push({ blockId, sourceUrl: source.url })
      if (storedFiles.has(blockId)) files.push(blockId)
      sources.delete(blockId)
      ready.delete(blockId)
      setView(blockId, undefined, false)
    }
    try {
      store.removeUrls(urls)
    } catch {
      for (const { blockId } of urls) setView(blockId, undefined, true)
    }
    try {
      const failed = store.removeFiles(files)
      for (const blockId of files) {
        if (failed.has(blockId)) setView(blockId, undefined, true)
        else storedFiles.delete(blockId)
      }
    } catch {
      for (const blockId of files) setView(blockId, undefined, true)
    }
  }

  function isEligible(blockId: string) {
    return latest.get(blockId) === '' && confirmed?.get(blockId) === ''
  }

  function canStart(blockId: string, active: Connection) {
    const source = sources.get(blockId)
    return source && Boolean(active[source.kind]) && isEligible(blockId)
      && !active.attempts.has(blockId) && views.get(blockId)?.status !== 'error'
  }

  async function run(blockId: string, source: Source, active: Connection) {
    const attempt: Attempt = { controller: new AbortController(), finished: false }
    active.attempts.set(blockId, attempt)
    setView(blockId, 'uploading')
    const { signal } = attempt.controller
    const stillCurrent = () => connection === active && !signal.aborted && sources.get(blockId) === source && isEligible(blockId)
    try {
      const fileId = source.kind === 'file'
        ? await active.file?.(source.file, { signal })
        : await active.url?.(source.url, { signal })
      attempt.finished = true
      if (!stillCurrent()) return
      if (typeof fileId !== 'string' || !fileId.trim() || !applyFileId?.(blockId, fileId)) {
        setView(blockId, 'error')
      }
    } catch {
      if (stillCurrent()) setView(blockId, 'error')
    } finally {
      active.attempts.delete(blockId)
      if (connection === active) {
        if (views.get(blockId)?.status === 'uploading') {
          setView(blockId, latest.get(blockId) === '' && sources.has(blockId) ? 'waiting' : undefined)
        }
        schedule()
      }
    }
  }

  function schedule() {
    const active = connection
    if (!active) return
    for (const id of ready) {
      if (!canStart(id, active)) ready.delete(id)
    }
    for (const id of latest.keys()) {
      if (canStart(id, active)) ready.add(id)
    }
    if (scheduled || !applyFileId || !ready.size || active.attempts.size >= maxActiveUploads) return
    scheduled = true
    // Let editor attachment and effect replay settle before starting I/O.
    queueMicrotask(() => {
      scheduled = false
      if (connection !== active) {
        schedule()
        return
      }
      for (const id of ready) {
        if (!applyFileId || connection !== active || active.attempts.size >= maxActiveUploads) break
        ready.delete(id)
        const source = sources.get(id)
        if (source && canStart(id, active)) void run(id, source, active)
      }
    })
  }

  const feature: ImagePasteFeature = {
    stageSources(entries) {
      for (const { blockId, sourceUrl } of entries) register(blockId, { kind: 'url', url: sourceUrl })
      try {
        store.putUrls(entries)
      } catch {
        for (const { blockId } of entries) setView(blockId, 'waiting', true)
      }
      return () => forget(entries.map(({ blockId }) => blockId))
    },
    async prepareFiles(files, signal) {
      const active = connection
      if (!active?.file) throw new Error('Сессия загрузки картинок закрыта.')
      const prepared = await Promise.all(files.map(file => encodeImageFile(file, signal)))
      return blockIds => {
        signal.throwIfAborted()
        if (connection !== active) throw new Error('Сессия загрузки картинок закрыта.')
        const entries = blockIds.map((blockId, index) => ({ blockId, record: prepared[index] }))
        store.putFiles(entries)
        blockIds.forEach((blockId, index) => {
          storedFiles.add(blockId)
          register(blockId, { kind: 'file', file: files[index] })
        })
        return () => forget(blockIds)
      }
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
    const completed: string[] = []
    for (const blockId of new Set([...sources.keys(), ...storedFiles])) {
      if (confirmed.get(blockId) || (!confirmed.has(blockId) && !latest.has(blockId))) completed.push(blockId)
    }
    forget(completed)
  }

  function restoreSources() {
    function reportReadFailure() {
      for (const [blockId, url] of latest) {
        if (url === '') setView(blockId, views.get(blockId)?.status, true)
      }
    }

    try {
      for (const [blockId, url] of store.readUrls()) {
        if (!sources.has(blockId)) sources.set(blockId, { kind: 'url', url })
      }
    } catch {
      reportReadFailure()
    }
    try {
      for (const blockId of store.fileIds()) storedFiles.add(blockId)
    } catch {
      reportReadFailure()
    }
    for (const [blockId, url] of latest) {
      try {
        if (url !== '') {
          if (!storedFiles.has(blockId) && store.hasFile(blockId)) storedFiles.add(blockId)
          continue
        }
        if (!sources.has(blockId)) {
          const file = store.readFile(blockId)
          if (file) {
            storedFiles.add(blockId)
            sources.set(blockId, { kind: 'file', file })
          }
        }
        if (sources.has(blockId) && !views.get(blockId)?.status) setView(blockId, 'waiting')
      } catch {
        setView(blockId, views.get(blockId)?.status, true)
      }
    }
  }

  return {
    feature,
    connect(adapters: Pick<Connection, 'url' | 'file'>) {
      const active: Connection = { ...adapters, attempts: new Map() }
      connection = active
      restoreSources()
      discardCompleted()
      schedule()
      return () => {
        if (connection !== active) return
        connection = undefined
        ready.clear()
        for (const [blockId, attempt] of active.attempts) {
          if (!attempt.finished) attempt.controller.abort()
          if (latest.get(blockId) === '') setView(blockId, 'waiting')
        }
      }
    },
    update(document: NoteDocument) {
      latest = imageUrls(document)
      for (const [blockId, attempt] of connection?.attempts ?? []) {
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
