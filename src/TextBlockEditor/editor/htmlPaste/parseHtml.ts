import { DOMParser, Fragment, type Node, type Schema, type ParseRule, type TagParseRule } from '@tiptap/pm/model'
import { isClipboardBlockType } from '../clipboard/nativeFormat'
import { inlineColors, inlineStyleNames } from '../inlineText/model'
import { linkMarkAttributes, linkMarkName } from '../link/markModel'
import { openableHref } from '../link/url'
import { flattenLists } from './listStructure'
import { colorProperties } from '../textBlock/blockColors'
import { createHtmlAppearance, inlineParagraph } from './appearance'

const supportedMarks = new Set<string>(inlineStyleNames)
// The schema stores soft breaks as text. This separator survives the DOM parser's whitespace collapsing.
const lineSeparator = '\u2028'
const textBlocks = 'p, h1, h2, h3, h4, h5, h6, li, div, blockquote, pre'

function pasteParser(schema: Schema, appearance: ReturnType<typeof createHtmlAppearance>) {
  function withBlockAppearance(rule: TagParseRule, type: 'paragraph' | 'heading' | 'quote'): TagParseRule {
    return {
      ...rule,
      getAttrs(element) {
        const attrs = rule.getAttrs ? rule.getAttrs(element) : rule.attrs
        if (attrs === false) return false
        const props = appearance.readBlock(element, type !== 'quote')
        if (type === 'quote') return { ...attrs, ...(Object.keys(props).length && { props }) }
        // Distinguish an explicit left alignment from an unstyled paragraph until edges are resolved.
        if (type === 'paragraph' && props.textAlignment === 'left') return { ...attrs, ...props, textAlignment: null }
        return { ...attrs, ...props }
      },
    }
  }
  const isTagRule = (rule: ParseRule): rule is TagParseRule => typeof rule.tag === 'string'
  const rules = DOMParser.fromSchema(schema).rules.flatMap(rule => {
    const type = 'node' in rule ? rule.node : undefined
    if (isTagRule(rule) && (type === 'paragraph' || type === 'heading' || type === 'quote')) {
      return [withBlockAppearance(rule, type)]
    }
    return isClipboardBlockType(type) || (rule.mark && supportedMarks.has(rule.mark)) ? [rule] : []
  })
  return new DOMParser(schema, [
    ...rules,
    ...inlineColors.map(mark => ({
      style: colorProperties[mark],
      mark,
      getAttrs(value: string) {
        const color = appearance.readColor(mark, value)
        return color ? { value: color } : false
      },
    })),
    {
      tag: 'a[href]',
      mark: linkMarkName,
      getAttrs(element) {
        const href = openableHref(element.getAttribute('href') ?? '')
        return href ? linkMarkAttributes(href) : false
      },
    },
  ])
}

function prepareText(root: ParentNode) {
  for (const quote of root.querySelectorAll('blockquote')) {
    const paragraphs = Array.from(quote.children).filter(element => element.tagName === 'P')
    paragraphs.forEach((paragraph, index) => {
      const span = inlineParagraph(paragraph as HTMLElement)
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
  if (root.querySelector('table, img, picture, audio, video, iframe, object, embed, figure, a[download]')) return undefined

  const hasTextBlock = root.querySelector(textBlocks)
  const appearance = createHtmlAppearance(document)
  prepareText(root)
  flattenLists(root, appearance.readBlock)
  const { children } = pasteParser(schema, appearance).parse(root)
  if (!hasTextBlock && !children.some(block => block.content.size)) return undefined

  const isOpenParagraph = (block: Node) => block.type === schema.nodes.paragraph &&
    block.attrs.textAlignment === 'left' && block.attrs.textColor === 'default' && block.attrs.backgroundColor === 'default'
  const openStart = isOpenParagraph(children[0])
  const openEnd = isOpenParagraph(children[children.length - 1])
  const blocks = children.map(block => {
    const restored = restoreLineBreaks(block)
    return block.type === schema.nodes.paragraph && block.attrs.textAlignment === null
      ? block.type.create({ ...block.attrs, textAlignment: 'left' }, restored.content)
      : restored
  })
  return {
    blocks,
    inline: blocks.length === 1 && openStart && blocks[0].content.size > 0,
    edges: openStart && openEnd ? true as const : { openStart, openEnd, mergeEmptyLeading: true },
  }
}
