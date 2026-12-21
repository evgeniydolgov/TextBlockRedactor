import { normalizeInlineText, plainText, type InlineText } from '../inlineText/model'
import { isRecord } from '../model/blockModel'
import { maxLinkLength } from './url'

export type InlineLink = { type: 'link'; href: string; content: InlineText[] }

export function normalizeLink(input: Record<string, unknown>, invalid: (reason: string) => never): InlineLink | InlineText[] {
  if (typeof input.href !== 'string') return invalid('href ссылки должен быть строкой')
  const href = input.href
  const content = normalizeInlineText(input.content, invalid)
  const label = content.map(part => part.text).join('')

  if (!href.trim()) return content
  if (href.trim().length > maxLinkLength) {
    if (!label || label === href) return label ? content : [plainText(href)]
    return [...content, plainText(` — ${href}`)]
  }
  return { type: 'link', href, content: label ? content : [plainText(href)] }
}

export function isLinkRecord(input: unknown): input is Record<string, unknown> {
  return isRecord(input) && input.type === 'link'
}
