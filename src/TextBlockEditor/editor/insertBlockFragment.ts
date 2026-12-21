import type { Node, ResolvedPos } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { normalizeBlockIds } from './identity/blockIdentity'
import { isolateHistory } from './history'

export type FragmentPart = { type: 'text'; text: string } | { type: 'block'; create(id: string): Node }
export type InsertionTarget = { event: 'paste'; selection: Selection } | { event: 'paste' | 'drop'; position: number }
export type FormattedFragmentEdges = { openStart: boolean; openEnd: boolean; mergeEmptyLeading?: boolean }

export function insertBlockFragment(
  view: EditorView,
  parts: readonly FragmentPart[],
  target: InsertionTarget,
  options: {
    stageSources?: (blockIds: readonly string[]) => () => void
    continueInParagraph?: boolean
    formattedText?: true | FormattedFragmentEdges
  } = {},
) {
  const { state } = view
  const { paragraph } = state.schema.nodes
  const $from = 'position' in target ? state.doc.resolve(target.position) : target.selection.$from
  const $to = 'selection' in target ? target.selection.$to : $from
  const isTextEdge = ({ parent, depth }: ResolvedPos) => parent.type === paragraph ||
    (options.formattedText && depth === 1 && parent.isTextblock && !parent.type.spec.code)
  if (!parts.length || [$from, $to].some(position => position.depth > 0 && !isTextEdge(position))) return false
  const left = isTextEdge($from) ? $from.parent : undefined
  const right = isTextEdge($to) ? $to.parent : undefined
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
  const edges = typeof options.formattedText === 'object' ? options.formattedText : undefined
  if (left?.type === paragraph && inserted[0].type === paragraph &&
      (!options.formattedText || inserted[0].content.size) &&
      (!edges || (edges.openStart && (edges.mergeEmptyLeading || leading?.size)))) {
    inserted[0] = paragraph.create(left.attrs, leading?.append(inserted[0].content))
    keptLeftId = true
  } else if (left && leading?.size) {
    inserted.unshift(left.copy(leading))
    keptLeftId = true
  }

  const last = inserted.length - 1
  const afterInsertion = start + inserted.reduce((size, node) => size + node.nodeSize, 0)
  const cursor = afterInsertion - (inserted[last].isTextblock ? 1 : 0)
  if (right && trailing?.size) {
    if ((!edges || edges.openEnd) && right.type === paragraph && inserted[last].type === paragraph &&
        (!options.formattedText || inserted[last].content.size)) {
      const tail = inserted[last]
      const leftMerge = last === 0 && keptLeftId
      const useTailId = options.formattedText
        ? leftMerge || (keptLeftId && left === right)
        : tail.attrs.id || (keptLeftId && left === right)
      const attrs = useTailId ? tail.attrs : right.attrs
      inserted[last] = paragraph.create(attrs, tail.content.append(trailing))
    } else {
      let attrs = right.attrs
      if (keptLeftId && left === right) {
        // A later identity repair would be recorded after the isolated paste's history boundary.
        const id = options.formattedText ? normalizeBlockIds([...currentIds, ...ids, null]).at(-1) : null
        attrs = { ...attrs, id }
      }
      inserted.push(right.type.create(attrs, trailing, right.marks))
    }
  }
  if (options.continueInParagraph && end === state.doc.content.size && !inserted.at(-1)?.isTextblock) {
    inserted.push(paragraph.create())
  }

  const transaction = state.tr.replaceWith(start, end, inserted)
  if (options.formattedText) isolateHistory(transaction).setStoredMarks([])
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
    accepted = options.formattedText
      ? view.state.doc !== state.doc
      : view.state.doc.children.some(node => node.attrs.id === ids[0])
    if (!accepted) rollback?.()
  }
  return accepted
}
