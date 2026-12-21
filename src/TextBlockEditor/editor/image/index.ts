import type { BlockDefinition } from '../model/blockModel'
import { imageModel, type ImageBlock } from './model'

export type { ImageBlock } from './model'

export const imageBlock: BlockDefinition<ImageBlock> = {
  ...imageModel,
  toNode(block) {
    return {
      type: block.type,
      attrs: { id: block.id, props: structuredClone(block.props) },
    }
  },
  fromNode(node, id) {
    return imageModel.normalize({ props: node.attrs?.props }, id, reason => {
      throw new Error(`Блок ${id}: ${reason}.`)
    })
  },
}
