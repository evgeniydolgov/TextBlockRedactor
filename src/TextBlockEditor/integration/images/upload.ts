import { readAttachmentSourceUrl } from '../../editor/attachments/sourceUrl'
import type { AttachmentType } from '../../editor/attachments/uploadFeature'
import type { EditorFileService, UploadImage, UploadLocalFile } from './types'

export function sourceFileName(url: string, fallback: string) {
  const name = new URL(url).pathname.split('/').pop() || fallback
  try {
    return decodeURIComponent(name)
  } catch {
    return name
  }
}

async function fetchSourceFile(type: AttachmentType, sourceUrl: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const url = readAttachmentSourceUrl(sourceUrl)
  if (!url) throw new Error('Неподдерживаемый адрес вложения.')

  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!response.ok) throw new Error(`Не удалось получить вложение: HTTP ${response.status}.`)
  const blob = await response.blob()
  if (type === 'image' && (!blob.size || !blob.type.startsWith('image/'))) {
    throw new Error('Исходный адрес не вернул файл изображения.')
  }

  const name = type === 'file' ? sourceFileName(url, 'file') : new URL(url).pathname.split('/').pop() || 'image'
  return new File([blob], name, { type: blob.type })
}

export function createFileUploads(service: EditorFileService) {
  const file: UploadLocalFile = async (file, { signal }) => {
    signal.throwIfAborted()
    // Keep an active slot until a request without transport-level cancellation settles.
    const { id } = await service.upload(file).result
    signal.throwIfAborted()
    if (typeof id !== 'string' || !id.trim()) throw new Error('Файловый сервис не вернул ID.')
    return id
  }
  const byUrl = (type: AttachmentType): UploadImage =>
    async (sourceUrl, options) => file(await fetchSourceFile(type, sourceUrl, options.signal), options)
  return { file, url: byUrl('image'), fileUrl: byUrl('file') }
}
