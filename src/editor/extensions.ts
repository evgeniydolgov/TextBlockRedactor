import { Extension } from '@tiptap/core'
import Document from '@tiptap/extension-document'
import Text from '@tiptap/extension-text'
import { history, undo } from '@tiptap/pm/history'
import { CodeBlockNode } from './codeBlock/CodeBlockNode'
import { DividerNode } from './divider/DividerNode'
import { FileNode } from './file/FileNode'
import { HeadingNode } from './heading/HeadingNode'
import { BlockIdentityExtension } from './identity/BlockIdentityExtension'
import { ImageNode } from './image/ImageNode'
import { PlainParagraph } from './paragraph/PlainParagraph'
import { tableExtensions } from './table'
import { simpleTextExtensions } from './textBlock/nodes'

const editorHistory = Extension.create({
  name: 'editorHistory',
  addProseMirrorPlugins: () => [history()],
  addKeyboardShortcuts() {
    return {
      'Mod-z': () => undo(this.editor.state, this.editor.view.dispatch),
    }
  },
})

export const editorExtensions = [
  Document, PlainParagraph, HeadingNode, ImageNode, FileNode, ...tableExtensions, DividerNode, Text,
  ...simpleTextExtensions, CodeBlockNode, BlockIdentityExtension, editorHistory,
]
