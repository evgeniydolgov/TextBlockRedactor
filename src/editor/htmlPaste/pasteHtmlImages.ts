import type { Node } from '@tiptap/pm/model'
import { Selection } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { normalizeBlockIds } from '../identity/blockIdentity'
import type { ImagePasteFeature, PastedImageSource } from '../image/imagePasteFeature'
import { parseHtmlPaste } from './parseHtmlPaste'

export function pasteHtmlImages(
  view: EditorView,
  event: ClipboardEvent,
  stageSources: ImagePasteFeature['stageSources'],
): boolean {
  const html = event.clipboardData?.getData('text/html')
  if (!html) return false
  const parts = parseHtmlPaste(html, view.dom.ownerDocument)
  const imageCount = parts.filter(part => part.type === 'image').length
  if (imageCount === 0) return false

  const { state } = view
  const { paragraph, image } = state.schema.nodes
  const { $from, $to } = state.selection
  const left = $from.parent.type === paragraph ? $from.parent : undefined
  const right = $to.parent.type === paragraph ? $to.parent : undefined
  const start = left ? $from.before() : $from.pos
  const end = right ? $to.after() : $to.pos
  const leading = left?.content.cut(0, $from.parentOffset)
  const trailing = right?.content.cut($to.parentOffset)

  const currentIds: string[] = []
  state.doc.forEach(node => currentIds.push(node.attrs.id))
  const ids = normalizeBlockIds([...currentIds, ...Array<null>(imageCount).fill(null)]).slice(currentIds.length)
  const sources: PastedImageSource[] = []
  const inserted = parts.map<Node>(part => {
    if (part.type === 'text') {
      return paragraph.create(null, part.text ? state.schema.text(part.text) : undefined)
    }
    const blockId = ids[sources.length]
    sources.push({ blockId, sourceUrl: part.sourceUrl })
    return image.create({ id: blockId, props: { url: '' } })
  })

  let keptLeftId = false
  if (left && inserted[0].type === paragraph) {
    inserted[0] = paragraph.create(left.attrs, leading?.append(inserted[0].content))
    keptLeftId = true
  } else if (left && leading?.size) {
    inserted.unshift(paragraph.create(left.attrs, leading))
    keptLeftId = true
  }

  const last = inserted.length - 1
  const afterInsertion = start + inserted.reduce((size, node) => size + node.nodeSize, 0)
  const cursor = afterInsertion - (inserted[last].isTextblock ? 1 : 0)
  if (right && trailing?.size) {
    if (inserted[last].type === paragraph) {
      const tail = inserted[last]
      const attrs = tail.attrs.id || (keptLeftId && left === right) ? tail.attrs : right.attrs
      inserted[last] = paragraph.create(attrs, tail.content.append(trailing))
    } else {
      inserted.push(paragraph.create(keptLeftId && left === right ? null : right.attrs, trailing))
    }
  }

  const transaction = state.tr.replaceWith(start, end, inserted)
  transaction.setSelection(Selection.near(transaction.doc.resolve(cursor)))
  const rollback = stageSources(sources)
  try {
    view.dispatch(transaction.setMeta('paste', true).setMeta('uiEvent', 'paste').scrollIntoView())
  } finally {
    if (!view.state.doc.children.some(node => node.attrs.id === sources[0].blockId)) rollback()
  }
  return true
}
