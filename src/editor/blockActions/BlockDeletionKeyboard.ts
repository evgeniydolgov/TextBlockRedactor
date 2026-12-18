import { Extension } from '@tiptap/core'
import { Slice } from '@tiptap/pm/model'
import { NodeSelection, Plugin, TextSelection } from '@tiptap/pm/state'
import { ReplaceStep } from '@tiptap/pm/transform'
import type { EditorView } from '@tiptap/pm/view'
import { setTextBlockType } from '../blockType/textBlockType'
import { isolateHistory } from '../history'
import { isSimpleTextBlockType } from '../textBlock/model'
import { removeBlockTransaction } from './commands'
import { MAX_BLOCK_LENGTH } from '../contentLimits/model'

function handleKeyDown(view: EditorView, event: KeyboardEvent): boolean {
  const { key } = event
  if ((key !== 'Backspace' && key !== 'Delete') || event.defaultPrevented || event.isComposing ||
      event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !view.editable || view.composing) return false

  const { state } = view
  const { selection } = state
  if (selection instanceof NodeSelection && selection.$from.depth === 0) {
    if (!event.repeat) {
      view.dispatch(removeBlockTransaction(state, { node: selection.node, position: selection.from }).scrollIntoView())
    }
    return true
  }

  const { $from } = selection
  const current = $from.parent
  const backward = key === 'Backspace'
  if (!(selection instanceof TextSelection) || !selection.empty || $from.depth !== 1 || !current.isTextblock ||
      $from.parentOffset !== (backward ? 0 : current.content.size)) return false

  if (backward && current.type.name !== 'quote' && isSimpleTextBlockType(current.type.name)) {
    return setTextBlockType(state, transaction => view.dispatch(isolateHistory(transaction).scrollIntoView()), 'paragraph')
  }

  const boundary = backward ? $from.before() : $from.after()
  const $boundary = state.doc.resolve(boundary)
  const neighbor = backward ? $boundary.nodeBefore : $boundary.nodeAfter
  if (!neighbor) return false
  const neighborPosition = backward ? boundary - neighbor.nodeSize : boundary

  switch (neighbor.type.name) {
    case 'table':
    case 'codeBlock':
      view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, neighborPosition)).scrollIntoView())
      return true
    case 'image':
    case 'file':
    case 'divider': {
      const empty = current.content.size === 0
      const transaction = removeBlockTransaction(state, empty
        ? { node: current, position: $from.before() }
        : { node: neighbor, position: neighborPosition })
      const next = empty
        ? NodeSelection.create(transaction.doc, transaction.mapping.map(neighborPosition))
        : TextSelection.create(transaction.doc, transaction.mapping.map($from.pos))
      view.dispatch(transaction.setSelection(next).scrollIntoView())
      return true
    }
  }

  if (!neighbor.isTextblock) return false
  if (current.type.name === 'codeBlock') return true

  const upper = backward ? neighbor : current
  const lower = backward ? current : neighbor
  if (upper.textContent.length + lower.textContent.length > MAX_BLOCK_LENGTH ||
      !upper.type.validContent(upper.content.append(lower.content))) return true

  // Removing just the boundary preserves both fragments, including literal newlines and marks.
  const transaction = isolateHistory(state.tr).step(new ReplaceStep(boundary - 1, boundary + 1, Slice.empty, true))
  view.dispatch(transaction.setSelection(TextSelection.create(transaction.doc, boundary - 1)).scrollIntoView())
  return true
}

export const BlockDeletionKeyboard = Extension.create({
  name: 'blockDeletionKeyboard',
  priority: 110,
  addProseMirrorPlugins: () => [new Plugin({ props: { handleKeyDown } })],
})
