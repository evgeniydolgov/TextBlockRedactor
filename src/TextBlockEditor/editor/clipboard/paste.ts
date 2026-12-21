import { Fragment, Slice, type Node } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { localFiles } from '../attachments/localFiles'
import { isolateHistory } from '../history'
import { insertBlockFragment, type FormattedFragmentEdges } from '../insertBlockFragment'
import { openableHref } from '../link/url'
import { stripExternalTextMarks } from '../plainTextPaste'
import { parseFormattedHtml } from '../htmlPaste/parseHtml'
import { parseFormattedMarkdown } from '../markdownPaste/parseMarkdown'
import { editorClipboardType, readEditorFragment } from './nativeFormat'
import { availableCharacters, characterCount, limitFragment } from '../contentLimits/model'
import { reportTextLimit } from '../contentLimits/extension'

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

function withoutCode(content: Fragment) {
  return Fragment.fromArray(content.content.map(node => node.mark(node.type.schema.marks.code.removeFromSet(node.marks))))
}

function applyInline(view: EditorView, content: Fragment, allowCode: boolean) {
  const { state } = view
  const limited = limitFragment(content, availableCharacters(state))
  if (limited !== content) reportTextLimit(view)
  if (content.size && !limited.size) return true
  const slice = new Slice(allowCode ? limited : withoutCode(limited), 0, 0)
  const tr = isolateHistory(state.tr).replaceSelection(slice).setStoredMarks([])
  view.dispatch(tr.setMeta('paste', true).setMeta('uiEvent', 'paste').scrollIntoView())
  return true
}

function applyBlocks(
  view: EditorView,
  blocks: readonly Node[],
  allowCode: boolean,
  edges: true | FormattedFragmentEdges,
) {
  const { schema, selection } = view.state
  const source = Fragment.fromArray([...blocks])
  const limited = limitFragment(source, availableCharacters(view.state))
  if (limited !== source) reportTextLimit(view)
  if (!limited.childCount && blocks.some(block => characterCount(block))) return true
  return insertBlockFragment(view, limited.content.map(block => ({
    type: 'block',
    create: id => {
      if (allowCode) return block.type.create({ ...block.attrs, id }, block.content)
      const content = withoutCode(block.content)
      return block.type === schema.nodes.codeBlock
        ? schema.nodes.paragraph.create({ id }, content)
        : block.type.create({ ...block.attrs, id }, content)
    },
  })), { event: 'paste', selection }, { formattedText: edges })
}

export function pasteFormattedClipboard(view: EditorView, event: ClipboardEvent, slice: Slice, allowCode: boolean) {
  const clipboard = event.clipboardData
  if (!clipboard || !view.editable || view.composing || plainSlices.has(slice)) return false
  const { state } = view
  const { selection, schema } = state
  const { $from, $to } = selection
  if ([$from, $to].some(position => position.depth > 0 &&
    (position.depth !== 1 || !position.parent.isTextblock || position.parent.type.spec.code))) return false

  if (localFiles(clipboard).length) return false
  const canInsertInline = selection instanceof TextSelection && $from.sameParent($to)
  const own = readEditorFragment(clipboard.getData(editorClipboardType), schema)
  if (own?.kind === 'inline' && canInsertInline) return applyInline(view, own.fragment, allowCode)
  if (own) {
    const blocks = own.kind === 'blocks' ? own.blocks : [schema.nodes.paragraph.create(null, own.fragment)]
    const edges = own.kind === 'blocks' ? own.edges : { openStart: true, openEnd: true }
    if (applyBlocks(view, blocks, allowCode, edges)) return true
  }

  const plain = clipboard.getData('text/plain')
  const html = clipboard.getData('text/html')
  const parsedHtml = html && parseFormattedHtml(html, view.dom.ownerDocument, schema)
  if (parsedHtml) {
    const { blocks, inline, edges } = parsedHtml
    if (inline && canInsertInline) {
      if (isBareUrl(blocks[0], plain)) return false
      return applyInline(view, blocks[0].content, allowCode)
    }
    return applyBlocks(view, blocks, allowCode, edges)
  }

  const markdown = parseFormattedMarkdown(plain, schema)
  if (!markdown) return false
  if (markdown.inline && canInsertInline) return applyInline(view, markdown.blocks[0].content, allowCode)
  // Markdown block boundaries are explicit. Keep the two surrounding blocks' properties.
  return applyBlocks(view, markdown.blocks, allowCode, { openStart: false, openEnd: false })
}
