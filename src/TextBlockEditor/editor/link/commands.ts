import type { Node } from '@tiptap/pm/model'
import { AllSelection, TextSelection, type EditorState, type Selection, type Transaction } from '@tiptap/pm/state'
import { selectedTopLevelBlocks } from '../blockType/selectedTopLevelBlocks'
import { isolateHistory } from '../history'
import { linkHrefFromMark, linkMarkAttributes, linkMarkName } from './markModel'
import { linkAddressError } from './url'

export type LinkFields = { url: string; caption: string }
type LinkRow = { id: string; href: string; text: string }
export type LinkTarget = { kind: 'selection'; doc: Node; selection: Selection } | { kind: 'edit'; row: LinkRow }

const missingBlock = 'Блок изменился или был удалён. Откройте форму ещё раз.'

function linkRow(node: Node): LinkRow | undefined {
  const first = node.firstChild
  if (node.type.name !== 'paragraph' || !first) return undefined
  const mark = node.type.schema.marks[linkMarkName]
  const href = linkHrefFromMark(mark.isInSet(first.marks))
  if (href === undefined) return undefined
  for (let index = 1; index < node.childCount; index++) {
    if (linkHrefFromMark(mark.isInSet(node.child(index).marks)) !== href) return undefined
  }
  return { id: node.attrs.id, href, text: node.textContent }
}

export function getLinkControls(state: EditorState, ranges: ReturnType<typeof getLinkSelection>) {
  const blocks = selectedTopLevelBlocks(state)
  const href = ranges[0]?.href
  return {
    canCreate: ranges.length > 0,
    href: ranges.every(range => range.href === href) ? href : undefined,
    row: blocks.length === 1 ? linkRow(blocks[0].node) : undefined,
  }
}

export function getLinkSelection(state: EditorState) {
  const { selection, schema } = state
  const ranges: { from: number; to: number; href: string | undefined }[] = []
  if (selection.empty || !(selection instanceof TextSelection || selection instanceof AllSelection)) return ranges

  const mark = schema.marks[linkMarkName]
  const blocks = selection.$from.sameParent(selection.$to) && selection.$from.parent.type.name === 'tableCellText'
    ? [{ node: selection.$from.parent, position: selection.$from.before() }]
    : selectedTopLevelBlocks(state)
  for (const { node, position } of blocks) {
    if (!node.type.allowsMarkType(mark)) continue
    node.forEach((text, offset) => {
      const start = position + 1 + offset
      const from = Math.max(start, selection.from)
      const to = Math.min(start + text.nodeSize, selection.to)
      if (text.isText && from < to) ranges.push({ from, to, href: linkHrefFromMark(mark.isInSet(text.marks)) })
    })
  }
  return ranges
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
  const mark = state.schema.marks[linkMarkName].create(linkMarkAttributes(href))
  const transaction = isolateHistory(state.tr)
  if (target.kind === 'selection') {
    if (state.doc !== target.doc || !state.selection.eq(target.selection)) return missingBlock
    for (const range of getLinkSelection(state)) {
      if (range.href !== href) transaction.addMark(range.from, range.to, mark)
    }
  } else {
    const block = findBlock(state, target.row.id)
    if (!block) return missingBlock
    const text = fields.caption.trim() ? fields.caption : href
    const current = linkRow(block.node)
    if (current?.href !== target.row.href || current.text !== target.row.text) return missingBlock
    if (current.href === href && current.text === text) return undefined

    const from = block.position + 1
    const to = from + block.node.content.size
    if (current.text === text) transaction.addMark(from, to, mark)
    else transaction.replaceWith(from, to, state.schema.text(text, [mark]))
    transaction.setSelection(TextSelection.create(transaction.doc, from))
  }
  if (transaction.docChanged) dispatch(transaction.scrollIntoView())
  return undefined
}
