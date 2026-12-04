import type { JSONContent } from '@tiptap/core'

export type BlockModel<Block> = {
  normalize: (input: Record<string, unknown>, id: string, invalid: (reason: string) => never) => Block
  sameData: (left: Block, right: Block) => boolean
}

export type BlockDefinition<Block> = BlockModel<Block> & {
  toNode: (block: Block) => JSONContent
  fromNode: (node: JSONContent, id: string) => Block
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
