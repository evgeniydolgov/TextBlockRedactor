import type { JSONContent } from '@tiptap/core'
import { isLinkRecord, normalizeLink, type InlineLink } from '../link/model'
import { equalJson } from '../model/jsonValue'
import { canonicalizeText, inlineTextFromNode, inlineTextToNodes, normalizeInlineText, plainText, type InlineText } from './model'

export type InlineContent = InlineText | InlineLink

function canonicalizeContent(parts: InlineContent[]): InlineContent[] {
  const result: InlineContent[] = []
  for (const part of parts) {
    const previous = result.at(-1)
    if (part.type === 'text') {
      if (!part.text) continue
      if (previous?.type === 'text' && equalJson(previous.styles, part.styles)) {
        previous.text += part.text
      } else {
        result.push({ ...part, styles: { ...part.styles } })
      }
    } else if (previous?.type === 'link' && previous.href === part.href) {
      previous.content = canonicalizeText([...previous.content, ...part.content])
    } else {
      result.push({ ...part, content: canonicalizeText(part.content) })
    }
  }
  return result.length ? result : [plainText()]
}

export function normalizeInlineContent(input: unknown, invalid: (reason: string) => never): InlineContent[] {
  if (!Array.isArray(input)) return invalid('content должен быть массивом')
  return canonicalizeContent(Array.from(input).flatMap<InlineContent>(part =>
    isLinkRecord(part) ? normalizeLink(part, invalid) : normalizeInlineText([part], invalid),
  ))
}

export function sameInlineContent(left: InlineContent[], right: InlineContent[]): boolean {
  return equalJson(left, right) || equalJson(canonicalizeContent(left), canonicalizeContent(right))
}

export function inlineContentToNodes(parts: InlineContent[]): JSONContent[] {
  return parts.flatMap(part => part.type === 'text'
    ? inlineTextToNodes([part])
    : inlineTextToNodes(part.content).map(node => ({
      ...node,
      marks: [{ type: 'link', attrs: { href: part.href } }, ...(node.marks ?? [])],
    })),
  )
}

export function inlineContentFromNode(node: JSONContent): InlineContent[] {
  return canonicalizeContent((node.content ?? []).flatMap<InlineContent>(part => {
    const content = inlineTextFromNode({ content: [part] })
    const href: unknown = part.marks?.find(mark => mark.type === 'link')?.attrs?.href
    return typeof href === 'string'
      ? normalizeLink({ href, content }, reason => { throw new Error(reason) })
      : content
  }))
}

export function inlineContentText(parts: readonly InlineContent[]): string {
  return parts.map(part => part.type === 'text' ? part.text : part.content.map(text => text.text).join('')).join('')
}
