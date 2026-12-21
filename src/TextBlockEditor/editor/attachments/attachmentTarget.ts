import type { Node, ResolvedPos } from '@tiptap/pm/model'
import { isSimpleTextBlockType } from '../textBlock/model'

export type AfterBlockTarget = { afterBlockId: string }

export function afterBlockTarget(position: ResolvedPos): AfterBlockTarget | undefined {
  const { name } = position.parent.type
  if (position.depth !== 1 || !(name === 'heading' || name === 'codeBlock' || isSimpleTextBlockType(name))) return undefined
  const id: unknown = position.parent.attrs.id
  if (typeof id === 'string') return { afterBlockId: id }
  return undefined
}

export function resolveAfterBlock(doc: Node, target: AfterBlockTarget): number | undefined {
  let position: number | undefined
  doc.forEach((block, offset) => {
    if (block.attrs.id === target.afterBlockId) position = offset + block.nodeSize
  })
  return position
}
