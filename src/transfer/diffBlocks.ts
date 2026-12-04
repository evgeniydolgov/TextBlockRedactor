import { sameBlock, type NoteBlock, type NoteDocument } from '../editor/model/noteDocument'

export type BlockChange =
  | { kind: 'edit'; block: NoteBlock }
  | { kind: 'range'; deletedIds: string[]; blocks: NoteDocument; after: string | null; before: string | null }

export type DeliverBlocks = (noteId: string, change: BlockChange) => Promise<void>

export function diffBlocks(base: NoteDocument, latest: NoteDocument): BlockChange | null {
  let start = 0
  let oldEnd = base.length
  let newEnd = latest.length
  while (start < oldEnd && start < newEnd && sameBlock(base[start], latest[start])) {
    start++
  }
  if (start === oldEnd && start === newEnd) return null

  while (oldEnd > start && newEnd > start && sameBlock(base[oldEnd - 1], latest[newEnd - 1])) {
    oldEnd--
    newEnd--
  }
  if (oldEnd - start === 1 && newEnd - start === 1 &&
    base[start].id === latest[start].id && base[start].type === latest[start].type) {
    return { kind: 'edit', block: latest[start] }
  }
  return {
    kind: 'range',
    deletedIds: base.slice(start, oldEnd).map(block => block.id),
    blocks: latest.slice(start, newEnd),
    after: base[start - 1]?.id ?? null,
    before: base[oldEnd]?.id ?? null,
  }
}
