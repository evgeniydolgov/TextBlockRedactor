// @vitest-environment jsdom

import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { validate, version } from 'uuid'
import { editorExtensions } from '../extensions'
import { createParagraph, normalizeNoteDocument, type ImageBlock } from '../model/noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../model/noteDocumentConverter'
import { paragraphText } from '../paragraph/model'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'

const image = (id: string): ImageBlock => ({ id, type: 'image', props: { url: 'file-123' }, children: [] })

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

  it('keeps an image untouched when Backspace runs at the following paragraph boundary', () => {
    const source = [image(firstId), createParagraph(secondId, 'after')]
    const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(source) })
    try {
      editor.commands.setTextSelection(editor.state.doc.firstChild!.nodeSize + 1)
      editor.commands.keyboardShortcut('Backspace')
      expect(tiptapToNoteDocument(editor.getJSON())).toEqual(source)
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
})
