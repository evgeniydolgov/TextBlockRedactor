import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type RefObject } from 'react'
import type { BlockDestination } from '../blockActions/moveBlock'
import type { EditorView } from '@tiptap/pm/view'
import { blockMoveRange, blockMoveSource } from '../blockActions/blockMoveSource'
import { blockElements, dropPosition, scrollVelocity } from './dropPosition'
import styles from './blockDrag.module.css'

type Options = {
  content: RefObject<HTMLDivElement | null>
  viewport: RefObject<HTMLDivElement | null>
  canvas: RefObject<HTMLDivElement | null>
  enabled: boolean
  view: EditorView | null
  onMove(blockIds: readonly string[], destination: BlockDestination): void
}

function createOverlay(canvas: HTMLElement, element: Element, count: number) {
  const document = canvas.ownerDocument
  const layer = document.createElement('div')
  const preview = document.createElement('div')
  const line = document.createElement('div')
  const clone = element.cloneNode(true) as HTMLElement
  layer.className = styles.layer
  layer.inert = true
  layer.setAttribute('aria-hidden', 'true')
  preview.className = styles.preview
  preview.style.width = `${element.getBoundingClientRect().width}px`
  clone.querySelectorAll('iframe, object, embed, script, textarea, select, [role="dialog"], [role="group"]').forEach(node => node.remove())
  for (const node of [clone, ...clone.querySelectorAll('*')]) {
    for (const { name } of Array.from(node.attributes)) {
      if (name === 'id' || name === 'data-block-id' || name === 'contenteditable' || name.startsWith('on')) node.removeAttribute(name)
    }
  }
  preview.append(clone)
  if (count > 1) {
    const badge = document.createElement('span')
    badge.className = styles.count
    badge.textContent = String(count)
    preview.append(badge)
  }
  line.className = styles.line
  layer.append(preview, line)
  canvas.append(layer)
  canvas.classList.add(styles.canvas)
  return { layer, preview, line, remove() {
    layer.remove()
    canvas.classList.remove(styles.canvas)
  } }
}

export function useBlockDrag({ content, viewport, canvas, enabled, view, onMove }: Options) {
  const [active, setActive] = useState(false)
  const cancel = useRef<() => void>(undefined)
  const suppressClick = useRef(false)
  const move = useRef(onMove)
  useLayoutEffect(() => { move.current = onMove }, [onMove])
  useLayoutEffect(() => () => cancel.current?.(), [enabled, view])

  function start(event: PointerEvent<HTMLButtonElement>, blockId: string, closeMenu: () => void) {
    const surface = canvas.current
    const column = content.current
    const scroll = viewport.current
    const document = surface?.ownerDocument
    const window = document?.defaultView
    if (!enabled || !view || cancel.current || event.button !== 0 || event.isPrimary === false || !surface || !column || !scroll || !document || !window) return
    const sourceIds = blockMoveSource(view.state, blockId)
    const sourceExists = () => !view.isDestroyed && !!blockMoveRange(view.state.doc, sourceIds)
    const listeners = new AbortController()
    const options = { capture: true, signal: listeners.signal }
    const { pointerId, clientX: startX, clientY: startY } = event
    let x = startX
    let y = startY
    let frame = 0
    let lastFrame: number | undefined
    let scrollRemainder = 0
    let overlay: ReturnType<typeof createOverlay> | undefined
    let destination: ReturnType<typeof dropPosition>

    function finish() {
      listeners.abort()
      window!.cancelAnimationFrame(frame)
      if (surface!.hasPointerCapture?.(pointerId)) surface!.releasePointerCapture(pointerId)
      overlay?.remove()
      cancel.current = undefined
      if (overlay) setActive(false)
    }

    function bounds() {
      const box = scroll!.getBoundingClientRect()
      return { top: Math.max(0, box.top), bottom: Math.min(box.bottom, window!.innerHeight) }
    }

    function measure() {
      const blocks = blockElements(column!)
      if (!sourceExists() || !blocks.some(block => block.id === blockId) ||
          (destination && !blocks.some(block => block.id === destination?.blockId))) {
        finish()
        return false
      }
      const { left, right, top, bottom } = surface!.getBoundingClientRect()
      const visible = bounds()
      const hit = document!.elementFromPoint?.(x, y)
      const inside = x >= Math.max(0, left) && x <= Math.min(right, window!.innerWidth) &&
        y >= Math.max(top, visible.top) && y <= Math.min(bottom, visible.bottom) &&
        (!hit || surface!.contains(hit))
      destination = inside ? dropPosition(blocks, y) : undefined
      const { layer, preview, line } = overlay!
      const origin = layer.getBoundingClientRect()
      preview.style.left = `${x + 12 - origin.left}px`
      preview.style.top = `${y + 12 - origin.top}px`
      const edge = destination?.top
      line.hidden = edge === undefined || edge < visible.top || edge > visible.bottom
      if (edge !== undefined) {
        const rect = column!.getBoundingClientRect()
        line.style.left = `${rect.left - origin.left}px`
        line.style.width = `${rect.width}px`
        line.style.top = `${Math.min(edge, visible.bottom - 2) - origin.top}px`
      }
      return true
    }

    function tick(time: number) {
      if (!measure()) return
      const { top, bottom } = bounds()
      const speed = destination ? scrollVelocity(y, top, bottom) : 0
      scrollRemainder = speed ? scrollRemainder + speed * Math.min(time - (lastFrame ?? time), 32) / 1000 : 0
      lastFrame = time
      const pixels = Math.trunc(scrollRemainder)
      if (pixels) {
        scroll!.scrollTop += pixels
        scrollRemainder -= pixels
        if (!measure()) return
      }
      frame = window!.requestAnimationFrame(tick)
    }

    cancel.current = finish
    document.addEventListener('pointermove', (pointer) => {
      if (pointer.pointerId !== pointerId) return
      x = pointer.clientX
      y = pointer.clientY
      if (!overlay) {
        if (Math.hypot(x - startX, y - startY) < 5) return
        const source = blockElements(column).find(block => block.id === blockId)
        if (!source || !sourceExists()) return finish()
        surface.setPointerCapture?.(pointerId)
        suppressClick.current = true
        closeMenu()
        setActive(true)
        overlay = createOverlay(surface, source.element, sourceIds.length)
        frame = window.requestAnimationFrame(tick)
      }
      pointer.preventDefault()
      measure()
    }, options)
    document.addEventListener('pointerup', (pointer) => {
      if (pointer.pointerId !== pointerId) return
      x = pointer.clientX
      y = pointer.clientY
      if (overlay) {
        pointer.preventDefault()
        if (!measure()) return
      }
      const target = destination
      finish()
      if (target) move.current(sourceIds, target)
    }, options)
    const cancelPointer = (pointer: globalThis.PointerEvent) => {
      if (pointer.pointerId === pointerId) finish()
    }
    document.addEventListener('pointercancel', cancelPointer, options)
    surface.addEventListener('lostpointercapture', cancelPointer, options)
    window.addEventListener('blur', finish, options)
    document.addEventListener('keydown', (key) => {
      if (key.key !== 'Escape' || !overlay) return
      key.preventDefault()
      key.stopPropagation()
      finish()
    }, options)
  }

  return {
    active,
    start,
    onPointerDownCapture(event: PointerEvent) {
      if (event.isPrimary !== false && !cancel.current) suppressClick.current = false
    },
    onClickCapture(event: MouseEvent) {
      if (!event.detail || !suppressClick.current) return
      suppressClick.current = false
      event.preventDefault()
      event.stopPropagation()
    },
  }
}
