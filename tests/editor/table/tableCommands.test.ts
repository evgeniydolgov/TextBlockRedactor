// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { CellSelection, TableMap } from '@tiptap/pm/tables'
import { describe, expect, it } from 'vitest'
import { editorExtensions } from '../../../src/TextBlockEditor/editor/extensions'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../../../src/TextBlockEditor/editor/model/noteDocumentConverter'
import { createParagraph, type TableBlock } from '../../../src/TextBlockEditor/editor/model/noteDocument'
import { redoEditorChange, undoEditorChange } from '../../../src/TextBlockEditor/editor/history'
import { toggleInlineStyle } from '../../../src/TextBlockEditor/editor/inlineText/formatting'
import { applyLinkFields } from '../../../src/TextBlockEditor/editor/link/commands'
import { setTextAlignment } from '../../../src/TextBlockEditor/editor/textAlignment/commands'
import { currentTableTarget, runTableAction, clearCells, type TableAction } from '../../../src/TextBlockEditor/editor/table/commands'
import { navigateCell, insertCellBreak } from '../../../src/TextBlockEditor/editor/table/cellEditing'
import { cell, table, tableId } from './tableFixture'

const create = (block = table(), following = '') => new Editor({
  extensions: editorExtensions,
  content: noteDocumentToTiptap([block, createParagraph('019a0000-0000-7000-8000-000000000001', following)]),
})
const snapshot = (editor: Editor) => tiptapToNoteDocument(editor.getJSON())[0] as TableBlock
function position(editor: Editor, row: number, col: number) {
  const map = TableMap.get(editor.state.doc.child(0))
  return 1 + map.map[row * map.width + col]
}
function select(editor: Editor, row: number, col: number) {
  editor.commands.setTextSelection(position(editor, row, col) + 2)
}
function range(editor: Editor, row: number, col: number, endRow: number, endCol: number) {
  editor.view.dispatch(editor.state.tr.setSelection(CellSelection.create(editor.state.doc,
    position(editor, row, col), position(editor, endRow, endCol))))
}
function apply(editor: Editor, action: TableAction) {
  return runTableAction(editor.view, currentTableTarget(editor.state)!, action)
}

describe('table commands', () => {
  it('navigates through spans without mutation, keeps Shift+Enter in the cell', () => {
    const editor = create()
    try {
      select(editor, 1, 0)
      const before = editor.state.doc
      navigateCell(editor.view, 'down')
      expect(editor.state.doc).toBe(before)
      expect(currentTableTarget(editor.state)?.row).toBe(1)
      navigateCell(editor.view, 'next')
      expect(currentTableTarget(editor.state)?.column).toBe(1)
      navigateCell(editor.view, 'previous')
      expect(currentTableTarget(editor.state)?.column).toBe(0)
      insertCellBreak(editor.view)
      expect(editor.state.selection.$from.parent.textContent).toBe('\nСлева')
    } finally { editor.destroy() }
  })

  it('moves below a vertical span and does not create cells at keyboard boundaries', () => {
    const original = table()
    original.content.rows.push({ cells: [cell('below'), cell('end'), cell('last')] })
    const editor = create(original)
    try {
      select(editor, 1, 0)
      const before = editor.state.doc
      navigateCell(editor.view, 'down')
      expect(currentTableTarget(editor.state)).toMatchObject({ row: 3, column: 0 })
      navigateCell(editor.view, 'down')
      expect(currentTableTarget(editor.state)).toMatchObject({ row: 3, column: 0 })
      select(editor, 3, 2)
      navigateCell(editor.view, 'next')
      expect(currentTableTarget(editor.state)).toMatchObject({ row: 3, column: 2 })
      expect(editor.state.doc).toBe(before)
    } finally { editor.destroy() }
  })

  it('enforces grid limits and retains a single cell', () => {
    const original = table()
    original.content.rows = Array.from({ length: 49 }, () => ({ cells: Array.from({ length: 49 }, () => cell('')) }))
    const editor = create(original)
    try {
      select(editor, 0, 0)
      expect(apply(editor, { kind: 'insert', axis: 'row', index: 49 })).toBe(true)
      expect(apply(editor, { kind: 'insert', axis: 'column', index: 49 })).toBe(true)
      const before = editor.state.doc
      expect(apply(editor, { kind: 'insert', axis: 'row', index: 50 })).toBe(false)
      expect(apply(editor, { kind: 'insert', axis: 'column', index: 50 })).toBe(false)
      expect(editor.state.doc).toBe(before)
    } finally { editor.destroy() }
    original.content.rows = [{ cells: [cell('only')] }]
    const single = create(original)
    try {
      select(single, 0, 0)
      expect(apply(single, { kind: 'delete', axis: 'row', index: 0 })).toBe(false)
      expect(apply(single, { kind: 'delete', axis: 'column', index: 0 })).toBe(false)
      expect(snapshot(single)).toEqual(original)
    } finally { single.destroy() }
  })

  it('inserts inside a span, preserves its text and widths, and undoes structural changes independently', () => {
    const original = table()
    original.content.columnWidths = [100, 160, null]
    const editor = create(original)
    try {
      select(editor, 0, 0)
      expect(apply(editor, { kind: 'insert', axis: 'column', index: 1 })).toBe(true)
      const inserted = snapshot(editor)
      expect(inserted.id).toBe(tableId)
      expect(inserted.content.rows[0].cells[0].props.colspan).toBe(4)
      expect(inserted.content.columnWidths).toEqual([100, null, 160, null])
      expect(apply(editor, { kind: 'delete', axis: 'row', index: 1 })).toBe(true)
      expect(snapshot(editor).content.rows[1].cells[0].props.rowspan).toBe(1)
      expect(snapshot(editor).content.rows[1].cells[0].content).toEqual([ { type: 'text', text: 'Слева', styles: {} } ])
      undoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(inserted)
      undoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(original)
      redoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(inserted)
    } finally { editor.destroy() }
  })

  it('preserves independent headers, cell colors, and alignment', () => {
    const editor = create()
    try {
      select(editor, 0, 0)
      expect(apply(editor, { kind: 'heading', axis: 'row' })).toBe(true)
      expect(apply(editor, { kind: 'heading', axis: 'column' })).toBe(true)
      expect(apply(editor, { kind: 'heading', axis: 'row' })).toBe(true)
      expect(snapshot(editor).content.headerRows).toBeUndefined()
      expect(snapshot(editor).content.headerCols).toBe(1)
      expect(editor.state.doc.child(0).child(0).child(0).type.name).toBe('tableHeader')
      expect(editor.state.doc.child(0).child(1).child(1).type.name).toBe('tableCell')
      select(editor, 1, 1)
      expect(apply(editor, { kind: 'fill', axis: 'column', value: 'yellow' })).toBe(true)
      expect(snapshot(editor).content.rows[0].cells[0].props.backgroundColor).toBe('yellow')
      expect(setTextAlignment(editor.state, tr => editor.view.dispatch(tr), 'right')).toBe(true)
      expect(snapshot(editor).content.rows[1].cells[1].props.textAlignment).toBe('right')
      expect(apply(editor, { kind: 'fill', axis: 'cell', value: 'default' })).toBe(true)
      expect(snapshot(editor).content.rows[1].cells[1].props.backgroundColor).toBe('default')
      expect(snapshot(editor).content.rows[0].cells[0].props.backgroundColor).toBe('yellow')
    } finally { editor.destroy() }
  })

  it('undoes and redoes a width and a whole-row fill as separate steps', () => {
    const original = table()
    original.content.rows[1].cells[0].props.textColor = 'blue'
    const editor = create(original)
    try {
      select(editor, 1, 1)
      expect(apply(editor, { kind: 'width', column: 1, width: 180 })).toBe(true)
      const resized = snapshot(editor)
      expect(resized.content.columnWidths).toEqual([null, 180, null])
      const filled = structuredClone(resized)
      for (const cell of filled.content.rows[1].cells) cell.props.backgroundColor = 'red'
      expect(apply(editor, { kind: 'fill', axis: 'row', value: 'red' })).toBe(true)
      expect(snapshot(editor)).toEqual(filled)
      expect(apply(editor, { kind: 'fill', axis: 'row', value: 'red' })).toBe(false)
      undoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(resized)
      undoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(original)
      redoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(resized)
      redoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(filled)
    } finally { editor.destroy() }
  })

  it('fills and resets a selected range including a merged cell in one history step', () => {
    const original = table()
    original.content.rows[1].cells[0].props.backgroundColor = 'blue'
    original.content.rows[1].cells[1].props.backgroundColor = 'yellow'
    const editor = create(original)
    try {
      range(editor, 1, 0, 2, 1)
      const selection = editor.state.selection
      const filled = structuredClone(original)
      for (const cell of [filled.content.rows[1].cells[0], filled.content.rows[1].cells[1], filled.content.rows[2].cells[0]]) {
        cell.props.backgroundColor = 'red'
      }
      expect(apply(editor, { kind: 'fill', axis: 'cell', value: 'red' })).toBe(true)
      expect(snapshot(editor)).toEqual(filled)
      expect(editor.state.selection.eq(selection)).toBe(true)
      expect(apply(editor, { kind: 'fill', axis: 'cell', value: 'red' })).toBe(false)
      undoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(original)
      redoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(filled)
      expect(apply(editor, { kind: 'fill', axis: 'cell', value: 'default' })).toBe(true)
      expect(snapshot(editor)).toEqual(table())
    } finally { editor.destroy() }
  })

  it('merges and splits styled contents, clears cells and restores history', () => {
    const original = table()
    original.content.rows = [{ cells: [cell('A'), cell('')] }, { cells: [cell(''), cell('B')] }]
    original.content.rows[0].cells[0].content = [{ type: 'text', text: 'A', styles: { bold: true } }]
    original.content.rows[1].cells[1].content = [{ type: 'link', href: 'https://example.com', content: [{ type: 'text', text: 'B', styles: {} }] }]
    const editor = create(original)
    try {
      range(editor, 0, 0, 1, 1)
      expect(apply(editor, { kind: 'merge' })).toBe(true)
      const merged = snapshot(editor)
      expect(merged.content.rows[0].cells[0].props).toMatchObject({ colspan: 2, rowspan: 2 })
      expect(merged.content.rows[0].cells[0].content).toEqual([
        ...original.content.rows[0].cells[0].content, { type: 'text', text: '\n', styles: {} }, ...original.content.rows[1].cells[1].content,
      ])
      expect(apply(editor, { kind: 'split' })).toBe(true)
      expect(snapshot(editor).content.rows.flatMap(row => row.cells).map(c => c.content.length)).toEqual([3, 0, 0, 0])
      undoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(merged)
      undoEditorChange(editor.view)
      expect(snapshot(editor)).toEqual(original)
      range(editor, 0, 0, 1, 1)
      clearCells(editor.state, tr => editor.view.dispatch(tr))
      expect(snapshot(editor).content.rows.flatMap(row => row.cells).every(c => c.content.length === 0)).toBe(true)
    } finally { editor.destroy() }
  })

  it('rejects a merge with one extra separator beyond the cell limit', () => {
    const original = table()
    original.content.rows = [{ cells: [cell('a'.repeat(4000)), cell('b'.repeat(4000))] }]
    const editor = create(original)
    try {
      range(editor, 0, 0, 0, 1)
      const before = editor.state
      expect(apply(editor, { kind: 'merge' })).toBe(false)
      expect(editor.state.doc).toBe(before.doc)
      expect(editor.state.selection.eq(before.selection)).toBe(true)
    } finally { editor.destroy() }
  })

  it('rejects a rectangle crossing the middle of an existing merged cell', () => {
    const original = table()
    original.content.rows = [
      { cells: [cell('A'), cell('B'), cell('C')] },
      { cells: [cell('AB', 2), cell('D')] },
      { cells: [cell('E'), cell('F'), cell('G')] },
    ]
    const editor = create(original)
    try {
      range(editor, 0, 1, 2, 2)
      const before = editor.state.doc
      expect(apply(editor, { kind: 'merge' })).toBe(false)
      expect(editor.state.doc).toBe(before)
    } finally { editor.destroy() }
  })

  it('accepts 8000 characters including the separator and rejects the same merge at the note cap', () => {
    const original = table()
    original.content.rows = [{ cells: [cell('a'.repeat(3999)), cell('b'.repeat(4000))] }]
    const editor = create(original)
    try {
      range(editor, 0, 0, 0, 1)
      expect(apply(editor, { kind: 'merge' })).toBe(true)
      expect(editor.state.doc.child(0).textContent.length).toBe(8000)
    } finally { editor.destroy() }
    const almostFull = create(original, 'x'.repeat(42000))
    try {
      range(almostFull, 0, 0, 0, 1)
      expect(apply(almostFull, { kind: 'merge' })).toBe(true)
      expect(almostFull.state.doc.textContent.length).toBe(50000)
    } finally { almostFull.destroy() }
    const full = create(original, 'x'.repeat(42001))
    try {
      range(full, 0, 0, 0, 1)
      const before = full.state.doc
      expect(apply(full, { kind: 'merge' })).toBe(false)
      expect(full.state.doc).toBe(before)
    } finally { full.destroy() }
  })

  it('formats and links text using the same commands as paragraphs', () => {
    const editor = create()
    try {
      select(editor, 0, 0)
      const start = editor.state.selection.from
      editor.commands.setTextSelection({ from: start, to: start + 3 })
      expect(toggleInlineStyle(editor.state, tr => editor.view.dispatch(tr), 'bold', true)).toBe(true)
      expect(applyLinkFields(editor.state, tr => editor.view.dispatch(tr),
        { kind: 'selection', doc: editor.state.doc, selection: editor.state.selection }, { url: 'https://example.com', caption: '' })).toBeUndefined()
      expect(snapshot(editor).content.rows[0].cells[0].content[0]).toMatchObject({
        type: 'link', href: 'https://example.com', content: [{ type: 'text', text: 'Заг', styles: { bold: true } }],
      })
    } finally { editor.destroy() }
  })
})
