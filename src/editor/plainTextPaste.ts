import { Fragment, Slice, type Node } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

function withoutMarks(content: Fragment): Fragment {
  const children: Node[] = []
  content.forEach(node => {
    children.push(node.isText ? node.mark([]) : node.copy(withoutMarks(node.content)))
  })
  return Fragment.fromArray(children)
}

export function stripExternalTextMarks(slice: Slice, view: EditorView): Slice {
  if (slice === view.dragging?.slice) return slice
  return new Slice(withoutMarks(slice.content), slice.openStart, slice.openEnd)
}

export function pastePlainText(view: EditorView, event: ClipboardEvent): boolean {
  const text = event.clipboardData?.getData('text/plain')
  if (!text) return false

  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const transaction = view.state.tr.deleteSelection()
  transaction.setStoredMarks([]).insertText(lines[0])

  for (const line of lines.slice(1)) {
    const position = transaction.selection.from
    transaction.split(position, 1, [{ type: view.state.schema.nodes.paragraph, attrs: { id: null } }])
    transaction.setSelection(TextSelection.create(transaction.doc, position + 2))
    transaction.setStoredMarks([]).insertText(line)
  }

  view.dispatch(transaction.scrollIntoView())
  return true
}
