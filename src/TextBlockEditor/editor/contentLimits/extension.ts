import { Extension } from '@tiptap/core'
import { isHistoryTransaction } from '@tiptap/pm/history'
import { Plugin, PluginKey, TextSelection, type Transaction } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { v7 } from 'uuid'
import { characterCount, MAX_BLOCK_LENGTH, MAX_NOTE_LENGTH, safeTextPrefix } from './model'
import styles from './notice.module.css'
import { tableCommand } from '../table/transaction'

const noticeKey = new PluginKey<DecorationSet>('contentLimitNotice')
const continuationKey = new PluginKey<ReadonlyMap<string, ReadonlySet<string>>>('contentLimitContinuations')
type Continuation = readonly [source: string, target: string]
const timers = new WeakMap<EditorView, ReturnType<typeof setTimeout>>()
const notifications = new WeakMap<EditorView, (message: string) => void>()

export function reportTextLimit(view: EditorView, cell = view.state.selection.$from.parent.type.name === 'tableCellText') {
  notifications.get(view)?.(cell
    ? 'Достигнут лимит текста' : 'Достигнут лимит заметки')
}

export function showTableLimit(view: EditorView) {
  view.dispatch(view.state.tr.setMeta(noticeKey, true).setMeta('addToHistory', false))
  clearTimeout(timers.get(view))
  timers.set(view, setTimeout(() => {
    if (!view.isDestroyed) view.dispatch(view.state.tr.setMeta(noticeKey, false).setMeta('addToHistory', false))
  }, 3000))
}

function splitPoint(text: string) {
  const prefix = safeTextPrefix(text, MAX_BLOCK_LENGTH)
  if (/\s/u.test(text[prefix.length] ?? '') || /\s/u.test(prefix.at(-1) ?? '')) return prefix.length
  for (let index = prefix.length - 1; index >= 0; index--) {
    if (/\s/u.test(prefix[index])) return index + 1
  }
  return prefix.length
}

function prependOverflow(tr: Transaction, start: number, cut: number, end: number) {
  const source = tr.doc.nodeAt(start - 1)!
  const overflow = source.content.cut(cut - start)
  const selection = tr.selection
  const step = tr.mapping.maps.length
  tr.delete(cut, end)
  const destination = cut + 2
  tr.insert(destination, overflow)
  if (selection instanceof TextSelection) {
    const map = (position: number) => position > cut && position <= end
      ? destination + position - cut
      : tr.mapping.slice(step).map(position)
    tr.setSelection(TextSelection.create(tr.doc, map(selection.anchor), map(selection.head)))
  }
}

export const ContentLimits = Extension.create<{ notify: (message: string) => void }>({
  name: 'contentLimits',
  priority: 1100,
  addOptions: () => ({ notify: () => {} }),
  addProseMirrorPlugins() {
    const notify = this.options.notify
    return [
      new Plugin({
        key: noticeKey,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, previous) {
            const show = tr.getMeta(noticeKey)
            if (show === true) return DecorationSet.create(tr.doc, [
              Decoration.widget(tr.selection.from, () => {
                const element = document.createElement('span')
                element.className = styles.notice
                element.setAttribute('role', 'status')
                element.textContent = 'Таблица превышает допустимый размер'
                return element
              }),
            ])
            return show === false || tr.docChanged || tr.selectionSet ? DecorationSet.empty : previous
          },
        },
        props: { decorations: state => noticeKey.getState(state) },
        view: view => {
          notifications.set(view, notify)
          return { destroy: () => {
            clearTimeout(timers.get(view))
            notifications.delete(view)
          } }
        },
      }),
      new Plugin({
        key: continuationKey,
        state: {
          init: () => new Map<string, ReadonlySet<string>>(),
          apply(tr, previous) {
            const added: Continuation[] | undefined = tr.getMeta(continuationKey)
            if (!added?.length) return previous
            const next = new Map(previous)
            for (const [source, target] of added) {
              next.set(source, new Set([...(next.get(source) ?? []), target]))
            }
            return next
          },
        },
        filterTransaction(tr, state) {
          if (!tr.docChanged) return true
          if (isHistoryTransaction(tr)) return true
          const before = characterCount(state.doc)
          const after = characterCount(tr.doc)
          if (after > Math.max(before, MAX_NOTE_LENGTH)) {
            notify('Достигнут лимит заметки')
            return false
          }
          const priorTables = new Map(state.doc.children.filter(node => node.type.name === 'table').map(node => [node.attrs.id, node]))
          for (const table of tr.doc.children.filter(node => node.type.name === 'table')) {
            const prior = priorTables.get(table.attrs.id)
            if (table === prior) continue
            // A structural command can move an existing oversized cell to another index.
            if (prior && tr.getMeta(tableCommand) === table.attrs.id) {
              const oversized = new Map<string, number>()
              for (const row of prior.children) for (const cell of row.children) {
                if (cell.textContent.length > MAX_BLOCK_LENGTH) {
                  oversized.set(cell.textContent, (oversized.get(cell.textContent) ?? 0) + 1)
                }
              }
              for (const row of table.children) for (const cell of row.children) {
                if (cell.textContent.length <= MAX_BLOCK_LENGTH) continue
                const count = oversized.get(cell.textContent) ?? 0
                if (!count) { notify('Достигнут лимит ячейки'); return false }
                oversized.set(cell.textContent, count - 1)
              }
              continue
            }
            for (let row = 0; row < table.childCount; row++) {
              const priorRow = prior?.maybeChild(row)
              if (table.child(row) === priorRow) continue
              for (let col = 0; col < table.child(row).childCount; col++) {
                const current = table.child(row).child(col)
                const previous = priorRow?.maybeChild(col)
                if (current === previous) continue
                const old = previous?.textContent.length ?? 0
                if (current.textContent.length > Math.max(old, MAX_BLOCK_LENGTH)) {
                  notify('Достигнут лимит ячейки')
                  return false
                }
              }
            }
          }
          if (after === MAX_NOTE_LENGTH && before < after) notify('Достигнут лимит заметки')
          return true
        },
        appendTransaction(transactions, oldState, state) {
          if (!transactions.some(tr => tr.docChanged) || transactions.some(isHistoryTransaction)) return null
          const prior = new Map(oldState.doc.children.map(node => [node.attrs.id, node]))
          const tr = state.tr
          const known = continuationKey.getState(state)!
          const added: Continuation[] = []
          const isContinuation = (source: string, target: string) =>
            known.get(source)?.has(target) || added.some(([from, to]) => from === source && to === target)
          state.doc.forEach((node, position) => {
            const old = prior.get(node.attrs.id)
            if (old === node || !node.isTextblock) return
            let rest = node.textContent
            if (rest.length <= MAX_BLOCK_LENGTH) return
            if (old && old.textContent.length > MAX_BLOCK_LENGTH && rest.length <= old.textContent.length) return
            let offset = tr.mapping.map(position, 1) + 1
            let sourceId: string = node.attrs.id
            if (!sourceId) {
              sourceId = v7()
              tr.setNodeAttribute(offset - 1, 'id', sourceId)
            }
            while (rest.length > MAX_BLOCK_LENGTH) {
              const length = splitPoint(rest)
              const end = offset + rest.length
              const following = tr.doc.nodeAt(end + 1)
              const continuation = following?.type === node.type &&
                isContinuation(sourceId, following.attrs.id) ? following : undefined
              if (continuation && rest.length - length + continuation.textContent.length <= MAX_BLOCK_LENGTH) {
                prependOverflow(tr, offset, offset + length, end)
                break
              }
              const props = { ...node.attrs.props }
              if (node.type.name === 'checkListItem') props.checked = false
              if (node.type.name === 'numberedListItem') delete props.start
              const attrs = { ...node.attrs, id: v7(), ...(node.attrs.props || node.type.name === 'checkListItem' ? { props } : {}) }
              tr.split(offset + length, 1, [{ type: node.type, attrs }])
              added.push([sourceId, attrs.id])
              if (continuation) added.push([attrs.id, continuation.attrs.id])
              sourceId = attrs.id
              offset += length + 2
              rest = rest.slice(length)
            }
          })
          return tr.docChanged ? tr.setMeta(continuationKey, added) : null
        },
      }),
    ]
  },
})
