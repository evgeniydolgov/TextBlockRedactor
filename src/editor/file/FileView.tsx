import type { NodeViewProps } from '@tiptap/core'
import { AttachmentBlock } from '../attachments/AttachmentBlock'
import type { FileBlock } from './model'
import styles from './FileView.module.css'

export function FileView({ node, editor, getPos }: NodeViewProps) {
  const { url, name, caption } = node.attrs.props as FileBlock['props']
  const fileName = name?.trim() ? name : 'Файл'

  return (
    <AttachmentBlock editor={editor} getPos={getPos}
      id={node.attrs.id} type="file" fileId={url} name={name} caption={caption}
      empty={<strong className={styles.file}>Файл не прикреплён</strong>}>
      <strong className={styles.file}>{fileName}</strong>
    </AttachmentBlock>
  )
}
