import Document from '@tiptap/extension-document'
import Text from '@tiptap/extension-text'
import { BlockIdentityExtension } from './identity/BlockIdentityExtension'
import { PlainParagraph } from './PlainParagraph'

export const editorExtensions = [Document, PlainParagraph, Text, BlockIdentityExtension]
