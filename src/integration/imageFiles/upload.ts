import { readImageSourceUrl } from '../../editor/image/sourceUrl'
import type { UploadImage } from '../pastedImages'
import type { EditorFileService } from './types'

async function waitForUpload(result: PromiseLike<{ id: string }>, signal: AbortSignal) {
  let cancel: () => void = () => {}
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
    if (signal.aborted) cancel()
  })
  try {
    return await Promise.race([result, cancelled])
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

export function createImageUpload(service: EditorFileService): UploadImage {
  return async (sourceUrl, { signal }) => {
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
    const file = new File([blob], name, { type: blob.type })
    signal.throwIfAborted()

    const { id } = await waitForUpload(service.upload(file).result, signal)
    signal.throwIfAborted()
    if (typeof id !== 'string' || !id.trim()) throw new Error('Файловый сервис не вернул ID.')
    return id
  }
}
