import type { EditorView } from '@tiptap/pm/view'
import { localFiles } from '../attachments/localFiles'
import { insertBlockFragment } from '../insertBlockFragment'
import { tableBlock } from './block'
import { pasteCellText } from './cellEditing'
import { createTableBlock } from './model'
import { parseTablePaste } from './parseTablePaste'
import { availableCharacters } from '../contentLimits/model'
import { showTableLimit } from '../contentLimits/extension'

export function pasteTable(
  view: EditorView,
  event: ClipboardEvent,
  reportTruncation: (message: string) => void,
  beforeTable?: () => boolean,
) {
  const clipboard = event.clipboardData
  if (!view.editable || view.composing || !clipboard) return false
  if (pasteCellText(view, event, clipboard)) return true
  const html = clipboard.getData('text/html')
  if (!/<table[\s/>]/i.test(html)) return false
  const parsed = parseTablePaste(html, view.dom.ownerDocument)
  if (!parsed || localFiles(clipboard).some(part => part.type === 'file')) return false
  // Keep the text representation of an accepted table when pasting into code.
  if (beforeTable?.()) return true

  event.preventDefault()
  if (parsed.exceedsCellLimit || parsed.characters > availableCharacters(view.state)) {
    showTableLimit(view)
    return true
  }
  const { original, inserted, content } = parsed
  const accepted = insertBlockFragment(view, [{
    type: 'block',
    create: id => view.state.schema.nodeFromJSON(tableBlock.toNode(createTableBlock(id, content))),
  }], { event: 'paste', selection: view.state.selection }, { continueInParagraph: true })
  if (accepted && (inserted.rows < original.rows || inserted.columns < original.columns)) {
    reportTruncation(`Вставлено ${inserted.rows} × ${inserted.columns} из ${original.rows} × ${original.columns}. Остальные ячейки пропущены.`)
  }
  return true
}
