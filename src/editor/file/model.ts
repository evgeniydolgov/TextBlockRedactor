import type { BlockModel } from '../model/blockModel'
import { equalJson, isJsonObject, type JsonObject } from '../model/jsonValue'

type FileProps = JsonObject & { url: string; name?: string; caption?: string }

export type FileBlock = {
  id: string
  type: 'file'
  props: FileProps
  children: []
}

export const fileModel: BlockModel<FileBlock> = {
  normalize({ props, content }, id, invalid) {
    if (!isJsonObject(props) || typeof props.url !== 'string') {
      return invalid('props.url должен быть строкой, свойства файла должны быть сериализуемыми')
    }
    if (props.name !== undefined && typeof props.name !== 'string') {
      return invalid('props.name должен быть строкой')
    }
    if (props.caption !== undefined && typeof props.caption !== 'string') {
      return invalid('props.caption должен быть строкой')
    }
    if (content !== undefined && (!Array.isArray(content) || content.length !== 0)) {
      return invalid('content файла должен отсутствовать или быть пустым массивом')
    }
    return { id, type: 'file', props: structuredClone({ ...props, url: props.url }), children: [] }
  },
  sameData: (left, right) => equalJson(left.props, right.props),
}
