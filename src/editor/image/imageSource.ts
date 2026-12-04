import { createContext } from 'react'

export type ResolveImageSrc = (fileId: string) => string | undefined
export const ImageSourceContext = createContext<ResolveImageSrc | undefined>(undefined)
