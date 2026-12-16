export type EditorStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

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
