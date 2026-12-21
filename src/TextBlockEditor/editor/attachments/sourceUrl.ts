export function readAttachmentSourceUrl(value: string | null): string | undefined {
  const src = value?.trim()
  if (!src || !/^https?:\/\//i.test(src) || !URL.canParse(src)) return undefined
  return src
}
