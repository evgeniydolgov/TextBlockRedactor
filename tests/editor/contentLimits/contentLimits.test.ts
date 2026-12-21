// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { describe, expect, it, vi } from 'vitest'
import { editorExtensions } from '../../../src/TextBlockEditor/editor/extensions'
import { createParagraph, normalizeNoteDocument } from '../../../src/TextBlockEditor/editor/model/noteDocument'
import { noteDocumentToTiptap } from '../../../src/TextBlockEditor/editor/model/noteDocumentConverter'
import { redoEditorChange, undoEditorChange } from '../../../src/TextBlockEditor/editor/history'
import { pastePlainText } from '../../../src/TextBlockEditor/editor/plainTextPaste'
import { characterCount, safeTextPrefix } from '../../../src/TextBlockEditor/editor/contentLimits/model'
import { parseTablePaste } from '../../../src/TextBlockEditor/editor/table/parseTablePaste'
import { pasteTable } from '../../../src/TextBlockEditor/editor/table/pasteTable'
import { cell, table } from '../table/tableFixture'
import { pasteCellText } from '../../../src/TextBlockEditor/editor/table/cellEditing'
import { Fragment } from '@tiptap/pm/model'
import { limitFragment } from '../../../src/TextBlockEditor/editor/contentLimits/model'

const id = '019a0000-0000-7000-8000-000000000001'
const nextId = '019a0000-0000-7000-8000-000000000002'
const create = (blocks: unknown[]) => new Editor({
  extensions: editorExtensions,
  content: noteDocumentToTiptap(normalizeNoteDocument(blocks)),
})
const event = (text: string, html = '') => ({
  clipboardData: { getData: (type: string) => type === 'text/html' ? html : text, files: [], items: [] },
  preventDefault() {},
}) as unknown as ClipboardEvent

describe('content limits', () => {
  it('reuses the next generated continuation for successive whole words', () => {
    const source = 'a'.repeat(7992) + ' one two'
    const editor = create([createParagraph(id, source), createParagraph(nextId, 'after')])
    try {
      editor.commands.setTextSelection(1)
      editor.view.dispatch(editor.state.tr.insertText('!!!'))
      const continuation = editor.state.doc.child(1).attrs.id
      expect(editor.state.doc.child(1).textContent).toBe('two')
      editor.view.dispatch(editor.state.tr.insertText('zz'))
      expect(editor.state.doc.childCount).toBe(3)
      expect(editor.state.doc.child(1).attrs.id).toBe(continuation)
      expect(editor.state.doc.child(1).textContent).toBe('one two')
      expect(editor.state.doc.textContent).toBe('!!!zz' + source + 'after')
      expect(editor.state.selection.from).toBe(6)
      expect(editor.state.doc.lastChild?.attrs.id).toBe(nextId)
    } finally { editor.destroy() }
  })

  it('accumulates overflow from an unbroken word, with undo and redo restoring the continuation', () => {
    const source = 'a'.repeat(8000)
    const editor = create([createParagraph(id, source), createParagraph(nextId, 'after')])
    try {
      editor.commands.setTextSelection(2)
      pastePlainText(editor.view, event('b'))
      const continuation = editor.state.doc.child(1).attrs.id
      for (const letter of 'cde') pastePlainText(editor.view, event(letter))
      expect(editor.state.doc.childCount).toBe(3)
      expect(editor.state.doc.child(1).textContent).toBe('aaaa')
      undoEditorChange(editor.view)
      redoEditorChange(editor.view)
      editor.commands.setTextSelection(6)
      pastePlainText(editor.view, event('f'))
      expect(editor.state.doc.child(1).attrs.id).toBe(continuation)
      expect(editor.state.doc.child(1).textContent).toBe('aaaaa')
      expect(editor.state.doc.textContent).toBe('abcdef' + source.slice(1) + 'after')
    } finally { editor.destroy() }
  })

  it('moves the caret into the reused continuation when it follows the transferred text', () => {
    const editor = create([createParagraph(id, 'a'.repeat(8000))])
    try {
      editor.commands.setTextSelection(1)
      pastePlainText(editor.view, event('b'))
      const continuation = editor.state.doc.child(1).attrs.id
      editor.commands.setTextSelection(8001)
      pastePlainText(editor.view, event('c'))
      expect(editor.state.doc.childCount).toBe(2)
      expect(editor.state.doc.child(1).attrs.id).toBe(continuation)
      expect(editor.state.doc.child(1).textContent).toBe('ca')
      expect(editor.state.selection.$from.parent.attrs.id).toBe(continuation)
      expect(editor.state.selection.$from.parentOffset).toBe(1)
    } finally { editor.destroy() }
  })

  it('creates an extra block before a full continuation without moving any further text', () => {
    const editor = create([createParagraph(id, 'a'.repeat(8000)), createParagraph(nextId, 'after')])
    try {
      editor.commands.setTextSelection(1)
      pastePlainText(editor.view, event('b'.repeat(8000)))
      const full = editor.state.doc.child(1)
      editor.commands.setTextSelection(2)
      pastePlainText(editor.view, event('c'))
      expect(editor.state.doc.childCount).toBe(4)
      expect(editor.state.doc.child(1).textContent).toBe('b')
      expect(editor.state.doc.child(2)).toEqual(full)
      expect(editor.state.doc.lastChild?.attrs.id).toBe(nextId)
      const insertedId = editor.state.doc.child(1).attrs.id
      undoEditorChange(editor.view)
      redoEditorChange(editor.view)
      editor.commands.setTextSelection(3)
      pastePlainText(editor.view, event('d'))
      expect(editor.state.doc.child(1).attrs.id).toBe(insertedId)
      expect(editor.state.doc.child(1).textContent).toBe('bb')
      expect(editor.state.doc.child(2)).toEqual(full)
    } finally { editor.destroy() }
  })

  it('counts UTF-16 and safely cuts Unicode', () => {
    const editor = create([createParagraph(id, 'a 😀\n'), { id: nextId, type: 'image', props: { url: 'abc' }, children: [] }])
    try {
      expect(characterCount(editor.state.doc)).toBe(5)
      expect(safeTextPrefix('a😀b', 2)).toBe('a')
    } finally { editor.destroy() }
  })

  it.each([
    ['heading', { level: 2, textColor: 'red', backgroundColor: 'default', textAlignment: 'right' }],
    ['quote', { backgroundColor: 'red' }],
    ['bulletListItem', { textAlignment: 'center' }],
    ['numberedListItem', { start: 5 }],
    ['checkListItem', { checked: true }],
    ['codeBlock', { language: 'js' }],
  ])('continues %s with its applicable properties', (type, props) => {
    const source = { ...createParagraph(id, 'x'.repeat(8000)), type, props }
    const editor = create([source, createParagraph(nextId, 'after')])
    try {
      editor.commands.setTextSelection(8001)
      editor.view.dispatch(editor.state.tr.insertText('y'))
      const [first, continuation, after] = editor.state.doc.children
      expect(first.attrs.id).toBe(id)
      expect(continuation.type.name).toBe(type)
      expect(continuation.textContent).toBe('y')
      expect(after.attrs.id).toBe(nextId)
      if (type === 'heading') expect(continuation.attrs.level).toBe(2)
      if (type === 'numberedListItem') expect(continuation.attrs.props.start).toBeUndefined()
      if (type === 'checkListItem') expect(continuation.attrs.props.checked).toBe(false)
      if (type === 'codeBlock') expect(continuation.attrs.props.language).toBe('js')
    } finally { editor.destroy() }
  })

  it('counts merged cells once and truncates paste inside a cell', () => {
    const block = table()
    block.content.rows[0].cells = [cell('a'.repeat(7998), 3)]
    const editor = create([block])
    try {
      const total = characterCount(editor.state.doc)
      expect(total).toBe(block.content.rows.flatMap(row => row.cells).reduce((sum, c) => sum + c.content.map(t => t.type === 'text' ? t.text : t.content.map(part => part.text).join('')).join('').length, 0))
      editor.commands.setTextSelection(4)
      pasteCellText(editor.view, event('12345'), event('12345').clipboardData!)
      expect(characterCount(editor.state.doc)).toBe(total + 2)
      expect(editor.state.selection.$from.parent.textContent.length).toBe(8000)
    } finally { editor.destroy() }
  })

  it('keeps marks when limiting a formatted fragment', () => {
    const editor = create([createParagraph(id)])
    try {
      const schema = editor.state.schema
      const source = Fragment.from(schema.text('abcdef', [schema.marks.bold.create()]))
      const accepted = limitFragment(source, 3)
      expect(accepted.firstChild?.text).toBe('abc')
      expect(accepted.firstChild?.marks[0].type.name).toBe('bold')
    } finally { editor.destroy() }
  })

  it('rejects document growth above a legacy limit and permits deletion', () => {
    const editor = create([createParagraph(id, 'x'.repeat(50001))])
    try {
      expect(characterCount(editor.state.doc)).toBe(50001)
      editor.view.dispatch(editor.state.tr.insertText('a'))
      expect(characterCount(editor.state.doc)).toBe(50001)
      editor.view.dispatch(editor.state.tr.delete(1, 2))
      expect(characterCount(editor.state.doc)).toBe(50000)
      expect(editor.state.doc.childCount).toBe(1)
    } finally { editor.destroy() }
  })

  it('applies the same limit to composed input, selection replacement and read-only state', () => {
    const editor = create([createParagraph(id, 'x'.repeat(49999))])
    try {
      editor.view.dispatch(editor.state.tr.insertText('я').setMeta('composition', 1))
      expect(characterCount(editor.state.doc)).toBe(50000)
      const before = editor.getJSON()
      editor.view.dispatch(editor.state.tr.insertText('б').setMeta('composition', 2))
      expect(editor.getJSON()).toEqual(before)
      editor.commands.setTextSelection({ from: 1, to: 2 })
      editor.view.dispatch(editor.state.tr.insertText('в'))
      expect(characterCount(editor.state.doc)).toBe(50000)
      expect(editor.state.doc.textContent.startsWith('в')).toBe(true)
      editor.setEditable(false)
      const readOnly = editor.getJSON()
      editor.view.dispatch(editor.state.tr.delete(1, 2))
      expect(editor.getJSON()).toEqual(readOnly)
    } finally { editor.destroy() }
  })

  it('accepts a table at the remaining budget and rejects one additional character', () => {
    const editor = create([createParagraph(id, 'x'.repeat(49900)), createParagraph(nextId)])
    try {
      editor.commands.setTextSelection(editor.state.doc.content.size - 1)
      const tableHtml = (length: number) => '<table><tr><td>' + 't'.repeat(length) + '</td></tr></table>'
      const before = editor.getJSON()
      expect(pasteTable(editor.view, event('', tableHtml(101)), () => {})).toBe(true)
      expect(editor.getJSON()).toEqual(before)
      expect(pasteTable(editor.view, event('', tableHtml(100)), () => {})).toBe(true)
      expect(characterCount(editor.state.doc)).toBe(50000)
      expect(editor.state.doc.children.some(node => node.type.name === 'table')).toBe(true)
    } finally { editor.destroy() }
  })

  it('prevents a boundary merge above the block limit and permits an exact merge', () => {
    const editor = create([createParagraph(id, 'a'.repeat(5000)), createParagraph(nextId, 'b'.repeat(3001))])
    try {
      editor.commands.setTextSelection(5003)
      const key = () => editor.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }))
      key()
      expect(editor.state.doc.childCount).toBe(2)
      editor.view.dispatch(editor.state.tr.delete(5003, 5004))
      editor.commands.setTextSelection(5003)
      key()
      expect(editor.state.doc.childCount).toBe(1)
      expect(editor.state.doc.firstChild?.textContent.length).toBe(8000)
    } finally { editor.destroy() }
  })

  it('preserves formatted link text across a split', () => {
    const source = {
      ...createParagraph(id, ''), type: 'quote', props: { backgroundColor: 'red' },
      content: [{ type: 'link', href: 'https://example.test', content: [{ type: 'text', text: 'a'.repeat(8000), styles: { bold: true } }] }],
    }
    const editor = create([source])
    try {
      const node = editor.state.doc.firstChild!.firstChild!
      const tr = editor.state.tr.insert(8001, editor.state.schema.text('b', node.marks))
      editor.view.dispatch(tr)
      expect(editor.state.doc.childCount).toBe(2)
      expect(editor.state.doc.lastChild?.firstChild?.marks).toEqual(node.marks)
      expect(editor.state.doc.lastChild?.attrs.props.backgroundColor).toBe('red')
    } finally { editor.destroy() }
  })

  it('moves a whole word with the cursor, leaving the following block intact', () => {
    const editor = create([createParagraph(id, 'a'.repeat(7993) + ' привет'), createParagraph(nextId, 'next')])
    try {
      const { view } = editor
      editor.commands.setTextSelection(7998)
      view.dispatch(view.state.tr.insertText('!'))
      expect(editor.state.doc.children.map(node => node.textContent)).toEqual(['a'.repeat(7993) + ' ', 'при!вет', 'next'])
      expect(editor.state.selection.$from.parent.textContent).toBe('при!вет')
      expect(editor.state.selection.$from.parentOffset).toBe(4)
      expect(editor.state.doc.firstChild?.attrs.id).toBe(id)
      expect(editor.state.doc.lastChild?.attrs.id).toBe(nextId)
    } finally { editor.destroy() }
  })

  it('splits a long paste in one history event and keeps IDs on redo', () => {
    const editor = create([createParagraph(id)])
    try {
      pastePlainText(editor.view, event('x'.repeat(20000)))
      expect(editor.state.doc.children.map(node => node.textContent.length)).toEqual([8000, 8000, 4000])
      const result = editor.getJSON()
      undoEditorChange(editor.view)
      expect(characterCount(editor.state.doc)).toBe(0)
      redoEditorChange(editor.view)
      expect(editor.getJSON()).toEqual(result)
    } finally { editor.destroy() }
  })

  it('accepts only the remaining text while keeping the existing suffix', () => {
    const editor = create([createParagraph(id, 'a'.repeat(49900))])
    try {
      editor.commands.setTextSelection(1)
      pastePlainText(editor.view, event('b'.repeat(500)))
      expect(characterCount(editor.state.doc)).toBe(50000)
      expect(editor.state.doc.textContent).toBe('b'.repeat(100) + 'a'.repeat(49900))
      editor.view.dispatch(editor.state.tr.insertText('c'))
      expect(characterCount(editor.state.doc)).toBe(50000)
    } finally { editor.destroy() }
  })

  it('checks only retained cells and rejects an oversized table without replacing selection', () => {
    const html = '<table>' + '<tr><td>x</td></tr>'.repeat(50) + '<tr><td>' + 'x'.repeat(8001) + '</td></tr></table>'
    expect(parseTablePaste(html, document)?.exceedsCellLimit).toBe(false)
    expect(parseTablePaste(html, document)?.characters).toBe(50)
    vi.useFakeTimers()
    const editor = create([createParagraph(id, 'keep')])
    try {
      editor.commands.setTextSelection({ from: 1, to: 5 })
      const before = editor.getJSON()
      expect(pasteTable(editor.view, event('', '<table><tr><td>' + 'x'.repeat(8001) + '</td></tr></table>'), () => {})).toBe(true)
      expect(editor.getJSON()).toEqual(before)
      expect(editor.view.dom.textContent).toContain('Таблица превышает допустимый размер')
      vi.advanceTimersByTime(3000)
      expect(editor.view.dom.textContent).not.toContain('Таблица превышает допустимый размер')
      expect(editor.state.selection.from).toBe(1)
      expect(editor.state.selection.to).toBe(5)
    } finally {
      editor.destroy()
      vi.useRealTimers()
    }
  })
})
