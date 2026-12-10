import type { BlockDefinition } from '../model/blockModel'
import { equalJson, isJsonObject, type JsonObject } from '../model/jsonValue'
import { inlineTextFromNode, inlineTextToNodes, normalizeInlineText, sameInlineText, type InlineText } from '../inlineText/model'
import type { ParagraphBlock } from '../paragraph/model'

export const simpleTextBlockTypes = ['quote', 'bulletListItem', 'numberedListItem', 'checkListItem'] as const
export type SimpleTextBlockType = typeof simpleTextBlockTypes[number]
export type SimpleTextBlock<Type extends SimpleTextBlockType = SimpleTextBlockType> =
  Omit<ParagraphBlock, 'type' | 'props'> & { type: Type; props?: JsonObject }

const alignments = ['left', 'center', 'right', 'justify']
type PropValidator = (value: unknown) => boolean

const colorProps = {
  textColor: (value: unknown) => typeof value === 'string',
  backgroundColor: (value: unknown) => typeof value === 'string',
}
const listProps = {
  ...colorProps,
  textAlignment: (value: unknown) => typeof value === 'string' && alignments.includes(value),
}
const blockProps: Record<SimpleTextBlockType, Record<string, PropValidator>> = {
  quote: colorProps,
  bulletListItem: listProps,
  numberedListItem: { ...listProps, start: value => typeof value === 'number' },
  checkListItem: { ...listProps, checked: value => typeof value === 'boolean' },
}

export function isSimpleTextBlockType(type: unknown): type is SimpleTextBlockType {
  return simpleTextBlockTypes.some(name => name === type)
}

export function commonTextBlockProps(type: SimpleTextBlockType, props: JsonObject | null): JsonObject | null {
  if (!props) return null
  const allowed = type === 'quote' ? colorProps : listProps
  const common = Object.fromEntries(Object.entries(props).filter(([name]) => Object.hasOwn(allowed, name)))
  return Object.keys(common).length ? common : null
}

function createTextBlock<Type extends SimpleTextBlockType>(
  type: Type,
  id: string,
  content: InlineText[],
  props?: JsonObject | null,
): SimpleTextBlock<Type> {
  return { id, type, content, children: [], ...(props && { props: structuredClone(props) }) }
}

export function defineSimpleTextBlock<Type extends SimpleTextBlockType>(type: Type): BlockDefinition<SimpleTextBlock<Type>> {
  return {
    normalize({ props, content }, id, invalid) {
      if (props !== undefined) {
        if (!isJsonObject(props)) return invalid('props должен быть сериализуемым объектом')
        for (const [name, validate] of Object.entries(blockProps[type])) {
          if (Object.hasOwn(props, name) && !validate(props[name])) return invalid(`неверное значение props.${name}`)
        }
      }
      return createTextBlock(type, id, normalizeInlineText(content, invalid), props)
    },
    sameData: (left, right) => sameInlineText(left.content, right.content) &&
      equalJson(left.props ?? null, right.props ?? null),
    toNode(block) {
      return {
        type,
        attrs: { id: block.id, props: block.props ?? null },
        content: inlineTextToNodes(block.content),
      }
    },
    fromNode: (node, id) => createTextBlock(type, id, inlineTextFromNode(node), node.attrs?.props),
  }
}
