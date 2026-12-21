import type { BlockModel } from '../model/blockModel'
import { equalJson, isJsonObject, type JsonObject } from '../model/jsonValue'

type ImageProps = JsonObject & { url: string }

export type ImageBlock = {
  id: string
  type: 'image'
  props: ImageProps
  children: []
}

export function createImage(id: string, props: ImageProps): ImageBlock {
  return { id, type: 'image', props: structuredClone(props), children: [] }
}

export const imageModel: BlockModel<ImageBlock> = {
  normalize({ props, content }, id, invalid) {
    if (!isJsonObject(props) || typeof props.url !== 'string') {
      return invalid('props.url должен быть строкой, свойства картинки должны быть сериализуемыми')
    }
    if (content !== undefined && (!Array.isArray(content) || content.length !== 0)) {
      return invalid('content картинки должен отсутствовать или быть пустым массивом')
    }
    return createImage(id, { ...props, url: props.url })
  },
  sameData: (left, right) => equalJson(left.props, right.props),
}
