export type EditorStorage = {
  getItem(key: string): string | null | undefined
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export function readStorageItem(storage: EditorStorage, key: string): string | null {
  return storage.getItem(key) ?? null
}

// Access can fail even when reading the browser's localStorage property.
export const browserStorage: EditorStorage = {
  getItem(key) {
    return globalThis.localStorage.getItem(key)
  },
  setItem(key, value) {
    globalThis.localStorage.setItem(key, value)
  },
  removeItem(key) {
    globalThis.localStorage.removeItem(key)
  },
}
