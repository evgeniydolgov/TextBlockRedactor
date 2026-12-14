import type { NodeViewProps } from '@tiptap/core'
import { NodeViewWrapper } from '@tiptap/react'
import { useContext } from 'react'
import { useBlockUpload } from '../attachments/uploadFeature'
import { EditorEditabilityContext } from '../editability'
import type { FileBlock } from './model'
import styles from './FileView.module.css'

export function FileView({ node, editor }: NodeViewProps) {
  const editable = useContext(EditorEditabilityContext)
  const id = node.attrs.id
  const { upload, retry } = useBlockUpload(id)
  const { url, name, caption } = node.attrs.props as FileBlock['props']
  const fileName = name?.trim() ? name : 'Файл'
  const status = url ? undefined : upload?.status
  const label = url || status ? fileName : 'Файл не прикреплён'

  return (
    <NodeViewWrapper className={styles.block} data-block-id={id} contentEditable={false}>
      <strong>{label}</strong>
      {caption?.trim() && <div className={styles.caption}>{caption}</div>}
      {status === 'waiting' && <div className={styles.status} role="status">Ожидает сохранения</div>}
      {status === 'uploading' && <div className={styles.status} role="status">Загрузка файла</div>}
      {status === 'error' && (
        <div className={styles.status} role="status">
          <span>Не удалось загрузить файл</span>
          {editable && <button type="button" onClick={() => { if (editor.isEditable) retry?.(id) }}>Повторить</button>}
        </div>
      )}
      {upload?.storageError && <div className={styles.status} role="status">Не удалось обработать локальный файл</div>}
    </NodeViewWrapper>
  )
}
