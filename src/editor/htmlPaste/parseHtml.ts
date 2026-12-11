import { DOMParser, Fragment, type Node, type Schema } from '@tiptap/pm/model'
import { isClipboardBlockType } from '../clipboard/nativeFormat'
import { inlineStyleNames } from '../inlineText/model'
import { linkMarkAttributes, linkMarkName } from '../link/markModel'
import { openableHref } from '../link/url'
import { flattenLists } from './listStructure'

const supportedMarks = new Set<string>(inlineStyleNames)
const parsers = new WeakMap<Schema, DOMParser>()
// The schema stores soft breaks as text. This separator survives the DOM parser's whitespace collapsing.
const lineSeparator = '\u2028'
const textBlocks = 'p, h1, h2, h3, h4, h5, h6, li, div, blockquote, pre'

function pasteParser(schema: Schema) {
  let parser = parsers.get(schema)
  if (!parser) {
    const rules = DOMParser.fromSchema(schema).rules.filter(rule =>
      ('node' in rule && isClipboardBlockType(rule.node)) || (rule.mark && supportedMarks.has(rule.mark)),
    )
    parser = new DOMParser(schema, [...rules, {
      tag: 'a[href]',
      mark: linkMarkName,
      getAttrs(element) {
        const href = openableHref(element.getAttribute('href') ?? '')
        return href ? linkMarkAttributes(href) : false
      },
    }])
    parsers.set(schema, parser)
  }
  return parser
}

function prepareText(root: ParentNode) {
  for (const quote of root.querySelectorAll('blockquote')) {
    const paragraphs = Array.from(quote.children).filter(element => element.tagName === 'P')
    paragraphs.forEach((paragraph, index) => {
      const span = quote.ownerDocument.createElement('span')
      span.append(...paragraph.childNodes)
      if (index < paragraphs.length - 1) span.append(quote.ownerDocument.createElement('br'))
      paragraph.replaceWith(span)
    })
  }
  for (const element of root.querySelectorAll(textBlocks)) {
    // The external BlockNote exporter uses one object replacement character for empty blocks.
    if (element.tagName !== 'PRE' && element.textContent === '\ufffc' && !element.children.length) element.textContent = ''
  }
  for (const lineBreak of root.querySelectorAll('br')) {
    const parent = lineBreak.parentElement
    const isEmptyBlock = parent?.matches(textBlocks) && parent.childElementCount === 1 && !parent.textContent?.trim()
    if (isEmptyBlock) lineBreak.remove()
    else lineBreak.replaceWith(lineSeparator)
  }
}

function restoreLineBreaks(block: Node): Node {
  const parts: Node[] = []
  block.forEach(part => {
    parts.push(part.text?.includes(lineSeparator)
      ? block.type.schema.text(part.text.replaceAll(lineSeparator, '\n'), part.marks)
      : part)
  })
  return block.copy(Fragment.from(parts))
}

export function parseFormattedHtml(html: string, document: Document, schema: Schema) {
  const template = document.createElement('template')
  template.innerHTML = html
  const root = template.content
  if (root.querySelector('table, img, picture, audio, video, iframe, object, embed, figure, a[download]')) return

  const hasTextBlock = root.querySelector(textBlocks)
  prepareText(root)
  flattenLists(root)
  const { children } = pasteParser(schema).parse(root)
  if (!hasTextBlock && !children.some(block => block.content.size)) return
  return children.map(restoreLineBreaks)
}
