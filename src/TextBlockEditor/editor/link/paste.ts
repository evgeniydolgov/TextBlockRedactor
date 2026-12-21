import { TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { isolateHistory } from '../history'
import { linkMarkAttributes, linkMarkName } from './markModel'
import { openableHref } from './url'
import { limitText } from '../contentLimits/model'
import { reportTextLimit } from '../contentLimits/extension'

export function pasteLink(view: EditorView, event: ClipboardEvent): boolean {
  const { state } = view
  const { selection, schema } = state
  if (!(selection instanceof TextSelection)) return false

  const { $from, $to } = selection
  const link = schema.marks[linkMarkName]
  if ($from.depth !== 1 || !$from.sameParent($to) || !$from.parent.type.allowsMarkType(link)) return false

  const href = openableHref(event.clipboardData?.getData('text/plain') ?? '')
  if (!href) return false

  const accepted = limitText(state, href)
  if (accepted.length < href.length) reportTextLimit(view)
  if (!accepted) return true
  const text = schema.text(accepted, [link.create(linkMarkAttributes(href))])
  const transaction = isolateHistory(state.tr)
    .replaceSelectionWith(text, false)
    .setStoredMarks([])
    .setMeta('paste', true)
    .setMeta('uiEvent', 'paste')
  view.dispatch(transaction.scrollIntoView())
  return true
}
