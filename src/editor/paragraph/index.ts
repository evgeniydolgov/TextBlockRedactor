import type { BlockDefinition } from '../model/blockModel'
import { inlineContentFromNode, inlineContentToNodes } from '../inlineText/content'
import { isTextAlignment } from '../textAlignment/model'
import { createParagraph, paragraphModel, type ParagraphBlock } from './model'

export { createParagraph, type ParagraphBlock } from './model'

export const paragraphBlock: BlockDefinition<ParagraphBlock> = {
  ...paragraphModel,
  toNode(block) {
    const { textAlignment } = block.props
    return {
      type: block.type,
      attrs: { id: block.id, ...(textAlignment !== 'left' && { textAlignment: textAlignment ?? null }) },
      content: inlineContentToNodes(block.content),
    }
  },
  fromNode(node, id) {
    const { textAlignment = 'left' } = node.attrs ?? {}
    return {
      ...createParagraph(id, '', isTextAlignment(textAlignment) ? textAlignment : null),
      content: inlineContentFromNode(node),
    }
  },
}
