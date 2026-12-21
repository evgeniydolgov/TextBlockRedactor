import { Fragment, type Schema } from '@tiptap/pm/model'
import { TextSelection, type Selection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { inlineContentFromNode, inlineContentToNodes, normalizeInlineContent } from '../inlineText/content'
import { isRecord } from '../model/blockModel'
import { blockTypes } from '../model/noteDocument'
import { isSimpleTextBlockType, type SimpleTextBlockType } from '../textBlock/model'

export const editorClipboardType = 'application/x-textblockredactor+json'
const clipboardVersion = 1

type ClipboardBlockType = 'paragraph' | 'heading' | 'codeBlock' | SimpleTextBlockType
type ClipboardEdges = { openStart: boolean; openEnd: boolean }

export function isClipboardBlockType(type: unknown): type is ClipboardBlockType {
  return type === 'paragraph' || type === 'heading' || type === 'codeBlock' || isSimpleTextBlockType(type)
}

function encode(selection: Selection) {
  const { $from, $to } = selection
  const slice = selection.content()
  if (selection instanceof TextSelection && $from.sameParent($to) && $from.depth === 1 &&
      isClipboardBlockType($from.parent.type.name)) {
    return {
      version: clipboardVersion,
      kind: 'inline',
      content: inlineContentFromNode({ content: $from.doc.slice(selection.from, selection.to).content.toJSON() }),
    }
  }
  if (!slice.content.childCount || slice.openStart > 1 || slice.openEnd > 1) return undefined

  const blocks = []
  for (const node of slice.content.content) {
    const type = node.type.name
    if (!isClipboardBlockType(type)) return undefined
    const { props, content } = blockTypes[type].fromNode(node.toJSON(), '')
    blocks.push({ type, props, content })
  }
  return {
    version: clipboardVersion,
    kind: 'blocks',
    openStart: slice.openStart === 1,
    openEnd: slice.openEnd === 1,
    blocks,
  }
}

export function copyEditorFragment(view: EditorView, event: ClipboardEvent) {
  const { clipboardData } = event
  const { selection } = view.state
  if (!clipboardData || selection.empty) return false
  const payload = encode(selection)
  if (!payload) return false

  const { dom, text } = view.serializeForClipboard(selection.content())
  try {
    clipboardData.clearData()
    clipboardData.setData('text/html', dom.innerHTML)
    clipboardData.setData('text/plain', text)
    clipboardData.setData(editorClipboardType, JSON.stringify(payload))
  } catch {
    // Let ProseMirror handle standard copying if the browser rejects the custom type.
    return false
  }
  event.preventDefault()
  return true
}

function invalidClipboard(reason: string): never {
  throw new Error(reason)
}

function decodeBlock<Type extends ClipboardBlockType>(type: Type, entry: Record<string, unknown>, schema: Schema) {
  const definition = blockTypes[type]
  const block = definition.normalize(entry, '', invalidClipboard)
  const node = definition.toNode(block)
  return schema.nodeFromJSON({ ...node, attrs: { ...node.attrs, id: null } })
}

export function readEditorFragment(raw: string, schema: Schema) {
  if (!raw) return undefined
  try {
    const payload: unknown = JSON.parse(raw)
    if (!isRecord(payload) || payload.version !== clipboardVersion) return undefined
    if (payload.kind === 'inline') {
      const content = normalizeInlineContent(payload.content, invalidClipboard)
      const fragment = Fragment.fromArray(inlineContentToNodes(content).map(node => schema.nodeFromJSON(node)))
      if (fragment.size) return { kind: 'inline' as const, fragment }
      return undefined
    }
    if (payload.kind !== 'blocks' || !Array.isArray(payload.blocks) || !payload.blocks.length ||
        typeof payload.openStart !== 'boolean' || typeof payload.openEnd !== 'boolean') return undefined

    const blocks = payload.blocks.map((entry: unknown) => {
      if (!isRecord(entry) || !isClipboardBlockType(entry.type) || !Array.isArray(entry.content)) {
        return invalidClipboard('Неподдерживаемый блок в буфере.')
      }
      return decodeBlock(entry.type, entry, schema)
    })
    const edges: ClipboardEdges = { openStart: payload.openStart, openEnd: payload.openEnd }
    return { kind: 'blocks' as const, blocks, edges }
  } catch {
    return undefined
  }
}
