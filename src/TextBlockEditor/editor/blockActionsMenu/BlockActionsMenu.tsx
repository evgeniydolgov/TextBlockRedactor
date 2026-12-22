import { Fragment, useState } from 'react'
import { BlockMenu, type BlockMenuAnchor } from '../blockHandles/BlockMenu'
import { colorPalette, displayEditorColor } from '../inlineText/colorPalette'
import styles from './BlockActionsMenu.module.css'

const items = [
  { action: 'remove', label: 'Удалить блок' },
  { action: 'background', label: 'Цвет фона блока' },
] as const

const backgrounds = [
  { value: 'default', label: 'По умолчанию', swatch: undefined },
  ...Object.entries(colorPalette).map(([name, { label }]) =>
    ({ value: name, label, swatch: displayEditorColor('backgroundColor', name) }),
  ),
]

type Props = BlockMenuAnchor & {
  background: string | undefined
  onRemove: () => boolean
  onBackground: (value: string) => boolean
}

export function BlockActionsMenu({ background, onRemove, onBackground, ...anchor }: Props) {
  const [paletteOpen, setPaletteOpen] = useState(false)
  const showPalette = paletteOpen && background !== undefined
  const closePalette = () => setPaletteOpen(false)

  function apply(action: () => boolean) {
    if (!action()) anchor.trigger.focus({ preventScroll: true })
    anchor.onClose()
  }

  return (
    <BlockMenu {...anchor} label={showPalette ? 'Цвет фона блока' : 'Действия блока'} placement="left"
      focusKey={showPalette} onBack={showPalette ? closePalette : undefined}
    >
      {showPalette ? (
        <Fragment key="palette">
          <button type="button" role="menuitem" tabIndex={-1} className={styles.item} onClick={closePalette}>Назад</button>
          {backgrounds.map(({ value, label, swatch }) => (
            <button type="button" role="menuitemradio" aria-checked={background.toLowerCase() === value.toLowerCase()}
              tabIndex={-1} className={styles.item} key={value} onClick={() => apply(() => onBackground(value))}
            >
              <span className={styles.swatch} style={{ backgroundColor: swatch }} aria-hidden="true" />
              {label}
            </button>
          ))}
        </Fragment>
      ) : (
        <Fragment key="actions">
          {items.map(({ action, label }) => {
            if (action === 'background' && background === undefined) return null
            return (
              <button type="button" role="menuitem" tabIndex={-1} className={styles.item} key={action}
                onClick={action === 'remove' ? () => apply(onRemove) : () => setPaletteOpen(true)}
              >
                {label}
              </button>
            )
          })}
        </Fragment>
      )}
    </BlockMenu>
  )
}
