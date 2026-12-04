import { isRecord, type BlockModel } from '../model/blockModel'

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
type ImageProps = { url: string; [key: string]: JsonValue }

export type ImageBlock = {
  id: string
  type: 'image'
  props: ImageProps
  children: []
}

function isJsonValue(value: unknown, ancestors: Set<object>): value is JsonValue {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true
  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'object' || ancestors.has(value)) return false
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null) return false

  ancestors.add(value)
  const entries = Array.isArray(value) ? Array.from(value) : Object.values(value)
  const valid = entries.every(item => isJsonValue(item, ancestors))
  ancestors.delete(value)
  return valid
}

function isJsonObject(value: unknown): value is { [key: string]: JsonValue } {
  return isRecord(value) && isJsonValue(value, new Set())
}

function equalJson(left: JsonValue, right: JsonValue): boolean {
  if (left === right) return true
  if (Array.isArray(left)) {
    return Array.isArray(right) && left.length === right.length &&
      left.every((value, index) => equalJson(value, right[index]))
  }
  if (!isRecord(left) || !isRecord(right)) return false
  const keys = Object.keys(left)
  return keys.length === Object.keys(right).length &&
    keys.every(key => Object.hasOwn(right, key) && equalJson(left[key], right[key]))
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
