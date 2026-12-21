import { Fragment, type Node } from '@tiptap/pm/model'
import type { EditorState } from '@tiptap/pm/state'

export const MAX_BLOCK_LENGTH = 8000
export const MAX_NOTE_LENGTH = 50000

export function characterCount(node: Node | Fragment): number {
  let length = 0
  node.nodesBetween(0, node instanceof Fragment ? node.size : node.content.size, child => {
    if (child.isText) length += child.text!.length
  })
  return length
}

export function selectedCharacterCount(state: EditorState): number {
  const { from, to } = state.selection
  let length = 0
  state.doc.nodesBetween(from, to, (node, position) => {
    if (node.isText) length += Math.max(0, Math.min(to, position + node.nodeSize) - Math.max(from, position))
  })
  return length
}

export function availableCharacters(state: EditorState): number {
  const count = characterCount(state.doc)
  let available = Math.max(0, Math.max(MAX_NOTE_LENGTH, count) - count + selectedCharacterCount(state))
  const { $from, $to } = state.selection
  if ($from.sameParent($to) && $from.parent.type.name === 'tableCellText') {
    const length = $from.parent.textContent.length
    available = Math.min(available, Math.max(MAX_BLOCK_LENGTH, length) - length + ($to.parentOffset - $from.parentOffset))
  }
  return available
}

export function safeTextPrefix(text: string, maximum: number): string {
  if (text.length <= maximum) return text
  let end = Math.max(0, maximum)
  if (end && /[\uD800-\uDBFF]/.test(text[end - 1]) && /[\uDC00-\uDFFF]/.test(text[end])) end--
  return text.slice(0, end)
}

export function limitText(state: EditorState, text: string): string {
  return safeTextPrefix(text, availableCharacters(state))
}

export function limitFragment(content: Fragment, maximum: number): Fragment {
  if (characterCount(content) <= maximum) return content
  const children: Node[] = []
  let remaining = maximum
  for (const node of content.content) {
    if (remaining <= 0) break
    if (node.isText) {
      const text = safeTextPrefix(node.text!, remaining)
      if (text) children.push(node.cut(0, text.length))
      remaining -= node.text!.length
    } else {
      const length = characterCount(node)
      if (length <= remaining) children.push(node)
      else {
        const partial = limitFragment(node.content, remaining)
        if (characterCount(partial)) children.push(node.copy(partial))
      }
      remaining -= length
    }
  }
  return Fragment.fromArray(children)
}
