import type { BlockDefinition } from '../model/blockModel'
import { inlineTextFromNode, inlineTextToNodes } from '../inlineText/model'
import { createParagraph, paragraphModel, type ParagraphBlock } from './model'

export { createParagraph, type ParagraphBlock } from './model'

export const paragraphBlock: BlockDefinition<ParagraphBlock> = {
  ...paragraphModel,
  toNode(block) {
    return {
      type: block.type,
      attrs: { id: block.id },
      content: inlineTextToNodes(block.content),
    }
  },
  fromNode(node, id) {
    return { ...createParagraph(id), content: inlineTextFromNode(node) }
  },
}
