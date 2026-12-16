import type { AttachmentType, PastedImageSource, UploadFeature, UploadStatus, UploadView } from '../../editor/attachments/uploadFeature'
import { readAttachmentSourceUrl } from '../../editor/attachments/sourceUrl'
import type { NoteDocument } from '../../editor/model/noteDocument'
import type { EditorStorage } from '../../storage'
import { encodeLocalFile } from './fileRecord'
import { createSourceStore } from './sourceStore'
import type { UploadImage, UploadLocalFile } from './types'
import { sourceFileName } from './upload'

type Source = { kind: 'url'; type: AttachmentType; url: string } | { kind: 'file'; type: AttachmentType; file: File }
type UploadBlock = { type: AttachmentType; url: string }
type Attempt = { controller: AbortController; finished: boolean }
type Connection = {
  url?: UploadImage
  fileUrl?: UploadImage
  file?: UploadLocalFile
  attempts: Map<string, Attempt>
}

const maxActiveUploads = 3

function uploadBlocks(document: NoteDocument) {
  const blocks = new Map<string, UploadBlock>()
  for (const block of document) {
    if (block.type === 'image' || block.type === 'file') blocks.set(block.id, { type: block.type, url: block.props.url })
  }
  return blocks
}

function isPending(block: UploadBlock | undefined, source: Source | undefined) {
  return block?.url === '' && block.type === source?.type
}

function urlAdapter(connection: Connection, type: AttachmentType) {
  return type === 'image' ? connection.url : connection.fileUrl
}

export function createUploadQueue(noteId: string, initialContent: NoteDocument, storage: EditorStorage) {
  const store = createSourceStore(noteId, storage)
  const sources = new Map<string, Source>()
  const storedFiles = new Set<string>()
  const ready = new Set<string>()
  const views = new Map<string, UploadView>()
  const listeners = new Set<() => void>()
  let latest = uploadBlocks(initialContent)
  let confirmed: Map<string, UploadBlock> | undefined
  let connection: Connection | undefined
  let applyFileId: Parameters<UploadFeature['attachEditor']>[0] | undefined
  let scheduled = false

  function setView(blockId: string, status?: UploadStatus, storageError = views.get(blockId)?.storageError) {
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
    const urls: Array<PastedImageSource & { type: AttachmentType }> = []
    const files: string[] = []
    for (const blockId of blockIds) {
      const source = sources.get(blockId)
      if (source?.kind === 'url') urls.push({ blockId, sourceUrl: source.url, type: source.type })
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

  function isEligible(blockId: string, source: Source) {
    return isPending(latest.get(blockId), source) && isPending(confirmed?.get(blockId), source)
  }

  function canStart(blockId: string, active: Connection) {
    const source = sources.get(blockId)
    const send = source?.kind === 'url' ? urlAdapter(active, source.type) : active.file
    return source && Boolean(send) && isEligible(blockId, source)
      && !active.attempts.has(blockId) && views.get(blockId)?.status !== 'error'
  }

  async function run(blockId: string, source: Source, active: Connection) {
    const attempt: Attempt = { controller: new AbortController(), finished: false }
    active.attempts.set(blockId, attempt)
    setView(blockId, 'uploading')
    const { signal } = attempt.controller
    const stillCurrent = () => connection === active && !signal.aborted && sources.get(blockId) === source && isEligible(blockId, source)
    try {
      const fileId = source.kind === 'file'
        ? await active.file?.(source.file, { signal })
        : await urlAdapter(active, source.type)?.(source.url, { signal })
      attempt.finished = true
      if (!stillCurrent()) return
      const name = source.type === 'file'
        ? source.kind === 'file' ? source.file.name : sourceFileName(source.url, 'file')
        : undefined
      if (typeof fileId !== 'string' || !fileId.trim() || !applyFileId?.(source.type, blockId, fileId, name)) {
        setView(blockId, 'error')
      }
    } catch {
      if (stillCurrent()) setView(blockId, 'error')
    } finally {
      active.attempts.delete(blockId)
      if (connection === active) {
        if (views.get(blockId)?.status === 'uploading') {
          setView(blockId, isPending(latest.get(blockId), sources.get(blockId)) ? 'waiting' : undefined)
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

  function registerUrls(entries: PastedImageSource[]) {
    for (const { blockId, sourceUrl } of entries) register(blockId, { kind: 'url', type: 'image', url: sourceUrl })
  }

  const feature: Omit<UploadFeature, 'canAttachUrl'> = {
    stageSources(entries) {
      registerUrls(entries)
      try {
        store.putUrls(entries)
      } catch {
        for (const { blockId } of entries) setView(blockId, 'waiting', true)
      }
      return () => forget(entries.map(({ blockId }) => blockId))
    },
    async prepareFiles(files, signal) {
      const active = connection
      if (!active?.file) throw new Error('Сессия загрузки файлов закрыта.')
      const prepared = await Promise.all(files.map(({ file }) => encodeLocalFile(file, signal)))
      return (blockIds, urls) => {
        signal.throwIfAborted()
        if (connection !== active) throw new Error('Сессия загрузки файлов закрыта.')
        const entries = blockIds.map((blockId, index) => ({ blockId, record: prepared[index] }))
        store.putFiles(entries)
        blockIds.forEach((blockId, index) => {
          storedFiles.add(blockId)
          register(blockId, { kind: 'file', ...files[index] })
        })
        const rollback = () => forget([...blockIds, ...urls.map(({ blockId }) => blockId)])
        if (urls.length) {
          registerUrls(urls)
          try {
            store.putUrls(urls)
          } catch (error) {
            rollback()
            throw error
          }
        }
        return rollback
      }
    },
    async attachSource(type, blockId, input, signal) {
      const active = connection
      if (!active) throw new Error('Сессия загрузки файлов закрыта.')
      const checkTarget = () => {
        signal.throwIfAborted()
        const block = latest.get(blockId)
        if (connection !== active || !applyFileId ||
            block?.type !== type || block.url !== '' || sources.get(blockId)?.type === type) {
          throw new Error('Вложение больше недоступно для загрузки.')
        }
      }
      checkTarget()
      if (typeof input === 'string') {
        const url = readAttachmentSourceUrl(input)
        if (!url || !urlAdapter(active, type)) throw new Error('Не удалось использовать адрес вложения.')
        if (sources.has(blockId) || storedFiles.has(blockId)) forget([blockId])
        store.putUrls([{ blockId, sourceUrl: url, type }])
        register(blockId, { kind: 'url', type, url })
      } else {
        if (!active?.file) throw new Error('Выбор файла недоступен.')
        if (type === 'image' && (!input.size || !input.type.startsWith('image/'))) throw new Error('Выберите файл изображения.')
        const record = await encodeLocalFile(input, signal)
        checkTarget()
        if (sources.has(blockId) || storedFiles.has(blockId)) forget([blockId])
        store.putFiles([{ blockId, record: { ...record, target: type } }])
        storedFiles.add(blockId)
        register(blockId, { kind: 'file', type, file: input })
      }
      setView(blockId, 'waiting', false)
      schedule()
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
      const saved = confirmed.get(blockId)
      const current = latest.get(blockId)
      const source = sources.get(blockId)
      if (saved?.url || (!saved && !current) ||
          (source && saved && current?.type === saved.type && source.type !== saved.type)) {
        completed.push(blockId)
      }
    }
    forget(completed)
  }

  function restoreSources() {
    function reportReadFailure() {
      for (const [blockId, block] of latest) {
        if (block.url === '') setView(blockId, views.get(blockId)?.status, true)
      }
    }

    try {
      for (const [blockId, source] of store.readUrls()) {
        if (!sources.has(blockId)) sources.set(blockId, { kind: 'url', ...source })
      }
    } catch {
      reportReadFailure()
    }
    try {
      for (const blockId of store.fileIds()) storedFiles.add(blockId)
    } catch {
      reportReadFailure()
    }
    for (const [blockId, { url }] of latest) {
      try {
        if (url !== '') {
          if (!storedFiles.has(blockId) && store.hasFile(blockId)) storedFiles.add(blockId)
          continue
        }
        if (!sources.has(blockId)) {
          const local = store.readFile(blockId)
          if (local) {
            storedFiles.add(blockId)
            if (local.type === 'image' && !local.file.type.startsWith('image/')) {
              throw new Error('Сохранённый файл не соответствует типу блока.')
            }
            sources.set(blockId, { kind: 'file', ...local })
          }
        }
        if (isPending(latest.get(blockId), sources.get(blockId)) && !views.get(blockId)?.status) setView(blockId, 'waiting')
      } catch {
        setView(blockId, views.get(blockId)?.status, true)
      }
    }
  }

  return {
    feature,
    connect(adapters: Pick<Connection, 'url' | 'file' | 'fileUrl'>) {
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
          if (isPending(latest.get(blockId), sources.get(blockId))) setView(blockId, 'waiting')
        }
      }
    },
    update(document: NoteDocument) {
      latest = uploadBlocks(document)
      for (const [blockId, attempt] of connection?.attempts ?? []) {
        if (!isPending(latest.get(blockId), sources.get(blockId)) && !attempt.finished) attempt.controller.abort()
      }
      for (const [blockId, source] of sources) {
        if (!isPending(latest.get(blockId), source)) setView(blockId)
        else if (!views.get(blockId)?.status) setView(blockId, 'waiting')
      }
      schedule()
    },
    confirm(document: NoteDocument) {
      confirmed = uploadBlocks(document)
      discardCompleted()
      schedule()
    },
  }
}
