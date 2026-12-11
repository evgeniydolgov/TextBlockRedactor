import { Slice, type Node } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { localFiles } from '../attachments/localFiles'
import { isolateHistory } from '../history'
import { insertBlockFragment } from '../insertBlockFragment'
import { openableHref } from '../link/url'
import { stripExternalTextMarks } from '../plainTextPaste'
import { parseFormattedHtml } from './parseHtml'

// ProseMirror passes the paste preference here, but not to handlePaste.
const plainSlices = new WeakSet<Slice>()

export function transformClipboardSlice(slice: Slice, view: EditorView, plain: boolean) {
  const transformed = stripExternalTextMarks(slice, view)
  if (plain) plainSlices.add(transformed)
  return transformed
}

function isBareUrl(block: Node, plain: string) {
  return block.childCount === 1 && !block.firstChild?.marks.length && block.textContent === openableHref(plain)
}

export function pasteFormattedHtml(view: EditorView, event: ClipboardEvent, slice: Slice, allowCode: boolean) {
  const clipboard = event.clipboardData
  if (!clipboard || !view.editable || view.composing || plainSlices.has(slice)) return false
  const { state } = view
  const { selection, schema } = state
  const { $from, $to } = selection
  if ([$from, $to].some(position => position.depth > 0 &&
    (position.depth !== 1 || !position.parent.isTextblock || position.parent.type.spec.code))) return false

  const html = clipboard.getData('text/html')
  if (!html || localFiles(clipboard).length) return false
  const blocks = parseFormattedHtml(html, view.dom.ownerDocument, schema, allowCode)
  if (!blocks?.length) return false

  const [first] = blocks
  if (blocks.length === 1 && first.type === schema.nodes.paragraph && first.content.size &&
      selection instanceof TextSelection && $from.sameParent($to)) {
    if (isBareUrl(first, clipboard.getData('text/plain'))) return false
    const inline = new Slice(first.content, 0, 0)
    const tr = isolateHistory(state.tr).replaceSelection(inline).setStoredMarks([])
    view.dispatch(tr.setMeta('paste', true).setMeta('uiEvent', 'paste').scrollIntoView())
    return true
  }

  return insertBlockFragment(view, blocks.map(block => ({
    type: 'block',
    create: id => block.type.create({ ...block.attrs, id }, block.content),
  })), { event: 'paste', selection }, { formattedText: true })
}
