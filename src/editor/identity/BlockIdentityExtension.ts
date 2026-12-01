import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { normalizeParagraphIds } from './paragraphIdentity'

export const BlockIdentityExtension = Extension.create({
  name: 'paragraphIdentity',

  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey('paragraphIdentity'),
      appendTransaction(transactions, _oldState, newState) {
        if (!transactions.some(transaction => transaction.docChanged)) return null

        const ids: (string | null)[] = []
        newState.doc.forEach(node => ids.push(node.attrs.id))
        const normalized = normalizeParagraphIds(ids)
        const transaction = newState.tr

        newState.doc.forEach((node, position, index) => {
          if (node.attrs.id !== normalized[index]) {
            transaction.setNodeMarkup(position, undefined, { ...node.attrs, id: normalized[index] })
          }
        })

        return transaction.docChanged ? transaction : null
      },
    })]
  },
})
