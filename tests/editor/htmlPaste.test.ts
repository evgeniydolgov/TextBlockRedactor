// @vitest-environment jsdom

import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { validate, version } from 'uuid'
import { PlainParagraph } from '../../src/TextBlockEditor/editor/paragraph/PlainParagraph'
import { editorExtensions } from '../../src/TextBlockEditor/editor/extensions'
import { createParagraph } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../../src/TextBlockEditor/editor/model/noteDocumentConverter'
import type { NoteDocument } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { pastePlainText, stripExternalTextMarks } from '../../src/TextBlockEditor/editor/plainTextPaste'
import { paragraphText } from '../../src/TextBlockEditor/editor/paragraph/model'

const originalId = '019a0000-0000-7000-8000-000000000001'
const foreignId = '019a0000-0000-7000-8000-000000000099'
const html = `<p><strong>А</strong></p><p data-block-id="${foreignId}"><em>Б</em></p><p><code>В</code></p>`

const parseIdMutant = PlainParagraph.extend({
  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: element => element.getAttribute('data-block-id'),
        renderHTML: attributes => ({ 'data-block-id': attributes.id }),
      },
    }
  },
})

function pasteHtml(readPastedId: boolean): NoteDocument {
  let updated: NoteDocument | undefined
  const editor = new Editor({
    extensions: readPastedId
      ? editorExtensions.map(extension => extension === PlainParagraph ? parseIdMutant : extension)
      : editorExtensions,
    content: noteDocumentToTiptap([createParagraph(originalId, 'Начало')]),
    editorProps: { handlePaste: pastePlainText, transformPasted: stripExternalTextMarks },
    onUpdate: ({ editor: currentEditor }) => {
      updated = tiptapToNoteDocument(currentEditor.getJSON())
    },
  })

  try {
    editor.commands.setTextSelection(3)
    const event = new Event('paste') as ClipboardEvent
    Object.defineProperty(event, 'clipboardData', {
      value: { getData: () => '' },
    })
    editor.view.pasteHTML(html, event)
    expect(updated).toBeDefined()
    return updated!
  } finally {
    editor.destroy()
  }
}

describe('HTML paste paragraph IDs', () => {
  it('assigns new UUIDv7 IDs to HTML paragraphs, ignoring a foreign data-block-id', () => {
    const blocks = pasteHtml(false)
    const ids = blocks.map(block => block.id)
    const texts = blocks.map(block => {
      if (block.type !== 'paragraph') throw new Error('HTML paste produced a non-paragraph')
      expect(block.content.every(part => part.type === 'text' && Object.keys(part.styles).length === 0)).toBe(true)
      return paragraphText(block)
    })

    expect(texts).toEqual(['НаА', 'Б', 'Вчало'])
    expect(ids[0]).toBe(originalId)
    expect(ids).not.toContain(foreignId)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every(id => validate(id) && version(id) === 7)).toBe(true)
  })

  it('detects the old parseHTML behavior when substituted into the same paste path', () => {
    const blocks = pasteHtml(true)
    expect(blocks.map(block => block.id)).toContain(foreignId)
  })
})
