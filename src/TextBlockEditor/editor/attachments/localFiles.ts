import type { LocalFile } from './uploadFeature'

export function localFiles(transfer: DataTransfer): LocalFile[] {
  const items = Array.from(transfer.items ?? []).filter(item => item.kind === 'file')
  const entries = items.map(item => ({ item, directory: item.webkitGetAsEntry?.()?.isDirectory }))
  const fileList = Array.from(transfer.files ?? [])
  const files = fileList.length && !entries.some(entry => entry.directory) ? fileList : entries.flatMap(({ item, directory }) => {
    const file = directory ? null : item.getAsFile()
    return file ? [file] : []
  })
  return files.filter(file => file.size > 0).map(file => ({
    type: file.type.startsWith('image/') ? 'image' : 'file', file,
  }))
}
