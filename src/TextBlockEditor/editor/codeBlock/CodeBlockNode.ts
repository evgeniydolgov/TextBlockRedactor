import { Node } from '@tiptap/core'
import { TextSelection, type EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { defaultCodeLanguage } from './model'
import styles from './CodeBlockNode.module.css'
import { limitText } from '../contentLimits/model'
import { reportTextLimit } from '../contentLimits/extension'
import { isolateHistory } from '../history'

function isWithinCodeBlock(state: EditorState): boolean {
  const { $from, $to } = state.selection
  return $from.depth === 1 && $from.parent.type === state.schema.nodes.codeBlock && $from.sameParent($to)
}

export function pasteCodeBlockText(view: EditorView, event: ClipboardEvent): boolean {
  if (!view.editable || view.composing || !isWithinCodeBlock(view.state)) return false
  const text = event.clipboardData?.getData('text/plain')
  if (!text) return false

  event.preventDefault()
  const normalized = text.replace(/\r\n?/g, '\n')
  const accepted = limitText(view.state, normalized)
  if (accepted.length < normalized.length) reportTextLimit(view)
  if (accepted) view.dispatch(isolateHistory(view.state.tr).insertText(accepted).scrollIntoView().setMeta('paste', true))
  return true
}

export const CodeBlockNode = Node.create({
  name: 'codeBlock',
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,

  addAttributes() {
    return {
      id: { default: null, rendered: false, parseHTML: () => null },
      props: { default: null, rendered: false, parseHTML: () => null },
    }
  },

  parseHTML() {
    return [{
      tag: 'pre',
      preserveWhitespace: 'full',
      getAttrs(element) {
        const code = element.firstElementChild
        const language = code?.tagName === 'CODE' ? code.getAttribute('data-language') : null
        return language ? { props: { language } } : {}
      },
    }]
  },

  renderHTML({ node }) {
    const language = node.attrs.props?.language ?? defaultCodeLanguage
    return ['pre', { class: styles.block, 'data-block-id': node.attrs.id }, ['code', { 'data-language': language }, 0]]
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, view } = this.editor
        if (!isWithinCodeBlock(state)) return false
        view.dispatch(state.tr.insertText('\n').scrollIntoView())
        return true
      },
      'Shift-Enter': () => {
        const { state, view } = this.editor
        if (!isWithinCodeBlock(state)) return false
        const after = state.selection.$from.after(1)
        const transaction = state.tr.insert(after, state.schema.nodes.paragraph.create())
        transaction.setSelection(TextSelection.create(transaction.doc, after + 1))
        view.dispatch(transaction.scrollIntoView())
        return true
      },
    }
  },
})
