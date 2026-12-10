import { isRecord, type BlockModel } from '../model/blockModel'
import { normalizeInlineText, plainText, sameInlineText, type InlineText } from '../inlineText/model'

export type ParagraphBlock = {
  id: string
  type: 'paragraph'
  props: {
    textColor: 'default'
    backgroundColor: 'default'
    textAlignment: 'left'
  }
  content: InlineText[]
  children: []
}

export function createParagraph(id: string, text = ''): ParagraphBlock {
  return {
    id,
    type: 'paragraph',
    props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
    content: [plainText(text)],
    children: [],
  }
}

export function paragraphText(block: Pick<ParagraphBlock, 'content'>): string {
  return block.content.map(part => part.text).join('')
}

export const paragraphModel: BlockModel<ParagraphBlock> = {
  normalize({ props, content }, id, invalid) {
    if (
      !isRecord(props) || props.textColor !== 'default' ||
      props.backgroundColor !== 'default' || props.textAlignment !== 'left'
    ) return invalid('требуются стандартные props')
    return { ...createParagraph(id), content: normalizeInlineText(content, invalid) }
  },
  sameData: (left, right) => sameInlineText(left.content, right.content),
}
