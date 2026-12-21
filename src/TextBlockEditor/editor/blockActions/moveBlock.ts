import { Slice, type Node, type Schema } from '@tiptap/pm/model'
import { AllSelection, NodeSelection, Selection, TextSelection } from '@tiptap/pm/state'
import { Step, StepMap, StepResult, type Mappable } from '@tiptap/pm/transform'
import type { EditorView } from '@tiptap/pm/view'
import { isolateHistory } from '../history'
import { blockMoveRange } from './blockMoveSource'

export type BlockDestination = { blockId: string; side: 'before' | 'after' }

// History stores the permutation, so undo reads the live attributes of each node.
class MoveBlockStep extends Step {
  readonly from: number
  readonly to: number
  readonly target: number

  constructor(from: number, to: number, target: number) {
    super()
    this.from = from
    this.to = to
    this.target = target
  }

  get newFrom() {
    return this.target < this.from ? this.target : this.target - (this.to - this.from)
  }

  apply(doc: Node) {
    const { from, to, target } = this
    const start = Math.min(from, target)
    const end = Math.max(to, target)
    if (start < 0 || end > doc.content.size || [from, to, target].some(pos => doc.resolve(pos).depth !== 0) ||
        from >= to || (from <= target && target <= to)) {
      return StepResult.fail('Invalid block move boundaries')
    }
    const node = doc.content.cut(from, to)
    const content = target < from ? node.append(doc.content.cut(target, from)) : doc.content.cut(to, target).append(node)
    return StepResult.fromReplace(doc, start, end, new Slice(content, 0, 0))
  }

  override getMap() {
    const { from, to, target } = this
    const size = to - from
    return new StepMap(target < from ? [target, 0, size, from, size, 0] : [from, size, 0, target, 0, size])
  }

  invert() {
    const size = this.to - this.from
    return new MoveBlockStep(this.newFrom, this.newFrom + size, this.target < this.from ? this.to : this.from)
  }

  map(mapping: Mappable) {
    const from = mapping.mapResult(this.from, 1)
    const to = mapping.mapResult(this.to, -1)
    const target = mapping.mapResult(this.target, this.target < this.from ? 1 : -1)
    if (from.deleted || to.deleted || target.deleted || from.pos >= to.pos ||
        (from.pos <= target.pos && target.pos <= to.pos)) return null
    return new MoveBlockStep(from.pos, to.pos, target.pos)
  }

  toJSON() {
    return { stepType: 'tbrMoveBlock', from: this.from, to: this.to, target: this.target }
  }

  static override fromJSON(_schema: Schema, json: Record<string, unknown>) {
    const { from, to, target } = json
    if (typeof from !== 'number' || typeof to !== 'number' || typeof target !== 'number' ||
        ![from, to, target].every(Number.isSafeInteger)) throw new RangeError('Invalid block move step')
    return new MoveBlockStep(from, to, target)
  }
}

Step.jsonID('tbrMoveBlock', MoveBlockStep)

function movedSelection(selection: Selection, step: MoveBlockStep, doc: Node, group: boolean) {
  const { from, to, newFrom, target } = step
  const shift = newFrom - from
  if (selection instanceof AllSelection) return new AllSelection(doc)
  if (selection instanceof NodeSelection && selection.from === from) return NodeSelection.create(doc, newFrom)
  if (selection instanceof TextSelection && selection.from > from && selection.to < to) {
    return TextSelection.create(doc, selection.anchor + shift, selection.head + shift)
  }
  if (group && selection instanceof TextSelection && selection.from < to && selection.to > from) {
    const relocate = (pos: number) => {
      if (pos <= from) return Selection.findFrom(doc.resolve(newFrom), 1, true)?.from ?? newFrom
      if (pos >= to) return Selection.findFrom(doc.resolve(to + shift), -1, true)?.to ?? to + shift
      return pos + shift
    }
    return TextSelection.between(doc.resolve(relocate(selection.anchor)), doc.resolve(relocate(selection.head)))
  }
  const crossesSource = selection.from < to && selection.to > from
  const crossesDestination = selection.from < target && selection.to > target
  if (!selection.empty && (crossesSource || crossesDestination)) {
    return Selection.near(doc.resolve(newFrom + 1))
  }
  return selection.map(doc, step.getMap())
}

export function moveBlock(view: EditorView, blockId: string | readonly string[], destination: BlockDestination) {
  if (!view.editable || view.composing || view.isDestroyed) return false
  const { state } = view
  const ids = typeof blockId === 'string' ? [blockId] : blockId
  const source = blockMoveRange(state.doc, ids)
  let target: number | undefined
  state.doc.forEach((node, offset) => {
    if (node.attrs.id === destination.blockId) target = offset + (destination.side === 'after' ? node.nodeSize : 0)
  })
  if (!source || target === undefined || (source.from <= target && target <= source.to)) return false

  const step = new MoveBlockStep(source.from, source.to, target)
  const transaction = state.tr
  if (transaction.maybeStep(step).failed) return false
  transaction.setSelection(movedSelection(state.selection, step, transaction.doc, ids.length > 1))
  view.dispatch(isolateHistory(transaction).setMeta('preventClearDocument', true))
  view.focus()
  return true
}
