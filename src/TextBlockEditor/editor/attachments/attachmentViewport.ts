export function getAttachmentViewportBounds(viewport: HTMLElement, inset: number) {
  const window = viewport.ownerDocument.defaultView!
  const bounds = viewport.getBoundingClientRect()
  const viewportLeft = bounds.left + viewport.clientLeft
  const viewportTop = bounds.top + viewport.clientTop
  const viewportRight = viewport.clientWidth ? viewportLeft + viewport.clientWidth : bounds.right
  const viewportBottom = viewport.clientHeight ? viewportTop + viewport.clientHeight : bounds.bottom
  return {
    left: Math.max(0, viewportLeft) + inset,
    top: Math.max(0, viewportTop) + inset,
    right: Math.min(window.innerWidth, viewportRight || window.innerWidth) - inset,
    bottom: Math.min(window.innerHeight, viewportBottom || window.innerHeight) - inset,
  }
}

export function observeAttachmentLayout(anchor: HTMLElement, elements: HTMLElement[], position: () => void) {
  const document = anchor.ownerDocument
  const window = document.defaultView!
  const onScroll = ({ target }: Event) => {
    if (target === document || (target instanceof Element && target.contains(anchor))) position()
  }
  const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position)
  resize?.observe(anchor)
  for (const element of elements) resize?.observe(element)
  document.addEventListener('scroll', onScroll, true)
  window.addEventListener('resize', position)
  return () => {
    resize?.disconnect()
    document.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('resize', position)
  }
}
