import { DOMSerializer, type Fragment, type Schema } from '@tiptap/pm/model'
import { backgroundVariables } from '../inlineText/colorPalette'

export function createClipboardSerializer(schema: Schema, theme: 'light' | 'dark') {
  const { nodes, marks } = DOMSerializer.fromSchema(schema)
  const variables = backgroundVariables(theme)
  return new class extends DOMSerializer {
    override serializeFragment(fragment: Fragment, options: { document?: Document } = {}, target?: HTMLElement | DocumentFragment) {
      const result = super.serializeFragment(fragment, options, target)
      if (!target) {
        for (const element of result.querySelectorAll<HTMLElement>('[style]')) {
          const variable = element.style.backgroundColor.match(/^var\((--tbr-document-background-\w+),\s*#[\da-f]+\)$/i)
          if (variable && variables[variable[1]]) element.style.backgroundColor = variables[variable[1]]
        }
      }
      return result
    }
  }(nodes, marks)
}
