import type { NoteDocument, ParagraphBlock } from '../editor'

export type BlockChange =
  | { kind: 'edit'; block: ParagraphBlock }
  | { kind: 'range'; deletedIds: string[]; blocks: NoteDocument; after: string | null; before: string | null }

export type DeliverBlocks = (noteId: string, change: BlockChange) => Promise<void>

function sameParagraph(left: ParagraphBlock, right: ParagraphBlock) {
  // For supported plain paragraphs only identity and text can vary.
  return left.id === right.id &&
    left.content.map(part => part.text).join('') === right.content.map(part => part.text).join('')
}

export function diffBlocks(base: NoteDocument, latest: NoteDocument): BlockChange | null {
  let start = 0
  let oldEnd = base.length
  let newEnd = latest.length
  while (start < oldEnd && start < newEnd && sameParagraph(base[start], latest[start])) {
    start++
  }
  if (start === oldEnd && start === newEnd) return null

  while (oldEnd > start && newEnd > start && sameParagraph(base[oldEnd - 1], latest[newEnd - 1])) {
    oldEnd--
    newEnd--
  }
  if (oldEnd - start === 1 && newEnd - start === 1 && base[start].id === latest[start].id) {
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
