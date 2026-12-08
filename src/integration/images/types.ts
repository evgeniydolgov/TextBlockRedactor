export type UploadImage = (sourceUrl: string, options: { signal: AbortSignal }) => Promise<string>
export type UploadLocalFile = (file: File, options: { signal: AbortSignal }) => Promise<string>

export type ImageSourceStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export type EditorFileService = {
  upload(file: File): { result: PromiseLike<{ id: string }> }
  download(fileId: string): { result: PromiseLike<Blob> }
}
