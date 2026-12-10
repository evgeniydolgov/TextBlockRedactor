import type { NodeViewProps } from '@tiptap/core'
import { NodeViewContent, NodeViewWrapper } from '@tiptap/react'
import { textBlockAppearance } from './appearance'
import styles from './textBlock.module.css'

export function CheckListItemView({ node, editor, updateAttributes }: NodeViewProps) {
  const { id, textAlignment, color, backgroundColor } = textBlockAppearance(node)
  const checked = node.attrs.props?.checked === true

  return (
    <NodeViewWrapper
      className={styles.check}
      data-block-id={id}
      data-text-alignment={textAlignment}
      style={{ color, backgroundColor }}
    >
      <input
        type="checkbox"
        aria-label="Отметить пункт чек-листа"
        checked={checked}
        disabled={!editor.isEditable}
        contentEditable={false}
        onChange={event => updateAttributes({ props: { ...node.attrs.props, checked: event.currentTarget.checked } })}
      />
      <NodeViewContent className={styles.checkContent} />
    </NodeViewWrapper>
  )
}
