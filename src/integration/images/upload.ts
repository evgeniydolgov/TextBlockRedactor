import { readImageSourceUrl } from '../../editor/image/sourceUrl'
import type { EditorFileService, UploadImage, UploadImageFile } from './types'

async function fetchImageFile(sourceUrl: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const url = readImageSourceUrl(sourceUrl)
  if (!url) throw new Error('Неподдерживаемый адрес картинки.')

  const response = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' })
  if (!response.ok) throw new Error(`Не удалось скачать картинку: HTTP ${response.status}.`)
  const blob = await response.blob()
  if (!blob.size || !blob.type.startsWith('image/')) {
    throw new Error('Исходный адрес не вернул файл изображения.')
  }

  const name = new URL(url).pathname.split('/').pop() || 'image'
  return new File([blob], name, { type: blob.type })
}

export function createImageUploads(service: EditorFileService) {
  const file: UploadImageFile = async (file, { signal }) => {
    signal.throwIfAborted()
    // Keep an active slot until a request without transport-level cancellation settles.
    const { id } = await service.upload(file).result
    signal.throwIfAborted()
    if (typeof id !== 'string' || !id.trim()) throw new Error('Файловый сервис не вернул ID.')
    return id
  }
  const url: UploadImage = async (sourceUrl, options) => file(await fetchImageFile(sourceUrl, options.signal), options)
  return { file, url }
}
