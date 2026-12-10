import { closeHistory } from '@tiptap/pm/history'
import { AllSelection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state'
import { inlineStyleNames, type InlineStyle } from './model'

type StyleStatus = boolean | 'mixed' | 'unavailable'

type TextRange = { from: number; to: number; styled: boolean }

function getStyleTarget(state: EditorState, style: InlineStyle, allowCode: boolean) {
  const { selection, schema } = state
  const mark = schema.marks[style]
  if ((style === 'code' && !allowCode) ||
      !(selection instanceof TextSelection || selection instanceof AllSelection)) return

  const cursor = selection instanceof TextSelection ? selection.$cursor : null
  if (cursor) {
    if (cursor.depth !== 1 || !cursor.parent.type.allowsMarkType(mark)) return
    const marks = state.storedMarks ?? cursor.marks()
    if (style !== 'code' && schema.marks.code.isInSet(marks)) return
    return { status: !!mark.isInSet(marks), cursor: true } as const
  }

  const ranges: TextRange[] = []
  state.doc.forEach((block, position) => {
    const start = position + 1
    const end = start + block.content.size
    if (selection.from >= end || selection.to <= start || !block.type.allowsMarkType(mark)) return
    block.forEach((text, offset) => {
      if (!text.isText || (style !== 'code' && schema.marks.code.isInSet(text.marks))) return
      const from = Math.max(start + offset, selection.from)
      const to = Math.min(start + offset + text.nodeSize, selection.to)
      if (from < to) ranges.push({ from, to, styled: !!mark.isInSet(text.marks) })
    })
  })

  if (ranges.length === 0) return
  const status = ranges.every(range => range.styled === ranges[0].styled) ? ranges[0].styled : 'mixed'
  return { status, cursor: false, ranges } as const
}

export function getInlineFormattingStatus(state: EditorState, allowCode: boolean) {
  return Object.fromEntries(inlineStyleNames.map(style =>
    [style, getStyleTarget(state, style, allowCode)?.status ?? 'unavailable'],
  )) as Record<InlineStyle, StyleStatus>
}

export function toggleInlineStyle(
  state: EditorState,
  dispatch: (transaction: Transaction) => void,
  style: InlineStyle,
  allowCode: boolean,
): boolean {
  const target = getStyleTarget(state, style, allowCode)
  if (!target) return false

  const mark = state.schema.marks[style]
  const transaction = state.tr
  if (target.cursor) {
    if (target.status) transaction.removeStoredMark(mark)
    else transaction.addStoredMark(mark.create())
  } else {
    closeHistory(transaction)
    for (const { from, to } of target.ranges) {
      if (target.status === true) transaction.removeMark(from, to, mark)
      else transaction.addMark(from, to, mark.create())
    }
    transaction.setMeta(inlineFormattingHistory, true)
  }
  dispatch(transaction)
  return true
}

export const inlineFormattingHistory = 'inlineFormattingHistory'
