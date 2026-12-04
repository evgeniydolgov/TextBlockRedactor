export type EditorFileService = {
  upload(file: File): { result: PromiseLike<{ id: string }> }
  download(fileId: string): { result: PromiseLike<Blob> }
}
