// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { colorPalette, displayColor, normalizeColor } from '../../../src/TextBlockEditor/editor/inlineText/colorPalette'

describe('inline color palette', () => {
  it('uses the fixed light Notes shades for both channels', () => {
    expect(Object.entries(colorPalette).map(([name, value]) => [name, value.textColor, value.backgroundColor])).toEqual([
      ['gray', '#9B9A97', '#EBECED'],
      ['brown', '#64473A', '#E9E5E3'],
      ['red', '#E03E3E', '#FBE4E4'],
      ['orange', '#D9730D', '#F6E9D9'],
      ['yellow', '#DFAB01', '#FBF3DB'],
      ['green', '#4D6461', '#DDEDEA'],
      ['blue', '#0B6E99', '#DDEBF1'],
      ['purple', '#6940A5', '#EAE4F2'],
      ['pink', '#AD1A72', '#F4DFEB'],
    ])
  })

  it('normalizes exact palette shades independently for both channels', () => {
    for (const [name, shade] of Object.entries(colorPalette)) {
      for (const kind of ['textColor', 'backgroundColor'] as const) {
        expect(normalizeColor(kind, name)).toBe(name)
        expect(normalizeColor(kind, shade[kind].toLowerCase())).toBe(name)
        expect(displayColor(kind, name)).toBe(shade[kind])
      }
    }
    expect(normalizeColor('textColor', 'rgb(224, 62, 62)')).toBe('red')
    expect(normalizeColor('textColor', 'hsl(0, 72.25%, 56.08%)')).toBe('red')
    expect(normalizeColor('textColor', 'rgba(224, 62, 62, 0.5)')).toBeUndefined()
    expect(normalizeColor('backgroundColor', '#E03E3E')).toBeUndefined()
    expect(displayColor('textColor', '#123456')).toBeUndefined()
    expect(displayColor('textColor', 'future-color')).toBeUndefined()
    expect(displayColor('textColor', 'rgb(1, 2, 3); color: red')).toBeUndefined()
  })
})
