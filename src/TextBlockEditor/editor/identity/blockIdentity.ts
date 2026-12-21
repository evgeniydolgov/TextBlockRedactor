import { v7 as uuidv7, validate, version } from 'uuid'

export function isBlockId(id: unknown): id is string {
  return typeof id === 'string' && validate(id) && version(id) === 7
}

export function normalizeBlockIds(
  ids: readonly (string | null | undefined)[],
  createId: () => string = uuidv7,
): string[] {
  const reserved = new Set(ids.filter(isBlockId).map(id => id.toLowerCase()))
  const used = new Set<string>()

  return (ids.length ? ids : [null]).map(id => {
    if (isBlockId(id) && !used.has(id.toLowerCase())) {
      used.add(id.toLowerCase())
      return id
    }

    let nextId = createId()
    while (reserved.has(nextId.toLowerCase()) || used.has(nextId.toLowerCase())) nextId = createId()
    used.add(nextId.toLowerCase())
    return nextId
  })
}
