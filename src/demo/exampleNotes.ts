import { exampleDocument } from './exampleDocument'
import type { NoteDocument } from '../TextBlockEditor'

const plainBlocks = exampleDocument.map((block, index) => ({
  ...block,
  noteId: '019f0000-0000-7000-8000-000000000010',
  position: index,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: null,
}))

const appearanceBlocks: NoteDocument = [
  { id: '019f0000-0000-7000-8000-000000000100', type: 'paragraph',
    props: { textColor: 'default', backgroundColor: 'default' }, children: [], content: [
    { type: 'text', text: 'Обычный абзац с ', styles: {} },
    { type: 'link', href: 'https://example.com/', content: [{ type: 'text', text: 'примером ссылки', styles: {} }] },
    { type: 'text', text: ' и ', styles: {} },
    { type: 'text', text: 'кодом', styles: { code: true } },
    { type: 'text', text: '.', styles: {} },
  ] },
  { id: '019f0000-0000-7000-8000-000000000101', type: 'heading',
    props: { level: 1, textColor: 'default', backgroundColor: 'default' }, children: [],
    content: [{ type: 'text', text: 'Заголовок', styles: {} }] },
  { id: '019f0000-0000-7000-8000-000000000107', type: 'heading',
    props: { level: 6, textColor: '#8a4c24', backgroundColor: 'default' }, children: [],
    content: [{ type: 'text', text: 'Малый заголовок', styles: { backgroundColor: '#f0d8a8' } }] },
  { id: '019f0000-0000-7000-8000-000000000102', type: 'bulletListItem', children: [],
    content: [{ type: 'text', text: 'Маркированный пункт с длинным текстом для проверки переноса строки на узком экране.', styles: {} }] },
  { id: '019f0000-0000-7000-8000-000000000103', type: 'numberedListItem', props: { start: 108 }, children: [],
    content: [{ type: 'text', text: 'Нумерованный пункт с многозначным номером.', styles: {} }] },
  { id: '019f0000-0000-7000-8000-000000000104', type: 'checkListItem', props: { checked: true }, children: [],
    content: [{ type: 'text', text: 'Отмеченный пункт чек-листа с текстом, который переносится на узком экране.', styles: {} }] },
  { id: '019f0000-0000-7000-8000-000000000108', type: 'divider', props: {}, children: [] },
  { id: '019f0000-0000-7000-8000-000000000105', type: 'codeBlock', props: { language: 'text' }, children: [],
    content: [{ type: 'text', text: 'Широкая строка кода для проверки горизонтальной прокрутки внутри блока.', styles: {} }] },
  { id: '019f0000-0000-7000-8000-000000000106', type: 'table', props: { textColor: 'default' }, children: [],
    content: { type: 'tableContent', columnWidths: [], rows: [
      { cells: ['Столбец 1', 'Столбец 2', 'Столбец 3', 'Столбец 4', 'Столбец 5'].map(text => ({
        type: 'tableCell',
        props: { textColor: 'default', backgroundColor: 'default', textAlignment: 'left', colspan: 1, rowspan: 1 },
        content: [{ type: 'text', text, styles: {} }],
      })) },
    ] } },
]

export const exampleNotes = [
  {
    id: 'paragraphs',
    label: 'Текстовые абзацы',
    blocks: [
      {
        ...plainBlocks[0],
        content: [
          { type: 'text', text: 'Текст из ', styles: {} },
          { type: 'text', text: 'массива блоков.', styles: {} },
        ],
      },
      {
        ...plainBlocks[0],
        id: '019f0000-0000-7000-8000-000000000003',
        position: 1,
        content: [],
      },
      { ...plainBlocks[1], position: 2 },
    ],
  },
  { id: 'empty', label: 'Пустая заметка', blocks: [] },
  {
    id: 'another',
    label: 'Другая заметка',
    blocks: [{
      ...plainBlocks[0],
      id: '019f0000-0000-7000-8000-000000000004',
      noteId: '019f0000-0000-7000-8000-000000000020',
      content: [{ type: 'text', text: 'Текст другой заметки.', styles: {} }],
    }],
  },
  { id: 'appearance', label: 'Оформление блоков', blocks: appearanceBlocks },
] satisfies { id: string; label: string; blocks: readonly unknown[] }[]
