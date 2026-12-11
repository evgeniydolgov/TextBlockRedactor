import type { Node } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { normalizeBlockIds } from './identity/blockIdentity'

export type FragmentPart = { type: 'text'; text: string } | { type: 'block'; create(id: string): Node }
export type InsertionTarget = { event: 'paste'; selection: Selection } | { event: 'paste' | 'drop'; position: number }

export function insertBlockFragment(
  view: EditorView,
  parts: readonly FragmentPart[],
  target: InsertionTarget,
  options: {
    stageSources?: (blockIds: readonly string[]) => () => void
    continueInParagraph?: boolean
  } = {},
) {
  const { state } = view
  const { paragraph } = state.schema.nodes
  const $from = 'position' in target ? state.doc.resolve(target.position) : target.selection.$from
  const $to = 'selection' in target ? target.selection.$to : $from
  if ([$from, $to].some(position => position.depth > 0 && position.parent.type !== paragraph)) return false
  const left = $from.parent.type === paragraph ? $from.parent : undefined
  const right = $to.parent.type === paragraph ? $to.parent : undefined
  const start = left ? $from.before() : $from.pos
  const end = right ? $to.after() : $to.pos
  const leading = left?.content.cut(0, $from.parentOffset)
  const trailing = right?.content.cut($to.parentOffset)

  const currentIds: string[] = []
  state.doc.forEach(node => currentIds.push(node.attrs.id))
  const blockCount = parts.filter(part => part.type === 'block').length
  const ids = normalizeBlockIds([...currentIds, ...Array<null>(blockCount).fill(null)]).slice(currentIds.length)
  let nextBlock = 0
  const inserted = parts.map<Node>(part => {
    if (part.type === 'text') {
      return paragraph.create(null, part.text ? state.schema.text(part.text) : undefined)
    }
    return part.create(ids[nextBlock++])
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
  if (options.continueInParagraph && end === state.doc.content.size && !inserted.at(-1)?.isTextblock) {
    inserted.push(paragraph.create())
  }

  const transaction = state.tr.replaceWith(start, end, inserted)
  if (target.event === 'paste') {
    transaction.setMeta('paste', true)
    if ('selection' in target && state.selection.eq(target.selection)) {
      const position = transaction.doc.resolve(cursor)
      const textSelection = options.continueInParagraph
        ? Selection.findFrom(position, 1, true) ?? Selection.findFrom(position, -1, true)
        : null
      transaction.setSelection(textSelection ?? Selection.near(position)).scrollIntoView()
    }
  }
  const rollback = options.stageSources?.(ids)
  let accepted: boolean
  try {
    view.dispatch(transaction.setMeta('uiEvent', target.event))
  } finally {
    accepted = view.state.doc.children.some(node => node.attrs.id === ids[0])
    if (!accepted) rollback?.()
  }
  return accepted
}
