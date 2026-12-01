// @vitest-environment jsdom

import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { validate, version } from 'uuid'
import { editorExtensions } from '../extensions'
import { createParagraph } from '../model/noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../model/noteDocumentConverter'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'

function makeEditor(...paragraphs: Array<[string, string]>) {
  return new Editor({
    extensions: editorExtensions,
    content: noteDocumentToTiptap(paragraphs.map(([id, text]) => createParagraph(id, text))),
  })
}

function blocks(editor: Editor) {
  return tiptapToNoteDocument(editor.getJSON()).map(block => ({
    id: block.id,
    text: block.content.map(part => part.text).join(''),
  }))
}

describe('paragraph keyboard shortcuts', () => {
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
