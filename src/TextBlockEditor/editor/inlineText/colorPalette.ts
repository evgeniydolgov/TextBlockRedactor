import type { InlineColor } from './model'

export const colorPalette = {
  gray: { label: 'Серый', textColor: '#9B9A97', backgroundColor: '#EBECED', darkBackgroundColor: '#424242' },
  brown: { label: 'Коричневый', textColor: '#64473A', backgroundColor: '#E9E5E3', darkBackgroundColor: '#503B30' },
  red: { label: 'Красный', textColor: '#E03E3E', backgroundColor: '#FBE4E4', darkBackgroundColor: '#642828' },
  orange: { label: 'Оранжевый', textColor: '#D9730D', backgroundColor: '#F6E9D9', darkBackgroundColor: '#5C361B' },
  yellow: { label: 'Жёлтый', textColor: '#DFAB01', backgroundColor: '#FBF3DB', darkBackgroundColor: '#51420D' },
  green: { label: 'Зелёный', textColor: '#4D6461', backgroundColor: '#DDEDEA', darkBackgroundColor: '#204A30' },
  blue: { label: 'Синий', textColor: '#0B6E99', backgroundColor: '#DDEBF1', darkBackgroundColor: '#203F60' },
  purple: { label: 'Фиолетовый', textColor: '#6940A5', backgroundColor: '#EAE4F2', darkBackgroundColor: '#43315F' },
  pink: { label: 'Розовый', textColor: '#AD1A72', backgroundColor: '#F4DFEB', darkBackgroundColor: '#5B2848' },
}

export type PaletteColor = keyof typeof colorPalette

export function isPaletteColor(value: string): value is PaletteColor {
  return Object.hasOwn(colorPalette, value)
}

export function normalizeColor(kind: InlineColor, value: string): PaletteColor | undefined {
  if (isPaletteColor(value)) return value
  const literal = value.trim().toLowerCase()
  let hex = literal
  if (/^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/.test(literal)) {
    if (hex.length === 4 || hex.length === 5) hex = '#' + [...hex.slice(1)].map(char => char.repeat(2)).join('')
    if (hex.length === 9 && hex.endsWith('ff')) hex = hex.slice(0, 7)
  } else {
    if (!/^(?:rgba?|hsla?)\([\d.,%+\-/\s]*(?:(?:deg|grad|rad|turn)[\d.,%+\-/\s]*)?\)$/.test(literal)) return undefined
    const probe = typeof document === 'undefined' ? undefined : document.createElement('span')
    if (probe) probe.style.color = literal
    const rgb = (probe?.style.color ?? literal).match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*1(?:\.0+)?)?\s*\)$/)
    if (!rgb || rgb.slice(1, 4).some(value => Number(value) > 255)) return undefined
    hex = '#' + rgb.slice(1, 4).map(value => Number(value).toString(16).padStart(2, '0')).join('')
  }
  return (Object.keys(colorPalette) as PaletteColor[]).find(name =>
    colorPalette[name][kind].toLowerCase() === hex ||
    (kind === 'backgroundColor' && colorPalette[name].darkBackgroundColor.toLowerCase() === hex))
}

export function displayColor(kind: InlineColor, value: string, theme: 'light' | 'dark' = 'light'): string | undefined {
  const name = normalizeColor(kind, value)
  return name && (kind === 'backgroundColor' && theme === 'dark'
    ? colorPalette[name].darkBackgroundColor : colorPalette[name][kind])
}

export function backgroundVariables(theme: 'light' | 'dark') {
  return Object.fromEntries(Object.entries(colorPalette).map(([name, shades]) => [
    `--tbr-document-background-${name}`, theme === 'dark' ? shades.darkBackgroundColor : shades.backgroundColor,
  ]))
}

export function displayEditorColor(kind: InlineColor, value: string): string | undefined {
  const name = normalizeColor(kind, value)
  if (!name) return undefined
  return kind === 'backgroundColor'
    ? `var(--tbr-document-background-${name}, ${colorPalette[name].backgroundColor})`
    : colorPalette[name].textColor
}
