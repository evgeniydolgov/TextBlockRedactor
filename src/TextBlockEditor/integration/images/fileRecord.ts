import type { AttachmentType } from '../../editor/attachments/uploadFeature'

export type LocalFileRecord = {
  version: 1
  base64: string
  name: string
  type: string
  lastModified: number
  target?: AttachmentType
}

export async function encodeLocalFile(file: File, signal: AbortSignal): Promise<LocalFileRecord> {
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

export function decodeLocalFile(value: string) {
  const record: Partial<LocalFileRecord> | null = JSON.parse(value)
  if (record?.version !== 1 || typeof record.base64 !== 'string'
    || typeof record.name !== 'string' || typeof record.type !== 'string'
    || (record.target !== undefined && record.target !== 'image' && record.target !== 'file')
    || typeof record.lastModified !== 'number' || !Number.isFinite(record.lastModified)) {
    throw new Error('Неверный формат сохранённого файла.')
  }
  const bytes = Uint8Array.from(atob(record.base64), character => character.charCodeAt(0))
  if (!bytes.length && record.target !== 'file') throw new Error('Сохранённый файл пуст.')
  return {
    file: new File([bytes], record.name, { type: record.type, lastModified: record.lastModified }),
    type: record.target ?? (record.type.startsWith('image/') ? 'image' : 'file'),
  } satisfies { file: File; type: AttachmentType }
}
