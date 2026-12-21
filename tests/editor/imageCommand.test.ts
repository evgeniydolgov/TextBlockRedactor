// @vitest-environment jsdom

import { Editor } from '@tiptap/core'
import { describe, expect, it, vi } from 'vitest'
import { editorExtensions } from '../../src/TextBlockEditor/editor/extensions'
import { createParagraph, type ImageBlock } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../../src/TextBlockEditor/editor/model/noteDocumentConverter'

const firstId = '019a0000-0000-7000-8000-000000000001'
const imageId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'

const image = (url = ''): ImageBlock => ({
  id: imageId, type: 'image', props: { url, width: 640, alt: 'Диаграмма' }, children: [],
})

describe('image editor command', () => {
  it('updates only the target file ID and emits one complete mixed snapshot', () => {
    const source = [createParagraph(firstId, 'До'), image(), createParagraph(thirdId, 'После')]
    const onChange = vi.fn()
    const editor = new Editor({
      extensions: editorExtensions,
      content: noteDocumentToTiptap(source),
      onUpdate: ({ editor: current }) => onChange(tiptapToNoteDocument(current.getJSON())),
    })
    try {
      expect(onChange).not.toHaveBeenCalled()
      expect(editor.commands.updateImageFileId(imageId, 'file-123')).toBe(true)
      const expected = [source[0], image('file-123'), source[2]]
      expect(tiptapToNoteDocument(editor.getJSON())).toEqual(expected)
      expect(onChange).toHaveBeenCalledExactlyOnceWith(expected)
      expect(editor.commands.updateImageFileId(imageId, 'file-123')).toBe(true)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(editor.commands.updateImageFileId('missing', 'file-456')).toBe(false)
      expect(onChange).toHaveBeenCalledTimes(1)
    } finally {
      editor.destroy()
    }
  })
})
