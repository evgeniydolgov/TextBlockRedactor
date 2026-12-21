import type { Mark } from '@tiptap/pm/model'
import { AllSelection, TextSelection, type EditorState, type Selection, type Transaction } from '@tiptap/pm/state'
import { isolateHistory } from '../history'
import type { PaletteColor } from './colorPalette'
import { inlineColors, inlineStyleNames, type InlineColor, type InlineStyle } from './model'

type StyleStatus = boolean | 'mixed' | 'unavailable'

type TextRange = { from: number; to: number; current: Mark | undefined }

function getStyleTarget(state: EditorState, style: InlineStyle | InlineColor, selection = state.selection) {
  const { schema } = state
  const mark = schema.marks[style]
  if (!(selection instanceof TextSelection || selection instanceof AllSelection)) return undefined

  const cursor = selection instanceof TextSelection ? selection.$cursor : null
  if (cursor) {
    if ((cursor.depth !== 1 && cursor.parent.type.name !== 'tableCellText') || !cursor.parent.type.allowsMarkType(mark)) return undefined
    const stored = selection.eq(state.selection) ? state.storedMarks : null
    const marks = stored ?? cursor.marks()
    if (style !== 'code' && schema.marks.code.isInSet(marks)) return undefined
    return { current: mark.isInSet(marks), cursor: true } as const
  }

  const ranges: TextRange[] = []
  const visit = (block: import('@tiptap/pm/model').Node, position: number) => {
    const start = position + 1
    const end = start + block.content.size
    if (selection.from >= end || selection.to <= start || !block.type.allowsMarkType(mark)) return
    block.forEach((text, offset) => {
      if (!text.isText || (style !== 'code' && schema.marks.code.isInSet(text.marks))) return
      const from = Math.max(start + offset, selection.from)
      const to = Math.min(start + offset + text.nodeSize, selection.to)
      if (from < to) ranges.push({ from, to, current: mark.isInSet(text.marks) })
    })
  }
  if (selection.$from.sameParent(selection.$to) && selection.$from.parent.type.name === 'tableCellText') {
    visit(selection.$from.parent, selection.$from.before())
  } else state.doc.forEach(visit)

  if (ranges.length === 0) return undefined
  return { cursor: false, ranges } as const
}

function getBooleanStatus(state: EditorState, style: InlineStyle, allowCode: boolean): StyleStatus {
  const target = style === 'code' && !allowCode ? undefined : getStyleTarget(state, style)
  if (!target) return 'unavailable'
  if (target.cursor) return Boolean(target.current)
  const styled = Boolean(target.ranges[0].current)
  return target.ranges.every(range => Boolean(range.current) === styled) ? styled : 'mixed'
}

export function getInlineFormattingStatus(state: EditorState, allowCode: boolean) {
  return Object.fromEntries(inlineStyleNames.map(style =>
    [style, getBooleanStatus(state, style, allowCode)],
  )) as Record<InlineStyle, StyleStatus>
}

export function toggleInlineStyle(
  state: EditorState,
  dispatch: (transaction: Transaction) => void,
  style: InlineStyle,
  allowCode: boolean,
): boolean {
  const target = style === 'code' && !allowCode ? undefined : getStyleTarget(state, style)
  if (!target) return false

  const mark = state.schema.marks[style]
  const transaction = state.tr
  if (target.cursor) {
    if (target.current) transaction.removeStoredMark(mark)
    else transaction.addStoredMark(mark.create())
  } else {
    isolateHistory(transaction)
    const remove = target.ranges.every(range => range.current)
    for (const { from, to } of target.ranges) {
      if (remove) transaction.removeMark(from, to, mark)
      else transaction.addMark(from, to, mark.create())
    }
  }
  dispatch(transaction)
  return true
}

export type InlineColorStatus = { kind: 'value'; value: string | null } | { kind: 'mixed' | 'unavailable' }

function colorValue(mark: Mark | undefined): string | null {
  return typeof mark?.attrs.value === 'string' ? mark.attrs.value : null
}

export function getInlineColorStatus(state: EditorState, channel: InlineColor): InlineColorStatus {
  const target = getStyleTarget(state, channel)
  if (!target) return { kind: 'unavailable' }
  if (target.cursor) return { kind: 'value', value: colorValue(target.current) }
  const first = colorValue(target.ranges[0].current)
  return target.ranges.every(range => colorValue(range.current) === first)
    ? { kind: 'value', value: first }
    : { kind: 'mixed' }
}

export function getInlineColorsStatus(state: EditorState): Record<InlineColor, InlineColorStatus> {
  return Object.fromEntries(inlineColors.map(channel => [channel, getInlineColorStatus(state, channel)])) as
    Record<InlineColor, InlineColorStatus>
}

export function setInlineColor(
  state: EditorState,
  dispatch: (transaction: Transaction) => void,
  channel: InlineColor,
  value: PaletteColor | null,
  selection: Selection,
): boolean {
  const target = getStyleTarget(state, channel, selection)
  if (!target) return false

  const transaction = state.tr
  if (!selection.eq(state.selection)) transaction.setSelection(selection)
  const mark = state.schema.marks[channel]
  if (target.cursor) {
    if (colorValue(target.current) !== value) {
      if (value === null) transaction.removeStoredMark(mark)
      else transaction.addStoredMark(mark.create({ value }))
    }
  } else {
    const changed = target.ranges.filter(range => colorValue(range.current) !== value)
    if (changed.length > 0) {
      isolateHistory(transaction)
      for (const { from, to } of changed) {
        if (value === null) transaction.removeMark(from, to, mark)
        else transaction.addMark(from, to, mark.create({ value }))
      }
    }
  }
  if (!(transaction.docChanged || transaction.selectionSet || transaction.storedMarksSet)) return false
  dispatch(transaction)
  return true
}
