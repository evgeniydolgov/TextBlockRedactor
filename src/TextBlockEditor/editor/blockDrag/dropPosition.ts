import type { BlockDestination } from '../blockActions/moveBlock'

export function blockElements(content: HTMLElement) {
  return Array.from(content.firstElementChild?.children ?? []).flatMap(element => {
    const id = (element as HTMLElement).dataset.blockId ??
      element.querySelector<HTMLElement>('[data-block-id]')?.dataset.blockId
    return id ? [{ id, element }] : []
  })
}

export function dropPosition(
  blocks: ReturnType<typeof blockElements>, y: number,
): (BlockDestination & { top: number }) | undefined {
  let previous: { id: string; bottom: number } | undefined
  for (const { id, element } of blocks) {
    const { top, bottom } = element.getBoundingClientRect()
    if (y < (top + bottom) / 2) {
      return { blockId: id, side: 'before', top: previous ? (previous.bottom + top) / 2 : top }
    }
    previous = { id, bottom }
  }
  return previous && { blockId: previous.id, side: 'after', top: previous.bottom }
}

export function scrollVelocity(y: number, top: number, bottom: number) {
  const zone = Math.min(48, (bottom - top) / 2)
  if (zone <= 0 || y < top || y > bottom) return 0
  if (y < top + zone) return -720 * (top + zone - y) / zone
  if (y > bottom - zone) return 720 * (y - bottom + zone) / zone
  return 0
}
