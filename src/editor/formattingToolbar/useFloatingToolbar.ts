import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

type Props = {
  enabled: boolean
  viewportRef: RefObject<HTMLDivElement | null>
  contentRef: RefObject<HTMLDivElement | null>
  selection: readonly { from: number; to: number }[] | undefined
  getSelectionRects: () => DOMRect[]
  focusEditor: () => void
}

function placeToolbar(toolbar: HTMLElement, viewport: HTMLElement, rects: DOMRect[]) {
  const root = toolbar.parentElement!.getBoundingClientRect()
  const bounds = viewport.getBoundingClientRect()
  const window = toolbar.ownerDocument.defaultView!
  const left = Math.max(bounds.left, 0)
  const right = Math.min(bounds.right, window.innerWidth)
  const top = Math.max(bounds.top, 0)
  const bottom = Math.min(bounds.bottom, window.innerHeight)
  const visible = rects.filter(rect => rect.bottom > top && rect.top < bottom && rect.right > left && rect.left < right)
  toolbar.toggleAttribute('data-out-of-view', visible.length === 0)
  if (!visible.length) {
    if (toolbar.contains(toolbar.ownerDocument.activeElement)) (toolbar.ownerDocument.activeElement as HTMLElement).blur()
    return
  }

  const inset = 4
  toolbar.style.maxWidth = `${Math.max(0, right - left - 2 * inset)}px`
  const { width, height } = toolbar.getBoundingClientRect()
  const start = Math.max(left, Math.min(...visible.map(rect => rect.left)))
  const upper = Math.max(top, Math.min(...visible.map(rect => rect.top)))
  const lower = Math.min(bottom, Math.max(...visible.map(rect => rect.bottom)))
  const above = upper - height - inset
  const y = above >= top ? above : Math.max(top, Math.min(lower + inset, bottom - height))
  toolbar.style.left = `${Math.max(left + inset, Math.min(start, right - width - inset)) - root.left}px`
  toolbar.style.top = `${y - root.top}px`
  const popupAbove = y - top > bottom - y - height
  toolbar.toggleAttribute('data-popup-above', popupAbove)
  toolbar.style.setProperty('--tbr-toolbar-popup-space', `${Math.max(0, (popupAbove ? y - top : bottom - y - height) - inset)}px`)
}

export function useFloatingToolbar({ enabled, viewportRef, contentRef, selection, getSelectionRects, focusEditor }: Props) {
  const toolbarRef = useRef<HTMLDivElement>(null)
  const [focused, setFocused] = useState(false)
  const [selecting, setSelecting] = useState(false)
  const [dismissed, setDismissed] = useState<typeof selection>()
  const shown = enabled && focused && !selecting && Boolean(selection?.length) && dismissed !== selection

  useEffect(() => {
    if (!enabled) return
    const content = contentRef.current
    if (!content) return
    const document = content.ownerDocument
    const includes = (target: EventTarget | null) => target instanceof Node &&
      (content.contains(target) || Boolean(toolbarRef.current?.contains(target)))
    const onFocusIn = (event: FocusEvent) => setFocused(includes(event.target))
    const onFocusOut = (event: FocusEvent) => {
      if (includes(event.target) && !includes(event.relatedTarget)) setFocused(false)
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && content.contains(event.target)) {
        setDismissed(undefined)
        setSelecting(true)
      } else if (!includes(event.target)) {
        setFocused(false)
      }
    }
    const onPointerUp = (event: PointerEvent) => {
      setSelecting(false)
      if (includes(event.target)) setFocused(includes(document.activeElement))
    }
    const onBlur = () => {
      setSelecting(false)
      setFocused(false)
    }
    setFocused(includes(document.activeElement))
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('pointerup', onPointerUp)
    document.addEventListener('pointercancel', onPointerUp)
    document.defaultView?.addEventListener('blur', onBlur)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('pointerup', onPointerUp)
      document.removeEventListener('pointercancel', onPointerUp)
      document.defaultView?.removeEventListener('blur', onBlur)
    }
  }, [enabled, contentRef])

  useLayoutEffect(() => {
    const toolbar = toolbarRef.current
    const viewport = viewportRef.current
    if (!shown || !toolbar || !viewport) return
    const document = toolbar.ownerDocument
    const position = () => placeToolbar(toolbar, viewport, getSelectionRects())
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || toolbar.hasAttribute('data-out-of-view')) return
      if (document.defaultView?.CSS?.supports('selector(:open)') && toolbar.querySelector('select:open')) return
      if (event.key === 'Escape') {
        event.preventDefault()
        if (toolbar.contains(document.activeElement)) focusEditor()
        setDismissed(selection)
      } else if (event.key === 'Tab' && !event.shiftKey && contentRef.current?.contains(document.activeElement)) {
        const control = toolbar.querySelector<HTMLElement>('select:enabled, button:enabled, a[href]')
        if (control) {
          event.preventDefault()
          control.focus({ preventScroll: true })
        }
      }
    }
    position()
    // Theme, fonts and viewport changes can affect the toolbar or selection geometry.
    const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position)
    resize?.observe(toolbar)
    resize?.observe(viewport)
    if (contentRef.current) resize?.observe(contentRef.current)
    document.addEventListener('scroll', position, true)
    document.addEventListener('keydown', onKeyDown)
    document.defaultView?.addEventListener('resize', position)
    return () => {
      resize?.disconnect()
      document.removeEventListener('scroll', position, true)
      document.removeEventListener('keydown', onKeyDown)
      document.defaultView?.removeEventListener('resize', position)
    }
  }, [shown, viewportRef, contentRef, selection, getSelectionRects, focusEditor])

  return { shown, toolbarRef }
}
