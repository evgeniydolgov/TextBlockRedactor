export type ImageFileRecord = {
  version: 1
  base64: string
  name: string
  type: string
  lastModified: number
}

export async function encodeImageFile(file: File, signal: AbortSignal): Promise<ImageFileRecord> {
  signal.throwIfAborted()
  const reader = new FileReader()
  const abort = () => reader.abort()
  signal.addEventListener('abort', abort, { once: true })
  try {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      reader.addEventListener('loadend', () => {
        if (typeof reader.result === 'string') resolve(reader.result)
        else reject(reader.error ?? signal.reason)
      }, { once: true })
      reader.readAsDataURL(file)
    })
    signal.throwIfAborted()
    return {
      version: 1,
      base64: dataUrl.slice(dataUrl.indexOf(',') + 1),
      name: file.name,
      type: file.type,
      lastModified: file.lastModified,
    }
  } finally {
    signal.removeEventListener('abort', abort)
  }
}

export function decodeImageFile(value: string) {
  const record: Partial<ImageFileRecord> | null = JSON.parse(value)
  if (record?.version !== 1 || typeof record.base64 !== 'string' || !record.base64
    || typeof record.name !== 'string' || typeof record.type !== 'string' || !record.type.startsWith('image/')
    || typeof record.lastModified !== 'number' || !Number.isFinite(record.lastModified)) {
    throw new Error('Неверный формат сохранённого файла картинки.')
  }
  const bytes = Uint8Array.from(atob(record.base64), character => character.charCodeAt(0))
  if (!bytes.length) throw new Error('Сохранённый файл картинки пуст.')
  return new File([bytes], record.name, { type: record.type, lastModified: record.lastModified })
}
