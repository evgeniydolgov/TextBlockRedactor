import { isRecord, type BlockModel } from '../model/blockModel'
import { inlineContentText, normalizeInlineContent, sameInlineContent, type InlineContent } from '../inlineText/content'
import { plainText } from '../inlineText/model'
import { normalizeColor } from '../inlineText/colorPalette'
import { isBlockColor } from '../textBlock/blockColors'
import { isTextAlignment, type TextAlignment } from '../textAlignment/model'

export type ParagraphBlock = {
  id: string
  type: 'paragraph'
  props: {
    textColor: string
    backgroundColor: string
    textAlignment?: TextAlignment
  }
  content: InlineContent[]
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
  return inlineContentText(block.content)
}

export const paragraphModel: BlockModel<ParagraphBlock> = {
  normalize({ props, content }, id, invalid) {
    if (!isRecord(props)) return invalid('требуются свойства абзаца')
    const { textColor, backgroundColor, textAlignment } = props
    if (!isBlockColor(textColor) || !isBlockColor(backgroundColor)) {
      return invalid('props.textColor и props.backgroundColor должны быть непустыми строками')
    }
    if (textAlignment !== undefined && !isTextAlignment(textAlignment)) {
      return invalid('неверное значение props.textAlignment')
    }
    return {
      id,
      type: 'paragraph',
      props: {
        textColor: normalizeColor('textColor', textColor) ?? 'default',
        backgroundColor: normalizeColor('backgroundColor', backgroundColor) ?? 'default',
        ...(isTextAlignment(textAlignment) && { textAlignment }),
      },
      content: normalizeInlineContent(content, invalid),
      children: [],
    }
  },
  sameData: (left, right) => left.props.textAlignment === right.props.textAlignment &&
    left.props.textColor === right.props.textColor && left.props.backgroundColor === right.props.backgroundColor &&
    sameInlineContent(left.content, right.content),
}
