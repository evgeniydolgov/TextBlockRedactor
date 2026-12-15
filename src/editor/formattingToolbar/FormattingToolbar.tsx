import type { RefObject } from 'react'
import { TextBlockTypeSelector } from '../blockType/TextBlockTypeSelector'
import { InlineColorControls } from '../inlineText/InlineColorControls'
import { InlineFormattingControls } from '../inlineText/InlineFormattingControls'
import { LinkControls } from '../link/LinkControls'
import { TextAlignmentControls } from '../textAlignment/TextAlignmentControls'
import type { FormattingCommands } from '../useFormattingCommands'
import { alignmentItems, styleItems } from './items'
import { useFloatingToolbar } from './useFloatingToolbar'
import styles from './FormattingToolbar.module.css'

export type MenuView = 'header' | 'floating'

type Props = {
  menuView: MenuView
  allowCodeBlockCreation: boolean
  commands: FormattingCommands
  viewportRef: RefObject<HTMLDivElement | null>
  contentRef: RefObject<HTMLDivElement | null>
}

export function FormattingToolbar({ menuView, allowCodeBlockCreation, commands, viewportRef, contentRef }: Props) {
  const { status } = commands
  const { shown, toolbarRef } = useFloatingToolbar({
    enabled: menuView === 'floating',
    viewportRef,
    contentRef,
    selection: status?.selection,
    getSelectionRects: commands.getSelectionRects,
    focusEditor: commands.focusEditor,
  })
  if (menuView === 'floating' && !shown) return null

  const toolbar = (
    <div ref={toolbarRef} role="toolbar" aria-label="Панель форматирования"
      data-tbr-menu-view={menuView} className={menuView === 'floating' ? styles.floating : undefined}
    >
      <div className={styles.items}>
        <div className={styles.controls}>
          <TextBlockTypeSelector
            value={status?.blockType ?? 'unavailable'}
            compact={menuView === 'floating'}
            allowCodeBlockCreation={allowCodeBlockCreation}
            onSelect={commands.setBlockType}
          />
          <InlineFormattingControls items={styleItems} status={status?.formatting} onToggle={commands.toggleStyle} />
          <TextAlignmentControls items={alignmentItems} status={status?.alignment ?? 'unavailable'} onSelect={commands.setAlignment} />
          <InlineColorControls status={status?.colors} viewportRef={viewportRef}
            floatingToolbar={menuView === 'floating'} onOpen={commands.rememberColor}
            onDismiss={commands.discardColor} onSelect={commands.applyColor}
          />
          <LinkControls state={status?.links} compact={menuView === 'floating'} viewportRef={viewportRef} getTarget={commands.getLinkTarget}
            onSubmit={commands.saveLink} onClose={commands.focusEditor}
          />
        </div>
      </div>
    </div>
  )

  return menuView === 'header' ? <header className={styles.header}>{toolbar}</header> : toolbar
}
