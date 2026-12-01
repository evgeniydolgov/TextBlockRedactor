import { describe, expect, it } from 'vitest'
import { version } from 'uuid'
import { normalizeParagraphIds } from '../paragraphIdentity'

const firstId = '019a0000-0000-7000-8000-000000000001'
const secondId = '019a0000-0000-7000-8000-000000000002'
const thirdId = '019a0000-0000-7000-8000-000000000003'
const fourthId = '019a0000-0000-7000-8000-000000000004'

describe('normalizeParagraphIds', () => {
  it('keeps existing IDs during text edits and for an unchanged document', () => {
    expect(normalizeParagraphIds([firstId, secondId])).toEqual([firstId, secondId])
    expect(normalizeParagraphIds([firstId])).toEqual([firstId])
  })

  it('keeps the first ID after a split, including when its text is empty', () => {
    const result = normalizeParagraphIds([firstId, firstId])

    expect(result[0]).toBe(firstId)
    expect(result[1]).not.toBe(firstId)
    expect(version(result[1])).toBe(7)
  })

  it('keeps the preceding paragraph ID after a join', () => {
    expect(normalizeParagraphIds([firstId])).toEqual([firstId])
  })

  it('reserves all existing IDs when assigning IDs to pasted paragraphs', () => {
    const generated = [firstId, thirdId, secondId, fourthId]
    const result = normalizeParagraphIds(
      [firstId, null, secondId, undefined],
      () => generated.shift() ?? 'unexpected',
    )

    expect(result).toEqual([firstId, thirdId, secondId, fourthId])
    expect(new Set(result).size).toBe(result.length)
  })

  it('replaces legacy and UUID v4 IDs while preserving existing UUID v7 IDs', () => {
    const uuidV4 = '550e8400-e29b-41d4-a716-446655440000'
    const generated = [firstId, thirdId, secondId, fourthId]
    const result = normalizeParagraphIds(
      [firstId, 'legacy', uuidV4, secondId],
      () => generated.shift() ?? 'unexpected',
    )

    expect(result).toEqual([firstId, thirdId, fourthId, secondId])
    expect(new Set(result).size).toBe(result.length)
    expect(result.map(version)).toEqual([7, 7, 7, 7])
  })

  it('assigns a UUID v7 to an empty document and the remaining empty paragraph', () => {
    const empty = normalizeParagraphIds([])
    const remaining = normalizeParagraphIds([null])

    expect(empty).toHaveLength(1)
    expect(version(empty[0])).toBe(7)
    expect(remaining).toHaveLength(1)
    expect(version(remaining[0])).toBe(7)
  })
})
