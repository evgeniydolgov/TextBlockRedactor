import { useLayoutEffect, type RefObject } from 'react'

type Props = {
  popupRef: RefObject<HTMLDivElement | null>
  trigger: HTMLButtonElement | null
  viewportRef: RefObject<HTMLDivElement | null>
  floatingToolbar: boolean
  onDismiss: () => void
}

const gap = 4
const viewportInset = 4

function placePopover(popup: HTMLElement, trigger: HTMLElement, viewport: HTMLElement) {
  const container = popup.offsetParent
  const window = popup.ownerDocument.defaultView
  if (!container || !window) return

  const bounds = viewport.getBoundingClientRect()
  const toolbar = container.getBoundingClientRect()
  const anchor = trigger.getBoundingClientRect()
  const left = Math.max(bounds.left, 0) + viewportInset
  const right = Math.min(bounds.right, window.innerWidth) - viewportInset
  const top = Math.max(bounds.top, 0) + viewportInset
  const bottom = Math.min(bounds.bottom, window.innerHeight) - viewportInset
  popup.style.maxWidth = `${Math.max(0, right - left)}px`

  const width = popup.getBoundingClientRect().width
  const x = Math.max(left, Math.min(anchor.right - width, right - width))
  const height = popup.scrollHeight + popup.offsetHeight - popup.clientHeight
  const belowStart = Math.max(top, toolbar.bottom + gap)
  const aboveEnd = Math.min(bottom, toolbar.top - gap)
  const below = bottom - belowStart
  const above = aboveEnd - top
  const openAbove = height > below && above > below
  const available = openAbove ? above : below
  // Very short viewports can use the space over the toolbar to keep the form reachable.
  const overlap = available < Math.min(height, 40)
  const maxHeight = Math.max(0, overlap ? bottom - top : available)
  const y = overlap ? top : openAbove ? aboveEnd - Math.min(height, maxHeight) : belowStart

  popup.style.left = `${x - toolbar.left - container.clientLeft}px`
  popup.style.top = `${y - toolbar.top - container.clientTop}px`
  popup.style.maxHeight = `${maxHeight}px`
}

export function useToolbarPopover({ popupRef, trigger, viewportRef, floatingToolbar, onDismiss }: Props) {
  useLayoutEffect(() => {
    const popup = popupRef.current
    const viewport = viewportRef.current
    const boundary = floatingToolbar ? viewport : viewport?.parentElement
    if (!popup || !trigger || !boundary) return undefined

    const document = popup.ownerDocument
    const window = document.defaultView
    const position = () => placePopover(popup, trigger, boundary)
    const reposition = ({ target }: Event) => {
      if (target === document || (target instanceof Element && target.contains(trigger))) position()
    }
    const dismissOutside = ({ target }: PointerEvent) => {
      if (target instanceof Node && !trigger.contains(target) && !popup.contains(target)) onDismiss()
    }

    position()
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position)
    resize?.observe(boundary)
    resize?.observe(trigger)
    if (popup.firstElementChild) resize?.observe(popup.firstElementChild)
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('scroll', reposition, true)
    window?.addEventListener('resize', position)
    return () => {
      resize?.disconnect()
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('scroll', reposition, true)
      window?.removeEventListener('resize', position)
    }
  }, [popupRef, trigger, viewportRef, floatingToolbar, onDismiss])
}
