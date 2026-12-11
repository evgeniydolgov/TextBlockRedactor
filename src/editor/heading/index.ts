import { isRecord, type BlockDefinition } from '../model/blockModel'
import { sameInlineContent } from '../inlineText/content'
import { paragraphBlock } from '../paragraph'
import type { ParagraphBlock } from '../paragraph/model'

export const headingLevels = [1, 2, 3, 4, 5, 6] as const
export type HeadingLevel = typeof headingLevels[number]
export type HeadingBlock = Omit<ParagraphBlock, 'type' | 'props'> & {
  type: 'heading'
  props: ParagraphBlock['props'] & { level: HeadingLevel }
}

export function isHeadingLevel(level: unknown): level is HeadingLevel {
  return headingLevels.some(value => value === level)
}

function toHeading(paragraph: ParagraphBlock, level: HeadingLevel): HeadingBlock {
  return { ...paragraph, type: 'heading', props: { ...paragraph.props, level } }
}

export const headingBlock: BlockDefinition<HeadingBlock> = {
  normalize(block, id, invalid) {
    const level = isRecord(block.props) ? block.props.level : undefined
    if (!isHeadingLevel(level)) return invalid('уровень заголовка должен быть целым числом от 1 до 6')
    return toHeading(paragraphBlock.normalize(block, id, invalid), level)
  },
  sameData(left, right) {
    return left.props.level === right.props.level && left.props.textAlignment === right.props.textAlignment &&
      sameInlineContent(left.content, right.content)
  },
  toNode(block) {
    const node = paragraphBlock.toNode({ ...block, type: 'paragraph' })
    return { ...node, type: 'heading', attrs: { ...node.attrs, level: block.props.level } }
  },
  fromNode(node, id) {
    const level: unknown = node.attrs?.level
    if (!isHeadingLevel(level)) throw new Error('Invalid editor heading level')
    return toHeading(paragraphBlock.fromNode(node, id), level)
  },
}
