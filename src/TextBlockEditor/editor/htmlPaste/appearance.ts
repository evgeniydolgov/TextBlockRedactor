import { normalizeColor } from '../inlineText/colorPalette'
import { inlineColors, type InlineColor } from '../inlineText/model'
import { colorProperties } from '../textBlock/blockColors'
import { isTextAlignment, type TextAlignment } from '../textAlignment/model'

export type HtmlBlockAppearance = Partial<Record<InlineColor, string>> & { textAlignment?: TextAlignment }

const numericColor = /^(?:#[\da-f]{3,8}|(?:rgba?|hsla?)\([\d.,%+\-/\s]*(?:(?:deg|grad|rad|turn)[\d.,%+\-/\s]*)?\))$/i
const contextualColors = new Set([
  'currentcolor', 'inherit', 'initial', 'unset', 'revert', 'revert-layer',
  'accentcolor', 'accentcolortext', 'activetext', 'buttonborder', 'buttonface', 'buttontext',
  'canvas', 'canvastext', 'field', 'fieldtext', 'graytext', 'highlight', 'highlighttext',
  'linktext', 'mark', 'marktext', 'selecteditem', 'selecteditemtext', 'visitedtext',
  'activeborder', 'activecaption', 'appworkspace', 'background', 'buttonhighlight', 'buttonshadow',
  'captiontext', 'inactiveborder', 'inactivecaption', 'inactivecaptiontext', 'infobackground', 'infotext',
  'menu', 'menutext', 'scrollbar', 'threeddarkshadow', 'threedface', 'threedhighlight', 'threedlightshadow',
  'threedshadow', 'window', 'windowframe', 'windowtext',
])

export function inlineParagraph(paragraph: HTMLElement) {
  const span = paragraph.ownerDocument.createElement('span')
  for (const property of Object.values(colorProperties)) {
    span.style.setProperty(property, paragraph.style.getPropertyValue(property))
  }
  span.append(...paragraph.childNodes)
  return span
}

export function createHtmlAppearance(document: Document) {
  const cache = new Map<string, string | undefined>()

  function resolveColor(value: string) {
    if (contextualColors.has(value) || (!numericColor.test(value) && !/^[a-z]+$/i.test(value))) return undefined
    const probe = document.createElement('span')
    probe.style.setProperty('color', value, 'important')
    const parsed = probe.style.color
    if (!parsed || numericColor.test(parsed)) return parsed || undefined
    if (!document.body || !document.defaultView) return undefined

    // Resolve literal CSS names independently of source styles and the editor palette.
    probe.hidden = true
    document.body.append(probe)
    try {
      const color = document.defaultView.getComputedStyle(probe).color
      return numericColor.test(color) ? color : undefined
    } finally {
      probe.remove()
    }
  }

  function readColor(kind: InlineColor, value: string) {
    const key = value.trim().toLowerCase()
    if (!cache.has(key)) cache.set(key, resolveColor(key))
    const literal = cache.get(key)
    return literal ? normalizeColor(kind, literal) : undefined
  }

  function readBlock(element: HTMLElement, aligned: boolean): HtmlBlockAppearance {
    const props: HtmlBlockAppearance = {}
    for (const name of inlineColors) {
      const property = colorProperties[name]
      const color = readColor(name, element.style.getPropertyValue(property))
      if (color) props[name] = color
      // The DOM parser reads remaining declarations as inline marks.
      element.style.removeProperty(property)
    }
    const alignment = element.style.textAlign
    if (aligned && isTextAlignment(alignment)) props.textAlignment = alignment
    return props
  }

  return { readColor, readBlock }
}
