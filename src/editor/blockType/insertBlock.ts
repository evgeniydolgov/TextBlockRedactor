import { NodeSelection, Selection } from '@tiptap/pm/state'
import type { Node, Schema } from '@tiptap/pm/model'
import type { EditorView } from '@tiptap/pm/view'
import type { AttachmentType } from '../attachments/uploadFeature'
import { defaultCodeLanguage } from '../codeBlock/model'
import { dividerBlock } from '../divider'
import { headingBlock } from '../heading'
import { isolateHistory } from '../history'
import { normalizeBlockIds } from '../identity/blockIdentity'
import { blockTypes } from '../model/noteDocument'
import { createParagraph, paragraphBlock } from '../paragraph'
import { tableBlock } from '../table'
import { createTableBlock, createTableCell } from '../table/model'
import type { TextBlockType } from './textBlockType'

export type InsertBlockType = TextBlockType | 'divider' | 'table' | AttachmentType

function isEmptyParagraph(node: Node) {
  return node.type.name === 'paragraph' && node.content.size === 0
}

function createNode(schema: Schema, type: InsertBlockType, id: string) {
  const paragraph = createParagraph(id)
  if (typeof type === 'number') {
    return schema.nodeFromJSON(headingBlock.toNode({
      ...paragraph, type: 'heading', props: { ...paragraph.props, level: type },
    }))
  }
  switch (type) {
    case 'paragraph':
      return schema.nodeFromJSON(paragraphBlock.toNode(paragraph))
    case 'codeBlock':
      return schema.nodeFromJSON(blockTypes.codeBlock.toNode({
        id, type, content: [], props: { language: defaultCodeLanguage }, children: [],
      }))
    case 'divider':
      return schema.nodeFromJSON(dividerBlock.toNode({ id, type, props: {}, children: [] }))
    case 'image':
      return schema.nodeFromJSON(blockTypes.image.toNode({ id, type, props: { url: '' }, children: [] }))
    case 'file':
      return schema.nodeFromJSON(blockTypes.file.toNode({ id, type, props: { url: '' }, children: [] }))
    case 'table':
      return schema.nodeFromJSON(tableBlock.toNode(createTableBlock(id, {
        type: 'tableContent',
        columnWidths: [],
        rows: Array.from({ length: 2 }, () => ({
          cells: Array.from({ length: 3 }, () => createTableCell('', 1, 1)),
        })),
      })))
    default:
      return schema.nodes[type].create({ id, props: type === 'checkListItem' ? { checked: false } : null })
  }
}

export function continueDocument(view: EditorView) {
  const blockId = view.state.doc.lastChild?.attrs.id
  if (typeof blockId === 'string') insertBlock(view, 'paragraph', blockId)
}

export function insertBlock(view: EditorView, type: InsertBlockType, blockId: string, allowCodeBlockCreation = true) {
  if (!view.editable || view.composing || (type === 'codeBlock' && !allowCodeBlockCreation)) return false
  const { state } = view
  const { doc } = state
  let position: number | undefined
  let replaced: Node | undefined
  doc.forEach((node, offset) => {
    if (node.attrs.id !== blockId) return
    if (isEmptyParagraph(node)) {
      position = offset
      replaced = node
    } else {
      position = offset + node.nodeSize
    }
  })
  if (position === undefined) return false

  if (replaced && type === 'paragraph') {
    const selection = Selection.near(doc.resolve(position + 1))
    if (!state.selection.eq(selection)) view.dispatch(state.tr.setSelection(selection).scrollIntoView())
    view.focus()
    return true
  }

  const id = replaced?.attrs.id ?? normalizeBlockIds([...doc.children.map(node => node.attrs.id), null]).at(-1)!
  const node = createNode(state.schema, type, id)
  const transaction = isolateHistory(state.tr.replaceWith(position, position + (replaced?.nodeSize ?? 0), node))
    .setMeta('preventClearDocument', true)
  const attachment = type === 'image' || type === 'file'
  const selection = attachment ? NodeSelection.create(transaction.doc, position) : type === 'divider'
    ? Selection.findFrom(transaction.doc.resolve(position + node.nodeSize), 1, true)
      ?? NodeSelection.create(transaction.doc, position)
    : Selection.near(transaction.doc.resolve(position + 1))
  view.dispatch(transaction.setSelection(selection).scrollIntoView())
  view.focus()
  if (attachment) {
    // Let the React node view mount after the insertion transaction.
    view.dom.ownerDocument.defaultView?.requestAnimationFrame(() => {
      if (view.isDestroyed || !view.editable || !view.hasFocus()) return
      const current = view.state.selection
      if (!(current instanceof NodeSelection) || current.node.attrs.id !== id || current.node.type.name !== type) return
      const dom = view.nodeDOM(current.from)
      if (dom instanceof HTMLElement) dom.querySelector<HTMLButtonElement>('[data-tbr-add-attachment]')?.focus()
    })
  }
  return true
}
