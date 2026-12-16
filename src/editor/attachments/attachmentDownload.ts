import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'

export const AttachmentDownloadContext = createContext<((fileId: string) => Promise<Blob>) | undefined>(undefined)

function saveBlob(document: Document, blob: Blob, name: string) {
  const window = document.defaultView!
  const url = window.URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.hidden = true
  try {
    document.body.append(link)
    link.click()
  } finally {
    link.remove()
    window.setTimeout(() => window.URL.revokeObjectURL(url), 0)
  }
}

export function useAttachmentDownload(fileId: string) {
  const download = useContext(AttachmentDownloadContext)
  const request = useRef<object | null>(null)
  const [activity, setActivity] = useState<{ fileId: string; download: typeof download; status: 'pending' | 'error' }>()

  useLayoutEffect(() => {
    return () => { request.current = null }
  }, [download, fileId])

  async function start(document: Document, name: string) {
    if (!download || !fileId || request.current) return
    const current = {}
    request.current = current
    setActivity({ fileId, download, status: 'pending' })
    try {
      const blob = await download(fileId)
      if (request.current !== current) return
      saveBlob(document, blob, name)
      setActivity(undefined)
    } catch {
      if (request.current === current) setActivity({ fileId, download, status: 'error' })
    } finally {
      if (request.current === current) request.current = null
    }
  }

  const status = activity?.fileId === fileId && activity.download === download ? activity.status : undefined
  return { start, available: Boolean(download), status }
}
