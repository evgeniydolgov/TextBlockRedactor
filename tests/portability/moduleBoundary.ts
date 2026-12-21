/// <reference types="node" />

import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'

type Reference = { value: string; resource?: boolean }

export function sourceReferences(file: string, source: string): Reference[] {
  if (file.endsWith('.css')) {
    const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
    const links = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)|@import\s+["']([^"']+)["']|\bcomposes\s*:[^;{}]*?\sfrom\s["']([^"']+)["']/gi
    return [...css.matchAll(links)].map(match => ({
      value: (match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5]).trim(),
      resource: true,
    }))
  }
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
  const references: Reference[] = [
    ...tree.referencedFiles.map(ref => ({ value: ref.fileName, resource: true })),
    ...tree.typeReferenceDirectives.map(ref => ({ value: ref.fileName })),
  ]
  function add(node: ts.Node | undefined, resource = false) {
    references.push({ value: node && ts.isStringLiteralLike(node) ? node.text : '<вычисляемая ссылка>', resource })
  }
  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      if (node.moduleSpecifier) add(node.moduleSpecifier)
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      add(node.moduleReference.expression)
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node.argument.literal)
    } else if (ts.isCallExpression(node)) {
      const call = node.expression.getText(tree)
      if (call === 'import' || call === 'require' || call === 'require.resolve' || call === 'import.meta.resolve') {
        add(node.arguments[0])
      } else if (call === 'import.meta.glob' || call === 'import.meta.globEager') {
        references.push({ value: '<ссылка через glob>' })
      }
    } else if (ts.isNewExpression(node) && node.expression.getText(tree) === 'URL' &&
      node.arguments?.[1]?.getText(tree) === 'import.meta.url') {
      add(node.arguments[0], true)
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return references
}

export function isInside(root: string, file: string) {
  const path = relative(root, file)
  return path !== '..' && !path.startsWith('..' + sep) && !isAbsolute(path)
}

export function forbiddenEntry(name: string) {
  return /^(?:tests?|__tests__|fixtures?|mocks?|__mocks__|demo|examples?|__fixtures__|node_modules|dist|coverage|openspec|scripts)$/i.test(name)
    || /(?:\.(?:test|spec|fixture|mock|stories)\.|^(?:test|mock|fixture)[A-Z_.-]|(?:Fixture|Mock)\.[jt]sx?$|\.config\.|^tsconfig(?:\.|$)|^package(?:-lock)?\.json$)/i.test(name)
    || /^(?:App\.tsx|App\.module\.css|main\.tsx|index\.css|example(?:Document|Notes)\.ts|memoryStorage\.ts)$/i.test(name)
}

function sourceFiles(root: string, errors: string[], checkEntries: boolean): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap(entry => {
    const file = join(root, entry.name)
    if (checkEntries && forbiddenEntry(entry.name)) {
      errors.push(file + ' — служебный файл или каталог')
      return []
    }
    if (entry.isSymbolicLink()) {
      errors.push(file + ' — символическая ссылка')
      return []
    }
    return entry.isDirectory() ? sourceFiles(file, errors, checkEntries) : [file]
  })
}

function packageName(specifier: string) {
  return specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/')
}

function exactPath(root: string, target: string) {
  return relative(root, target).split(sep).reduce<string | undefined>((dir, segment) =>
    dir && readdirSync(dir).includes(segment) ? join(dir, segment) : undefined, root)
}

export function referenceError(root: string, file: string, reference: Reference, packages: Set<string>) {
  const { value, resource } = reference
  if (resource && /^(?:data:|#)/i.test(value)) return
  const label = relative(root, file) + ' → ' + value
  const specifier = resource ? value.replace(/[?#].*$/, '') : value
  if (specifier.startsWith('.') || (resource && !/^(?:[a-z]+:|\/|\\|<)/i.test(specifier))) {
    const target = resolve(dirname(file), specifier)
    if (!isInside(root, target)) return label + ' — выход за границу модуля'
    const candidates = resource ? [target] : [target, target + '.ts', target + '.tsx', target + '.js', target + '.jsx',
      join(target, 'index.ts'), join(target, 'index.tsx'), join(target, 'index.js')]
    const found = candidates.find(path => existsSync(path) && statSync(path).isFile())
    if (!found) return label + ' — файл отсутствует'
    if (!isInside(realpathSync(root), realpathSync(found))) return label + ' — выход через символическую ссылку'
    if (!exactPath(root, found)) return label + ' — несовпадение регистра пути'
    if (relative(root, found).split(sep).some(forbiddenEntry)) return label + ' — ссылка на служебный файл'
    return
  }
  if (!resource && packages.has(packageName(specifier))) {
    try {
      const resolver = createRequire(file)
      resolver.resolve(specifier)
      return
    } catch {
      return label + ' — точка входа пакета недоступна'
    }
  }
  return label + ' — недопустимая внешняя ссылка'
}

export function checkModule(root: string, packages: Set<string>) {
  const errors: string[] = []
  if (lstatSync(root).isSymbolicLink()) return [root + ' — символическая ссылка']
  for (const file of sourceFiles(root, errors, true)) {
    if (!/\.(?:tsx?|jsx?|css)$/.test(file)) continue
    for (const reference of sourceReferences(file, readFileSync(file, 'utf8'))) {
      const error = referenceError(root, file, reference, packages)
      if (error) errors.push(error)
    }
  }
  return errors
}

export function deepDemoImport(root: string, file: string, specifier: string) {
  const modulePath = specifier.startsWith('src/') ? resolve(root, '..', specifier.slice(4)) :
    specifier.startsWith('.') ? resolve(dirname(file), specifier) : undefined
  return modulePath && isInside(root, modulePath) && modulePath !== root &&
    modulePath !== join(root, 'index.ts') && modulePath !== join(root, 'index')
}

export function scanDemo(root: string, demo: string, app: string) {
  const errors: string[] = []
  const paths = [app, ...sourceFiles(demo, errors, false)]
  return [...errors, ...paths.flatMap(file => /\.(?:tsx?|jsx?|css)$/.test(file)
    ? sourceReferences(file, readFileSync(file, 'utf8')).filter(ref => deepDemoImport(root, file, ref.value))
      .map(ref => file + ' → ' + ref.value)
    : [])]
}
