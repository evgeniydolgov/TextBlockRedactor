import { describe, expect, it } from 'vitest'
import { createParagraph, type ImageBlock, type NoteDocument } from '../../editor/model/noteDocument'
import { diffBlocks } from '../index'

const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`
const block = (n: number, text = `text ${n}`) => createParagraph(id(n), text)
const image = (n: number, url = ''): ImageBlock => ({
  id: id(n), type: 'image', props: { url, width: 640, alt: 'Диаграмма' }, children: [],
})

function apply(base: NoteDocument, change: NonNullable<ReturnType<typeof diffBlocks>>): NoteDocument {
  if (change.kind === 'edit') {
    return base.map((old) => old.id === change.block.id ? change.block : old)
  }
  const first = change.deletedIds.length
    ? base.findIndex((old) => old.id === change.deletedIds[0])
    : change.after === null ? 0 : base.findIndex((old) => old.id === change.after) + 1
  expect(first).toBeGreaterThanOrEqual(0)
  expect(base.slice(first, first + change.deletedIds.length).map((old) => old.id)).toEqual(change.deletedIds)
  expect(first === 0 ? null : base[first - 1].id).toBe(change.after)
  expect(base[first + change.deletedIds.length]?.id ?? null).toBe(change.before)
  return [...base.slice(0, first), ...change.blocks, ...base.slice(first + change.deletedIds.length)]
}

describe('diffBlocks (1.1)', () => {
  it('skips equal mixed snapshots and treats JSON-identical image props as equal', () => {
    const base: NoteDocument = [block(1), image(2, 'file-123'), block(3)]
    expect(diffBlocks(base, structuredClone(base))).toBeNull()
  })

  it('uses an edit when only an existing image file ID changes', () => {
    const base: NoteDocument = [block(1), image(2), block(3)]
    const latest: NoteDocument = [base[0], image(2, 'file-123'), base[2]]
    const change = diffBlocks(base, latest)
    expect(change).toEqual({ kind: 'edit', block: latest[1] })
    expect(apply(base, change!)).toEqual(latest)
  })

  it('replaces a range when a block changes type under the same ID', () => {
    const base: NoteDocument = [block(1), block(2), block(3)]
    const latest: NoteDocument = [base[0], image(2, 'file-123'), base[2]]
    const change = diffBlocks(base, latest)
    expect(change).toEqual({ kind: 'range', deletedIds: [id(2)], blocks: [latest[1]], after: id(1), before: id(3) })
    expect(apply(base, change!)).toEqual(latest)
  })

  it('keeps an unchanged image outside a mixed replacement range', () => {
    const base: NoteDocument = [block(1), image(2, 'file-123'), block(3), block(4)]
    const latest: NoteDocument = [block(1, 'changed'), base[1], block(3, 'changed'), base[3]]
    const change = diffBlocks(base, latest)
    expect(change).toEqual({ kind: 'range', deletedIds: [id(1), id(2), id(3)], blocks: latest.slice(0, 3), after: null, before: id(4) })
    expect(apply(base, change!)).toEqual(latest)
  })
  it('skips equal snapshots and ignores object identity', () => {
    const base = [block(1), block(2)]
    expect(diffBlocks(base, structuredClone(base))).toBeNull()
  })

  it('uses an edit for exactly one existing block with the same ID and order', () => {
    const base = [block(1), block(2), block(3)]
    const latest = [base[0], block(2, 'new text'), base[2]]
    const change = diffBlocks(base, latest)
    expect(change).toEqual({ kind: 'edit', block: latest[1] })
    expect(apply(base, change!)).toEqual(latest)
  })

  const cases: [string, NoteDocument, NoteDocument, string[], string[], string | null, string | null][] = [
    ['ID replacement', [block(1), block(2), block(3)], [block(1), block(4), block(3)], [id(2)], [id(4)], id(1), id(3)],
    ['split', [block(1), block(2), block(3)], [block(1), block(2, 'first half'), block(4, 'second half'), block(3)], [id(2)], [id(2), id(4)], id(1), id(3)],
    ['merge', [block(1), block(2), block(4), block(3)], [block(1), block(2, 'merged'), block(3)], [id(2), id(4)], [id(2)], id(1), id(3)],
    ['insert at start', [block(1), block(2)], [block(3), block(1), block(2)], [], [id(3)], null, id(1)],
    ['insert at end', [block(1), block(2)], [block(1), block(2), block(3)], [], [id(3)], id(2), null],
    ['delete at start', [block(1), block(2)], [block(2)], [id(1)], [], null, id(2)],
    ['delete at end', [block(1), block(2)], [block(1)], [id(2)], [], id(1), null],
    ['reorder IDs', [block(1), block(2), block(3)], [block(2), block(1), block(3)], [id(1), id(2)], [id(2), id(1)], null, id(3)],
  ]

  it.each(cases)('%s produces a replaceable range', (_name, base, latest, deletedIds, createdIds, after, before) => {
    const change = diffBlocks(base, latest)
    expect(change?.kind).toBe('range')
    if (!change || change.kind !== 'range') return
    expect(change.deletedIds).toEqual(deletedIds)
    expect(change.blocks.map((item) => item.id)).toEqual(createdIds)
    expect([change.after, change.before]).toEqual([after, before])
    expect(apply(base, change)).toEqual(latest)
  })
})
