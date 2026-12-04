import { useLayoutEffect, useMemo } from 'react'
import { createImageFileSource } from './display'
import type { EditorFileService } from './types'
import { createImageUpload } from './upload'

export type { EditorFileService } from './types'

export function useImageFiles(service?: EditorFileService) {
  const files = useMemo(() => service && {
    upload: createImageUpload(service),
    display: createImageFileSource(service),
  }, [service])
  useLayoutEffect(() => files?.display.connect(), [files])

  return files
}
