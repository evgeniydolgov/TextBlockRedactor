import type { BlockDefinition } from '../model/blockModel'
import { equalJson, isJsonObject, type JsonObject } from '../model/jsonValue'
import { inlineContentFromNode, inlineContentToNodes, normalizeInlineContent, sameInlineContent, type InlineContent } from '../inlineText/content'
import type { ParagraphBlock } from '../paragraph/model'
import { normalizeColor } from '../inlineText/colorPalette'
import { inlineColors } from '../inlineText/model'
import { isBlockColor } from './blockColors'
import { isTextAlignment } from '../textAlignment/model'

export const simpleTextBlockTypes = ['quote', 'bulletListItem', 'numberedListItem', 'checkListItem'] as const
export type SimpleTextBlockType = typeof simpleTextBlockTypes[number]
export type SimpleTextBlock<Type extends SimpleTextBlockType = SimpleTextBlockType> =
  Omit<ParagraphBlock, 'type' | 'props'> & { type: Type; props?: JsonObject }

type PropValidator = (value: unknown) => boolean

const colorProps = {
  textColor: isBlockColor,
  backgroundColor: isBlockColor,
}
const listProps = {
  ...colorProps,
  textAlignment: isTextAlignment,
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
  content: InlineContent[],
  props?: JsonObject | null,
): SimpleTextBlock<Type> {
  return { id, type, content, children: [], ...(props && { props: structuredClone(props) }) }
}

export function defineSimpleTextBlock<Type extends SimpleTextBlockType>(type: Type): BlockDefinition<SimpleTextBlock<Type>> {
  return {
    normalize({ props, content }, id, invalid) {
      let normalized: JsonObject | undefined
      if (props !== undefined) {
        if (!isJsonObject(props)) return invalid('props должен быть сериализуемым объектом')
        for (const [name, validate] of Object.entries(blockProps[type])) {
          if (Object.hasOwn(props, name) && !validate(props[name])) return invalid(`неверное значение props.${name}`)
        }
        normalized = { ...props }
      }
      if (normalized) {
        for (const name of inlineColors) {
          const value = normalized[name]
          if (!isBlockColor(value) || value === 'default') continue
          const color = normalizeColor(name, value)
          if (color) normalized[name] = color
          else delete normalized[name]
        }
      }
      return createTextBlock(type, id, normalizeInlineContent(content, invalid), normalized)
    },
    sameData: (left, right) => sameInlineContent(left.content, right.content) &&
      equalJson(left.props ?? null, right.props ?? null),
    toNode(block) {
      return {
        type,
        attrs: { id: block.id, props: block.props ?? null },
        content: inlineContentToNodes(block.content),
      }
    },
    fromNode: (node, id) => createTextBlock(type, id, inlineContentFromNode(node), node.attrs?.props),
  }
}
