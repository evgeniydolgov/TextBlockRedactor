import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { normalizeBlockIds } from './blockIdentity'

export const BlockIdentityExtension = Extension.create({
  name: 'blockIdentity',

  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey('blockIdentity'),
      appendTransaction(transactions, _oldState, newState) {
        if (!transactions.some(transaction => transaction.docChanged)) return null

        const ids: (string | null)[] = []
        newState.doc.forEach(node => ids.push(node.attrs.id))
        const normalized = normalizeBlockIds(ids)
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
