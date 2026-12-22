import { useCallback, useId, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import type { Editor } from '@tiptap/core'
import { TableMap, findTable, cellAround } from '@tiptap/pm/tables'
import { BlockMenu } from '../blockHandles/BlockMenu'
import { colorPalette, displayEditorColor, type PaletteColor } from '../inlineText/colorPalette'
import { currentTableTarget, runTableAction, type Axis, type TableAction, type TableTarget } from './commands'
import type { TableColor } from './model'
import { defaultColumnWidth } from './layout'
import styles from './TableControls.module.css'

type Scope = Axis | 'cell'
const fillLabels = { cell: 'Заливка ячейки', row: 'Заливка строки', column: 'Заливка столбца' } satisfies Record<Scope, string>
const fillColors: TableColor[] = ['default', ...Object.keys(colorPalette) as PaletteColor[]]

type Menu = { scope: Scope; trigger: HTMLButtonElement; target: TableTarget; openedWith: 'pointer' | 'keyboard' }
type Anchor = { target: TableTarget; cell: HTMLTableCellElement; wrapper: HTMLElement; table: HTMLTableElement }
type Point = { left: number; top: number; visible: boolean }
type Geometry = { row: Point; column: Point; cell: Point; addRow: Point; addColumn: Point; resize: Point & { height: number } }

function fromDOM(editor: Editor, cell: HTMLTableCellElement, pointer?: MouseEvent): Anchor | undefined {
  const view = editor.view
  const wrapper = cell.closest<HTMLElement>('[data-block-id]')
  const table = cell.closest('table')
  if (!wrapper || !table) return undefined
  const inside = cell.firstElementChild
  const $pos = view.state.doc.resolve(inside ? view.posAtDOM(inside, 0) : view.posAtDOM(cell, 0))
  const found = findTable($pos)
  const $cell = cellAround($pos)
  if (!found || !$cell) return undefined
  const rect = TableMap.get(found.node).findCell($cell.pos - found.start)
  let row = rect.top
  let column = rect.left
  if (pointer) {
    for (let index = rect.top; index < rect.bottom; index++) {
      const bounds = table.rows[index]?.getBoundingClientRect()
      if (bounds && pointer.clientY >= bounds.top && pointer.clientY < bounds.bottom) { row = index; break }
    }
    const cols = table.querySelectorAll('col')
    for (let index = rect.left; index < rect.right; index++) {
      const bounds = cols[index]?.getBoundingClientRect()
      if (bounds && pointer.clientX >= bounds.left && pointer.clientX < bounds.right) { column = index; break }
    }
  }
  return { target: { id: found.node.attrs.id, node: found.node, row, column }, cell, wrapper, table }
}

function fromSelection(editor: Editor): Anchor | undefined {
  const target = currentTableTarget(editor.state)
  if (!target) return undefined
  let position = -1
  editor.state.doc.forEach((node, pos) => { if (node === target.node) position = pos })
  const map = TableMap.get(target.node)
  const relative = map.map[target.row * map.width + target.column]
  const cell = editor.view.nodeDOM(position + 1 + relative)
  return cell instanceof HTMLTableCellElement ? fromDOM(editor, cell) : undefined
}

function geometry(anchor: Anchor, layer: HTMLElement, viewport: HTMLElement): Geometry {
  const origin = layer.getBoundingClientRect()
  const bounds = viewport.getBoundingClientRect()
  const wrapper = anchor.wrapper.getBoundingClientRect()
  const table = anchor.table.getBoundingClientRect()
  const cell = anchor.cell.getBoundingClientRect()
  const row = anchor.table.rows[anchor.target.row]?.getBoundingClientRect() ?? cell
  const column = anchor.table.querySelectorAll('col')[anchor.target.column]?.getBoundingClientRect() ?? cell
  const top = Math.max(bounds.top, wrapper.top, 0)
  const bottom = Math.min(bounds.bottom, wrapper.bottom)
  const left = Math.max(bounds.left, wrapper.left)
  const right = Math.min(bounds.right, wrapper.right)
  const point = (x: number, y: number, visible = true) => ({
    left: x - origin.left, top: y - origin.top,
    visible: visible && y >= bounds.top && y <= bounds.bottom && x >= bounds.left && x <= bounds.right,
  })
  const cellX = Math.max(left, Math.min(right, (column.left + column.right) / 2))
  const cellY = Math.max(top, Math.min(bottom, (row.top + row.bottom) / 2))
  const cellVisible = cell.right > left && cell.left < right && cell.bottom > top && cell.top < bottom
  return {
    row: point(left - 11, cellY, cellVisible),
    column: point(cellX, table.top >= top ? table.top - 11 : top + 11, cellVisible),
    cell: point(Math.min(right - 12, cell.right - 10), Math.max(top + 10, cell.top + 10), cellVisible),
    addRow: point((left + Math.min(right, table.right)) / 2, table.bottom + 11, table.bottom <= bottom),
    addColumn: point(table.right + 11, cellY, table.right <= right && table.right >= left),
    resize: { ...point(column.right, cellY, cellVisible && column.right <= right && column.right >= left),
      height: Math.max(12, Math.min(row.bottom, bottom) - Math.max(row.top, top)) },
  }
}

function positionStyle(point: Point) {
  return { left: point.left, top: point.top }
}

function TableControlIcon({ kind }: { kind: 'grip' | 'chevron' | 'plus' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {kind === 'grip' ? (
        <g fill="currentColor">
          <circle cx="6" cy="4" r="1.2" />
          <circle cx="10" cy="4" r="1.2" />
          <circle cx="6" cy="8" r="1.2" />
          <circle cx="10" cy="8" r="1.2" />
          <circle cx="6" cy="12" r="1.2" />
          <circle cx="10" cy="12" r="1.2" />
        </g>
      ) : (
        <path d={kind === 'plus' ? 'M8 3v10M3 8h10' : 'M4 6l4 4 4-4'}
          fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  )
}

export function TableControls({ editor, contentRef, viewportRef }: {
  editor: Editor; contentRef: RefObject<HTMLDivElement | null>; viewportRef: RefObject<HTMLDivElement | null>
}) {
  const layer = useRef<HTMLDivElement>(null)
  const active = useRef<Anchor | undefined>(undefined)
  const resizing = useRef<(() => void) | undefined>(undefined)
  const menuRef = useRef<Menu | null>(null)
  const [anchor, setAnchor] = useState<Anchor>()
  const [points, setPoints] = useState<Geometry>()
  const [menu, setMenu] = useState<Menu | null>(null)
  const [fillOpen, setFillOpen] = useState(false)
  const id = useId()
  const closeMenu = useCallback(() => {
    menuRef.current = null
    setMenu(null)
    setFillOpen(false)
  }, [])

  useLayoutEffect(() => {
    const content = contentRef.current
    const overlay = layer.current
    const viewport = overlay?.closest<HTMLElement>('[data-tbr-editor-viewport]')
    if (!content || !viewport || !overlay) return undefined
    const doc = content.ownerDocument
    const resizeObserver = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => measure())
    const update = (next: Anchor | undefined) => {
      if (active.current?.table !== next?.table) {
        if (active.current) resizeObserver?.unobserve(active.current.table)
        if (next) resizeObserver?.observe(next.table)
      }
      active.current = next
      setAnchor(next)
      setPoints(next ? geometry(next, overlay, viewport) : undefined)
    }
    const measure = () => {
      const current = active.current
      if (current && !current.cell.isConnected) { closeMenu(); update(undefined) }
      else if (current) {
        const next = geometry(current, overlay, viewport)
        if (menuRef.current && !next[menuRef.current.scope].visible) closeMenu()
        setPoints(next)
      }
    }
    const select = () => {
      if (resizing.current && active.current && !editor.state.doc.children.includes(active.current.target.node)) resizing.current()
      if (menuRef.current) {
        if (!editor.state.doc.children.includes(menuRef.current.target.node)) closeMenu()
        else return
      }
      if (!resizing.current) update(fromSelection(editor))
    }
    const hover = (event: MouseEvent) => {
      if (menuRef.current || resizing.current || overlay.contains(event.target as globalThis.Node)) return
      const cell = event.target instanceof Element ? event.target.closest('td, th') : null
      if (cell instanceof HTMLTableCellElement && content.contains(cell)) update(fromDOM(editor, cell, event))
      else if (!(event.target instanceof Element && active.current?.wrapper.contains(event.target))) update(fromSelection(editor))
    }
    const keyboard = (event: KeyboardEvent) => {
      if (event.target !== editor.view.dom || !event.altKey || event.ctrlKey || event.shiftKey) return
      const scope = event.key === 'ArrowLeft' ? 'row' : event.key === 'ArrowUp' ? 'column'
        : event.key === 'ArrowDown' ? 'cell' : undefined
      const focused = fromSelection(editor)
      if (!scope || !focused) return
      const current = active.current?.target
      if (current?.node !== focused.target.node || current.row !== focused.target.row || current.column !== focused.target.column) {
        flushSync(() => update(focused))
      }
      const trigger = overlay.querySelector<HTMLButtonElement>(`[data-table-menu="${scope}"]`)
      if (!trigger) return
      event.preventDefault()
      event.stopPropagation()
      trigger.focus({ preventScroll: true })
      trigger.click()
    }
    doc.addEventListener('mousemove', hover)
    doc.addEventListener('scroll', measure, true)
    doc.addEventListener('keydown', keyboard, true)
    doc.defaultView?.addEventListener('resize', measure)
    resizeObserver?.observe(viewport)
    editor.on('transaction', select)
    select()
    return () => {
      doc.removeEventListener('mousemove', hover)
      doc.removeEventListener('scroll', measure, true)
      doc.removeEventListener('keydown', keyboard, true)
      doc.defaultView?.removeEventListener('resize', measure)
      editor.off('transaction', select)
      resizeObserver?.disconnect()
      resizing.current?.()
    }
  }, [editor, contentRef, viewportRef, closeMenu])

  function apply(target: TableTarget, action: TableAction) {
    closeMenu()
    if (!runTableAction(editor.view, target, action)) editor.view.focus()
  }

  function startResize(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!anchor || event.button !== 0 || !editor.isEditable) return
    event.preventDefault()
    const { target, table, cell } = anchor
    const map = TableMap.get(target.node)
    const col = target.column
    const columns = table.querySelectorAll('col')
    const element = columns[col]
    if (!(element instanceof HTMLElement)) return
    const doc = element.ownerDocument
    const previous = element.style.width
    const previousWidth = table.style.width
    const previousMin = table.style.minWidth
    const width = element.getBoundingClientRect().width || cell.getBoundingClientRect().width / cell.colSpan || defaultColumnWidth
    const total = table.getBoundingClientRect().width
    const start = event.clientX
    let finalWidth = width
    const listeners = new AbortController()
    const options = { signal: listeners.signal }
    const cancel = () => {
      listeners.abort()
      element.style.width = previous
      table.style.width = previousWidth
      table.style.minWidth = previousMin
      resizing.current = undefined
      if (layer.current && viewportRef.current) setPoints(geometry(anchor, layer.current, viewportRef.current))
    }
    resizing.current = cancel
    doc.addEventListener('pointermove', pointer => {
      if (pointer.pointerId !== event.pointerId) return
      finalWidth = Math.max(35, Math.round(width + pointer.clientX - start))
      element.style.width = `${finalWidth}px`
      table.style.width = `${total + finalWidth - width}px`
      table.style.minWidth = ''
      if (layer.current && viewportRef.current) setPoints(geometry(anchor, layer.current, viewportRef.current))
    }, options)
    doc.addEventListener('pointerup', pointer => {
      if (pointer.pointerId !== event.pointerId) return
      cancel()
      if (finalWidth !== width && col < map.width) apply(target, { kind: 'width', column: col, width: finalWidth })
    }, options)
    doc.addEventListener('pointercancel', cancel, options)
    doc.addEventListener('keydown', key => {
      if (key.key === 'Escape') { key.preventDefault(); key.stopPropagation(); cancel(); editor.view.focus() }
    }, { ...options, capture: true })
    doc.defaultView?.addEventListener('blur', cancel, options)
  }

  const map = anchor && TableMap.get(anchor.target.node)
  function menuButton(scope: Scope, point: Point | undefined, label: string) {
    return point?.visible && anchor && <button type="button" className={styles.handle} style={positionStyle(point)}
      data-table-menu={scope}
      aria-label={label} title={label} aria-haspopup="menu" aria-expanded={menu?.scope === scope}
      onMouseDown={event => event.preventDefault()} onClick={event => {
        const next: Menu = { scope, trigger: event.currentTarget, target: anchor.target, openedWith: event.detail === 0 ? 'keyboard' : 'pointer' }
        menuRef.current = next
        setMenu(next)
        setFillOpen(false)
      }}>
      <TableControlIcon kind={scope === 'cell' ? 'chevron' : 'grip'} />
    </button>
  }

  function item(label: string, action: () => void, disabled = false) {
    return <button type="button" tabIndex={-1} role="menuitem" className={styles.item} disabled={disabled} onClick={action}>{label}</button>
  }

  const menuMap = menu && TableMap.get(menu.target.node)
  const scope = menu?.scope
  const row = scope === 'row'
  const axis = row ? 'row' : 'column'
  const index = menu?.target[axis] ?? 0
  const size = row ? menuMap?.height ?? 0 : menuMap?.width ?? 0

  return <div ref={layer} className={styles.layer}>
    {menuButton('row', points?.row, 'Действия строки')}
    {menuButton('column', points?.column, 'Действия столбца')}
    {menuButton('cell', points?.cell, 'Действия ячейки')}
    {anchor && map && points?.addRow.visible && <button type="button" className={styles.handle} style={positionStyle(points.addRow)}
      aria-label="Добавить строку" disabled={map.height >= 50} onMouseDown={event => event.preventDefault()}
      onClick={() => apply(anchor.target, { kind: 'insert', axis: 'row', index: map.height })}>
      <TableControlIcon kind="plus" />
    </button>}
    {anchor && map && points?.addColumn.visible && <button type="button" className={styles.handle} style={positionStyle(points.addColumn)}
      aria-label="Добавить столбец" disabled={map.width >= 50} onMouseDown={event => event.preventDefault()}
      onClick={() => apply(anchor.target, { kind: 'insert', axis: 'column', index: map.width })}>
      <TableControlIcon kind="plus" />
    </button>}
    {points?.resize.visible && <button type="button" className={styles.resize} style={{ ...positionStyle(points.resize), height: points.resize.height }}
      aria-label="Изменить ширину столбца" title="Изменить ширину столбца" onPointerDown={startResize} />}
    {menu && menuMap && viewportRef.current && <BlockMenu id={id} trigger={menu.trigger}
      viewport={viewportRef.current} openedWith={menu.openedWith} label={fillOpen ? fillLabels[menu.scope] : 'Действия таблицы'} placement="vertical"
      onClose={closeMenu} focusKey={fillOpen} onBack={fillOpen ? () => setFillOpen(false) : undefined}>
      {fillOpen ? <>
        {item('Назад', () => setFillOpen(false))}
        {fillColors.map(value => <button key={value} type="button" role="menuitem" tabIndex={-1} className={styles.item}
          onClick={() => apply(menu.target, { kind: 'fill', axis: menu.scope, value })}>
          <span className={styles.swatch} aria-hidden="true" style={{ backgroundColor: value === 'default' ? undefined : displayEditorColor('backgroundColor', value) }} />
          {value === 'default' ? 'Авто' : colorPalette[value].label}
        </button>)}
      </> : <>
        {scope !== 'cell' && <>
          {item(row ? 'Вставить строку выше' : 'Вставить столбец слева', () => apply(menu.target, { kind: 'insert', axis, index }), size >= 50)}
          {item(row ? 'Вставить строку ниже' : 'Вставить столбец справа', () => apply(menu.target, { kind: 'insert', axis, index: index + 1 }), size >= 50)}
          {item(row ? 'Удалить строку' : 'Удалить столбец', () => apply(menu.target, { kind: 'delete', axis, index }), size <= 1)}
          {index === 0 && item(menu.target.node.attrs[row ? 'headerRows' : 'headerCols'] ? 'Снять заголовок' : 'Сделать заголовком',
            () => apply(menu.target, { kind: 'heading', axis }))}
        </>}
        {scope === 'cell' && item('Разделить ячейку', () => apply(menu.target, { kind: 'split' }),
          (() => { const cell = menu.target.node.nodeAt(menuMap.map[menu.target.row * menuMap.width + menu.target.column]); return !cell || (cell.attrs.rowspan === 1 && cell.attrs.colspan === 1) })())}
        {item(fillLabels[menu.scope], () => setFillOpen(true))}
      </>}
    </BlockMenu>}
  </div>
}
