import { readFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { checkModule, deepDemoImport, forbiddenEntry, referenceError, scanDemo, sourceReferences } from './moduleBoundary'

const root = resolve('src/TextBlockEditor')
const packages = new Set<string>(Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies))

describe('portable editor boundary', () => {
  it('keeps every source and resource in the module or declared dependencies', () => {
    expect(checkModule(root, packages)).toEqual([])
  })

  it.each([
    ["import type { Outside } from '../demo/exampleNotes'", '../demo/exampleNotes'],
    ["export * from 'src/demo/exampleNotes'", 'src/demo/exampleNotes'],
    ["void import('../App')", '../App'],
    ["void import(variable)", '<вычисляемая ссылка>'],
    ["type Model = import('../App').Model", '../App'],
    ["import 'not-in-package-json'", 'not-in-package-json'],
    ["import '@tiptap/pm/unknown-subpath'", '@tiptap/pm/unknown-subpath'],
    ["new URL('./missing.svg', import.meta.url)", './missing.svg'],
  ])('reports an invalid source reference in %s', (source, specifier) => {
    const file = join(root, 'index.ts')
    const refs = sourceReferences(file, source)
    expect(refs).toHaveLength(1)
    expect(referenceError(root, file, refs[0], packages)).toContain('index.ts → ' + specifier)
  })

  it('checks stylesheet imports, resource urls and CSS Modules compositions', () => {
    const file = join(root, 'editor', 'TextEditor.module.css')
    const refs = sourceReferences(file, `
      @import '../../index.css';
      .icon { background: url('./missing.svg'); composes: x from '../../App.module.css'; }
      .inline { background: url('data:image/svg+xml;base64,abc'); }
    `)
    expect(refs.map(ref => referenceError(root, file, ref, packages))).toEqual([
      expect.stringContaining('../../index.css'),
      expect.stringContaining('./missing.svg'),
      expect.stringContaining('../../App.module.css'),
      undefined,
    ])
  })

  it.each(['tests', 'tableFixture.ts', 'module.test.tsx', 'demo', 'exampleNotes.ts', 'memoryStorage.ts', 'App.tsx', '__mocks__', 'vite.config.ts', 'package.json'])(
    'excludes development entry %s', name => expect(forbiddenEntry(name)).toBe(true),
  )

  it('accepts a source inside the module and a declared library subpath', () => {
    const file = join(root, 'index.ts')
    const refs = sourceReferences(file, "export * from './transfer'; import type { Node } from '@tiptap/pm/model'")
    expect(refs.map(ref => referenceError(root, file, ref, packages))).toEqual([undefined, undefined])
  })

  it('connects the demo through one public entry', () => {
    expect(scanDemo(root, resolve('src/demo'), resolve('src/App.tsx'))).toEqual([])
    expect(deepDemoImport(root, resolve('src/App.tsx'), './TextBlockEditor/editor')).toBe(true)
    expect(deepDemoImport(root, resolve('src/App.tsx'), 'src/TextBlockEditor/transfer/restDelivery')).toBe(true)
    expect(deepDemoImport(root, resolve('src/demo/exampleNotes.ts'), '../TextBlockEditor')).toBe(false)
    expect(deepDemoImport(root, resolve('src/App.tsx'), './TextBlockEditor/index.ts')).toBe(false)
  })
})
