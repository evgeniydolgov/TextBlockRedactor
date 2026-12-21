import { resolve } from 'node:path'
import { readdirSync } from 'node:fs'
import ts from 'typescript-host'
import { expect, it } from 'vitest'
import { directExample, fullExample, minimalExample } from './consumerExamples'

const root = resolve('.')
const profile = resolve('tests/portability/host-tsconfig.json')
const entry = resolve('src/TextBlockEditor/index.ts')
const moduleRoot = resolve('src/TextBlockEditor')
const extra = resolve('src/TextBlockEditor/HostCompatibilityProbe.ts')

function checkHost(extraSource?: string) {
  const config = ts.readConfigFile(profile, ts.sys.readFile)
  const configHost: ts.ParseConfigHost = {
    ...ts.sys,
    readDirectory: (...args) => {
      const files = ts.sys.readDirectory(...args)
      return extraSource ? [...files, extra] : files
    },
  }
  const parsed = ts.parseJsonConfigFileContent(config.config, configHost, root)
  const sources = new Map([
    [resolve('src/HostConsumer.tsx'), fullExample],
    [resolve('src/MinimalHostConsumer.tsx'), minimalExample],
    [resolve('src/DirectHostConsumer.tsx'), directExample],
  ])
  const consumerRoots = [...sources.keys()]
  if (extraSource) sources.set(extra, extraSource)
  const host = ts.createCompilerHost(parsed.options)
  const getSourceFile = host.getSourceFile.bind(host)
  host.getSourceFile = (file, version, ...args) => {
    const source = sources.get(resolve(file))
    return source === undefined
      ? getSourceFile(file, version, ...args)
      : ts.createSourceFile(file, source, version)
  }
  const program = ts.createProgram([...parsed.fileNames, ...consumerRoots], parsed.options, host)
  const diagnostics = [...(config.error ? [config.error] : []), ...parsed.errors, ...ts.getPreEmitDiagnostics(program)]
  return { parsed, program, diagnostics }
}

it('typechecks the entire portable module and public consumers using the host profile', () => {
  expect(ts.version).toBe('5.9.3')
  const { parsed, program, diagnostics } = checkHost()
  const expectedFiles = readdirSync(moduleRoot, { recursive: true, withFileTypes: true })
    .filter(file => file.isFile() && /\.tsx?$/.test(file.name))
    .map(file => resolve(file.parentPath, file.name))
  expect(expectedFiles.length).toBeGreaterThan(0)
  expect(parsed.fileNames.map(file => resolve(file)).sort()).toEqual(expectedFiles.sort())
  expect(parsed.fileNames.map(file => resolve(file))).toContain(entry)
  expect(parsed.fileNames.every(file => program.getSourceFile(file))).toBe(true)
  expect(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
    getCanonicalFileName: file => file,
    getCurrentDirectory: () => root,
    getNewLine: () => '\n',
  })).toBe('')
}, 30_000)

it('detects an implicit return in an independent module source', () => {
  const { diagnostics } = checkHost('export function probe(flag: boolean) { if (flag) return 1 }')
  expect(diagnostics.some(d => d.code === 7030 && resolve(d.file?.fileName ?? '') === extra)).toBe(true)
}, 30_000)
