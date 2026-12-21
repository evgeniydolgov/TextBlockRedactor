import { describe, expect, it } from 'vitest'
import { getSchema } from '@tiptap/core'
import { editorExtensions } from '../../../src/TextBlockEditor/editor/extensions'
import { parseFormattedMarkdown } from '../../../src/TextBlockEditor/editor/markdownPaste/parseMarkdown'

const schema = getSchema(editorExtensions)
const parse = (source: string) => parseFormattedMarkdown(source, schema)

describe('Markdown clipboard parser', () => {
  it.each([
    'Обычный\n\nтекст',
    '1. Позвонить',
    '- Один пункт',
    '-',
    'https://example.com/',
    '\\# Текст',
    '\\*полностью экранировано\\*',
    'snake_case_value',
    '    # Код\n    - A\n    - B',
    '~~~\n# Код\n**тоже код**\n~~~',
    'Текст\n---',
    '<details data-label="**дословно**">',
    '![Картинка](https://example.com/image.png)',
  ])('leaves ordinary or unsupported input to the plain path: %j', source => {
    expect(parse(source)).toBeUndefined()
  })

  it('recognizes all six heading levels, CRLF and closing hash markers', () => {
    const source = Array.from({ length: 6 }, (_, index) => '#'.repeat(index + 1) + ' Заголовок #').join('\r\n\r\n')
    const result = parse(source)!
    expect(result.blocks.map(node => [node.type.name, node.attrs.level, node.textContent])).toEqual(
      [1, 2, 3, 4, 5, 6].map(level => ['heading', level, 'Заголовок']),
    )
  })

  it('flattens lists, maintains the start of each ordered list and preserves list continuations', () => {
    const result = parse('5. Родитель\n   продолже́ние\n   8. Дочерний\n   9. Дочерний второй\n6. Следующий\n   - [X] Задача\n     - Вложенный\n- Независимый')!
    expect(result.blocks.map(node => [node.type.name, node.attrs.props, node.textContent])).toEqual([
      ['numberedListItem', { start: 5 }, 'Родитель\nпродолже́ние'],
      ['numberedListItem', { start: 8 }, 'Дочерний'],
      ['numberedListItem', null, 'Дочерний второй'],
      ['numberedListItem', null, 'Следующий'],
      ['checkListItem', { checked: true }, 'Задача'],
      ['bulletListItem', null, 'Вложенный'],
      ['bulletListItem', null, 'Независимый'],
    ])
    expect(parse('- A\n- B')?.blocks).toHaveLength(2)
    expect(parse('- Родитель\n  - Ребёнок')?.blocks.map(node => node.textContent)).toEqual(['Родитель', 'Ребёнок'])
    expect(parse('- [ ] Единственная задача')?.blocks[0].attrs.props).toEqual({ checked: false })
  })

  it('keeps fenced and indented code, unsupported HTML and images literal when other syntax is present', () => {
    const input = [
      '# Заголовок', '', '    **отступ**', '    - пункт', '', '~~~', '## **ограда**', '~~~', '',
      '<details>', '<summary>Текст</summary>', '', '**Вокруг**', '', '![изображение](https://example.com/a.png)', '', '</details>',
    ].join('\n')
    const result = parse(input)!
    expect(result.blocks.map(node => node.textContent)).toEqual([
      'Заголовок', '    **отступ**\n    - пункт', '~~~\n## **ограда**\n~~~',
      '<details>\n<summary>Текст</summary>', 'Вокруг', '![изображение](https://example.com/a.png)', '</details>',
    ])
    expect(result.blocks[1].firstChild?.marks).toEqual([])
    expect(result.blocks[4].firstChild?.marks[0].type.name).toBe('bold')
  })

  it('combines emphasis, preserves escaped markers and gives code exclusive styling', () => {
    const input = '**bold _italic_ %%%%code%%%%** ~~***all***~~ \\*literal\\*'
      .replaceAll('%%%%', '\x60')
    const result = parse(input)!
    expect(result.inline).toBe(true)
    expect(result.blocks[0].children.map(node => [node.textContent, node.marks.map(mark => mark.type.name).sort()])).toEqual([
      ['bold ', ['bold']], ['italic', ['bold', 'italic']], [' ', ['bold']], ['code', ['code']],
      [' ', []], ['all', ['bold', 'italic', 'strike']], [' *literal*', []],
    ])
  })

  it('preserves styling of link captions and validates HTTP links', () => {
    const source = '[**yes**](https://example.com/a(b) "title") [*relative*](/a) [~~invalid~~](javascript:alert(1))'
    const result = parse(source)!
    expect(result.blocks[0].children.map(node => [node.textContent, node.marks.map(mark => mark.type.name).sort()])).toEqual([
      ['yes', ['bold', 'link']], [' ', []], ['relative', ['italic']], [' ', []], ['invalid', ['strike']],
    ])
    expect(result.blocks[0].firstChild?.marks.find(mark => mark.type.name === 'link')?.attrs.href)
      .toBe('https://example.com/a(b)')
  })
})
