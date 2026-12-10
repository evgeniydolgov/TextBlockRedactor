import { Mark } from '@tiptap/core'
import { inlineStyleNames, type InlineStyle } from './model'

export const inlineFormattingGroup = 'inlineFormatting'

const tags: Record<InlineStyle, string> = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strike: 's',
  code: 'code',
}

export const inlineFormattingMarks = inlineStyleNames.map(name => Mark.create({
  name,
  group: inlineFormattingGroup,
  ...(name === 'code' && { excludes: inlineFormattingGroup, inclusive: false, code: true }),
  parseHTML: () => [{ tag: tags[name] }],
  renderHTML: () => [tags[name], 0],
}))
