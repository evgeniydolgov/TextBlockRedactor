import { TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'

export function pastePlainText(view: EditorView, event: ClipboardEvent): boolean {
  const text = event.clipboardData?.getData('text/plain')
  if (!text) return false

  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const transaction = view.state.tr.deleteSelection()
  transaction.insertText(lines[0])

  for (const line of lines.slice(1)) {
    const position = transaction.selection.from
    transaction.split(position, 1, [{ type: view.state.schema.nodes.paragraph, attrs: { id: null } }])
    transaction.setSelection(TextSelection.create(transaction.doc, position + 2))
    transaction.insertText(line)
  }

  view.dispatch(transaction.scrollIntoView())
  return true
}
