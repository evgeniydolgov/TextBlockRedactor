import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import styles from './BlockHandles.module.css'

type Anchor = { blockId: string; center: number }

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

function firstLineCenter(block: HTMLElement, bounds: DOMRect, viewport: DOMRect) {
  const style = getComputedStyle(block)
  const inset = (parseFloat(style.paddingTop) || 0) + (parseFloat(style.borderTopWidth) || 0)
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) || bounds.height
  const bottom = Math.min(bounds.bottom, viewport.bottom)
  const top = Math.min(Math.max(bounds.top + inset, viewport.top), bottom)
  return top + Math.min(lineHeight, bottom - top) / 2
}

export function BlockHandles({ contentRef }: { contentRef: RefObject<HTMLDivElement | null> }) {
  const railRef = useRef<HTMLDivElement>(null)
  const [anchor, setAnchor] = useState<Anchor | null>(null)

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
    }

    const position = () => {
      if (!activeBlock) return
      const blockId = activeBlock.dataset.blockId
      if (!blockId || !content.contains(activeBlock)) {
        hide()
        return
      }

      const block = activeBlock.getBoundingClientRect()
      const visible = viewport.getBoundingClientRect()
      if (block.bottom <= visible.top || block.top >= visible.bottom) {
        hide()
        return
      }
      const center = firstLineCenter(activeBlock, block, visible) - rail.getBoundingClientRect().top
      setAnchor(previous => previous?.blockId === blockId && previous.center === center ? previous : { blockId, center })
    }

    const onMouseMove = (event: MouseEvent) => {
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
          (target instanceof Element && (target.contains(canvas) || canvas.contains(target)))) hide()
    }

    const changes = new MutationObserver(position)
    changes.observe(content, { childList: true, subtree: true, characterData: true, attributeFilter: ['data-block-id'] })
    const appearance = canvas.closest('[data-tbr-theme]')
    if (appearance) changes.observe(appearance, { attributes: true, attributeFilter: ['style'] })
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position)
    resize?.observe(canvas)
    resize?.observe(viewport)
    canvas.addEventListener('mousemove', onMouseMove)
    canvas.addEventListener('mouseleave', hide)
    content.addEventListener('keydown', hide, true)
    ownerDocument.addEventListener('scroll', onScroll, true)
    return () => {
      changes.disconnect()
      resize?.disconnect()
      canvas.removeEventListener('mousemove', onMouseMove)
      canvas.removeEventListener('mouseleave', hide)
      content.removeEventListener('keydown', hide, true)
      ownerDocument.removeEventListener('scroll', onScroll, true)
    }
  }, [contentRef])

  return (
    <div ref={railRef} className={styles.rail} aria-hidden="true">
      {anchor && (
        <div className={styles.handles} data-tbr-block-handles={anchor.blockId} style={{ top: anchor.center }}>
          <span className={styles.icon}>
            <svg viewBox="0 0 16 16" focusable="false">
              <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </span>
          <span className={styles.icon}>
            <svg viewBox="0 0 16 16" fill="currentColor" focusable="false">
              <circle cx="6" cy="4" r="1.2" />
              <circle cx="10" cy="4" r="1.2" />
              <circle cx="6" cy="8" r="1.2" />
              <circle cx="10" cy="8" r="1.2" />
              <circle cx="6" cy="12" r="1.2" />
              <circle cx="10" cy="12" r="1.2" />
            </svg>
          </span>
        </div>
      )}
    </div>
  )
}
