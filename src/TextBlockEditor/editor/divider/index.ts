import type { BlockDefinition } from '../model/blockModel'
import { isJsonObject } from '../model/jsonValue'

export type DividerBlock = {
  id: string
  type: 'divider'
  props: Record<string, never>
  children: []
}

function createDivider(id: string): DividerBlock {
  return { id, type: 'divider', props: {}, children: [] }
}

export const dividerBlock: BlockDefinition<DividerBlock> = {
  normalize({ props, content }, id, invalid) {
    if (props !== undefined && (!isJsonObject(props) || Object.keys(props).length !== 0)) {
      return invalid('props разделителя должен отсутствовать или быть пустым объектом')
    }
    if (content !== undefined && (!Array.isArray(content) || content.length !== 0)) {
      return invalid('content разделителя должен отсутствовать или быть пустым массивом')
    }
    return createDivider(id)
  },
  sameData: () => true,
  toNode: block => ({ type: block.type, attrs: { id: block.id } }),
  fromNode: (_node, id) => createDivider(id),
}
