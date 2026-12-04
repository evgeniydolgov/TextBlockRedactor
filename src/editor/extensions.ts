import Document from '@tiptap/extension-document'
import Text from '@tiptap/extension-text'
import { BlockIdentityExtension } from './identity/BlockIdentityExtension'
import { ImageNode } from './image/ImageNode'
import { PlainParagraph } from './paragraph/PlainParagraph'

export const editorExtensions = [Document, PlainParagraph, ImageNode, Text, BlockIdentityExtension]
