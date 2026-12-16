import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import styles from './AttachmentBlock.module.css'

function placePopover(panel: HTMLElement, trigger: HTMLElement, viewport: HTMLElement, root: HTMLElement) {
  const window = root.ownerDocument.defaultView!
  const bounds = viewport.getBoundingClientRect()
  const anchor = trigger.getBoundingClientRect()
  const rootBounds = root.getBoundingClientRect()
  const inset = 4
  const gap = 4
  const viewportLeft = bounds.left + viewport.clientLeft
  const viewportTop = bounds.top + viewport.clientTop
  const viewportRight = viewport.clientWidth ? viewportLeft + viewport.clientWidth : bounds.right
  const viewportBottom = viewport.clientHeight ? viewportTop + viewport.clientHeight : bounds.bottom
  const left = Math.max(0, viewportLeft) + inset
  const right = Math.min(window.innerWidth, viewportRight || window.innerWidth) - inset
  const top = Math.max(0, viewportTop) + inset
  const bottom = Math.min(window.innerHeight, viewportBottom || window.innerHeight) - inset
  panel.style.maxWidth = `${Math.max(0, right - left)}px`
  panel.style.maxHeight = `${Math.max(0, bottom - top)}px`
  const width = panel.offsetWidth
  const height = panel.offsetHeight
  const below = bottom - anchor.bottom - gap
  const above = anchor.top - top - gap
  const desiredTop = height > below && above > below ? anchor.top - gap - height : anchor.bottom + gap
  panel.style.left = `${Math.max(left, Math.min(anchor.left, right - width)) - rootBounds.left}px`
  panel.style.top = `${Math.max(top, Math.min(desiredTop, bottom - height)) - rootBounds.top}px`
}

export function AttachmentPopover({ id, label, trigger, onClose, children }: {
  id: string
  label: string
  trigger: HTMLButtonElement
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  const root = trigger.closest<HTMLElement>('[data-tbr-theme]')
  const viewport = trigger.closest<HTMLElement>('[data-tbr-editor-viewport]')

  useLayoutEffect(() => {
    if (root && viewport && ref.current) placePopover(ref.current, trigger, viewport, root)
  })

  useLayoutEffect(() => {
    const panel = ref.current
    if (!root || !viewport || !panel) return
    const document = root.ownerDocument
    const window = document.defaultView!
    const position = () => placePopover(panel, trigger, viewport, root)
    const onScroll = ({ target }: Event) => {
      if (target === document || (target instanceof Element && target.contains(trigger))) position()
    }
    const onPointerDown = ({ target }: PointerEvent) => {
      if (target instanceof Node && !panel.contains(target) && !trigger.contains(target)) onClose()
    }
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position)
    resize?.observe(panel)
    resize?.observe(trigger)
    resize?.observe(viewport)
    document.addEventListener('scroll', onScroll, true)
    document.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('resize', position)
    const focus = panel.querySelector<HTMLElement>('[data-tbr-panel-focus]') ?? panel
    focus.focus({ preventScroll: true })
    return () => {
      resize?.disconnect()
      document.removeEventListener('scroll', onScroll, true)
      document.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('resize', position)
    }
  }, [root, viewport, trigger, onClose])

  if (!root || !viewport) return null
  return createPortal(
    <div
      ref={ref}
      id={id}
      className={styles.popover}
      role="dialog"
      aria-label={label}
      tabIndex={-1}
      onBlur={event => {
        const next = event.relatedTarget
        if (next && next !== trigger && !event.currentTarget.contains(next)) onClose()
      }}
      onKeyDown={event => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        trigger.focus({ preventScroll: true })
        onClose()
      }}
    >
      {children}
    </div>,
    root,
  )
}
