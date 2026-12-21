import type { InlineContent } from '../inlineText/content'
import type { InlineStyles, InlineText } from '../inlineText/model'
import { openableHref } from '../link/url'

type Emphasis = 'bold' | 'italic' | 'strike'
type Delimiter = {
  marker: string
  width: number
  remaining: number
  opens: Emphasis[]
  closes: Emphasis[]
  canClose: boolean
  index: number
}

type Part = string | Delimiter | { code: string } | { label: string; href: string }

const punctuation = /[\p{P}\p{S}]/u
const escapable = /[!-/:-@[-\x60{-~]/
const delimiterRun = /(?:\*+|_+|~+)/y
const htmlTag = /(?:<!--[\s\S]*?-->|<\/?[a-z][\w:-]*(?=[\s/>])(?:[^<>"']|"[^"]*"|'[^']*')*>|<![A-Z][^>]*>)/iy

function codeSpans(source: string) {
  const runs = [...source.matchAll(/\x60+/g)]
  const nextByWidth = new Map<number, number>()
  const spans = new Map<number, { width: number; closing?: number }>()
  for (let index = runs.length - 1; index >= 0; index--) {
    const { 0: ticks, index: start } = runs[index]
    spans.set(start, { width: ticks.length, closing: nextByWidth.get(ticks.length) })
    nextByWidth.set(ticks.length, start)
  }
  return spans
}

function htmlAt(source: string, index: number) {
  if (source[index] !== '<') return undefined
  htmlTag.lastIndex = index
  return htmlTag.exec(source)?.[0]
}

function closingBrackets(source: string, spans: ReturnType<typeof codeSpans>) {
  const stack: number[] = []
  const brackets = new Map<number, number>()
  for (let index = 0; index < source.length; index++) {
    const character = source[index]
    if (character === '\\' && escapable.test(source[index + 1] ?? '')) {
      index++
      continue
    }
    const span = spans.get(index)
    const html = htmlAt(source, index)
    if (span) index = (span.closing ?? index) + span.width - 1
    else if (html) index += html.length - 1
    else if (character === '[') stack.push(index)
    else if (character === ']' && stack.length) brackets.set(stack.pop()!, index)
  }
  return brackets
}

function destination(source: string, start: number) {
  let index = start
  while (source[index] === ' ' || source[index] === '\t') index++
  const angle = source[index] === '<'
  const from = angle ? ++index : index
  let depth = 0
  for (; index < source.length; index++) {
    const character = source[index]
    if (character === '\\' && escapable.test(source[index + 1] ?? '')) {
      index++
      continue
    }
    if (angle) {
      if (character === '>') break
      if (character === '<' || character === '\n') return undefined
    } else {
      if (/\s/.test(character) || (character === ')' && depth === 0)) break
      if (character === '(') depth++
      if (character === ')') depth--
    }
  }
  if (depth || (angle && source[index] !== '>')) return undefined
  const href = source.slice(from, index).replace(/\\([!-/:-@[-\x60{-~])/g, '$1')
  const suffix = /[ \t]*(?:(?<=\s)(?:"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\((?:\\.|[^)\\\n])*\))[ \t]*)?\)/y
  suffix.lastIndex = index + Number(angle)
  if (suffix.test(source)) return { href, end: suffix.lastIndex }
  return undefined
}

function flanking(source: string, index: number, run: string) {
  const before = source[index - 1] ?? ' '
  const after = source[index + run.length] ?? ' '
  const beforeSpace = /\s/.test(before)
  const afterSpace = /\s/.test(after)
  const beforePunctuation = punctuation.test(before)
  const afterPunctuation = punctuation.test(after)
  const left = !afterSpace && (!afterPunctuation || beforeSpace || beforePunctuation)
  const right = !beforeSpace && (!beforePunctuation || afterSpace || afterPunctuation)
  return {
    canOpen: left && (run[0] !== '_' || !right || beforePunctuation),
    canClose: right && (run[0] !== '_' || !left || afterPunctuation),
  }
}

function tokenize(source: string, allowLinks: boolean) {
  const parts: Part[] = []
  const openers: Delimiter[] = []
  const byMarker = new Map<string, Delimiter[]>()
  const spans = codeSpans(source)
  const brackets = allowLinks ? closingBrackets(source, spans) : new Map<number, number>()
  let text = ''
  let hasEmphasis = false

  const add = (part: Exclude<Part, string>) => {
    if (text) parts.push(text)
    text = ''
    parts.push(part)
  }

  for (let index = 0; index < source.length;) {
    const character = source[index]
    if (character === '\\' && escapable.test(source[index + 1] ?? '')) {
      text += source[index + 1]
      index += 2
      continue
    }
    const span = spans.get(index)
    if (span) {
      if (span.closing === undefined) {
        text += source.slice(index, index + span.width)
        index += span.width
      } else {
        const code = source.slice(index + span.width, span.closing).replaceAll('\n', ' ')
        add({ code: code.startsWith(' ') && code.endsWith(' ') && /[^ ]/.test(code) ? code.slice(1, -1) : code })
        index = span.closing + span.width
      }
      continue
    }

    const html = htmlAt(source, index)
    if (html) {
      text += html
      index += html.length
      continue
    }
    const image = character === '!'
    const opening = index + Number(image)
    const closing = brackets.get(opening)
    if ((character === '[' || image) && closing !== undefined &&
        (image || closing > opening + 1) && source[closing + 1] === '(') {
      const link = destination(source, closing + 2)
      if (link) {
        if (image) text += source.slice(index, link.end)
        else add({ label: source.slice(opening + 1, closing), href: link.href })
        index = link.end
        continue
      }
    }

    delimiterRun.lastIndex = index
    const run = delimiterRun.exec(source)?.[0]
    if (!run) {
      text += character
      index++
      continue
    }
    const marker = run[0]
    const { canOpen, canClose } = flanking(source, index, run)
    index += run.length
    if ((!canOpen && !canClose) || (marker === '~' && run.length !== 2)) {
      text += run
      continue
    }

    const delimiter: Delimiter = {
      marker, width: run.length, remaining: run.length, opens: [], closes: [], canClose, index: openers.length,
    }
    add(delimiter)
    const candidates = byMarker.get(marker) ?? []
    byMarker.set(marker, candidates)
    while (canClose && delimiter.remaining) {
      const opener = candidates.findLast(candidate =>
        marker === '~' || !(candidate.canClose || canOpen) || (candidate.width + delimiter.width) % 3 !== 0 ||
          (candidate.width % 3 === 0 && delimiter.width % 3 === 0),
      )
      if (!opener) break
      const width = Math.min(2, opener.remaining, delimiter.remaining)
      const style = marker === '~' ? 'strike' : width === 2 ? 'bold' : 'italic'
      opener.opens.unshift(style)
      delimiter.closes.push(style)
      opener.remaining -= width
      delimiter.remaining -= width
      const remainingOpeners = opener.index + Number(opener.remaining > 0)
      while (openers.length > remainingOpeners) byMarker.get(openers.pop()!.marker)!.pop()
      hasEmphasis = true
    }
    if (canOpen && delimiter.remaining) {
      delimiter.index = openers.length
      openers.push(delimiter)
      candidates.push(delimiter)
    }
  }
  if (text) parts.push(text)
  return { parts, hasEmphasis }
}

export function parseMarkdownInline(source: string, allowLinks = true) {
  const { parts, hasEmphasis } = tokenize(source, allowLinks)
  const content: InlineContent[] = []
  const emphasis: Emphasis[] = []
  const styles = (): InlineStyles => Object.fromEntries(emphasis.map(style => [style, true]))
  const addText = (text: string, marks: InlineStyles = styles()) => {
    if (text) content.push({ type: 'text', text, styles: marks })
  }
  let hasFormatting = hasEmphasis

  for (const part of parts) {
    if (typeof part === 'string') {
      addText(part)
    } else if ('code' in part) {
      addText(part.code, { code: true })
      hasFormatting ||= Boolean(part.code)
    } else if ('label' in part) {
      const label = parseMarkdownInline(part.label, false).content as InlineText[]
      const inherited = styles()
      const styled = label.map(text => text.styles.code ? text : { ...text, styles: { ...inherited, ...text.styles } })
      const href = openableHref(part.href)
      if (href && styled.length) content.push({ type: 'link', href, content: styled })
      else content.push(...styled)
      hasFormatting ||= Boolean(styled.length)
    } else {
      emphasis.length -= part.closes.length
      addText(part.marker.repeat(part.remaining))
      emphasis.push(...part.opens)
    }
  }
  return { content, hasFormatting }
}
