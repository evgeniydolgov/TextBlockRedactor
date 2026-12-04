import type { JSONContent } from '@tiptap/core'
import { v7 as uuidv7 } from 'uuid'
import { createParagraph } from '../paragraph'
import { blockTypes, isBlockType, type BlockType, type NoteBlock, type NoteDocument } from './noteDocument'

function blockToNode<Type extends BlockType>(block: NoteBlock<Type>): JSONContent {
  return blockTypes[block.type].toNode(block)
}

export function noteDocumentToTiptap(
  blocks: NoteDocument,
  createId: () => string = uuidv7,
): JSONContent {
  const document = blocks.length ? blocks : [createParagraph(createId())]
  return { type: 'doc', content: document.map(blockToNode) }
}

export function tiptapToNoteDocument(document: JSONContent): NoteDocument {
  return (document.content ?? []).map(node => {
    if (!isBlockType(node.type)) throw new Error(`Unsupported editor block type: ${node.type}`)
    const id: unknown = node.attrs?.id
    if (typeof id !== 'string' || !id) throw new Error('Block ID must be assigned before export')
    return blockTypes[node.type].fromNode(node, id)
  })
}
