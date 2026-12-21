import type { Schema } from '@tiptap/pm/model'
import { inlineContentToNodes } from '../inlineText/content'
import { plainText } from '../inlineText/model'
import { parseMarkdownBlocks } from './blocks'
import { parseMarkdownInline } from './inline'

export function parseFormattedMarkdown(source: string, schema: Schema) {
  if (!source.trim()) return undefined

  const { blocks, hasStructure } = parseMarkdownBlocks(source)
  let recognized = hasStructure
  const parsed = blocks.map(block => {
    const text = block.lines.join('\n')
    const result = 'literal' in block && block.literal
      ? { content: [plainText(text)], hasFormatting: false }
      : parseMarkdownInline(text)
    recognized ||= result.hasFormatting
    return { block, content: result.content }
  })
  if (!recognized || !parsed.length) return undefined

  const nodes = parsed.map(({ block, content }) => {
    const inline = inlineContentToNodes(content).map(node => schema.nodeFromJSON(node))
    const attrs = block.type === 'heading' ? { level: block.level }
      : block.type === 'checkListItem' ? { props: { checked: block.checked } }
        : block.type === 'numberedListItem' && block.start !== undefined ? { props: { start: block.start } }
          : null
    return schema.nodes[block.type].create(attrs, inline)
  })

  return {
    blocks: nodes,
    inline: nodes.length === 1 && nodes[0].type === schema.nodes.paragraph && nodes[0].content.size > 0,
  }
}
