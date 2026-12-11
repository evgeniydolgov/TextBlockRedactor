import type { Node } from '@tiptap/pm/model'
import { NodeSelection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { selectedTopLevelBlocks } from '../blockType/selectedTopLevelBlocks'
import { isolateHistory } from '../history'
import { normalizeBlockIds } from '../identity/blockIdentity'
import { linkHrefFromMark, linkMarkAttributes, linkMarkName } from './markModel'
import { linkAddressError } from './url'

export type LinkFields = { url: string; caption: string }
type LinkRow = { id: string; href: string; text: string }
export type LinkTarget = { kind: 'new'; anchor: string } | { kind: 'edit'; row: LinkRow }

const missingBlock = 'Блок изменился или был удалён. Откройте форму ещё раз.'

function linkRow(node: Node): LinkRow | undefined {
  const first = node.firstChild
  if (node.type.name !== 'paragraph' || !first) return
  const mark = node.type.schema.marks[linkMarkName]
  const href = linkHrefFromMark(mark.isInSet(first.marks))
  if (href === undefined) return
  for (let index = 1; index < node.childCount; index++) {
    if (linkHrefFromMark(mark.isInSet(node.child(index).marks)) !== href) return
  }
  return { id: node.attrs.id, href, text: node.textContent }
}

export function getLinkControls(state: EditorState) {
  const blocks = selectedTopLevelBlocks(state)
  const selectedNode = state.selection instanceof NodeSelection ? state.selection.node : blocks.at(-1)?.node
  const anchor = (selectedNode ?? state.doc.lastChild)?.attrs.id as string | undefined
  return { anchor, row: blocks.length === 1 ? linkRow(blocks[0].node) : undefined }
}

function findBlock(state: EditorState, id: string) {
  let result: { node: Node; position: number } | undefined
  state.doc.forEach((node, position) => {
    if (node.attrs.id === id) result = { node, position }
  })
  return result
}

export function applyLinkFields(
  state: EditorState,
  dispatch: (transaction: Transaction) => void,
  target: LinkTarget,
  fields: LinkFields,
): string | undefined {
  const error = linkAddressError(fields.url)
  if (error) return error

  const href = fields.url.trim()
  const text = fields.caption.trim() ? fields.caption : href
  const block = findBlock(state, target.kind === 'new' ? target.anchor : target.row.id)
  if (!block) return missingBlock

  const mark = state.schema.marks[linkMarkName].create(linkMarkAttributes(href))
  const transaction = isolateHistory(state.tr)
  if (target.kind === 'new') {
    const position = block.position + block.node.nodeSize
    const ids: string[] = []
    state.doc.forEach(node => ids.push(node.attrs.id))
    const id = normalizeBlockIds([...ids, null]).at(-1)
    transaction.insert(position, state.schema.nodes.paragraph.create({ id }, state.schema.text(text, [mark])))
    transaction.setSelection(TextSelection.create(transaction.doc, position + 1))
  } else {
    const current = linkRow(block.node)
    if (current?.href !== target.row.href || current.text !== target.row.text) return missingBlock
    if (current.href === href && current.text === text) return

    const from = block.position + 1
    const to = from + block.node.content.size
    if (current.text === text) transaction.addMark(from, to, mark)
    else transaction.replaceWith(from, to, state.schema.text(text, [mark]))
    transaction.setSelection(TextSelection.create(transaction.doc, from))
  }
  dispatch(transaction.scrollIntoView())
}
