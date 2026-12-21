import { useImperativeHandle, useLayoutEffect, useRef, type RefObject } from 'react'
import { keydownHandler } from '@tiptap/pm/keymap'
import type { LinkTarget } from '../link/commands'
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
  shortcutRef: RefObject<ReturnType<typeof keydownHandler> | null>
  viewportRef: RefObject<HTMLDivElement | null>
  contentRef: RefObject<HTMLDivElement | null>
}

export function FormattingToolbar({ menuView, allowCodeBlockCreation, commands, viewportRef, contentRef, shortcutRef }: Props) {
  const { status } = commands
  const openLink = useRef<(target: LinkTarget) => void>(null)
  const pendingLink = useRef<LinkTarget | null>(null)
  const { shown, toolbarRef, reopen } = useFloatingToolbar({
    enabled: menuView === 'floating',
    viewportRef,
    contentRef,
    selection: status?.selection,
    getSelectionRects: commands.getSelectionRects,
    focusEditor: commands.focusEditor,
  })
  useImperativeHandle(shortcutRef, () => keydownHandler({
    'Ctrl-b': () => commands.toggleStyle('bold'),
    'Ctrl-i': () => commands.toggleStyle('italic'),
    'Ctrl-u': () => commands.toggleStyle('underline'),
    'Ctrl-Shift-s': () => commands.toggleStyle('strike'),
    'Ctrl-e': () => commands.toggleStyle('code'),
    'Ctrl-k': () => {
      const target = commands.getLinkTarget('shortcut')
      if (!target || (menuView === 'floating' && !status?.selection.length)) return false
      if (openLink.current) openLink.current(target)
      else if (reopen()) pendingLink.current = target
      else return false
      return true
    },
  }))
  // Escape unmounts the floating controls. Wait for their anchors to mount again.
  useLayoutEffect(() => {
    const target = pendingLink.current
    pendingLink.current = null
    if (target) openLink.current?.(target)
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
          {status?.mergeCells && <button type="button" data-toolbar-control="" aria-label="Объединить ячейки"
            title="Объединить ячейки" onMouseDown={event => event.preventDefault()} onClick={commands.mergeCells}>▦</button>}
          <TextAlignmentControls items={alignmentItems} status={status?.alignment ?? 'unavailable'} onSelect={commands.setAlignment} />
          <InlineColorControls status={status?.colors} viewportRef={viewportRef}
            floatingToolbar={menuView === 'floating'} onOpen={commands.rememberColor}
            onDismiss={commands.discardColor} onSelect={commands.applyColor}
          />
          <LinkControls state={status?.links} compact={menuView === 'floating'} viewportRef={viewportRef} getTarget={commands.getLinkTarget}
            openRef={openLink} onSubmit={commands.saveLink} onClose={commands.focusEditor}
          />
        </div>
      </div>
    </div>
  )

  return menuView === 'header' ? <header className={styles.header}>{toolbar}</header> : toolbar
}
