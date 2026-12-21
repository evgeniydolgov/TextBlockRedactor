type ListItem =
  | { type: 'bulletListItem'; lines: string[] }
  | { type: 'numberedListItem'; lines: string[]; start?: number }
  | { type: 'checkListItem'; lines: string[]; checked: boolean }

type MarkdownBlock =
  | { type: 'paragraph'; lines: string[]; literal?: true }
  | { type: 'heading'; lines: string[]; level: number }
  | ListItem

type ListLevel = {
  indent: number
  contentIndent: number
  marker: string
  item: ListItem
}

const heading = /^ {0,3}(#{1,6})[ \t]+(.*)$/
const listItem = /^([ \t]*)([-+*]|\d{1,9}[.)])([ \t]+)(\S.*)$/
const task = /^\[([ xX])\][ \t]+(.*\S.*)$/
const fence = /^( {0,3})(\x60{3,}|~{3,})(.*)$/
const literalLine = /^ {0,3}(?:>|(?:[-*_][ \t]*){3,}$)/

function indentation(whitespace: string, start = 0) {
  let column = start
  for (const character of whitespace) column += character === '\t' ? 4 - column % 4 : 1
  return column
}

function withoutIndent(line: string, indent: number) {
  let index = 0
  let column = 0
  while (column < indent && /[ \t]/.test(line[index] ?? '')) {
    column = indentation(line[index++], column)
  }
  return ' '.repeat(Math.max(0, column - indent)) + line.slice(index)
}

export function parseMarkdownBlocks(source: string) {
  const blocks: MarkdownBlock[] = []
  const lists: ListLevel[] = []
  let hasStructure = false
  let afterBlank = true
  const lines = source.replace(/\r\n?/g, '\n').split('\n')

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    if (!line.trim()) {
      afterBlank = true
      continue
    }
    const previous = blocks.at(-1)
    const active = lists.at(-1)
    const indent = indentation(line.match(/^[ \t]*/)?.[0] ?? '')
    const localLine = active && indent >= active.contentIndent ? withoutIndent(line, active.contentIndent) : line
    const opener = localLine.match(fence)
    if (opener && (opener[2][0] === '~' || !opener[3].includes('\x60'))) {
      const literal = [line]
      for (; index + 1 < lines.length;) {
        const next = lines[++index]
        literal.push(next)
        const closing = (localLine === line || !active ? next : withoutIndent(next, active.contentIndent)).match(fence)
        if (closing && closing[2][0] === opener[2][0] && closing[2].length >= opener[2].length &&
            !closing[3].trim()) break
      }
      while (literal.length > 1 && !literal.at(-1)?.trim()) literal.pop()
      blocks.push({ type: 'paragraph', lines: literal, literal: true })
      if (localLine === line) lists.length = 0
      afterBlank = true
      continue
    }

    const title = line.match(heading)
    const titleText = title?.[2].replace(/(?:^|[ \t]+)#+[ \t]*$/, '').trim()
    if (title && titleText) {
      blocks.push({ type: 'heading', lines: [titleText], level: title[1].length })
      lists.length = 0
      afterBlank = false
      hasStructure = true
      continue
    }

    const match = !literalLine.test(localLine) && line.match(listItem)
    if (match) {
      while (lists.length && lists.at(-1)!.indent > indent) lists.pop()
      const parent = lists.at(-1)
      if (parent ? indent === parent.indent || indent >= parent.contentIndent : indent < 4) {
        const marker = match[2].at(-1)!
        const sibling = parent?.indent === indent && parent.marker === marker ? parent : undefined
        const checkbox = match[4].match(task)
        const number = marker === '.' || marker === ')' ? Number.parseInt(match[2], 10) : undefined
        const itemLines = [checkbox?.[2] ?? match[4]]
        const item: ListItem = checkbox
          ? { type: 'checkListItem', lines: itemLines, checked: checkbox[1] !== ' ' }
          : number !== undefined
            ? { type: 'numberedListItem', lines: itemLines, ...(!sibling && number !== 1 ? { start: number } : {}) }
            : { type: 'bulletListItem', lines: itemLines }
        const level = {
          indent,
          contentIndent: indentation(match[3], indent + match[2].length),
          marker,
          item,
        }
        if (parent?.indent === indent) lists.pop()
        lists.push(level)
        blocks.push(item)
        hasStructure ||= Boolean(checkbox || sibling || (parent && parent.indent < indent))
        afterBlank = false
        continue
      }
    }

    const literal = literalLine.test(localLine) ||
      (indent >= 4 && !active && (afterBlank || previous?.type !== 'paragraph' || previous.literal === true))
    if (active && !literal && (indent >= active.contentIndent || (!afterBlank && previous === active.item))) {
      if (afterBlank) active.item.lines.push('')
      active.item.lines.push(localLine)
    } else {
      if (!active || indent < active.contentIndent) lists.length = 0
      if (!afterBlank && previous?.type === 'paragraph' && previous.literal === (literal || undefined)) {
        previous.lines.push(line)
      } else {
        blocks.push({ type: 'paragraph', lines: [line], ...(literal && { literal: true }) })
      }
    }
    afterBlank = false
  }
  return { blocks, hasStructure }
}
