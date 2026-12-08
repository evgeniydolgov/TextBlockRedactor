import type { Slice } from '@tiptap/pm/model'
import type { SelectionBookmark, Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { useLayoutEffect, useState } from 'react'
import { parseHtmlPaste } from '../image/parseHtmlPaste'
import { getAttachmentDropPosition, isExternalFileDrag } from './attachmentDrop'
import { insertAttachments, type InsertionPart, type InsertionTarget } from './insertAttachments'
import type { LocalFile, PastedImageSource, UploadFeature } from './uploadFeature'

type PendingTarget =
  | { event: 'paste'; bookmark: SelectionBookmark; selected: Slice }
  | { event: 'drop'; position: number }

type PendingInsertion = {
  target: PendingTarget
  invalidated: boolean
  controller: AbortController
}

type PrepareFiles = NonNullable<UploadFeature['prepareFiles']>

function localFiles(transfer: DataTransfer): LocalFile[] {
  const items = Array.from(transfer.items ?? []).filter(item => item.kind === 'file')
  const entries = items.map(item => ({ item, directory: item.webkitGetAsEntry?.()?.isDirectory }))
  const fileList = Array.from(transfer.files ?? [])
  const files = fileList.length && !entries.some(entry => entry.directory) ? fileList : entries.flatMap(({ item, directory }) => {
    const file = directory ? null : item.getAsFile()
    return file ? [file] : []
  })
  return files.filter(file => file.size > 0).map(file => ({
    type: file.type.startsWith('image/') ? 'image' : 'file', file,
  }))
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

  async function insertFiles(view: EditorView, parts: readonly InsertionPart[], prepare: PrepareFiles, target: PendingTarget) {
    const sources = parts.filter(part => part.type !== 'text')
    const files = sources.filter(part => 'file' in part)
    const insertion = { target, invalidated: false, controller: new AbortController() }
    const { signal } = insertion.controller
    pending.add(insertion)
    try {
      const stage = await prepare(files, signal)
      if (signal.aborted || view.isDestroyed || !view.editable) return
      if (insertion.invalidated) {
        reportError(target.event === 'drop'
          ? 'Не удалось вставить файлы в точке сброса.'
          : 'Не удалось вставить файлы в исходное выделение.')
        return
      }
      pending.delete(insertion)
      const resolved: InsertionTarget = target.event === 'drop'
        ? target
        : { event: 'paste', selection: target.bookmark.resolve(view.state.doc) }
      insertAttachments(view, parts, resolved, ids => {
        const fileIds: string[] = []
        const urls: PastedImageSource[] = []
        sources.forEach((source, index) => {
          if ('file' in source) fileIds.push(ids[index])
          else urls.push({ blockId: ids[index], sourceUrl: source.sourceUrl })
        })
        return stage(fileIds, urls)
      })
    } catch {
      if (!signal.aborted && !view.isDestroyed) {
        reportError(files.some(part => part.type === 'file')
          ? 'Не удалось сохранить файлы для вставки.'
          : 'Не удалось сохранить файлы картинок для вставки.')
      }
    } finally {
      pending.delete(insertion)
    }
  }

  function paste(view: EditorView, event: ClipboardEvent, feature?: UploadFeature) {
    if (!feature || !view.editable || view.composing || !event.clipboardData) return false
    const clipboard = event.clipboardData
    const html = clipboard.getData('text/html')
    const parts = html ? parseHtmlPaste(html, view.dom.ownerDocument) : []
    const urls = parts.flatMap(part => part.type === 'image' ? [part.sourceUrl] : [])
    const mixedHtml = urls.length > 0 && parts.some(part => part.type === 'text' && part.text.trim())
    const files = feature.prepareFiles ? localFiles(clipboard).filter(part => !mixedHtml || part.type === 'file') : []

    if (files.length && feature.prepareFiles) {
      event.preventDefault()
      reportError()
      const { selection } = view.state
      void insertFiles(view, mixedHtml ? [...parts, ...files] : files, feature.prepareFiles, {
        event: 'paste', bookmark: selection.getBookmark(), selected: selection.content(),
      })
      return true
    }
    if (!urls.length) return false
    event.preventDefault()
    reportError()
    insertAttachments(view, parts, { event: 'paste', selection: view.state.selection }, ids => feature.stageSources(
      ids.map((blockId, index) => ({ blockId, sourceUrl: urls[index] })),
    ))
    return true
  }

  function dragover(view: EditorView, event: DragEvent, feature?: UploadFeature) {
    const transfer = event.dataTransfer
    if (!transfer || !isExternalFileDrag(view, transfer)) return false
    event.preventDefault()
    transfer.dropEffect = view.editable && feature?.prepareFiles ? 'copy' : 'none'
    return true
  }

  function drop(view: EditorView, event: DragEvent, feature?: UploadFeature) {
    const transfer = event.dataTransfer
    if (!transfer || !isExternalFileDrag(view, transfer, true)) return false
    event.preventDefault()
    if (!view.editable || !feature?.prepareFiles) return true
    const files = localFiles(transfer)
    if (!files.length) return true
    const position = getAttachmentDropPosition(view, event)
    if (position === undefined) return true
    reportError()
    void insertFiles(view, files, feature.prepareFiles, { event: 'drop', position })
    return true
  }

  return { paste, dragover, drop, map, cancel }
}

export function useAttachmentInsertion(feature?: UploadFeature) {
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
