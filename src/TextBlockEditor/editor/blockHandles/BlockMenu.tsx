import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import styles from './BlockMenu.module.css'

export type BlockMenuAnchor = {
  id: string
  trigger: HTMLButtonElement
  viewport: HTMLElement
  openedWith: 'pointer' | 'keyboard'
  onClose: () => void
}

type Props = BlockMenuAnchor & {
  label: string
  placement: 'vertical' | 'left'
  focusKey?: string | boolean
  onBack?: () => void
  children: ReactNode
}

const menuGap = 4
const viewportPadding = 8

function placeMenu(menu: HTMLElement, trigger: HTMLElement, viewport: HTMLElement, root: HTMLElement, placement: Props['placement']) {
  const window = root.ownerDocument.defaultView!
  const rootBounds = root.getBoundingClientRect()
  const bounds = viewport.getBoundingClientRect()
  const anchor = trigger.getBoundingClientRect()
  const left = Math.max(bounds.left, 0) + viewportPadding
  const right = Math.min(bounds.right || window.innerWidth, window.innerWidth) - viewportPadding
  const top = Math.max(bounds.top, 0) + viewportPadding
  const bottom = Math.min(bounds.bottom || window.innerHeight, window.innerHeight) - viewportPadding
  const width = Math.max(0, Math.min(placement === 'left' ? 192 : 350, right - left))
  menu.style.width = `${width}px`

  if (placement === 'left' && anchor.left - menuGap - width >= left) {
    const height = Math.max(0, bottom - top)
    const y = Math.max(top, Math.min(anchor.top, bottom - Math.min(height, menu.scrollHeight)))
    menu.style.left = `${anchor.left - menuGap - width - rootBounds.left}px`
    menu.style.top = `${y - rootBounds.top}px`
    menu.style.bottom = ''
    menu.style.maxHeight = `${height}px`
    return
  }

  menu.style.left = `${Math.max(left, Math.min(anchor.left, right - width)) - rootBounds.left}px`
  const below = bottom - anchor.bottom - menuGap
  const above = anchor.top - top - menuGap
  const openAbove = menu.scrollHeight > below && above > below
  menu.style.maxHeight = `${Math.max(0, openAbove ? above : below)}px`
  menu.style.top = openAbove ? '' : `${anchor.bottom + menuGap - rootBounds.top}px`
  menu.style.bottom = openAbove ? `${rootBounds.bottom - anchor.top + menuGap}px` : ''
}

export function BlockMenu({ id, trigger, viewport, openedWith, label, placement, focusKey, children, onBack, onClose }: Props) {
  const menuRef = useRef<HTMLDivElement>(null)
  const root = trigger.closest<HTMLElement>('[data-tbr-theme]')

  useLayoutEffect(() => {
    if (root && menuRef.current) placeMenu(menuRef.current, trigger, viewport, root, placement)
  })

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (menu && !menu.contains(menu.ownerDocument.activeElement)) {
      const focused = openedWith === 'keyboard' ? menu.querySelector<HTMLButtonElement>('button:not(:disabled)') : menu
      focused?.focus({ preventScroll: true })
    }
  }, [focusKey, openedWith, trigger])

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!root || !menu) return undefined
    const document = root.ownerDocument
    const window = document.defaultView!
    const position = () => placeMenu(menu, trigger, viewport, root, placement)
    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !menu.contains(event.target) &&
          !trigger.parentElement?.contains(event.target)) onClose()
    }
    const reposition = ({ target }: Event) => {
      if (target === document || (target instanceof Element && target.contains(trigger))) position()
    }
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position)
    resize?.observe(viewport)
    resize?.observe(trigger)
    window.addEventListener('resize', position)
    document.addEventListener('scroll', reposition, true)
    document.addEventListener('pointerdown', dismissOutside)
    return () => {
      resize?.disconnect()
      window.removeEventListener('resize', position)
      document.removeEventListener('scroll', reposition, true)
      document.removeEventListener('pointerdown', dismissOutside)
    }
  }, [root, trigger, viewport, placement, onClose])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      trigger.focus({ preventScroll: true })
      onClose()
      return
    }
    if (event.key === 'ArrowLeft' && onBack) {
      event.preventDefault()
      onBack()
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      if (event.target instanceof HTMLButtonElement) event.target.click()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const index = items.findIndex(item => item === event.target)
    const next = event.key === 'ArrowDown' ? index + 1 : index < 0 ? items.length - 1 : index - 1
    items[(next + items.length) % items.length]?.focus()
  }

  if (!root) return null
  return createPortal(
    <div role="menu" aria-label={label} tabIndex={-1} ref={menuRef} id={id} className={styles.menu} onKeyDown={onKeyDown}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose()
      }}
    >
      {children}
    </div>,
    root,
  )
}
