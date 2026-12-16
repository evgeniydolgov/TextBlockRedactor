import { useCallback, useLayoutEffect, useRef, useState, type PointerEvent } from 'react'

const minimumWidth = 64

type Gesture = {
  handle: HTMLElement
  pointer: number
  startX: number
  startWidth: number
  direction: number
}

function release({ handle, pointer }: Gesture) {
  if (handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer)
}

export function useImageResize(
  enabled: boolean,
  savedWidth: number | undefined,
  saveWidth: (width: number) => void,
  onPreviewChange: (element: HTMLDivElement | null) => void,
) {
  const frame = useRef<HTMLDivElement>(null)
  const bindFrame = useCallback((element: HTMLDivElement | null) => {
    frame.current = element
    onPreviewChange(element)
  }, [onPreviewChange])
  const gesture = useRef<Gesture | null>(null)
  const [width, setWidth] = useState<number>()
  const [scope, setScope] = useState({ enabled, savedWidth })

  if (scope.enabled !== enabled || scope.savedWidth !== savedWidth) {
    setScope({ enabled, savedWidth })
    setWidth(undefined)
  }

  useLayoutEffect(() => () => {
    const current = gesture.current
    gesture.current = null
    if (current) release(current)
  }, [enabled, savedWidth])

  function start(event: PointerEvent<HTMLElement>, direction: number) {
    const startWidth = frame.current?.getBoundingClientRect().width
    if (!enabled || gesture.current || event.button !== 0 || !startWidth) return
    event.preventDefault()
    event.stopPropagation()
    const handle = event.currentTarget
    handle.setPointerCapture(event.pointerId)
    gesture.current = { handle, pointer: event.pointerId, startX: event.clientX, startWidth, direction }
    setWidth(startWidth)
  }

  function readWidth(event: PointerEvent<HTMLElement>, current: Gesture) {
    const available = frame.current?.parentElement?.getBoundingClientRect().width
    if (!available) return current.startWidth
    const desired = current.startWidth + (event.clientX - current.startX) * current.direction
    return Math.min(available, Math.max(minimumWidth, desired))
  }

  function move(event: PointerEvent<HTMLElement>) {
    const current = gesture.current
    if (current?.pointer === event.pointerId) setWidth(readWidth(event, current))
  }

  function finish(event: PointerEvent<HTMLElement>, commit = false) {
    const current = gesture.current
    if (current?.pointer !== event.pointerId) return
    gesture.current = null
    const next = commit && enabled ? readWidth(event, current) : current.startWidth
    release(current)
    setWidth(undefined)
    if (event.clientX !== current.startX && Math.abs(next - current.startWidth) >= 0.01) saveWidth(next)
  }

  return { bindFrame, width: width ?? savedWidth, resizing: width !== undefined, start, move, finish }
}
