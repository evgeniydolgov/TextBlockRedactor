import { useCallback, useId, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent, type RefObject } from 'react'
import { BlockActionsMenu } from '../blockActionsMenu/BlockActionsMenu'
import { BlockInsertMenu } from '../blockInsertMenu/BlockInsertMenu'
import type { InsertBlockType } from '../blockType/insertBlock'
import type { BlockMenuAnchor } from './BlockMenu'
import styles from './BlockHandles.module.css'

type Anchor = { blockId: string; center: number }
type OpenMenu = Pick<BlockMenuAnchor, 'trigger' | 'viewport' | 'openedWith'> & {
  kind: 'insert' | 'actions'
  blockId: string
}
type Props = {
  contentRef: RefObject<HTMLDivElement | null>
  dragActive: boolean
  onDragPointerDown: (event: PointerEvent<HTMLButtonElement>, blockId: string, closeMenu: () => void) => void
  allowCodeBlockCreation: boolean
  onInsert: (type: InsertBlockType, blockId: string) => void
  getBackground: (blockId: string) => string | undefined
  onRemove: (blockId: string) => boolean
  onBackground: (blockId: string, value: string) => boolean
}

function findBlock(content: HTMLElement, target: EventTarget | null) {
  const editable = content.firstElementChild
  if (!(target instanceof Element) || !editable?.contains(target)) return null

  let block: Element | null = target
  while (block && block !== editable && block.parentElement !== editable) block = block.parentElement
  if (block === editable) return null
  if (block instanceof HTMLElement && block.dataset.blockId) return block
  // React node views wrap the rendered block in a container of their own.
  return block?.querySelector<HTMLElement>('[data-block-id]') ?? null
}

function findBlockBeside(content: HTMLElement, y: number) {
  const { left } = content.getBoundingClientRect()
  const target = content.ownerDocument.elementFromPoint(left + 1, y)
  const block = findBlock(content, target)
  if (!block) return null

  const { top, bottom } = block.getBoundingClientRect()
  return y >= top && y < bottom ? block : null
}

function firstLineCenter(block: HTMLElement, bounds: DOMRect, viewport: { top: number; bottom: number }) {
  const style = getComputedStyle(block)
  const inset = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0)
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) || bounds.height
  const bottom = Math.min(bounds.bottom, viewport.bottom)
  const top = Math.min(Math.max(bounds.top + inset, viewport.top), bottom)
  return top + Math.min(lineHeight, bottom - top) / 2
}

export function BlockHandles({ contentRef, dragActive, onDragPointerDown, allowCodeBlockCreation, onInsert, getBackground, onRemove, onBackground }: Props) {
  const railRef = useRef<HTMLDivElement>(null)
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const pinnedBlockId = useRef<string | undefined>(undefined)
  const menuId = useId()
  const closeMenu = useCallback(() => {
    pinnedBlockId.current = undefined
    setMenu(null)
  }, [])

  useLayoutEffect(() => {
    const rail = railRef.current
    const canvas = rail?.parentElement
    const viewport = canvas?.parentElement
    const content = contentRef.current
    if (!rail || !canvas || !viewport || !content) return undefined

    let activeBlock: HTMLElement | null = null
    const ownerDocument = content.ownerDocument
    const hide = () => {
      if (!activeBlock) return
      resize?.unobserve(activeBlock)
      activeBlock = null
      setAnchor(null)
      closeMenu()
    }

    const hideWhileClosed = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key === 'Tab') return
      if (pinnedBlockId.current === undefined) hide()
    }

    const position = () => {
      if (!activeBlock) return
      const pinned = pinnedBlockId.current
      if (pinned && (!content.contains(activeBlock) || activeBlock.dataset.blockId !== pinned)) {
        const replacement = content.querySelector<HTMLElement>(`[data-block-id="${pinned}"]`)
        if (!replacement) {
          hide()
          return
        }
        resize?.unobserve(activeBlock)
        activeBlock = replacement
        resize?.observe(activeBlock)
      }
      const blockId = activeBlock.dataset.blockId
      if (!blockId || !content.contains(activeBlock)) {
        hide()
        return
      }

      const block = activeBlock.getBoundingClientRect()
      const bounds = viewport.getBoundingClientRect()
      const visible = {
        top: Math.max(0, bounds.top),
        bottom: Math.min(bounds.bottom, ownerDocument.defaultView?.innerHeight ?? bounds.bottom),
      }
      if (block.bottom <= visible.top || block.top >= visible.bottom) {
        hide()
        return
      }
      const center = firstLineCenter(activeBlock, block, visible) - rail.getBoundingClientRect().top
      setAnchor(previous => previous?.blockId === blockId && previous.center === center ? previous : { blockId, center })
    }

    const onMouseMove = (event: MouseEvent) => {
      if (pinnedBlockId.current !== undefined) return
      const { target, clientY } = event
      // The visible icons retain their block while the pointer is over them.
      if (target instanceof Node && target !== rail && rail.contains(target)) return
      const block = target === rail ? findBlockBeside(content, clientY) : findBlock(content, target)
      if (!block) {
        hide()
        return
      }
      if (block === activeBlock) return
      if (activeBlock) resize?.unobserve(activeBlock)
      activeBlock = block
      resize?.observe(block)
      position()
    }

    const onScroll = ({ target }: Event) => {
      if (target === ownerDocument ||
          (target instanceof Element && (target.contains(canvas) || canvas.contains(target)))) {
        if (pinnedBlockId.current !== undefined) position()
        else hide()
      }
    }

    const changes = new MutationObserver(position)
    changes.observe(content, { childList: true, subtree: true, characterData: true, attributeFilter: ['data-block-id'] })
    const appearance = canvas.closest('[data-tbr-theme]')
    if (appearance) changes.observe(appearance, { attributes: true, attributeFilter: ['style'] })
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position)
    resize?.observe(canvas)
    resize?.observe(viewport)
    canvas.addEventListener('mousemove', onMouseMove)
    canvas.addEventListener('mouseleave', hideWhileClosed)
    content.addEventListener('keydown', hideWhileClosed, true)
    ownerDocument.addEventListener('scroll', onScroll, true)
    return () => {
      changes.disconnect()
      resize?.disconnect()
      canvas.removeEventListener('mousemove', onMouseMove)
      canvas.removeEventListener('mouseleave', hideWhileClosed)
      content.removeEventListener('keydown', hideWhileClosed, true)
      ownerDocument.removeEventListener('scroll', onScroll, true)
    }
  }, [contentRef, closeMenu])

  function toggleMenu(event: ReactMouseEvent<HTMLButtonElement>, kind: OpenMenu['kind']) {
    const trigger = event.currentTarget
    if (menu?.trigger === trigger) {
      trigger.focus({ preventScroll: true })
      closeMenu()
      return
    }
    const viewport = railRef.current?.parentElement?.parentElement
    if (!anchor || !viewport) return
    const openedWith = event.detail === 0 ? 'keyboard' : 'pointer'
    pinnedBlockId.current = anchor.blockId
    setMenu({ kind, blockId: anchor.blockId, trigger, viewport, openedWith })
  }

  return (
    <div ref={railRef} className={styles.rail}>
      {anchor && !dragActive && (
        <div className={styles.handles} data-tbr-block-handles={anchor.blockId} style={{ top: anchor.center }}>
          <button
            type="button"
            className={styles.button}
            aria-label="Добавить блок"
            aria-haspopup="menu"
            aria-expanded={menu?.kind === 'insert'}
            aria-controls={menu?.kind === 'insert' ? menuId : undefined}
            onMouseDown={event => event.preventDefault()}
            onClick={event => toggleMenu(event, 'insert')}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          <button type="button" className={`${styles.button} ${styles.dragHandle}`} aria-label="Открыть меню блока"
            aria-haspopup="menu" aria-expanded={menu?.kind === 'actions'}
            aria-controls={menu?.kind === 'actions' ? menuId : undefined}
            onPointerDown={event => onDragPointerDown(event, anchor.blockId, closeMenu)}
            onMouseDown={event => event.preventDefault()} onClick={event => toggleMenu(event, 'actions')}
          >
            <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
              <circle cx="6" cy="4" r="1.2" />
              <circle cx="10" cy="4" r="1.2" />
              <circle cx="6" cy="8" r="1.2" />
              <circle cx="10" cy="8" r="1.2" />
              <circle cx="6" cy="12" r="1.2" />
              <circle cx="10" cy="12" r="1.2" />
            </svg>
          </button>
          {menu?.kind === 'insert' && (
            <BlockInsertMenu
              id={menuId}
              trigger={menu.trigger}
              viewport={menu.viewport}
              openedWith={menu.openedWith}
              onClose={closeMenu}
              allowCodeBlockCreation={allowCodeBlockCreation}
              onSelect={type => {
                closeMenu()
                onInsert(type, menu.blockId)
              }}
            />
          )}
          {menu?.kind === 'actions' && (
            <BlockActionsMenu id={menuId} trigger={menu.trigger} viewport={menu.viewport} openedWith={menu.openedWith} onClose={closeMenu}
              background={getBackground(menu.blockId)}
              onRemove={() => onRemove(menu.blockId)} onBackground={value => onBackground(menu.blockId, value)}
            />
          )}
        </div>
      )}
    </div>
  )
}
