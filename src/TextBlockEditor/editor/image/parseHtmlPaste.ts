import { readAttachmentSourceUrl } from '../attachments/sourceUrl'

export type HtmlPastePart =
  | { type: 'text'; text: string }
  | { type: 'image'; sourceUrl: string }

const textBoundaries = new Set([
  'address', 'article', 'aside', 'blockquote', 'div', 'dl', 'dt', 'dd', 'figure', 'figcaption',
  'footer', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'li', 'main', 'nav', 'ol', 'p',
  'pre', 'section', 'table', 'td', 'th', 'tr', 'ul',
])
const ignored = new Set(['head', 'script', 'style', 'template', 'noscript', 'iframe', 'object'])

export function parseHtmlPaste(html: string, document: Document): HtmlPastePart[] {
  const template = document.createElement('template')
  template.innerHTML = html

  const parts: HtmlPastePart[] = []
  let text = ''
  let preserveWhitespace = false

  function flushText(keepEmpty = false) {
    const value = preserveWhitespace ? text : text.replace(/[\t\r\n\f ]+/g, ' ').trim()
    if (value || keepEmpty) parts.push({ type: 'text', text: value })
    text = ''
  }

  function visit(node: globalThis.Node) {
    if (node.nodeType === 3) {
      const value = node.textContent ?? ''
      if (preserveWhitespace) {
        const lines = value.split(/\r\n?|\n/)
        text += lines[0]
        for (const line of lines.slice(1)) {
          flushText(true)
          text = line
        }
      } else {
        text += value
      }
      return
    }
    if (node.nodeType !== 1) return
    const element = node as Element
    const tag = element.localName
    if (ignored.has(tag)) return
    if (tag === 'img') {
      const sourceUrl = readAttachmentSourceUrl(element.getAttribute('src'))
      if (sourceUrl) {
        flushText()
        parts.push({ type: 'image', sourceUrl })
      }
      return
    }
    if (tag === 'br') {
      flushText(true)
      return
    }

    const boundary = textBoundaries.has(tag)
    if (boundary) flushText()
    const previousWhitespace = preserveWhitespace
    if (tag === 'pre') preserveWhitespace = true
    element.childNodes.forEach(visit)
    if (boundary) flushText()
    preserveWhitespace = previousWhitespace
  }

  template.content.childNodes.forEach(visit)
  flushText()
  return parts
}
