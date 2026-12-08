import type { Slice } from '@tiptap/pm/model'
import type { SelectionBookmark, Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { useLayoutEffect, useState } from 'react'
import type { ImagePasteFeature } from './imagePasteFeature'
import { getImageDropPosition, isExternalFileDrag } from './imageFileDrop'
import { insertImages, type ImageInsertionTarget } from './insertImages'
import { parseHtmlPaste } from './parseHtmlPaste'

type PendingTarget =
  | { event: 'paste'; bookmark: SelectionBookmark; selected: Slice }
  | { event: 'drop'; position: number }

type PendingInsertion = {
  target: PendingTarget
  invalidated: boolean
  controller: AbortController
}

type PrepareFiles = NonNullable<ImagePasteFeature['prepareFiles']>

function isImageType(type: string) {
  return type.startsWith('image/')
}

function imageFiles(transfer: DataTransfer) {
  return Array.from(transfer.files ?? []).filter(file => file.size > 0 && isImageType(file.type))
}

function createInsertionHandler(reportError: (message?: string) => void) {
  const pending = new Set<PendingInsertion>()

  function cancel() {
    for (const insertion of pending) insertion.controller.abort()
    pending.clear()
  }

  function map(transaction: Transaction) {
    if (!transaction.docChanged) return
    for (const insertion of pending) {
      const { target } = insertion
      if (target.event === 'drop') {
        const mapped = transaction.mapping.mapResult(target.position)
        target.position = mapped.pos
        insertion.invalidated ||= mapped.deletedAcross
      } else {
        const { from } = target.bookmark.resolve(transaction.before)
        target.bookmark = target.bookmark.map(transaction.mapping)
        insertion.invalidated ||= transaction.mapping.mapResult(from).deletedAcross
          || !target.bookmark.resolve(transaction.doc).content().eq(target.selected)
      }
    }
  }

  async function insertFiles(view: EditorView, files: File[], prepare: PrepareFiles, target: PendingTarget) {
    const insertion = { target, invalidated: false, controller: new AbortController() }
    const { signal } = insertion.controller
    pending.add(insertion)
    try {
      const stage = await prepare(files, signal)
      if (signal.aborted || view.isDestroyed) return
      if (insertion.invalidated) {
        reportError(target.event === 'drop'
          ? 'Не удалось вставить картинки в точке сброса.'
          : 'Не удалось вставить картинки в исходное выделение.')
        return
      }
      pending.delete(insertion)
      const resolved: ImageInsertionTarget = target.event === 'drop'
        ? target
        : { event: 'paste', selection: target.bookmark.resolve(view.state.doc) }
      insertImages(view, files.map(() => ({ type: 'image' })), resolved, stage)
    } catch {
      if (!signal.aborted && !view.isDestroyed) reportError('Не удалось сохранить файлы картинок для вставки.')
    } finally {
      pending.delete(insertion)
    }
  }

  function paste(view: EditorView, event: ClipboardEvent, feature?: ImagePasteFeature) {
    if (!feature || view.composing || !event.clipboardData) return false
    const clipboard = event.clipboardData
    const html = clipboard.getData('text/html')
    const parts = html ? parseHtmlPaste(html, view.dom.ownerDocument) : []
    const urls = parts.flatMap(part => part.type === 'image' ? [part.sourceUrl] : [])
    const mixedHtml = urls.length > 0 && parts.some(part => part.type === 'text' && part.text.trim())
    const files = feature.prepareFiles && !mixedHtml ? imageFiles(clipboard) : []

    if (files.length && feature.prepareFiles) {
      event.preventDefault()
      reportError()
      const { selection } = view.state
      void insertFiles(view, files, feature.prepareFiles, {
        event: 'paste', bookmark: selection.getBookmark(), selected: selection.content(),
      })
      return true
    }
    if (!urls.length) return false
    event.preventDefault()
    reportError()
    insertImages(view, parts, { event: 'paste', selection: view.state.selection }, ids => feature.stageSources(
      ids.map((blockId, index) => ({ blockId, sourceUrl: urls[index] })),
    ))
    return true
  }

  function dragover(view: EditorView, event: DragEvent, feature?: ImagePasteFeature) {
    const transfer = event.dataTransfer
    if (!transfer || !isExternalFileDrag(view, transfer)) return false
    event.preventDefault()
    const items = Array.from(transfer.items ?? []).filter(item => item.kind === 'file')
    const mayContainImages = !items.length || items.some(item => !item.type || isImageType(item.type))
    transfer.dropEffect = view.editable && feature?.prepareFiles && mayContainImages ? 'copy' : 'none'
    return true
  }

  function drop(view: EditorView, event: DragEvent, feature?: ImagePasteFeature) {
    const transfer = event.dataTransfer
    if (!transfer || !isExternalFileDrag(view, transfer, true)) return false
    event.preventDefault()
    if (!view.editable || !feature?.prepareFiles) return true
    const files = imageFiles(transfer)
    if (!files.length) return true
    const position = getImageDropPosition(view, event)
    if (position === undefined) return true
    reportError()
    void insertFiles(view, files, feature.prepareFiles, { event: 'drop', position })
    return true
  }

  return { paste, dragover, drop, map, cancel }
}

export function useImageInsertion(feature?: ImagePasteFeature) {
  const [error, setError] = useState<string>()
  const [handler] = useState(() => createInsertionHandler(setError))
  useLayoutEffect(() => handler.cancel, [handler, feature])
  return {
    events: {
      paste: (view: EditorView, event: ClipboardEvent) => handler.paste(view, event, feature),
      dragover: (view: EditorView, event: DragEvent) => handler.dragover(view, event, feature),
      drop: (view: EditorView, event: DragEvent) => handler.drop(view, event, feature),
    },
    map: handler.map,
    error,
  }
}
