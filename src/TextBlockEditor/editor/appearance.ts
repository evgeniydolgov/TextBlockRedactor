import { useLayoutEffect, useState, type RefObject } from 'react'

export type EditorAppearanceProps = {
  theme?: 'light' | 'dark'
  background?: 'surface' | 'transparent'
  fontFamily?: string
  editable?: boolean
}

export function useEditorTheme(root: RefObject<HTMLDivElement | null>, theme: EditorAppearanceProps['theme']) {
  const [inherited, setInherited] = useState<'light' | 'dark'>('light')

  useLayoutEffect(() => {
    const element = root.current
    if (!element || theme) return undefined

    const ancestors: Element[] = []
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      ancestors.push(parent)
    }

    const readTheme = () => {
      const current = ancestors.map(parent => parent.getAttribute('data-color-scheme'))
        .find(value => value === 'light' || value === 'dark')
      setInherited(current === 'dark' ? 'dark' : 'light')
    }
    const observer = new MutationObserver(readTheme)
    for (const ancestor of ancestors) {
      observer.observe(ancestor, { attributes: true, attributeFilter: ['data-color-scheme'] })
    }
    readTheme()
    return () => observer.disconnect()
  }, [root, theme])

  return theme ?? inherited
}
