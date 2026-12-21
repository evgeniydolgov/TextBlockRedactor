import { describe, expect, it } from 'vitest'
import { version } from 'uuid'
import { createParagraph, normalizeNoteDocument, sameBlock, type DividerBlock, type FileBlock, type ImageBlock } from '../../../src/TextBlockEditor/editor/model/noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../../../src/TextBlockEditor/editor/model/noteDocumentConverter'
import { linkAddressError } from '../../../src/TextBlockEditor/editor/link/url'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'

const image = (id: string, url = ''): ImageBlock => ({
  id, type: 'image', props: { url, width: 640, alt: 'Диаграмма' }, children: [],
})

const file = (id: string, url = 'file-123'): FileBlock => ({
  id, type: 'file',
  props: { url, name: 'Документ.pdf', caption: 'Подпись', metadata: { size: 12, tags: ['важно', null] } },
  children: [],
})

const divider = (id: string): DividerBlock => ({ id, type: 'divider', props: {}, children: [] })

describe('NoteDocument ↔ Tiptap JSON', () => {
  it.each(['paragraph', 'heading', 'bulletListItem', 'numberedListItem', 'checkListItem'])(
    'roundtrips explicit and absent text alignment for %s',
    type => {
      const { id, children, content } = createParagraph(firstId, 'Текст')
      const colors = { textColor: 'default', backgroundColor: 'default' }
      const props = type === 'heading' ? { ...colors, level: 2 }
        : type === 'paragraph' ? colors
          : type === 'numberedListItem' ? { start: 5 }
            : type === 'checkListItem' ? { checked: true } : undefined
      for (const alignment of [undefined, 'left', 'center', 'right', 'justify']) {
        const block = {
          id, children, content, type,
          ...(props !== undefined || alignment !== undefined
            ? { props: { ...props, ...(alignment !== undefined && { textAlignment: alignment }) } }
            : {}),
        }
        expect(tiptapToNoteDocument(noteDocumentToTiptap(normalizeNoteDocument([block])))).toEqual([block])
      }
    },
  )

  it.each([
    ['paragraph', createParagraph(firstId).props],
    ['heading', { ...createParagraph(firstId).props, level: 6 }],
    ['quote', undefined],
    ['bulletListItem', undefined],
    ['numberedListItem', {}],
    ['checkListItem', { checked: true }],
  ])('roundtrips canonical formatting for %s', (type, props) => {
    const raw = {
      id: firstId, type, ...(props === undefined ? {} : { props }), children: [],
      content: [
        { type: 'text', text: 'a', styles: { textColor: 'default', backgroundColor: null } },
        { type: 'text', text: 'b', styles: { bold: true, italic: true, textColor: 'red', backgroundColor: 'yellow' } },
        { type: 'text', text: '', styles: {} },
        { type: 'text', text: 'c', styles: { backgroundColor: 'yellow', italic: true, textColor: 'red', bold: true } },
        { type: 'text', text: 'd', styles: { underline: true, strike: true, textColor: 'custom-token', backgroundColor: '#123456' } },
        { type: 'text', text: 'e', styles: { code: true } },
        { type: 'link', href: 'https://example.test', content: [
          { type: 'text', text: 'f', styles: { bold: true } },
          { type: 'text', text: 'g', styles: { textColor: 'red' } },
        ] },
        { type: 'text', text: 'h', styles: {} },
      ],
    }
    const normalized = normalizeNoteDocument([raw])
    expect(tiptapToNoteDocument(noteDocumentToTiptap(normalized))).toEqual([{
      ...raw,
      content: [{ ...raw.content[0], styles: {} }, { ...raw.content[1], text: 'bc' }, { ...raw.content[4], styles: { underline: true, strike: true } }, ...raw.content.slice(5)],
    }])
    expect(raw.content[1]).toMatchObject({ text: 'b' })
  })

  it.each([{ code: true, bold: true }, { italic: false }, { textColor: 12 }, { backgroundColor: '' }, { code: true, textColor: 'red' }])(
    'rejects invalid inline styles %j at the block position',
    styles => {
      expect(() => normalizeNoteDocument([{
        ...createParagraph(firstId),
        content: [{ type: 'text', text: 'a', styles }],
      }])).toThrow(/Блок 1:.*стил/)
    },
  )

  it('compares formatting by canonical boundaries rather than by raw fragments', () => {
    const block = {
      ...createParagraph(firstId),
      content: [{ type: 'text' as const, text: 'ab', styles: { bold: true as const } }],
    }
    const split = { ...block, content: ['a', 'b'].map(text => ({ ...block.content[0], text })) }
    expect(sameBlock(block, split)).toBe(true)
    expect(sameBlock(block, createParagraph(firstId, 'ab'))).toBe(false)
  })

  it('distinguishes an address-only edit and preserves long and non-openable addresses on input', () => {
    const prefix = 'https://example.test/'
    const atLimit = prefix.padEnd(1000, 'a')
    const overLimit = atLimit + 'b'
    const link = { type: 'link', href: atLimit, content: [{ type: 'text', text: 'Подпись', styles: { italic: true } }] }
    const block = createParagraph(firstId)
    const original = normalizeNoteDocument([{ ...block, content: [link] }])
    const revised = normalizeNoteDocument([{ ...block, content: [{ ...link, href: 'http://example.test' }] }])
    expect(sameBlock(original[0], revised[0])).toBe(false)
    expect(linkAddressError(atLimit)).toBeUndefined()
    expect(linkAddressError('http://example.test')).toBeUndefined()
    for (const address of [overLimit, '', 'https://', 'https:///example.test', 'mailto:hi@example.test']) {
      expect(linkAddressError(address)).toBeDefined()
    }

    const source = normalizeNoteDocument([{ ...block, content: [
      { ...link, href: overLimit }, { ...link, href: '' }, { ...link, href: 'mailto:hi@example.test' },
    ] }])
    expect(tiptapToNoteDocument(noteDocumentToTiptap(source))).toEqual([{ ...block, content: [
      link.content[0], { type: 'text', text: ` — ${overLimit}`, styles: {} }, link.content[0],
      { ...link, href: 'mailto:hi@example.test' },
    ] }])
  })

  it('roundtrips code whitespace and preserves absent and explicit properties', () => {
    const text = '\tline one\n\n  line two\n'
    const blocks = normalizeNoteDocument([
      { id: firstId, type: 'codeBlock', content: [{ type: 'text', styles: {}, text }], children: [] },
      { id: secondId, type: 'codeBlock', props: { language: 'python' }, children: [] },
    ])
    expect(tiptapToNoteDocument(noteDocumentToTiptap(blocks))).toEqual([
      { id: firstId, type: 'codeBlock', content: [{ type: 'text', styles: {}, text }], children: [] },
      { id: secondId, type: 'codeBlock', props: { language: 'python' }, content: [], children: [] },
    ])
  })

  it('normalizes divider input with or without props and empty content', () => {
    const withoutProps = { id: firstId, type: 'divider', children: [] }
    for (const input of [withoutProps, { ...withoutProps, content: [] }, divider(firstId), { ...divider(firstId), content: [] }]) {
      const normalized = normalizeNoteDocument([input])
      expect(normalized).toEqual([divider(firstId)])
      expect(normalized[0]).not.toHaveProperty('content')
    }
  })

  it.each([
    ['extra prop', { ...divider(firstId), props: { color: 'red' } }, /props/i],
    ['null props', { ...divider(firstId), props: null }, /props/i],
    ['nonempty content', { ...divider(firstId), content: [{ type: 'text', text: 'x' }] }, /content/i],
    ['null content', { ...divider(firstId), content: null }, /content/i],
    ['nested child', { ...divider(firstId), children: [createParagraph(secondId)] }, /children|вложенные/i],
    ['invalid ID', divider('invalid'), /UUID v7/i],
  ])('rejects a divider with %s', (_case, input, reason) => {
    expect(() => normalizeNoteDocument([input])).toThrow(reason)
  })

  it('rejects divider IDs duplicated by another block type', () => {
    expect(() => normalizeNoteDocument([createParagraph(firstId), divider(firstId)])).toThrow(/повторяющийся id/i)
  })

  it.each([
    ['between paragraphs', [createParagraph(firstId, 'До'), divider(secondId), createParagraph(thirdId, 'После')]],
    ['first', [divider(firstId), createParagraph(secondId, 'После')]],
    ['last', [createParagraph(firstId, 'До'), divider(secondId)]],
    ['only', [divider(firstId)]],
  ] as const)('roundtrips divider %s without inserting paragraphs', (_case, blocks) => {
    const tiptap = noteDocumentToTiptap([...blocks])
    expect(tiptap.content?.map(node => node.type)).toEqual(blocks.map(block => block.type))
    expect(tiptapToNoteDocument(tiptap)).toEqual(blocks)
  })
  it('roundtrips H1 through H6 with their levels, text, IDs and positions', () => {
    const headings = normalizeNoteDocument(Array.from({ length: 6 }, (_, index) => ({
      id: `019a0000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`,
      type: 'heading',
      props: { level: index + 1, textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
      content: [{ type: 'text', text: `Заголовок ${index + 1}`, styles: {} }],
      children: [],
    })))
    const blocks = [createParagraph('019a0000-0000-7000-8000-000000000007', 'До'), ...headings,
      createParagraph('019a0000-0000-7000-8000-000000000008', 'После')]

    const tiptap = noteDocumentToTiptap(blocks)
    expect(tiptap.content?.map(node => node.type)).toEqual([
      'paragraph', 'heading', 'heading', 'heading', 'heading', 'heading', 'heading', 'paragraph',
    ])
    expect(tiptap.content?.slice(1, 7).map(node => node.attrs)).toEqual(headings.map(block => {
      if (block.type !== 'heading') throw new Error('Expected a heading')
      return { id: block.id, level: block.props.level }
    }))
    expect(tiptapToNoteDocument(tiptap)).toEqual(blocks)
  })

  it('normalizes adjacent plain heading fragments and rejects invalid levels', () => {
    const heading = {
      id: firstId, type: 'heading',
      props: { level: 2, textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
      content: [
        { type: 'text', text: 'При', styles: {} },
        { type: 'text', text: 'вет', styles: {} },
      ], children: [],
    }
    const normalized = normalizeNoteDocument([heading])
    if (normalized[0].type !== 'heading') throw new Error('Expected a heading')
    expect(normalized[0].content).toEqual([{ type: 'text', text: 'Привет', styles: {} }])
    expect(tiptapToNoteDocument(noteDocumentToTiptap(normalized))).toEqual(normalized)
    for (const level of [0, 7, 1.5, '2', null, undefined]) {
      expect(() => normalizeNoteDocument([{ ...heading, props: { ...heading.props, level } }])).toThrow()
    }
  })

  it('rejects a heading ID duplicated by another block type', () => {
    expect(() => normalizeNoteDocument([createParagraph(firstId), {
      id: firstId, type: 'heading', props: { level: 1 }, content: [], children: [],
    }])).toThrow()
  })

  it('loads and exports prepared paragraphs with their text, IDs and order', () => {
    const blocks = [createParagraph(firstId, 'Привет'), createParagraph(secondId, 'Мир')]
    const document = noteDocumentToTiptap(blocks)

    expect(document).toEqual({
      type: 'doc',
      content: [
        { type: 'paragraph', attrs: { id: firstId }, content: [{ type: 'text', text: 'Привет' }] },
        { type: 'paragraph', attrs: { id: secondId }, content: [{ type: 'text', text: 'Мир' }] },
      ],
    })
    expect(tiptapToNoteDocument(document)).toEqual(blocks)
  })

  it('combines input text fragments into one canonical output fragment', () => {
    const blocks = [{
      ...createParagraph(firstId),
      content: [
        { type: 'text' as const, text: 'При', styles: {} },
        { type: 'text' as const, text: 'вет', styles: {} },
      ],
    }]

    expect(tiptapToNoteDocument(noteDocumentToTiptap(blocks))).toEqual([
      createParagraph(firstId, 'Привет'),
    ])
  })

  it('exports empty content as one empty text fragment with standard fields', () => {
    const blocks = [{ ...createParagraph(firstId), content: [] }]

    expect(noteDocumentToTiptap(blocks)).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph', attrs: { id: firstId }, content: [] }],
    })
    expect(tiptapToNoteDocument(noteDocumentToTiptap(blocks))).toEqual([{
      id: firstId,
      type: 'paragraph',
      props: {
        textColor: 'default',
        backgroundColor: 'default',
        textAlignment: 'left',
      },
      content: [{ type: 'text', text: '', styles: {} }],
      children: [],
    }])
  })

  it('normalizes an empty document to one editable paragraph with a UUID v7', () => {
    const document = noteDocumentToTiptap([])
    const blocks = tiptapToNoteDocument(document)

    expect(document.type).toBe('doc')
    expect(document.content).toHaveLength(1)
    expect(blocks).toHaveLength(1)
    expect(version(blocks[0].id)).toBe(7)
    expect(blocks[0]).toEqual(createParagraph(blocks[0].id, ''))
    expect(tiptapToNoteDocument(document)[0].id).toBe(blocks[0].id)
  })

  it('roundtrips mixed blocks and preserves image metadata, IDs, and order', () => {
    const blocks = [createParagraph(firstId, 'До'), image(secondId, 'file-123'), createParagraph(thirdId, 'После')]
    const tiptap = noteDocumentToTiptap(blocks)

    expect(tiptap.content?.map(node => node.type)).toEqual(['paragraph', 'image', 'paragraph'])
    expect(tiptapToNoteDocument(tiptap)).toEqual(blocks)
  })

  it('roundtrips an empty image as the only block without inserting a paragraph', () => {
    const blocks = [image(firstId)]
    expect(tiptapToNoteDocument(noteDocumentToTiptap(blocks))).toEqual(blocks)
  })

  it('roundtrips a file in a mixed document with its ID, order, and extra JSON props', () => {
    const rawFile = {
      id: thirdId, type: 'file',
      props: { url: 'file-123', name: 'Документ.pdf', caption: 'Подпись', metadata: { size: 12, tags: ['важно', null] } },
      content: [], children: [],
    }
    const blocks = normalizeNoteDocument([
      createParagraph(firstId, 'До'), image(secondId, 'image-123'), rawFile,
      createParagraph('019a0000-0000-7000-8000-000000000004', 'После'),
    ])
    expect(blocks[2]).toEqual(file(thirdId))
    expect(blocks[2]).not.toHaveProperty('content')

    const tiptap = noteDocumentToTiptap(blocks)
    expect(tiptap.content?.map(node => node.type)).toEqual(['paragraph', 'image', 'file', 'paragraph'])
    expect(tiptapToNoteDocument(tiptap)).toEqual(blocks)

    rawFile.props.metadata.tags[0] = 'изменено'
    expect(blocks[2]).toEqual(file(thirdId))
  })

  it('keeps absent optional file name and caption absent, including an empty URL', () => {
    const blocks = normalizeNoteDocument([{ id: firstId, type: 'file', props: { url: '' }, content: [], children: [] }])
    expect(blocks).toEqual([{ id: firstId, type: 'file', props: { url: '' }, children: [] }])
    expect(tiptapToNoteDocument(noteDocumentToTiptap(blocks))).toEqual(blocks)
    expect(blocks[0].props).not.toHaveProperty('name')
    expect(blocks[0].props).not.toHaveProperty('caption')
  })

  it.each([
    ['missing URL', { id: firstId, type: 'file', props: {}, children: [] }],
    ['non-string URL', { id: firstId, type: 'file', props: { url: 123 }, children: [] }],
    ['non-string name', { id: firstId, type: 'file', props: { url: '', name: null }, children: [] }],
    ['non-string caption', { id: firstId, type: 'file', props: { url: '', caption: 12 }, children: [] }],
    ['non-JSON extra prop', { id: firstId, type: 'file', props: { url: '', extra: undefined }, children: [] }],
    ['non-finite extra prop', { id: firstId, type: 'file', props: { url: '', extra: Number.NaN }, children: [] }],
    ['nonempty content', { id: firstId, type: 'file', props: { url: '' }, content: [{ type: 'text', text: 'нет' }], children: [] }],
    ['nested child', { id: firstId, type: 'file', props: { url: '' }, children: [createParagraph(secondId)] }],
    ['invalid ID', { id: 'invalid', type: 'file', props: { url: '' }, children: [] }],
  ])('rejects a file with %s', (_case, input) => {
    expect(() => normalizeNoteDocument([input])).toThrow()
  })

  it('rejects a file ID duplicated by another block type', () => {
    expect(() => normalizeNoteDocument([createParagraph(firstId), file(firstId)])).toThrow()
  })
})
