import type { InlineColor, InlineStyle } from '../inlineText/model'
import type { SelectableAlignment } from '../textAlignment/model'

export const styleItems: readonly { value: InlineStyle; label: string; symbol: string }[] = [
  { value: 'bold', label: 'Жирный', symbol: 'Ж' },
  { value: 'italic', label: 'Курсив', symbol: 'К' },
  { value: 'underline', label: 'Подчёркнутый', symbol: 'П' },
  { value: 'strike', label: 'Зачёркнутый', symbol: 'З' },
  { value: 'code', label: 'Встроенный код', symbol: '</>' },
]

export const alignmentItems: readonly { value: SelectableAlignment; label: string }[] = [
  { value: 'left', label: 'По левому краю' },
  { value: 'center', label: 'По центру' },
  { value: 'right', label: 'По правому краю' },
]

export const colorItems: readonly { value: InlineColor; label: string }[] = [
  { value: 'textColor', label: 'Цвет текста' },
  { value: 'backgroundColor', label: 'Цвет подложки' },
]
