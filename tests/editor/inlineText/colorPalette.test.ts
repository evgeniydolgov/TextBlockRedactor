// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { backgroundVariables, colorPalette, displayColor, displayEditorColor, normalizeColor } from '../../../src/TextBlockEditor/editor/inlineText/colorPalette'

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

  it('uses the specified dark backgrounds with readable inherited text', () => {
    const expected = ['#424242', '#503B30', '#642828', '#5C361B', '#51420D', '#204A30', '#203F60', '#43315F', '#5B2848']
    const luminance = (hex: string) => [0.2126, 0.7152, 0.0722].reduce((sum, weight, index) => {
      const component = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255
      return sum + weight * (component <= 0.04045 ? component / 12.92 : ((component + 0.055) / 1.055) ** 2.4)
    }, 0)
    expect(Object.values(colorPalette).map(shade => shade.darkBackgroundColor)).toEqual(expected)
    for (const [name, shade] of Object.entries(colorPalette)) {
      expect((luminance('#CFCFCF') + 0.05) / (luminance(shade.darkBackgroundColor) + 0.05)).toBeGreaterThanOrEqual(4.5)
      expect(backgroundVariables('dark')['--tbr-document-background-' + name]).toBe(shade.darkBackgroundColor)
      expect(backgroundVariables('light')['--tbr-document-background-' + name]).toBe(shade.backgroundColor)
      expect(displayEditorColor('backgroundColor', name)).toBe('var(--tbr-document-background-' + name + ', ' + shade.backgroundColor + ')')
      expect(normalizeColor('backgroundColor', shade.darkBackgroundColor)).toBe(name)
      expect(normalizeColor('textColor', shade.darkBackgroundColor)).toBeUndefined()
    }
    expect(normalizeColor('backgroundColor', 'rgb(81, 66, 13)')).toBe('yellow')
    expect(normalizeColor('backgroundColor', 'hsl(46.765, 72.34%, 18.43%)')).toBe('yellow')
    expect(normalizeColor('backgroundColor', 'rgba(81, 66, 13, 0.5)')).toBeUndefined()
    expect(displayEditorColor('backgroundColor', 'default')).toBeUndefined()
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
