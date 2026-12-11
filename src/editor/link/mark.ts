import { Mark } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { linkMarkName } from './markModel'
import { openableHref } from './url'
import styles from './linkMark.module.css'

export const LinkMark = Mark.create({
  name: linkMarkName,
  priority: 110,
  inclusive: false,
  addAttributes() {
    return {
      href: { rendered: false, parseHTML: element => element.getAttribute('data-tbr-link') },
    }
  },
  parseHTML: () => [{ tag: '[data-tbr-link]' }],
  renderHTML({ mark }) {
    const href: unknown = mark.attrs.href
    const address = typeof href === 'string' ? openableHref(href) : undefined
    return address
      ? ['a', { class: styles.link, 'data-tbr-link': href, href: address, target: '_blank', rel: 'noopener noreferrer', draggable: 'false' }, 0]
      : ['span', { 'data-tbr-link': href }, 0]
  },
  addProseMirrorPlugins() {
    let start: { x: number; y: number } | undefined
    let dragged = false
    const pointerMoved = (event: MouseEvent) => start !== undefined &&
      Math.hypot(event.clientX - start.x, event.clientY - start.y) > 4

    return [new Plugin({
      props: {
        handleDOMEvents: {
          pointerdown(_, event) {
            start = { x: event.clientX, y: event.clientY }
            dragged = false
            return false
          },
          pointermove(_, event) {
            if (pointerMoved(event)) dragged = true
            return false
          },
          click(view, event) {
            const wasDrag = event.detail > 0 && (dragged || pointerMoved(event))
            start = undefined
            dragged = false
            if (event.defaultPrevented || event.button !== 0 ||
              event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false
            const anchor = event.target instanceof Element && event.target.closest('a[data-tbr-link]')
            if (!anchor || !view.dom.contains(anchor)) return false
            const href = openableHref(anchor.getAttribute('data-tbr-link') ?? '')
            event.preventDefault()
            if (href && !wasDrag) view.dom.ownerDocument.defaultView?.open(href, '_blank', 'noopener,noreferrer')
            return true
          },
        },
      },
    })]
  },
})
