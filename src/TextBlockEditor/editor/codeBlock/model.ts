import type { BlockDefinition } from '../model/blockModel'
import { equalJson, isJsonObject, type JsonObject } from '../model/jsonValue'
import { isPlainTextPart, plainText, type PlainText } from '../inlineText/model'
import { paragraphText } from '../paragraph/model'

export const defaultCodeLanguage = 'text'

export type CodeBlock = {
  id: string
  type: 'codeBlock'
  props?: JsonObject & { language?: string }
  content: PlainText[]
  children: []
}

function createCodeBlock(id: string, text: string, props?: CodeBlock['props'] | null): CodeBlock {
  return {
    id,
    type: 'codeBlock',
    ...(props && { props: structuredClone(props) }),
    content: text ? [plainText(text)] : [],
    children: [],
  }
}

export const codeBlock: BlockDefinition<CodeBlock> = {
  normalize({ props, content = [] }, id, invalid) {
    let validatedProps: JsonObject | undefined
    if (props !== undefined) {
      if (!isJsonObject(props)) return invalid('props блока кода должен быть объектом')
      if (Object.hasOwn(props, 'language') && typeof props.language !== 'string') {
        return invalid('props.language должен быть строкой')
      }
      validatedProps = props
    }
    if (!Array.isArray(content) || !content.every(isPlainTextPart)) {
      return invalid('требуются текстовые фрагменты со styles: {}')
    }
    return createCodeBlock(id, content.map(part => part.text).join(''), validatedProps)
  },
  sameData: (left, right) => paragraphText(left) === paragraphText(right) &&
    equalJson(left.props ?? null, right.props ?? null),
  toNode(block) {
    const text = paragraphText(block)
    return {
      type: block.type,
      attrs: { id: block.id, props: block.props ?? null },
      content: text ? [{ type: 'text', text }] : [],
    }
  },
  fromNode(node, id) {
    const text = (node.content ?? []).map(part => part.text ?? '').join('')
    return createCodeBlock(id, text, node.attrs?.props)
  },
}
