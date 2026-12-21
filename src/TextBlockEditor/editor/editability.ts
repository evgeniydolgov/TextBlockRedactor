import { createContext } from 'react'
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'

export const EditorEditabilityContext = createContext(true)

// A file ID can arrive after an already accepted attachment has been saved.
export const confirmedAttachment = new PluginKey('confirmedAttachment')

export const EditorEditability = Extension.create({
  name: 'editorEditability',

  addProseMirrorPlugins() {
    return [new Plugin({
      filterTransaction: transaction =>
        this.editor.options.editable || !transaction.docChanged || transaction.getMeta(confirmedAttachment) === true,
    })]
  },
})
