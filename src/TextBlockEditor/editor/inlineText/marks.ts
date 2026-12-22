import { Mark } from '@tiptap/core'
import { inlineColors, inlineStyleNames, type InlineStyle } from './model'
import { displayEditorColor } from './colorPalette'

export const inlineFormattingGroup = 'inlineFormatting'

const tags: Record<InlineStyle, readonly [string, ...string[]]> = {
  bold: ['strong', 'b'],
  italic: ['em', 'i'],
  underline: ['u'],
  strike: ['s', 'del', 'strike'],
  code: ['code'],
}

const booleanMarks = inlineStyleNames.map(name => Mark.create({
  name,
  group: inlineFormattingGroup,
  ...(name === 'code' && { excludes: inlineFormattingGroup, inclusive: false, code: true }),
  parseHTML: () => tags[name].map(tag => ({ tag })),
  renderHTML: () => [tags[name][0], 0],
}))

const colorMarks = inlineColors.map(name => Mark.create({
  name,
  group: inlineFormattingGroup,
  addAttributes() {
    return { value: { default: null, rendered: false, parseHTML: element => element.getAttribute('data-tbr-color-value') } }
  },
  parseHTML: () => [{ tag: `span[data-tbr-color="${name}"]` }],
  renderHTML({ mark }) {
    const { value } = mark.attrs
    const color = typeof value === 'string' ? displayEditorColor(name, value) : undefined
    const property = name === 'textColor' ? 'color' : 'background-color'
    return ['span', {
      'data-tbr-color': name,
      'data-tbr-color-value': value,
      ...(color && { style: `${property}: ${color}` }),
    }, 0]
  },
}))

export const inlineFormattingMarks = [...booleanMarks, ...colorMarks]
