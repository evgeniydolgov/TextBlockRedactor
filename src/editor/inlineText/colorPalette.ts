import type { InlineColor } from './model'

export const colorPalette = {
  gray: { label: 'Серый', textColor: '#9B9A97', backgroundColor: '#EBECED' },
  brown: { label: 'Коричневый', textColor: '#64473A', backgroundColor: '#E9E5E3' },
  red: { label: 'Красный', textColor: '#E03E3E', backgroundColor: '#FBE4E4' },
  orange: { label: 'Оранжевый', textColor: '#D9730D', backgroundColor: '#F6E9D9' },
  yellow: { label: 'Жёлтый', textColor: '#DFAB01', backgroundColor: '#FBF3DB' },
  green: { label: 'Зелёный', textColor: '#4D6461', backgroundColor: '#DDEDEA' },
  blue: { label: 'Синий', textColor: '#0B6E99', backgroundColor: '#DDEBF1' },
  purple: { label: 'Фиолетовый', textColor: '#6940A5', backgroundColor: '#EAE4F2' },
  pink: { label: 'Розовый', textColor: '#AD1A72', backgroundColor: '#F4DFEB' },
}

export type PaletteColor = keyof typeof colorPalette

export function isPaletteColor(value: string): value is PaletteColor {
  return Object.hasOwn(colorPalette, value)
}

export function displayColor(kind: InlineColor, value: string): string | undefined {
  if (isPaletteColor(value)) return colorPalette[value][kind]
  const literal = value.trim()
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(literal)) return literal
  if (!/^(?:rgba?|hsla?)\([\d.,%+\-/\s]*(?:(?:deg|grad|rad|turn)[\d.,%+\-/\s]*)?\)$/i.test(literal) ||
      typeof document === 'undefined') return

  const { style } = document.createElement('span')
  style.setProperty('color', literal)
  return style.color || undefined
}
