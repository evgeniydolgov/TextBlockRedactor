// @vitest-environment jsdom

import { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { describe, expect, it, vi } from 'vitest'
import { moveBlock } from '../blockActions/moveBlock'
import { updateFileId } from '../attachments/updateFileId'
import { editorExtensions } from '../extensions'
import { redoEditorChange, undoEditorChange } from '../history'
import { table } from '../table/tests/tableFixture'
import { createParagraph, normalizeNoteDocument, type NoteDocument } from '../model/noteDocument'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../model/noteDocumentConverter'

const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`
const paragraph = (n: number, text = String(n)) => createParagraph(id(n), text)
const inline = [{ type: 'text', text: 'текст', styles: { bold: true } }]
const makeBlock = (type: string, props: Record<string, unknown>, content: unknown = inline) => ({
  id: id(2), type, props, content, children: [],
})
const snapshot = (editor: Editor) => tiptapToNoteDocument(editor.getJSON())

function withEditor(doc: NoteDocument, test: (editor: Editor, update: ReturnType<typeof vi.fn>) => void) {
  const update = vi.fn()
  const editor = new Editor({ extensions: editorExtensions, content: noteDocumentToTiptap(doc), onUpdate: update })
  try { test(editor, update) } finally { editor.destroy() }
}

describe('block move', () => {
  it.each([
    ['formatted paragraph', makeBlock('paragraph', paragraph(2).props)],
    ['empty paragraph', paragraph(2, '')],
    ['heading', makeBlock('heading', { ...paragraph(2).props, level: 4, textAlignment: 'right' })],
    ['quote', makeBlock('quote', { backgroundColor: 'red' })],
    ['bullet', makeBlock('bulletListItem', { textAlignment: 'right' }, [{ type: 'link', href: 'https://example.com', content: inline }])],
    ['numbered', makeBlock('numberedListItem', { start: 5 })],
    ['numbered without start', makeBlock('numberedListItem', {})],
    ['check', makeBlock('checkListItem', { checked: true })],
    ['code', makeBlock('codeBlock', { language: 'js' }, [{ type: 'text', text: 'a\nb', styles: {} }])],
    ['ready image', makeBlock('image', { url: 'image-id', previewWidth: 250, caption: 'Фото' }, [])],
    ['pending image', makeBlock('image', { url: '' }, [])],
    ['ready file', makeBlock('file', { url: 'file-id', name: 'document.pdf', caption: 'Файл' }, [])],
    ['pending file', makeBlock('file', { url: '', name: 'document.pdf' }, [])],
    ['table', table(id(2))],
    ['divider', makeBlock('divider', {}, [])],
  ])('moves %s intact to either edge', (_, block) => {
    const doc = normalizeNoteDocument([paragraph(1), block, paragraph(3)])
    withEditor(doc, (editor, update) => {
      const base = snapshot(editor)
      expect(moveBlock(editor.view, id(2), { blockId: id(3), side: 'after' })).toBe(true)
      expect(snapshot(editor)).toEqual([base[0], base[2], base[1]])
      expect(moveBlock(editor.view, id(2), { blockId: id(1), side: 'before' })).toBe(true)
      expect(snapshot(editor)).toEqual([base[1], base[0], base[2]])
      expect(update).toHaveBeenCalledTimes(2)
    })
  })

  it('ignores equivalent positions, missing nodes, viewing and composition', () => {
    withEditor([paragraph(1), paragraph(2), paragraph(3)], (editor, update) => {
      const before = editor.state
      expect(moveBlock(editor.view, id(2), { blockId: id(1), side: 'after' })).toBe(false)
      expect(moveBlock(editor.view, id(2), { blockId: id(3), side: 'before' })).toBe(false)
      expect(moveBlock(editor.view, id(2), { blockId: id(4), side: 'before' })).toBe(false)
      expect(moveBlock(editor.view, id(4), { blockId: id(1), side: 'before' })).toBe(false)
      expect(editor.state).toBe(before)
      vi.spyOn(editor.view, 'composing', 'get').mockReturnValueOnce(true)
      expect(moveBlock(editor.view, id(2), { blockId: id(3), side: 'after' })).toBe(false)
      editor.setEditable(false, false)
      expect(moveBlock(editor.view, id(2), { blockId: id(3), side: 'after' })).toBe(false)
      expect(update).not.toHaveBeenCalled()
    })
    withEditor([paragraph(1)], (editor, update) => {
      expect(moveBlock(editor.view, id(1), { blockId: id(1), side: 'after' })).toBe(false)
      expect(update).not.toHaveBeenCalled()
    })
  })

  it('moves an internal cursor and isolates undo from surrounding edits', () => {
    withEditor([paragraph(1, 'a'), paragraph(2, 'bc'), paragraph(3, 'd')], (editor, update) => {
      const { view } = editor
      view.dispatch(view.state.tr.insertText('e', 5))
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 5)))
      expect(moveBlock(view, id(2), { blockId: id(3), side: 'after' })).toBe(true)
      expect(view.state.selection.from).toBe(8)
      expect(update).toHaveBeenCalledTimes(2)
      view.dispatch(view.state.tr.insertText('f'))
      expect(undoEditorChange(view)).toBe(true)
      expect(snapshot(editor).map(block => block.id)).toEqual([id(1), id(3), id(2)])
      expect(undoEditorChange(view)).toBe(true)
      expect(view.state.doc.textContent).toBe('abecd')
      expect(undoEditorChange(view)).toBe(true)
      expect(view.state.doc.textContent).toBe('abcd')
    })
  })

  it('replays a move from second to fifth independently of adjacent edits', () => {
    withEditor([1, 2, 3, 4, 5].map(n => paragraph(n)), (editor, update) => {
      const { view } = editor
      view.dispatch(view.state.tr.insertText('a', 1))
      const before = snapshot(editor)
      moveBlock(view, id(2), { blockId: id(5), side: 'after' })
      const moved = snapshot(editor)
      expect(moved).toEqual([before[0], ...before.slice(2), before[1]])
      view.dispatch(view.state.tr.insertText('b', 1))
      const after = snapshot(editor)
      undoEditorChange(view)
      expect(snapshot(editor)).toEqual(moved)
      undoEditorChange(view)
      expect(snapshot(editor)).toEqual(before)
      redoEditorChange(view)
      expect(snapshot(editor)).toEqual(moved)
      redoEditorChange(view)
      expect(snapshot(editor)).toEqual(after)
      expect(update).toHaveBeenCalledTimes(7)
    })
  })

  it('collapses a cross-block selection that would include different content', () => {
    withEditor([paragraph(1), paragraph(2), paragraph(3)], editor => {
      const { view } = editor
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 5)))
      expect(moveBlock(view, id(2), { blockId: id(3), side: 'after' })).toBe(true)
      expect(view.state.selection.empty).toBe(true)
      expect(view.state.selection.$from.parent.attrs.id).toBe(id(2))
    })
  })

  it.each(['source', 'intermediate'])('undo keeps the fileId updated on the %s block', where => {
    withEditor(normalizeNoteDocument([
      paragraph(1), makeBlock('file', { url: '' }, []), paragraph(3),
    ]), editor => {
      const { view } = editor
      const source = where === 'source' ? id(2) : id(1)
      expect(moveBlock(view, source, { blockId: id(3), side: 'after' })).toBe(true)
      expect(editor.commands.command(updateFileId('file', id(2), 'ready', '', 'document.pdf'))).toBe(true)
      expect(undoEditorChange(view)).toBe(true)
      expect(snapshot(editor).map(block => block.id)).toEqual([id(1), id(2), id(3)])
      expect(snapshot(editor)[1].props).toMatchObject({ url: 'ready', name: 'document.pdf' })
      expect(redoEditorChange(view)).toBe(true)
      expect(snapshot(editor).find(block => block.id === id(2))?.props).toMatchObject({ url: 'ready', name: 'document.pdf' })
    })
  })

  it('recounts joined and split numbered lists from the current first item', () => {
    const numbered = (n: number, props: Record<string, unknown>) => ({ ...makeBlock('numberedListItem', props), id: id(n) })
    withEditor(normalizeNoteDocument([numbered(1, { start: 5 }), paragraph(2), numbered(3, {}), numbered(4, {})]), editor => {
      const numbers = () => [...editor.view.dom.querySelectorAll('[data-list-number]')].map(node => node.getAttribute('data-list-number'))
      expect(numbers()).toEqual(['5', '1', '2'])
      moveBlock(editor.view, id(2), { blockId: id(4), side: 'after' })
      expect(numbers()).toEqual(['5', '6', '7'])
      expect(undoEditorChange(editor.view)).toBe(true)
      expect(numbers()).toEqual(['5', '1', '2'])
    })
  })
})
