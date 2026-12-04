import type { BlockDefinition } from '../model/blockModel'
import { createParagraph, paragraphModel, paragraphText, type ParagraphBlock } from './model'

export { createParagraph, type ParagraphBlock } from './model'

export const paragraphBlock: BlockDefinition<ParagraphBlock> = {
  ...paragraphModel,
  toNode(block) {
    const text = paragraphText(block)
    return {
      type: block.type,
      attrs: { id: block.id },
      content: text ? [{ type: 'text', text }] : [],
    }
  },
  fromNode(node, id) {
    return createParagraph(id, (node.content ?? []).map(part => part.text ?? '').join(''))
  },
}
