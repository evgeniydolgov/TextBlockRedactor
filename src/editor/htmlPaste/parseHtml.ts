import { DOMParser, Fragment, type Node, type Schema } from '@tiptap/pm/model'
import { inlineStyleNames } from '../inlineText/model'
import { simpleTextBlockTypes } from '../textBlock/model'
import { flattenLists } from './listStructure'

const supportedBlocks = new Set<string>(['paragraph', 'heading', ...simpleTextBlockTypes.filter(type => type !== 'quote')])
const supportedMarks = new Set<string>(inlineStyleNames)
const parsers = new WeakMap<Schema, DOMParser>()
// The schema stores soft breaks as text. This separator survives the DOM parser's whitespace collapsing.
const lineSeparator = '\u2028'
const textBlocks = 'p, h1, h2, h3, h4, h5, h6, li, div'

function pasteParser(schema: Schema) {
  let parser = parsers.get(schema)
  if (!parser) {
    const rules = DOMParser.fromSchema(schema).rules.filter(rule =>
      ('node' in rule && rule.node && supportedBlocks.has(rule.node)) || (rule.mark && supportedMarks.has(rule.mark)),
    )
    parser = new DOMParser(schema, rules)
    parsers.set(schema, parser)
  }
  return parser
}

function prepareText(root: ParentNode) {
  for (const element of root.querySelectorAll(textBlocks)) {
    // The external BlockNote exporter uses one object replacement character for empty blocks.
    if (element.textContent === '\ufffc' && !element.children.length) element.textContent = ''
  }
  for (const lineBreak of root.querySelectorAll('br')) {
    const parent = lineBreak.parentElement
    const isEmptyBlock = parent?.matches(textBlocks) && parent.childElementCount === 1 && !parent.textContent?.trim()
    if (isEmptyBlock) lineBreak.remove()
    else lineBreak.replaceWith(lineSeparator)
  }
}

function normalizeText(block: Node, allowCode: boolean): Node {
  const parts: Node[] = []
  block.forEach(part => {
    let node = part
    if (part.text?.includes(lineSeparator)) {
      node = block.type.schema.text(part.text.replaceAll(lineSeparator, '\n'), part.marks)
    }
    if (!allowCode) node = node.mark(block.type.schema.marks.code.removeFromSet(node.marks))
    parts.push(node)
  })
  return block.copy(Fragment.from(parts))
}

export function parseFormattedHtml(html: string, document: Document, schema: Schema, allowCode: boolean) {
  const template = document.createElement('template')
  template.innerHTML = html
  const root = template.content
  if (root.querySelector('table, img, picture, audio, video, iframe, object, embed, figure, pre, a[download]')) return

  const hasTextBlock = root.querySelector(textBlocks)
  prepareText(root)
  flattenLists(root)
  const { children } = pasteParser(schema).parse(root)
  if (!hasTextBlock && !children.some(block => block.content.size)) return
  return children.map(block => normalizeText(block, allowCode))
}
