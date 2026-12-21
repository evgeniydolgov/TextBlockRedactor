import type { BlockDefinition } from '../model/blockModel'
import { fileModel, type FileBlock } from './model'

export type { FileBlock } from './model'

export const fileBlock: BlockDefinition<FileBlock> = {
  ...fileModel,
  toNode(block) {
    return {
      type: block.type,
      attrs: { id: block.id, props: structuredClone(block.props) },
    }
  },
  fromNode(node, id) {
    return fileModel.normalize({ props: node.attrs?.props, content: node.content }, id, reason => {
      throw new Error(`Блок ${id}: ${reason}.`)
    })
  },
}
