import { isRecord, type BlockModel } from '../model/blockModel'

export type ParagraphBlock = {
  id: string
  type: 'paragraph'
  props: {
    textColor: 'default'
    backgroundColor: 'default'
    textAlignment: 'left'
  }
  content: { type: 'text'; text: string; styles: Record<string, never> }[]
  children: []
}

export function createParagraph(id: string, text = ''): ParagraphBlock {
  return {
    id,
    type: 'paragraph',
    props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
    content: [{ type: 'text', text, styles: {} }],
    children: [],
  }
}

export function paragraphText(block: Pick<ParagraphBlock, 'content'>): string {
  return block.content.map(part => part.text).join('')
}

export function isPlainTextPart(part: unknown): part is ParagraphBlock['content'][number] {
  return isRecord(part) && part.type === 'text' && typeof part.text === 'string' &&
    isRecord(part.styles) && Object.keys(part.styles).length === 0
}

export const paragraphModel: BlockModel<ParagraphBlock> = {
  normalize({ props, content }, id, invalid) {
    if (
      !isRecord(props) || props.textColor !== 'default' ||
      props.backgroundColor !== 'default' || props.textAlignment !== 'left'
    ) return invalid('требуются стандартные props')
    if (!Array.isArray(content)) return invalid('content должен быть массивом')
    if (!content.every(isPlainTextPart)) return invalid('требуются текстовые фрагменты со styles: {}')
    return createParagraph(id, content.map(part => part.text).join(''))
  },
  sameData: (left, right) => paragraphText(left) === paragraphText(right),
}
