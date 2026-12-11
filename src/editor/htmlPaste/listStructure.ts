import type { SimpleTextBlockType } from '../textBlock/model'

type ListItemType = Exclude<SimpleTextBlockType, 'quote'>
type ListItem = { type: ListItemType; props: { start?: number; checked?: boolean } | null }

const preparedItems = new WeakMap<HTMLElement, ListItem>()

export function parsePreparedListItem(element: HTMLElement, type: string) {
  const item = preparedItems.get(element)
  return item?.type === type ? { props: item.props } : false
}

function listItem(list: Element, first: boolean, checkbox?: HTMLInputElement): ListItem {
  if (checkbox) return { type: 'checkListItem', props: { checked: checkbox.checked } }
  if (list.tagName !== 'OL') return { type: 'bulletListItem', props: null }

  const value = list.getAttribute('start')?.trim() ?? ''
  const start = /^-?\d+$/.test(value) ? Number(value) : NaN
  return {
    type: 'numberedListItem',
    props: first && Number.isSafeInteger(start) && start !== 1 ? { start } : null,
  }
}

export function flattenLists(root: ParentNode) {
  for (const list of root.querySelectorAll('ul, ol')) {
    const items = Array.from(list.children).filter(item => item.tagName === 'LI')
    if (!items.length) continue
    const replacement = list.ownerDocument.createDocumentFragment()
    items.forEach((item, index) => {
      const nested = Array.from(item.querySelectorAll('ul, ol')).filter(child => child.closest('li') === item)
      const checkbox = Array.from(item.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))
        .find(input => input.closest('li') === item)
      const block = list.ownerDocument.createElement('div')
      preparedItems.set(block, listItem(list, index === 0, checkbox))
      checkbox?.remove()
      nested.forEach(child => child.remove())
      // BlockNote puts the label in a paragraph inside the list item.
      for (const child of Array.from(item.childNodes)) {
        if (child.nodeName === 'P') {
          if (block.childNodes.length && block.textContent?.trim()) block.append(' ')
          block.append(...Array.from(child.childNodes))
        } else {
          block.append(child)
        }
      }
      replacement.append(block, ...nested)
    })
    list.replaceWith(replacement)
  }
}
