import { Extension } from '@tiptap/core'
import { isHistoryTransaction } from '@tiptap/pm/history'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { v7 } from 'uuid'
import { characterCount, MAX_BLOCK_LENGTH, MAX_NOTE_LENGTH, safeTextPrefix } from './model'
import styles from './notice.module.css'

const noticeKey = new PluginKey<DecorationSet>('contentLimitNotice')
const timers = new WeakMap<EditorView, ReturnType<typeof setTimeout>>()
const notifications = new WeakMap<EditorView, (message: string) => void>()

export function reportTextLimit(view: EditorView) {
  notifications.get(view)?.(view.state.selection.$from.parent.type.name === 'tableCellText'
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
        filterTransaction(tr, state) {
          if (!tr.docChanged) return true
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
          state.doc.forEach((node, position) => {
            if (!node.isTextblock || node.textContent.length <= MAX_BLOCK_LENGTH) return
            const old = prior.get(node.attrs.id)
            if (old && old.textContent.length > MAX_BLOCK_LENGTH && node.textContent.length <= old.textContent.length) return
            let rest = node.textContent
            let offset = tr.mapping.map(position, 1) + 1
            while (rest.length > MAX_BLOCK_LENGTH) {
              const length = splitPoint(rest)
              const props = { ...node.attrs.props }
              if (node.type.name === 'checkListItem') props.checked = false
              if (node.type.name === 'numberedListItem') delete props.start
              const attrs = { ...node.attrs, id: v7(), ...(node.attrs.props || node.type.name === 'checkListItem' ? { props } : {}) }
              tr.split(offset + length, 1, [{ type: node.type, attrs }])
              offset += length + 2
              rest = rest.slice(length)
            }
          })
          return tr.docChanged ? tr : null
        },
      }),
    ]
  },
})
