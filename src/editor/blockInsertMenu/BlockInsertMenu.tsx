import type { InsertBlockType } from '../blockType/insertBlock'
import { BlockMenu, type BlockMenuAnchor } from '../blockHandles/BlockMenu'
import { blockInsertItems } from './items'
import styles from './BlockInsertMenu.module.css'

type Props = BlockMenuAnchor & {
  allowCodeBlockCreation: boolean
  onSelect: (type: InsertBlockType) => void
}

export function BlockInsertMenu({ allowCodeBlockCreation, onSelect, ...anchor }: Props) {
  return (
    <BlockMenu {...anchor} label="Добавить блок" placement="vertical" focusKey={allowCodeBlockCreation}>
      {blockInsertItems.map(({ type, title, description, icon }) => {
        if (type === 'codeBlock' && !allowCodeBlockCreation) return null
        const unavailable = type === 'image' || type === 'file'
        return (
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            className={styles.item}
            key={type}
            disabled={unavailable}
            aria-label={title}
            onClick={() => { if (!unavailable) onSelect(type) }}
          >
            <span className={styles.icon} aria-hidden="true">
              <svg viewBox="0 0 20 20" fill="none" focusable="false">
                <path d={icon} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                {typeof type === 'number' && <text x="12" y="15" fontSize="8" fill="currentColor">{type}</text>}
              </svg>
            </span>
            <span>
              <span className={styles.title}>{title}</span>
              <span className={styles.description}>{description}</span>
            </span>
          </button>
        )
      })}
    </BlockMenu>
  )
}
