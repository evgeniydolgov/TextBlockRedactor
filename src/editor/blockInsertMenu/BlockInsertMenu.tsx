import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import type { InsertBlockType } from '../blockType/insertBlock'
import { blockInsertItems } from './items'
import styles from './BlockInsertMenu.module.css'

type Props = {
  id: string
  trigger: HTMLButtonElement
  viewport: HTMLElement
  anchorCenter: number
  allowCodeBlockCreation: boolean
  onSelect: (type: InsertBlockType) => void
  onClose: () => void
}

const menuGap = 4
const viewportPadding = 8
const menuWidth = 350

function placeMenu(menu: HTMLElement, trigger: HTMLElement, viewport: HTMLElement, root: HTMLElement) {
  const window = root.ownerDocument.defaultView!
  const rootBounds = root.getBoundingClientRect()
  const bounds = viewport.getBoundingClientRect()
  const anchor = trigger.getBoundingClientRect()
  const left = Math.max(bounds.left, 0) + viewportPadding
  const right = Math.min(bounds.right || window.innerWidth, window.innerWidth) - viewportPadding
  const top = Math.max(bounds.top, 0) + viewportPadding
  const bottom = Math.min(bounds.bottom || window.innerHeight, window.innerHeight) - viewportPadding
  const width = Math.max(0, Math.min(menuWidth, right - left))
  menu.style.width = `${width}px`
  menu.style.left = `${Math.max(left, Math.min(anchor.left, right - width)) - rootBounds.left}px`

  const below = bottom - anchor.bottom - menuGap
  const above = anchor.top - top - menuGap
  const openAbove = menu.scrollHeight > below && above > below
  menu.style.maxHeight = `${Math.max(0, openAbove ? above : below)}px`
  menu.style.top = openAbove ? '' : `${anchor.bottom + menuGap - rootBounds.top}px`
  menu.style.bottom = openAbove ? `${rootBounds.bottom - anchor.top + menuGap}px` : ''
}

export function BlockInsertMenu({ id, trigger, viewport, anchorCenter, allowCodeBlockCreation, onSelect, onClose }: Props) {
  const menuRef = useRef<HTMLDivElement>(null)
  const root = trigger.closest<HTMLElement>('[data-tbr-theme]')

  useLayoutEffect(() => {
    if (root && menuRef.current) placeMenu(menuRef.current, trigger, viewport, root)
  }, [root, trigger, viewport, anchorCenter, allowCodeBlockCreation])

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (menu && !menu.contains(menu.ownerDocument.activeElement)) {
      menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
    }
  }, [allowCodeBlockCreation])

  useLayoutEffect(() => {
    const menu = menuRef.current
    if (!root || !menu) return
    const document = root.ownerDocument
    const window = document.defaultView!
    const position = () => placeMenu(menu, trigger, viewport, root)

    const dismissOutside = (event: Event) => {
      if (event.target instanceof Node && !menu.contains(event.target) && !trigger.contains(event.target)) onClose()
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
  }, [root, trigger, viewport, onClose])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      trigger.focus({ preventScroll: true })
      onClose()
      return
    }
    if (event.key === 'Enter' && event.target instanceof HTMLButtonElement) {
      event.preventDefault()
      event.target.click()
      return
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
    const index = items.findIndex(item => item === event.target)
    const next = index + (event.key === 'ArrowDown' ? 1 : -1)
    items[(next + items.length) % items.length]?.focus()
  }

  if (!root) return null
  return createPortal(
    <div
      role="menu"
      aria-label="Добавить блок"
      ref={menuRef}
      id={id}
      className={styles.menu}
      onKeyDown={onKeyDown}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) onClose()
      }}
    >
      {blockInsertItems.map(({ type, title, description, icon }) => {
        if (type === 'codeBlock' && !allowCodeBlockCreation) return null
        const unavailable = type === 'image' || type === 'file'
        return (
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={styles.item}
            key={type}
            disabled={unavailable}
            aria-label={title}
            onClick={() => { if (!unavailable) onSelect(type) }}
          >
            <span className={styles.icon} aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" focusable="false">
                <path d={icon} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                {typeof type === 'number' && <text x="12" y="15" fontSize="8" fill="currentColor">{type}</text>}
              </svg>
            </span>
            <span>
              <span className={styles.title}>{title}</span>
              <span className={styles.description}>{description}</span>
            </span>
          </button>
        )
      })}
    </div>,
    root,
  )
}
