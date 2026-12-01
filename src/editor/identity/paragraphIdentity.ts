import { v7 as uuidv7, validate, version } from 'uuid'

function isUuidV7(id: string | null | undefined): id is string {
  return typeof id === 'string' && validate(id) && version(id) === 7
}

export function normalizeParagraphIds(
  ids: readonly (string | null | undefined)[],
  createId: () => string = uuidv7,
): string[] {
  const reserved = new Set(ids.filter(isUuidV7))
  const used = new Set<string>()

  return (ids.length ? ids : [null]).map(id => {
    if (isUuidV7(id) && !used.has(id)) {
      used.add(id)
      return id
    }

    let nextId = createId()
    while (reserved.has(nextId) || used.has(nextId)) nextId = createId()
    used.add(nextId)
    return nextId
  })
}
