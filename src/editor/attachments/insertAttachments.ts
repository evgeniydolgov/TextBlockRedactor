import type { Node } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { normalizeBlockIds } from '../identity/blockIdentity'
import type { HtmlPastePart } from '../image/parseHtmlPaste'
import type { LocalFile } from './uploadFeature'

export type InsertionPart = HtmlPastePart | LocalFile
export type InsertionTarget = { event: 'paste'; selection: Selection } | { event: 'drop'; position: number }

export function insertAttachments(
  view: EditorView,
  parts: readonly InsertionPart[],
  target: InsertionTarget,
  stageSources: (blockIds: readonly string[]) => () => void,
) {
  const { state } = view
  const { paragraph } = state.schema.nodes
  const $from = target.event === 'paste' ? target.selection.$from : state.doc.resolve(target.position)
  const $to = target.event === 'paste' ? target.selection.$to : $from
  const left = $from.parent.type === paragraph ? $from.parent : undefined
  const right = $to.parent.type === paragraph ? $to.parent : undefined
  const start = left ? $from.before() : $from.pos
  const end = right ? $to.after() : $to.pos
  const leading = left?.content.cut(0, $from.parentOffset)
  const trailing = right?.content.cut($to.parentOffset)

  const currentIds: string[] = []
  state.doc.forEach(node => currentIds.push(node.attrs.id))
  const attachmentCount = parts.filter(part => part.type !== 'text').length
  const ids = normalizeBlockIds([...currentIds, ...Array<null>(attachmentCount).fill(null)]).slice(currentIds.length)
  let nextAttachment = 0
  const inserted = parts.map<Node>(part => {
    if (part.type === 'text') {
      return paragraph.create(null, part.text ? state.schema.text(part.text) : undefined)
    }
    const props = part.type === 'file' ? { url: '', name: part.file.name } : { url: '' }
    return state.schema.nodes[part.type].create({ id: ids[nextAttachment++], props })
  })

  let keptLeftId = false
  if (left && inserted[0].type === paragraph) {
    inserted[0] = paragraph.create(left.attrs, leading?.append(inserted[0].content))
    keptLeftId = true
  } else if (left && leading?.size) {
    inserted.unshift(paragraph.create(left.attrs, leading))
    keptLeftId = true
  }

  const last = inserted.length - 1
  const afterInsertion = start + inserted.reduce((size, node) => size + node.nodeSize, 0)
  const cursor = afterInsertion - (inserted[last].isTextblock ? 1 : 0)
  if (right && trailing?.size) {
    if (inserted[last].type === paragraph) {
      const tail = inserted[last]
      const attrs = tail.attrs.id || (keptLeftId && left === right) ? tail.attrs : right.attrs
      inserted[last] = paragraph.create(attrs, tail.content.append(trailing))
    } else {
      inserted.push(paragraph.create(keptLeftId && left === right ? null : right.attrs, trailing))
    }
  }

  const transaction = state.tr.replaceWith(start, end, inserted)
  if (target.event === 'paste') {
    transaction.setMeta('paste', true)
    if (state.selection.eq(target.selection)) {
      transaction.setSelection(Selection.near(transaction.doc.resolve(cursor))).scrollIntoView()
    }
  }
  const rollback = stageSources(ids)
  try {
    view.dispatch(transaction.setMeta('uiEvent', target.event))
  } finally {
    if (!view.state.doc.children.some(node => node.attrs.id === ids[0])) rollback()
  }
}
