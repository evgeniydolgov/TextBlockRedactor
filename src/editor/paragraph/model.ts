import { isRecord, type BlockModel } from '../model/blockModel'
import { normalizeInlineText, plainText, sameInlineText, type InlineText } from '../inlineText/model'
import { isTextAlignment, type TextAlignment } from '../textAlignment/model'

export type ParagraphBlock = {
  id: string
  type: 'paragraph'
  props: {
    textColor: 'default'
    backgroundColor: 'default'
    textAlignment?: TextAlignment
  }
  content: InlineText[]
  children: []
}

export function createParagraph(id: string, text = '', textAlignment: TextAlignment | null = 'left'): ParagraphBlock {
  return {
    id,
    type: 'paragraph',
    props: { textColor: 'default', backgroundColor: 'default', ...(textAlignment && { textAlignment }) },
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
      props.backgroundColor !== 'default'
    ) return invalid('требуются стандартные props')
    const { textAlignment } = props
    if (textAlignment !== undefined && !isTextAlignment(textAlignment)) {
      return invalid('неверное значение props.textAlignment')
    }
    return {
      ...createParagraph(id, '', isTextAlignment(textAlignment) ? textAlignment : null),
      content: normalizeInlineText(content, invalid),
    }
  },
  sameData: (left, right) => left.props.textAlignment === right.props.textAlignment &&
    sameInlineText(left.content, right.content),
}
