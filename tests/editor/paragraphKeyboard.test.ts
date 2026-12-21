// @vitest-environment jsdom

import { Editor } from '@tiptap/core'
import { NodeSelection } from '@tiptap/pm/state'
import { describe, expect, it, vi } from 'vitest'
import { validate, version } from 'uuid'
import { editorExtensions } from '../../src/TextBlockEditor/editor/extensions'
import { createParagraph, normalizeNoteDocument, type ImageBlock } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../../src/TextBlockEditor/editor/model/noteDocumentConverter'
import { paragraphText } from '../../src/TextBlockEditor/editor/paragraph/model'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'

const image = (id: string): ImageBlock => ({ id, type: 'image', props: { url: 'file-123' }, children: [] })

function press(editor: Editor, key: string, options: KeyboardEventInit = {}) {
  editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }))
}

function makeEditor(...paragraphs: Array<[string, string]>) {
  return new Editor({
    extensions: editorExtensions,
    content: noteDocumentToTiptap(paragraphs.map(([id, text]) => createParagraph(id, text))),
  })
}

function blocks(editor: Editor) {
  return tiptapToNoteDocument(editor.getJSON()).map(block => {
    if (block.type !== 'paragraph') throw new Error('Expected a paragraph')
    return { id: block.id, text: paragraphText(block) }
  })
}

describe('paragraph keyboard shortcuts', () => {
  it('inserts a newline in code and exits with Shift+Enter', () => {
    const source = normalizeNoteDocument([
      { id: firstId, type: 'codeBlock', content: [{ type: 'text', text: 'ab', styles: {} }], children: [] },
      createParagraph(secondId, 'After'),
    ])
    const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source) })
    try {
      editor.commands.setTextSelection(2)
      editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
      editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', shiftKey: true, bubbles: true, cancelable: true,
      }))
      const [code, paragraph, next] = tiptapToNoteDocument(editor.getJSON())
      expect(code).toEqual({ ...source[0], content: [{ type: 'text', text: 'a\nb', styles: {} }] })
      expect(paragraph).toEqual(createParagraph(paragraph.id))
      expect(validate(paragraph.id) && version(paragraph.id) === 7).toBe(true)
      expect(next).toEqual(source[1])
      expect(editor.state.selection.$from.parent.attrs.id).toBe(paragraph.id)
    } finally {
      editor.destroy()
    }
  })

  it.each([
    ['bulletListItem', {}],
    ['numberedListItem', { start: 5 }],
    ['checkListItem', { checked: true }],
  ])('continues %s and turns the new empty item into a paragraph', (type, props) => {
    const source = normalizeNoteDocument([{ ...createParagraph(firstId, 'Пункт'), type, props }])
    const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source) })
    try {
      editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize - 1)
      expect(editor.commands.keyboardShortcut('Enter')).toBe(true)
      const [original, next] = tiptapToNoteDocument(editor.getJSON())
      expect(original).toEqual(source[0])
      expect(next).toMatchObject({ type, content: [{ text: '' }] })
      expect(next).not.toHaveProperty('props')
      expect(next.id).not.toBe(firstId)
      expect(validate(next.id) && version(next.id) === 7).toBe(true)
      expect(editor.commands.keyboardShortcut('Enter')).toBe(true)
      expect(tiptapToNoteDocument(editor.getJSON())).toEqual([source[0], createParagraph(next.id)])
    } finally {
      editor.destroy()
    }
  })

  it('creates a new paragraph with a fresh UUID after Enter at the end of a heading', () => {
    const heading = {
      id: firstId, type: 'heading',
      props: { level: 3, textColor: 'default', backgroundColor: 'default', textAlignment: 'left' },
      content: [{ type: 'text', text: 'Название', styles: {} }], children: [],
    }
    const source = normalizeNoteDocument([heading, createParagraph(secondId, 'После')])
    const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source) })
    try {
      editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize - 1)
      expect(editor.commands.keyboardShortcut('Enter')).toBe(true)
      const result = tiptapToNoteDocument(editor.getJSON())
      expect(result[0]).toEqual(source[0])
      expect(result[1]).toEqual(createParagraph(result[1].id, ''))
      expect(result[1].id).not.toBe(firstId)
      expect(validate(result[1].id) && version(result[1].id) === 7).toBe(true)
      expect(result[2]).toEqual(source[1])
      expect(editor.state.selection.$from.parent.type.name).toBe('paragraph')
      expect(editor.state.selection.$from.pos).toBe(editor.state.doc.firstChild!.nodeSize + 1)
    } finally {
      editor.destroy()
    }
  })

  it('keeps an image-only document without synthesizing a paragraph', () => {
    const source = [image(firstId)]
    const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source) })
    try {
      expect(tiptapToNoteDocument(editor.getJSON())).toEqual(source)
    } finally {
      editor.destroy()
    }
  })

  it('still joins adjacent paragraphs after an image', () => {
    const source = [image(firstId), createParagraph(secondId, 'ab'), createParagraph(thirdId, 'cd')]
    const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source) })
    try {
      const position = editor.state.doc.firstChild!.nodeSize + editor.state.doc.child(1).nodeSize + 1
      editor.commands.setTextSelection(position)
      expect(editor.commands.keyboardShortcut('Backspace')).toBe(true)
      expect(tiptapToNoteDocument(editor.getJSON())).toEqual([image(firstId), createParagraph(secondId, 'abcd')])
    } finally {
      editor.destroy()
    }
  })
  it('keeps the original ID on the first paragraph after Enter in the middle', () => {
    const editor = makeEditor([firstId, 'abcd'])
    try {
      editor.commands.setTextSelection(3)
      expect(editor.commands.keyboardShortcut('Enter')).toBe(true)
      const result = blocks(editor)
      expect(result.map(block => block.text)).toEqual(['ab', 'cd'])
      expect(result[0].id).toBe(firstId)
      expect(result[1].id).not.toBe(firstId)
      expect(validate(result[1].id) && version(result[1].id) === 7).toBe(true)
    } finally {
      editor.destroy()
    }
  })

  it('keeps the original ID on the empty first paragraph after Enter at the start', () => {
    const editor = makeEditor([firstId, 'abcd'])
    try {
      editor.commands.setTextSelection(1)
      expect(editor.commands.keyboardShortcut('Enter')).toBe(true)
      const result = blocks(editor)
      expect(result.map(block => block.text)).toEqual(['', 'abcd'])
      expect(result[0].id).toBe(firstId)
      expect(result[1].id).not.toBe(firstId)
      expect(validate(result[1].id) && version(result[1].id) === 7).toBe(true)
    } finally {
      editor.destroy()
    }
  })

  it('keeps the preceding ID after Backspace joins at the second paragraph start', () => {
    const editor = makeEditor([firstId, 'ab'], [secondId, 'cd'])
    try {
      editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize + 1)
      expect(editor.commands.keyboardShortcut('Backspace')).toBe(true)
      expect(blocks(editor)).toEqual([{ id: firstId, text: 'abcd' }])
    } finally {
      editor.destroy()
    }
  })

  it('joins ordinary paragraphs forward and leaves their join point under the caret', () => {
    const editor = makeEditor([firstId, 'ab'], [secondId, 'cd'])
    try {
      editor.commands.setTextSelection(3)
      press(editor, 'Delete')
      expect(blocks(editor)).toEqual([{ id: firstId, text: 'abcd' }])
      expect(editor.state.selection.from).toBe(3)
      press(editor, 'z', { ctrlKey: true })
      expect(blocks(editor)).toEqual([{ id: firstId, text: 'ab' }, { id: secondId, text: 'cd' }])
      editor.commands.setTextSelection({ from: 1, to: 2 })
      press(editor, 'Backspace')
      expect(blocks(editor)).toEqual([{ id: firstId, text: 'b' }, { id: secondId, text: 'cd' }])
      editor.setEditable(false)
      editor.commands.setTextSelection(2)
      press(editor, 'Delete')
      expect(blocks(editor)).toEqual([{ id: firstId, text: 'b' }, { id: secondId, text: 'cd' }])
    } finally {
      editor.destroy()
    }
  })

  it.each([
    ['heading', { level: 2, textColor: 'default', backgroundColor: 'default' }],
    ['quote', { textColor: 'blue' }],
    ['bulletListItem', { textAlignment: 'right' }],
    ['numberedListItem', { start: 5 }],
    ['checkListItem', { checked: true }],
  ])('merges into %s across the boundary while preserving inline content and block props', (type, props) => {
    const upper = {
      id: firstId, type, props, children: [],
      content: [{ type: 'text', text: 'Верх', styles: { bold: true } }],
    }
    const lower = {
      ...createParagraph(secondId),
      content: [{ type: 'link', href: 'https://example.test', content: [{ type: 'text', text: 'Низ', styles: { italic: true } }] }],
    }
    const source = normalizeNoteDocument([upper, lower])
    const updates = vi.fn()
    const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source), onUpdate: updates })
    try {
      const boundary = editor.state.doc.firstChild!.nodeSize
      for (const [key, position] of [['Backspace', boundary + 1], ['Delete', boundary - 1]] as const) {
        editor.commands.setTextSelection(position)
        press(editor, key)
        expect(tiptapToNoteDocument(editor.getJSON())).toEqual([{ ...source[0], content: [...upper.content, ...lower.content] }])
        expect(editor.state.selection.from).toBe(boundary - 1)
        expect(updates).toHaveBeenCalledTimes(1)
        press(editor, 'z', { ctrlKey: true })
        expect(tiptapToNoteDocument(editor.getJSON())).toEqual(source)
        updates.mockClear()
      }
    } finally {
      editor.destroy()
    }
  })

  it.each([
    ['bulletListItem', {}],
    ['numberedListItem', { start: 5 }],
    ['checkListItem', { checked: true }],
  ])('turns the current %s into a paragraph without merging into its neighbor', (type, specificProps) => {
    const previous = createParagraph(firstId, 'Верх')
    const content = [{ type: 'text', text: 'Пункт', styles: { bold: true } }]
    const appearance = { textColor: 'red', backgroundColor: 'default', textAlignment: 'center' }
    const item = { id: secondId, type, children: [], props: { ...appearance, ...specificProps }, content }
    const source = normalizeNoteDocument([previous, item, { ...item, id: thirdId }])
    const updates = vi.fn()
    const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source), onUpdate: updates })
    try {
      const start = editor.state.doc.firstChild!.nodeSize + 1
      editor.commands.setTextSelection(start)
      press(editor, 'Backspace')
      expect(tiptapToNoteDocument(editor.getJSON())).toEqual([
        previous, { id: secondId, type: 'paragraph', props: appearance, content, children: [] }, source[2],
      ])
      expect(editor.state.selection.from).toBe(start)
      if (type === 'numberedListItem') {
        expect(editor.view.dom.querySelector(`[data-block-id="${thirdId}"]`)?.getAttribute('data-list-number')).toBe('5')
      }
      expect(updates).toHaveBeenCalledTimes(1)
      press(editor, 'z', { ctrlKey: true })
      expect(tiptapToNoteDocument(editor.getJSON())).toEqual(source)
      if (type === 'numberedListItem') {
        expect(editor.view.dom.querySelector(`[data-block-id="${thirdId}"]`)?.getAttribute('data-list-number')).toBe('6')
      }
    } finally {
      editor.destroy()
    }
  })

  it.each([
    image(firstId),
    { id: firstId, type: 'file', props: { url: 'file-456', name: 'Файл' }, children: [] },
    { id: firstId, type: 'divider', props: {}, children: [] },
  ])('deletes %o at the nearest edge and uses two steps from an empty paragraph', attachment => {
    for (const key of ['Backspace', 'Delete']) {
      for (const text of ['Текст', '']) {
        const paragraph = createParagraph(secondId, text)
        const [first, second] = key === 'Backspace' ? [attachment, paragraph] : [paragraph, attachment]
        const source = normalizeNoteDocument([first, second])
        const updates = vi.fn()
        const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source), onUpdate: updates })
        try {
          const position = editor.state.doc.firstChild!.nodeSize + (key === 'Backspace' ? 1 : -1)
          editor.commands.setTextSelection(position)
          press(editor, key)
          if (text) {
            expect(tiptapToNoteDocument(editor.getJSON())).toEqual([paragraph])
            expect(editor.state.selection.from).toBe(key === 'Backspace' ? 1 : text.length + 1)
          } else {
            expect(tiptapToNoteDocument(editor.getJSON())).toEqual([source.find(block => block.id === firstId)])
            expect(editor.state.selection).toBeInstanceOf(NodeSelection)
            expect(editor.state.selection).toMatchObject({ node: { attrs: { id: firstId } } })
            press(editor, key, { repeat: true })
            expect(updates).toHaveBeenCalledTimes(1)
            press(editor, key)
            const [empty] = blocks(editor)
            expect(empty.text).toBe('')
            expect(empty.id).not.toBe(firstId)
            expect(version(empty.id)).toBe(7)
            expect(editor.state.selection.from).toBe(1)
            expect(updates).toHaveBeenCalledTimes(2)
            press(editor, 'z', { ctrlKey: true })
            expect(tiptapToNoteDocument(editor.getJSON())).toEqual([source.find(block => block.id === firstId)])
          }
          press(editor, 'z', { ctrlKey: true })
          expect(tiptapToNoteDocument(editor.getJSON())).toEqual(source)
        } finally {
          editor.destroy()
        }
      }
    }
  })

  it.each(['Backspace', 'Delete'])('selects a neighboring code block before %s removes it', key => {
    const code = {
      id: firstId, type: 'codeBlock', props: { language: 'text' },
      content: [{ type: 'text', text: '\tconst x = 1\n', styles: {} }], children: [],
    }
    const paragraph = createParagraph(secondId, 'Текст')
    const source = normalizeNoteDocument(key === 'Backspace' ? [code, paragraph] : [paragraph, code])
    const updates = vi.fn()
    const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source), onUpdate: updates })
    try {
      editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize + (key === 'Backspace' ? 1 : -1))
      press(editor, key)
      expect(editor.state.selection).toBeInstanceOf(NodeSelection)
      expect(editor.view.dom.querySelector('pre.ProseMirror-selectednode')?.textContent).toBe('\tconst x = 1\n')
      expect(updates).not.toHaveBeenCalled()
      press(editor, key)
      expect(tiptapToNoteDocument(editor.getJSON())).toEqual([paragraph])
      expect(updates).toHaveBeenCalledTimes(1)
      press(editor, 'z', { ctrlKey: true })
      expect(tiptapToNoteDocument(editor.getJSON())).toEqual(source)
    } finally {
      editor.destroy()
    }
  })
})
