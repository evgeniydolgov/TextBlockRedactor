import type { InsertBlockType } from '../blockType/insertBlock'
import type { HeadingLevel } from '../heading'

type Item = {
  type: InsertBlockType | 'image' | 'file'
  title: string
  description: string
  icon: string
}

function heading(level: HeadingLevel, description: string): Item {
  return { type: level, title: `Заголовок ${level} уровня`, description, icon: 'M3 4v12m7-12v12M3 10h7' }
}

export const blockInsertItems: readonly Item[] = [
  heading(1, 'Заголовок верхнего уровня'),
  heading(2, 'Заголовок ключевого раздела'),
  heading(3, 'Заголовок подраздела'),
  { type: 'quote', title: 'Цитата', description: 'Цитата или отрывок', icon: 'M8 6H5l-2 4v4h5v-4H5m12-4h-3l-2 4v4h5v-4h-3' },
  { type: 'numberedListItem', title: 'Нумерованный список', description: 'Список с номерами', icon: 'M3 5h1v4m-1 0h3m-3 3h3v2H3v2h3M9 6h9m-9 4h9m-9 4h9' },
  { type: 'bulletListItem', title: 'Маркированный список', description: 'Список с маркерами', icon: 'M4 5h1m-1 5h1m-1 5h1M8 5h10M8 10h10M8 15h10' },
  { type: 'checkListItem', title: 'Чек-лист', description: 'Список с флажками', icon: 'm2 6 2 2 3-4m-5 9 2 2 3-4M10 6h8m-8 7h8' },
  { type: 'paragraph', title: 'Абзац', description: 'Основной текст', icon: 'M4 6V4h12v2M10 4v12m-3 0h6' },
  { type: 'codeBlock', title: 'Блок кода', description: 'Многострочный код', icon: 'm7 5-5 5 5 5m6-10 5 5-5 5' },
  { type: 'divider', title: 'Разделитель', description: 'Горизонтальная линия', icon: 'M3 10h14' },
  { type: 'table', title: 'Таблица', description: 'Две строки и три столбца', icon: 'M3 4h14v12H3zm0 6h14M8 4v12m4-12v12' },
  { type: 'image', title: 'Изображение', description: 'Изображение в заметке', icon: 'M3 3h14v14H3zm0 11 4-4 3 3 3-5 4 5M7 6h.01' },
  { type: 'file', title: 'Файл', description: 'Файловое вложение', icon: 'M5 2h7l4 4v12H5zm7 0v5h4M8 11h5m-5 3h5' },
  heading(4, 'Заголовок небольшого подраздела'),
  heading(5, 'Заголовок группы внутри подраздела'),
  heading(6, 'Заголовок самого низкого уровня'),
]
