// @vitest-environment jsdom

import { describe, expect, it } from 'vitest'
import { colorPalette, displayColor } from './colorPalette'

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

  it('displays literal colors without interpreting other strings as CSS', () => {
    expect(displayColor('textColor', '#123456')).toBe('#123456')
    expect(displayColor('backgroundColor', 'rgba(1, 2, 3, 0.5)')).toBe('rgba(1, 2, 3, 0.5)')
    expect(displayColor('textColor', 'hsl(120deg 100% 25%)')).toBeTruthy()
    expect(displayColor('textColor', 'future-color')).toBeUndefined()
    expect(displayColor('textColor', 'rgb(1, 2, 3); color: red')).toBeUndefined()
  })
})
