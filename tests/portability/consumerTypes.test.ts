import { isAbsolute, join, relative, resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { expect, it } from 'vitest'
import { directExample, fullExample, minimalExample } from './consumerExamples'
import { isInside } from './moduleBoundary'

function checkConsumer() {
  const repo = resolve('.')
  const project = join(repo, 'tests', 'portability', 'consumer-project')
  const virtualModule = join(project, 'src', 'TextBlockEditor')
  const realModule = join(repo, 'src', 'TextBlockEditor')
  const nodeModules = join(repo, 'node_modules')
  const examples = new Map([
    [join(project, 'src', 'EmptyNote.tsx'), minimalExample],
    [join(project, 'src', 'WritableNote.tsx'), fullExample],
    [join(project, 'src', 'DirectNote.tsx'), directExample],
    [join(project, 'src', 'RelativeNote.tsx'), minimalExample.replace('src/TextBlockEditor', './TextBlockEditor')],
  ])
  const options: ts.CompilerOptions = {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    lib: ['lib.es2023.d.ts', 'lib.dom.d.ts'],
    paths: { 'src/*': [join(project, 'src', '*')] },
    types: ['vite/client'],
    allowArbitraryExtensions: true,
    skipLibCheck: true,
    verbatimModuleSyntax: true,
    noEmit: true,
  }
  const host = ts.createCompilerHost(options)
  const absolute = (file: string) => isAbsolute(file) ? resolve(file) : resolve(project, file)
  function physical(file: string) {
    const path = absolute(file)
    if (isInside(virtualModule, path)) return join(realModule, relative(virtualModule, path))
    if (isInside(nodeModules, path)) return path
  }
  host.getCurrentDirectory = () => project
  host.fileExists = file => {
    const path = physical(file)
    return examples.has(absolute(file)) || (!!path && ts.sys.fileExists(path))
  }
  host.readFile = file => {
    const path = physical(file)
    return examples.get(absolute(file)) ?? (path ? ts.sys.readFile(path) : undefined)
  }
  host.directoryExists = dir => {
    const path = physical(dir)
    return isInside(absolute(dir), virtualModule) ||
      (!!path && ts.sys.directoryExists(path))
  }
  host.getDirectories = dir => {
    const path = physical(dir)
    return path ? ts.sys.getDirectories(path) : []
  }
  host.realpath = file => absolute(file)
  host.getSourceFile = (file, languageVersion) => {
    const source = host.readFile(file)
    return source === undefined ? undefined : ts.createSourceFile(file, source, languageVersion)
  }
  const program = ts.createProgram([...examples.keys()], options, host)
  return { diagnostics: ts.getPreEmitDiagnostics(program), host, project, repo, program, realModule }
}

it('typechecks both public examples with only the editor and dependencies visible', () => {
  const documentation = readFileSync('docs/blocknote-view-integration.md', 'utf8').replace(/\r\n/g, '\n')
  expect(documentation).toContain(minimalExample)
  expect(documentation).toContain(fullExample)
  const { diagnostics, host, project, repo, program, realModule } = checkConsumer()
  expect(host.fileExists(join(repo, 'src', 'App.tsx'))).toBe(false)
  expect(host.fileExists(join(project, 'src', 'App.tsx'))).toBe(false)
  expect(program.getSourceFiles().some(file => file.fileName.includes('TextBlockEditor/index.ts'))).toBe(true)
  expect(program.getSourceFiles().some(file => isInside(realModule, resolve(file.fileName)))).toBe(false)
  const errors = diagnostics.map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'))
  expect(errors).toEqual([])
}, 20_000)
