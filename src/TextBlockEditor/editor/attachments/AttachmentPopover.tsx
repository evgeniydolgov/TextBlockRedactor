import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { getAttachmentViewportBounds, observeAttachmentLayout } from './attachmentViewport'
import styles from './AttachmentBlock.module.css'

function placePopover(panel: HTMLElement, trigger: HTMLElement, viewport: HTMLElement, root: HTMLElement) {
  const anchor = trigger.getBoundingClientRect()
  const rootBounds = root.getBoundingClientRect()
  const { left, right, top, bottom } = getAttachmentViewportBounds(viewport, 4)
  const gap = 4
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

export function AttachmentPopover({ id, label, trigger, onClose, variant, children }: {
  id: string
  label: string
  trigger: HTMLButtonElement
  onClose: () => void
  variant?: 'source'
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
    if (!root || !viewport || !panel) return undefined
    const document = root.ownerDocument
    const onPointerDown = ({ target }: PointerEvent) => {
      if (target instanceof Node && !panel.contains(target) && !trigger.contains(target)) onClose()
    }
    const stopObserving = observeAttachmentLayout(trigger, [panel, viewport], () => placePopover(panel, trigger, viewport, root))
    document.addEventListener('pointerdown', onPointerDown)
    const focus = panel.querySelector<HTMLElement>('[data-tbr-panel-focus]') ?? panel
    focus.focus({ preventScroll: true })
    return () => {
      stopObserving()
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [root, viewport, trigger, onClose])

  if (!root || !viewport) return null
  return createPortal(
    <div
      ref={ref}
      id={id}
      className={variant === 'source' ? `${styles.popover} ${styles.sourcePopover}` : styles.popover}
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
