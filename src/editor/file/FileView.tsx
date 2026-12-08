import type { NodeViewProps } from '@tiptap/core'
import { NodeViewWrapper } from '@tiptap/react'
import type { FileBlock } from './model'
import styles from './FileView.module.css'

export function FileView({ node }: NodeViewProps) {
  const { url, name, caption } = node.attrs.props as FileBlock['props']
  const fileName = name?.trim() ? name : 'Файл'
  const label = url ? fileName : 'Файл не прикреплён'

  return (
    <NodeViewWrapper className={styles.block} data-block-id={node.attrs.id} contentEditable={false}>
      <strong>{label}</strong>
      {caption?.trim() && <div className={styles.caption}>{caption}</div>}
    </NodeViewWrapper>
  )
}
