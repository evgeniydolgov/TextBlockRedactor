import { validate, version } from 'uuid'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalidBlock(index: number, reason: string): never {
  throw new Error(`Блок ${index + 1}: ${reason}. Поддерживаются только обычные абзацы без форматирования.`)
}

function isPlainTextPart(part: unknown): part is { text: string } {
  return isRecord(part) && part.type === 'text' && typeof part.text === 'string' &&
    isRecord(part.styles) && Object.keys(part.styles).length === 0
}

export function validateEditorParagraphs(editor: unknown) {
  if (!isRecord(editor)) {
    throw new Error('Ожидался editor с массивом document.')
  }
  const blocks = editor.document
  if (!Array.isArray(blocks)) {
    throw new Error('Ожидался массив editor.document.')
  }

  const ids = new Set<string>()
  return blocks.map((block: unknown, index) => {
    if (!isRecord(block)) return invalidBlock(index, 'неверная структура блока')
    const { id, type, props, content, children } = block
    if (typeof id !== 'string' || !validate(id) || version(id) !== 7) {
      return invalidBlock(index, 'id должен быть UUID v7')
    }
    const idKey = id.toLowerCase()
    if (ids.has(idKey)) return invalidBlock(index, 'повторяющийся id')
    ids.add(idKey)
    if (type !== 'paragraph') return invalidBlock(index, 'тип должен быть paragraph')
    if (
      !isRecord(props) || props.textColor !== 'default' ||
      props.backgroundColor !== 'default' || props.textAlignment !== 'left'
    ) return invalidBlock(index, 'требуются стандартные props')
    if (!Array.isArray(children) || children.length !== 0) {
      return invalidBlock(index, 'вложенные блоки не поддерживаются')
    }
    if (!Array.isArray(content)) return invalidBlock(index, 'content должен быть массивом')
    if (!content.every(isPlainTextPart)) {
      return invalidBlock(index, 'требуются текстовые фрагменты со styles: {}')
    }
    return { id, content }
  })
}
