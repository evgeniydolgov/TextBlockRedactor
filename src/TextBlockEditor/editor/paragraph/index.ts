import type { BlockDefinition } from '../model/blockModel'
import { inlineContentFromNode, inlineContentToNodes } from '../inlineText/content'
import { isTextAlignment } from '../textAlignment/model'
import { createParagraph, paragraphModel, type ParagraphBlock } from './model'

export { createParagraph, type ParagraphBlock } from './model'

export const paragraphBlock: BlockDefinition<ParagraphBlock> = {
  ...paragraphModel,
  toNode(block) {
    const { textColor, backgroundColor, textAlignment } = block.props
    return {
      type: block.type,
      attrs: {
        id: block.id,
        ...(textColor !== 'default' && { textColor }),
        ...(backgroundColor !== 'default' && { backgroundColor }),
        ...(textAlignment !== 'left' && { textAlignment: textAlignment ?? null }),
      },
      content: inlineContentToNodes(block.content),
    }
  },
  fromNode(node, id) {
    const { textAlignment = 'left', textColor = 'default', backgroundColor = 'default' } = node.attrs ?? {}
    const block = createParagraph(id, '', isTextAlignment(textAlignment) ? textAlignment : null)
    return {
      ...block,
      props: { ...block.props, textColor, backgroundColor },
      content: inlineContentFromNode(node),
    }
  },
}
