import Document from '@tiptap/extension-document'
import Text from '@tiptap/extension-text'
import { FileNode } from './file/FileNode'
import { BlockIdentityExtension } from './identity/BlockIdentityExtension'
import { ImageNode } from './image/ImageNode'
import { PlainParagraph } from './paragraph/PlainParagraph'
import { TableNode } from './table/TableNode'

export const editorExtensions = [Document, PlainParagraph, ImageNode, FileNode, TableNode, Text, BlockIdentityExtension]
