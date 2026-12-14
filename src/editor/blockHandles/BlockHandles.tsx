import { useCallback, useId, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { BlockInsertMenu } from '../blockInsertMenu/BlockInsertMenu'
import type { InsertBlockType } from '../blockType/insertBlock'
import styles from './BlockHandles.module.css'

type Anchor = { blockId: string | null; center: number }
type OpenMenu = { trigger: HTMLButtonElement; viewport: HTMLElement }
type Props = {
  contentRef: RefObject<HTMLDivElement | null>
  allowCodeBlockCreation: boolean
  onInsert: (type: InsertBlockType, blockId: string | null) => void
}

function findBlock(content: HTMLElement, target: EventTarget | null) {
  const editable = content.firstElementChild
  if (!(target instanceof Element) || !editable?.contains(target)) return null

  let block: Element | null = target
  while (block && block !== editable && block.parentElement !== editable) block = block.parentElement
  if (block === editable) return null
  if (block instanceof HTMLElement && (block.dataset.blockId || block.hasAttribute('data-tbr-trailing-row'))) return block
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

export function BlockHandles({ contentRef, allowCodeBlockCreation, onInsert }: Props) {
  const railRef = useRef<HTMLDivElement>(null)
  const [anchor, setAnchor] = useState<Anchor | null>(null)
  const [menu, setMenu] = useState<OpenMenu | null>(null)
  const openTrigger = useRef<HTMLButtonElement | null>(null)
  const menuId = useId()
  const closeMenu = useCallback(() => {
    openTrigger.current = null
    setMenu(null)
  }, [])

  useLayoutEffect(() => {
    const rail = railRef.current
    const canvas = rail?.parentElement
    const viewport = canvas?.parentElement
    const content = contentRef.current
    if (!rail || !canvas || !viewport || !content) return

    let activeBlock: HTMLElement | null = null
    const ownerDocument = content.ownerDocument
    const hide = () => {
      if (!activeBlock) return
      resize?.unobserve(activeBlock)
      activeBlock = null
      setAnchor(null)
      closeMenu()
    }

    const hideWhileClosed = () => {
      if (!openTrigger.current) hide()
    }

    const position = () => {
      if (!activeBlock) return
      const blockId = activeBlock.dataset.blockId ?? null
      if ((!blockId && !activeBlock.hasAttribute('data-tbr-trailing-row')) || !content.contains(activeBlock)) {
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
      if (openTrigger.current) return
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
        if (openTrigger.current) position()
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

  return (
    <div ref={railRef} className={styles.rail}>
      {anchor && (
        <div className={styles.handles} data-tbr-block-handles={anchor.blockId ?? ''} style={{ top: anchor.center }}>
          <button
            type="button"
            className={styles.add}
            aria-label="Добавить блок"
            aria-haspopup="menu"
            aria-expanded={Boolean(menu)}
            aria-controls={menu ? menuId : undefined}
            onMouseDown={event => event.preventDefault()}
            onClick={event => {
              if (openTrigger.current) {
                event.currentTarget.focus({ preventScroll: true })
                closeMenu()
                return
              }
              const viewport = railRef.current?.parentElement?.parentElement
              if (!viewport) return
              openTrigger.current = event.currentTarget
              setMenu({ trigger: event.currentTarget, viewport })
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
          {anchor.blockId && <span className={styles.icon} aria-hidden="true">
            <svg viewBox="0 0 16 16" fill="currentColor" focusable="false">
              <circle cx="6" cy="4" r="1.2" />
              <circle cx="10" cy="4" r="1.2" />
              <circle cx="6" cy="8" r="1.2" />
              <circle cx="10" cy="8" r="1.2" />
              <circle cx="6" cy="12" r="1.2" />
              <circle cx="10" cy="12" r="1.2" />
            </svg>
          </span>}
          {menu && (
            <BlockInsertMenu
              id={menuId}
              trigger={menu.trigger}
              viewport={menu.viewport}
              anchorCenter={anchor.center}
              allowCodeBlockCreation={allowCodeBlockCreation}
              onClose={closeMenu}
              onSelect={type => {
                closeMenu()
                onInsert(type, anchor.blockId)
              }}
            />
          )}
        </div>
      )}
    </div>
  )
}
