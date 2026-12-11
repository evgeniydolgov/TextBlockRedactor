import { Mark } from '@tiptap/core'
import { openableHref } from './url'
import styles from './linkMark.module.css'

export const LinkMark = Mark.create({
  name: 'link',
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
      ? ['a', { class: styles.link, 'data-tbr-link': href, href: address, target: '_blank', rel: 'noopener noreferrer' }, 0]
      : ['span', { 'data-tbr-link': href }, 0]
  },
})
