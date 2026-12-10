import { codeBlock } from '../codeBlock/model'
import { dividerBlock } from '../divider'
import { fileBlock } from '../file'
import { headingBlock } from '../heading'
import { isBlockId } from '../identity/blockIdentity'
import { imageBlock } from '../image'
import { paragraphBlock } from '../paragraph'
import { tableBlock } from '../table'
import { defineSimpleTextBlock } from '../textBlock/model'
import { isRecord, type BlockDefinition } from './blockModel'

export { createParagraph, type ParagraphBlock } from '../paragraph'
export type { CodeBlock } from '../codeBlock/model'
export type { DividerBlock } from '../divider'
export type { FileBlock } from '../file'
export type { HeadingBlock, HeadingLevel } from '../heading'
export type { ImageBlock } from '../image'
export type { TableBlock } from '../table'

const definitions = {
  paragraph: paragraphBlock,
  heading: headingBlock,
  quote: defineSimpleTextBlock('quote'),
  bulletListItem: defineSimpleTextBlock('bulletListItem'),
  numberedListItem: defineSimpleTextBlock('numberedListItem'),
  checkListItem: defineSimpleTextBlock('checkListItem'),
  codeBlock,
  image: imageBlock,
  file: fileBlock,
  table: tableBlock,
  divider: dividerBlock,
}

export type BlockType = keyof typeof definitions
export type NoteBlock<Type extends BlockType = BlockType> =
  ReturnType<(typeof definitions)[Type]['normalize']> & { type: Type }
export type NoteDocument = NoteBlock[]

export const blockTypes: { [Type in BlockType]: BlockDefinition<NoteBlock<Type>> } = definitions

export function isBlockType(type: unknown): type is BlockType {
  return typeof type === 'string' && Object.hasOwn(blockTypes, type)
}

export function normalizeNoteDocument(input: unknown): NoteDocument {
  if (!Array.isArray(input)) throw new Error('Ожидался массив блоков.')

  const ids = new Set<string>()
  return Array.from(input, (block: unknown, index) => {
    const invalid = (reason: string): never => {
      throw new Error(`Блок ${index + 1}: ${reason}.`)
    }

    if (!isRecord(block)) return invalid('неверная структура блока')
    const { id, type, children } = block
    if (!isBlockId(id)) {
      return invalid('id должен быть UUID v7')
    }
    const idKey = id.toLowerCase()
    if (ids.has(idKey)) return invalid('повторяющийся id')
    ids.add(idKey)
    if (!isBlockType(type)) return invalid(`поддерживаемые типы: ${Object.keys(blockTypes).join(', ')}`)
    if (!Array.isArray(children) || children.length !== 0) {
      return invalid('вложенные блоки не поддерживаются')
    }
    return blockTypes[type].normalize(block, id, invalid)
  })
}

export function sameBlock<Type extends BlockType>(left: NoteBlock<Type>, right: NoteBlock<Type>): boolean {
  return left.id === right.id && left.type === right.type && blockTypes[left.type].sameData(left, right)
}
