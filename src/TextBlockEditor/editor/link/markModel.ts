import type { JSONContent } from '@tiptap/core'

export const linkMarkName = 'link'

export function linkMarkAttributes(href: string) {
  return { href }
}

export function linkHrefFromMark(mark?: { attrs?: { href?: unknown } }): string | undefined {
  const href = mark?.attrs?.href
  return typeof href === 'string' ? href : undefined
}

export function withLinkMark(node: JSONContent, href: string): JSONContent {
  return {
    ...node,
    marks: [{ type: linkMarkName, attrs: linkMarkAttributes(href) }, ...(node.marks ?? [])],
  }
}

export function linkHrefFromTextNode(node: JSONContent): string | undefined {
  return linkHrefFromMark(node.marks?.find(mark => mark.type === linkMarkName))
}
