import type { Slice } from '@tiptap/pm/model'
import type { SelectionBookmark, Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { useLayoutEffect, useState } from 'react'
import type { ImagePasteFeature } from './imagePasteFeature'
import { insertImagePaste } from './insertImagePaste'
import { parseHtmlPaste } from './parseHtmlPaste'

type PendingPaste = {
  bookmark: SelectionBookmark
  selected: Slice
  replaced: boolean
  controller: AbortController
}

function createPasteHandler(reportError: (message?: string) => void) {
  const pending = new Set<PendingPaste>()

  function cancel() {
    for (const paste of pending) paste.controller.abort()
    pending.clear()
  }

  function map(transaction: Transaction) {
    if (!transaction.docChanged) return
    for (const paste of pending) {
      const { from } = paste.bookmark.resolve(transaction.before)
      paste.bookmark = paste.bookmark.map(transaction.mapping)
      paste.replaced ||= transaction.mapping.mapResult(from).deletedAcross
        || !paste.bookmark.resolve(transaction.doc).content().eq(paste.selected)
    }
  }

  async function insertFiles(view: EditorView, files: File[], prepare: NonNullable<ImagePasteFeature['prepareFiles']>) {
    const { selection } = view.state
    const paste: PendingPaste = {
      bookmark: selection.getBookmark(),
      selected: selection.content(),
      replaced: false,
      controller: new AbortController(),
    }
    const { signal } = paste.controller
    pending.add(paste)
    try {
      const stage = await prepare(files, signal)
      if (signal.aborted || view.isDestroyed) return
      if (paste.replaced) {
        reportError('Не удалось вставить картинки в исходное выделение.')
        return
      }
      pending.delete(paste)
      const target = paste.bookmark.resolve(view.state.doc)
      insertImagePaste(view, files.map(() => ({ type: 'image' })), target, stage)
    } catch {
      if (!signal.aborted && !view.isDestroyed) reportError('Не удалось сохранить файлы картинок для вставки.')
    } finally {
      pending.delete(paste)
    }
  }

  function handle(view: EditorView, event: ClipboardEvent, feature?: ImagePasteFeature) {
    if (!feature || view.composing || !event.clipboardData) return false
    const clipboard = event.clipboardData
    const html = clipboard.getData('text/html')
    const parts = html ? parseHtmlPaste(html, view.dom.ownerDocument) : []
    const urls = parts.flatMap(part => part.type === 'image' ? [part.sourceUrl] : [])
    const mixedHtml = urls.length > 0 && parts.some(part => part.type === 'text' && part.text.trim())
    const files = feature.prepareFiles && !mixedHtml
      ? Array.from(clipboard.files ?? []).filter(file => file.size > 0 && file.type.startsWith('image/'))
      : []

    if (files.length && feature.prepareFiles) {
      event.preventDefault()
      reportError()
      void insertFiles(view, files, feature.prepareFiles)
      return true
    }
    if (!urls.length) return false
    event.preventDefault()
    reportError()
    insertImagePaste(view, parts, view.state.selection, ids => feature.stageSources(
      ids.map((blockId, index) => ({ blockId, sourceUrl: urls[index] })),
    ))
    return true
  }

  return { handle, map, cancel }
}

export function useImagePaste(feature?: ImagePasteFeature) {
  const [error, setError] = useState<string>()
  const [handler] = useState(() => createPasteHandler(setError))
  useLayoutEffect(() => handler.cancel, [handler, feature])
  return {
    handle: (view: EditorView, event: ClipboardEvent) => handler.handle(view, event, feature),
    map: handler.map,
    error,
  }
}
