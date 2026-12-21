import { useLayoutEffect, useRef } from 'react'
import { getAttachmentViewportBounds, observeAttachmentLayout } from './attachmentViewport'

function placeActions(strip: HTMLDivElement, preview: HTMLDivElement, viewport: HTMLElement) {
  const block = strip.parentElement!
  const origin = block.getBoundingClientRect()
  const anchor = preview.getBoundingClientRect()
  const viewportBounds = getAttachmentViewportBounds(viewport, 4)
  strip.style.maxWidth = `${Math.max(0, viewportBounds.right - viewportBounds.left)}px`
  strip.style.maxHeight = `${Math.max(0, viewportBounds.bottom - viewportBounds.top)}px`
  const width = strip.offsetWidth
  const height = strip.offsetHeight
  const gap = 5
  const insideLeft = anchor.right - gap - width
  const insideTop = anchor.top + gap
  const clampLeft = (left: number) => Math.max(viewportBounds.left, Math.min(left, viewportBounds.right - width))
  const clampTop = (top: number) => Math.max(viewportBounds.top, Math.min(top, viewportBounds.bottom - height))
  const handles = Array.from(preview.querySelectorAll('[data-resize-edge]'), handle => handle.getBoundingClientRect())
  const clearsHandles = (left: number, top: number) => handles.every(handle =>
    handle.right <= left || handle.left >= left + width || handle.bottom <= top || handle.top >= top + height,
  )

  const fitsInside = clampLeft(insideLeft) === insideLeft && insideLeft >= anchor.left + gap &&
    insideTop === clampTop(insideTop) && insideTop + height <= anchor.bottom - gap && clearsHandles(insideLeft, insideTop)
  const left = fitsInside ? insideLeft : clampLeft(anchor.right - width)
  const above = anchor.top - gap - height
  const below = anchor.bottom + gap
  const outsideTop = above < viewportBounds.top && below === clampTop(below)
    ? below : clampTop(above)
  let top = insideTop
  if (!fitsInside) top = clearsHandles(left, outsideTop) ? outsideTop : clampTop(below)
  strip.style.left = `${left - origin.left}px`
  strip.style.top = `${top - origin.top}px`
}

export function useAttachmentActionsPosition(preview: HTMLDivElement | null, visible: boolean) {
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const strip = ref.current
    const viewport = preview?.closest<HTMLElement>('[data-tbr-editor-viewport]')
    if (!strip || !preview || !viewport || !visible) return undefined
    const position = () => placeActions(strip, preview, viewport)
    position()
    const stopObserving = observeAttachmentLayout(preview, [strip, viewport], position)
    return () => {
      stopObserving()
      strip.style.removeProperty('left')
      strip.style.removeProperty('top')
      strip.style.removeProperty('max-width')
      strip.style.removeProperty('max-height')
    }
  }, [preview, visible])

  return ref
}
