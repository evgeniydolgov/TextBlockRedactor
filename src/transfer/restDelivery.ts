import type { NoteDocument, ParagraphBlock } from '../editor'
import type { DeliverBlocks } from './diffBlocks'

export type BlockOperation =
  | { operation: 'DELETE'; ids: string[] }
  | { operation: 'CREATE'; blocks: NoteDocument; position: { after: string | null; before: string | null } }

export type BlocksClient = {
  updateBlock(id: string, block: ParagraphBlock & { noteId: string }): Promise<unknown>
  updateBlocksOperations(request: { noteId: string; operations: BlockOperation[] }): Promise<unknown>
}

export function createRestDelivery(client: BlocksClient): DeliverBlocks {
  return async (noteId, change) => {
    if (change.kind === 'edit') {
      await client.updateBlock(change.block.id, { ...change.block, noteId })
      return
    }

    const operations: BlockOperation[] = []
    if (change.deletedIds.length) {
      operations.push({ operation: 'DELETE', ids: change.deletedIds })
    }
    if (change.blocks.length) {
      operations.push({
        operation: 'CREATE',
        blocks: change.blocks,
        position: { after: change.after, before: change.before },
      })
    }
    await client.updateBlocksOperations({ noteId, operations })
  }
}
