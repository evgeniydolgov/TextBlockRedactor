import type { JSONContent } from '@tiptap/core'
import { isRecord } from '../model/blockModel'
import { normalizeColor } from './colorPalette'
import { equalJson } from '../model/jsonValue'

export const inlineStyleNames = ['bold', 'italic', 'underline', 'strike', 'code'] as const
export const inlineColors = ['textColor', 'backgroundColor'] as const
export type InlineStyle = typeof inlineStyleNames[number]
export type InlineColor = typeof inlineColors[number]
export type InlineStyles = Partial<Record<InlineStyle, true> & Record<InlineColor, string>>
export type InlineText = { type: 'text'; text: string; styles: InlineStyles }
export type PlainText = { type: 'text'; text: string; styles: Record<string, never> }

const isInlineStyle = (name: string): name is InlineStyle =>
  inlineStyleNames.some(style => style === name)

const isInlineColor = (name: string): name is InlineColor => inlineColors.some(color => color === name)

function isColorValue(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value !== 'default'
}

function isTextPart(part: unknown): part is InlineText {
  return isRecord(part) && part.type === 'text' && typeof part.text === 'string' &&
    isRecord(part.styles) && Object.entries(part.styles).every(([name, value]) =>
      isInlineColor(name) ? isColorValue(value) : isInlineStyle(name) && value === true,
    ) &&
    (part.styles.code !== true || Object.keys(part.styles).length === 1)
}

export function isPlainTextPart(part: unknown): part is PlainText {
  return isTextPart(part) && Object.keys(part.styles).length === 0
}

export function plainText(text = ''): PlainText {
  return { type: 'text', text, styles: {} }
}

export function canonicalizeText(parts: InlineText[]): InlineText[] {
  const result: InlineText[] = []
  for (const part of parts) {
    if (!part.text) continue
    const previous = result.at(-1)
    if (previous && equalJson(previous.styles, part.styles)) {
      previous.text += part.text
    } else {
      result.push({ type: 'text', text: part.text, styles: { ...part.styles } })
    }
  }
  return result.length ? result : [plainText()]
}

export function normalizeInlineText(content: unknown, invalid: (reason: string) => never): InlineText[] {
  if (!Array.isArray(content)) return invalid('content должен быть массивом')
  const parts: unknown[] = Array.from(content, (part: unknown) => {
    if (!isRecord(part) || !isRecord(part.styles)) return part
    const styles = { ...part.styles }
    for (const name of inlineColors) {
      if (styles[name] === null || styles[name] === 'default') delete styles[name]
    }
    return { ...part, styles }
  })
  if (!parts.every(isTextPart)) return invalid('неподдерживаемый текстовый фрагмент или сочетание стилей')
  return canonicalizeText(parts.map(part => {
    const styles = { ...part.styles }
    for (const name of inlineColors) {
      const value = styles[name]
      if (value === undefined) continue
      const color = normalizeColor(name, value)
      if (color) styles[name] = color
      else delete styles[name]
    }
    return { ...part, styles }
  }))
}

export function inlineTextToNodes(parts: InlineText[]): JSONContent[] {
  return parts.filter(part => part.text).map(part => {
    const marks: { type: string; attrs?: { value: string } }[] =
      inlineStyleNames.filter(name => part.styles[name]).map(type => ({ type }))
    for (const type of inlineColors) {
      const value = part.styles[type]
      if (value !== undefined) marks.push({ type, attrs: { value } })
    }
    return { type: 'text', text: part.text, ...(marks.length > 0 && { marks }) }
  })
}

export function inlineTextFromNode(node: JSONContent): InlineText[] {
  return canonicalizeText((node.content ?? []).map(part => {
    const styles: InlineStyles = {}
    for (const mark of part.marks ?? []) {
      if (isInlineStyle(mark.type)) styles[mark.type] = true
      if (isInlineColor(mark.type) && isColorValue(mark.attrs?.value)) styles[mark.type] = mark.attrs.value
    }
    return { type: 'text', text: part.text ?? '', styles }
  }))
}
