import type { NoteBlock, NoteDocument } from '../editor'
import type { DeliverBlocks } from './diffBlocks'

export type BlockOperation =
  | { operation: 'DELETE'; ids: string[] }
  | { operation: 'CREATE'; blocks: NoteDocument; position: { after: string | null; before: string | null } }

export type EditorBlockUpdate = NoteBlock & { noteId: string }
export type EditorBlocksOperations = { noteId: string; operations: BlockOperation[] }

export type BlocksClient = {
  updateBlock(id: string, block: EditorBlockUpdate): Promise<unknown>
  updateBlocksOperations(request: EditorBlocksOperations): Promise<unknown>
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
