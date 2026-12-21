import { Extension } from '@tiptap/core'
import Document from '@tiptap/extension-document'
import Text from '@tiptap/extension-text'
import { closeHistory, history } from '@tiptap/pm/history'
import { Plugin } from '@tiptap/pm/state'
import { BlockDeletionKeyboard } from './blockActions/BlockDeletionKeyboard'
import { CodeBlockNode } from './codeBlock/CodeBlockNode'
import { DividerNode } from './divider/DividerNode'
import { EditorEditability } from './editability'
import { FileNode } from './file/FileNode'
import { HeadingNode } from './heading/HeadingNode'
import { BlockIdentityExtension } from './identity/BlockIdentityExtension'
import { ImageNode } from './image/ImageNode'
import { inlineFormattingMarks } from './inlineText/marks'
import { LinkMark } from './link/mark'
import { handleHistoryKey, isolatedHistory } from './history'
import { PlainParagraph } from './paragraph/PlainParagraph'
import { tableExtensions } from './table'
import { simpleTextExtensions } from './textBlock/nodes'
import { ContentLimits } from './contentLimits/extension'

const editorHistory = Extension.create({
  name: 'editorHistory',
  addProseMirrorPlugins: () => [
    history(),
    new Plugin({
      props: { handleKeyDown: handleHistoryKey },
      appendTransaction(transactions, _, state) {
        if (transactions.some(transaction => transaction.getMeta(isolatedHistory))) {
          return closeHistory(state.tr)
        }
        return undefined
      },
    }),
  ],
})

export const editorExtensions = [
  Document, PlainParagraph, HeadingNode, ImageNode, FileNode, ...tableExtensions, DividerNode, Text,
  ...simpleTextExtensions, CodeBlockNode, LinkMark, ...inlineFormattingMarks,
  EditorEditability, ContentLimits, BlockIdentityExtension, BlockDeletionKeyboard, editorHistory,
]
