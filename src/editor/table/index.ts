import type { BlockDefinition } from '../model/blockModel'
import { tableModel, type TableBlock } from './model'

export type { TableBlock } from './model'

export const tableBlock: BlockDefinition<TableBlock> = {
  ...tableModel,
  toNode(block) {
    return {
      type: block.type,
      attrs: { id: block.id, props: { ...block.props }, tableContent: structuredClone(block.content) },
    }
  },
  fromNode(node, id) {
    return tableModel.normalize({ props: node.attrs?.props, content: node.attrs?.tableContent }, id, reason => {
      throw new Error(`Блок ${id}: ${reason}.`)
    })
  },
}
