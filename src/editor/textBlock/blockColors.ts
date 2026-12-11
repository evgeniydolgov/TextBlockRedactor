import type { Attribute } from '@tiptap/core'
import { inlineColors, type InlineColor } from '../inlineText/model'

export function isBlockColor(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

export function displayBlockColor(value: unknown): string | undefined {
  if (typeof value === 'string' && value !== 'default' && /^[\w#(),.% /+-]+$/.test(value)) return value
}

export const colorProperties = {
  textColor: 'color',
  backgroundColor: 'background-color',
} as const satisfies Record<InlineColor, string>

export const blockColorAttributes = Object.fromEntries(inlineColors.map(name => [
  name,
  {
    default: 'default',
    parseHTML: () => null,
    renderHTML: attributes => {
      const color = displayBlockColor(attributes[name])
      return color ? { style: `${colorProperties[name]}: ${color}` } : {}
    },
  } satisfies Attribute,
]))
