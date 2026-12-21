import type { Slice } from '@tiptap/pm/model'
import { TextSelection, type SelectionBookmark, type Transaction } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { useLayoutEffect, useState } from 'react'
import { parseHtmlPaste } from '../image/parseHtmlPaste'
import { getAttachmentDropTarget, isExternalFileDrag } from './attachmentDrop'
import { afterBlockTarget, resolveAfterBlock, type AfterBlockTarget } from './attachmentTarget'
import { insertAttachments, type InsertionPart, type InsertionTarget } from './insertAttachments'
import { localFiles } from './localFiles'
import type { PastedImageSource, UploadFeature } from './uploadFeature'

type PendingTarget =
  | { event: 'paste'; bookmark: SelectionBookmark; selected: Slice }
  | { event: 'drop'; position: number }
  | { event: 'drop'; atEnd: true }
  | ({ event: 'paste' | 'drop' } & AfterBlockTarget)

type PendingInsertion = {
  target: PendingTarget
  invalidated: boolean
  controller: AbortController
}

type PrepareFiles = NonNullable<UploadFeature['prepareFiles']>
type PasteBeforeAttachments = (hasFilesAfterBlock: boolean) => boolean

function resolveTarget(view: EditorView, target: PendingTarget): InsertionTarget | undefined {
  if ('atEnd' in target) {
    const { doc } = view.state
    const last = doc.lastChild
    const position = last?.type.name === 'paragraph' && last.content.size === 0
      ? doc.content.size - 1 : doc.content.size
    return { event: 'drop', position }
  }
  if ('afterBlockId' in target) {
    const position = resolveAfterBlock(view.state.doc, target)
    if (position !== undefined) return { event: target.event, position }
    return undefined
  }
  return target.event === 'drop' ? target : { event: 'paste', selection: target.bookmark.resolve(view.state.doc) }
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
      if ('afterBlockId' in target || 'atEnd' in target) continue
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
      const resolved = insertion.invalidated ? undefined : resolveTarget(view, target)
      if (!resolved) {
        reportError(target.event === 'drop'
          ? 'Не удалось вставить файлы в точке сброса.'
          : 'afterBlockId' in target
            ? 'Не удалось вставить файлы после исходного блока.'
            : 'Не удалось вставить файлы в исходное выделение.')
        return
      }
      pending.delete(insertion)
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

  function paste(view: EditorView, event: ClipboardEvent, beforeAttachments: PasteBeforeAttachments, feature?: UploadFeature) {
    if (!feature || !view.editable || view.composing || !event.clipboardData) return beforeAttachments(false)
    const clipboard = event.clipboardData
    const html = clipboard.getData('text/html')
    const parts = html ? parseHtmlPaste(html, view.dom.ownerDocument) : []
    const urls = parts.flatMap(part => part.type === 'image' ? [part.sourceUrl] : [])
    const mixedHtml = urls.length > 0 && parts.some(part => part.type === 'text' && part.text.trim())
    const files = feature.prepareFiles ? localFiles(clipboard).filter(part => !mixedHtml || part.type === 'file') : []
    const { selection } = view.state
    const target = files.length && !mixedHtml && selection instanceof TextSelection && selection.$from.sameParent(selection.$to)
      ? afterBlockTarget(selection.$from)
      : undefined
    if (beforeAttachments(target !== undefined)) return true

    if (files.length && feature.prepareFiles) {
      event.preventDefault()
      reportError()
      const pendingTarget: PendingTarget = target ? { event: 'paste', ...target } : {
        event: 'paste', bookmark: selection.getBookmark(), selected: selection.content(),
      }
      void insertFiles(view, mixedHtml ? [...parts, ...files] : files, feature.prepareFiles, pendingTarget)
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

  function drop(view: EditorView, event: DragEvent, feature?: UploadFeature, atEnd = false) {
    const transfer = event.dataTransfer
    if (!transfer || !isExternalFileDrag(view, transfer, true)) return false
    event.preventDefault()
    if (!view.editable || !feature?.prepareFiles) return true
    const files = localFiles(transfer)
    if (!files.length) return true
    const target = atEnd ? { atEnd: true as const } : getAttachmentDropTarget(view, event)
    if (!target) return true
    reportError()
    void insertFiles(view, files, feature.prepareFiles, { event: 'drop', ...target })
    return true
  }

  return { paste, dragover, drop, map, cancel }
}

export function useAttachmentInsertion(feature?: UploadFeature, editable = true) {
  const [error, setError] = useState<string>()
  const [handler] = useState(() => createInsertionHandler(setError))
  useLayoutEffect(() => handler.cancel, [handler, feature, editable])
  return {
    paste: (view: EditorView, event: ClipboardEvent, beforeAttachments: PasteBeforeAttachments) =>
      handler.paste(view, event, beforeAttachments, feature),
    events: {
      dragover: (view: EditorView, event: DragEvent) => handler.dragover(view, event, feature),
      drop: (view: EditorView, event: DragEvent) => handler.drop(view, event, feature),
    },
    dropAtEnd: (view: EditorView, event: DragEvent) => handler.drop(view, event, feature, true),
    map: handler.map,
    error,
  }
}
