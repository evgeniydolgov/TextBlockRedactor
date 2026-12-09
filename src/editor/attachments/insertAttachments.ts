import type { EditorView } from '@tiptap/pm/view'
import { insertBlockFragment, type FragmentPart, type InsertionTarget } from '../insertBlockFragment'
import type { HtmlPastePart } from '../image/parseHtmlPaste'
import type { LocalFile } from './uploadFeature'

export type InsertionPart = HtmlPastePart | LocalFile
export type { InsertionTarget } from '../insertBlockFragment'

export function insertAttachments(
  view: EditorView,
  parts: readonly InsertionPart[],
  target: InsertionTarget,
  stageSources: (blockIds: readonly string[]) => () => void,
) {
  const nodes = parts.map<FragmentPart>(part => {
    if (part.type === 'text') return part
    const props = part.type === 'file' ? { url: '', name: part.file.name } : { url: '' }
    return { type: 'block', create: id => view.state.schema.nodes[part.type].create({ id, props }) }
  })

  insertBlockFragment(view, nodes, target, { stageSources })
}
