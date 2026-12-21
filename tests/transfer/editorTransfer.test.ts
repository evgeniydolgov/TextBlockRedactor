// @vitest-environment jsdom

import { Editor } from '@tiptap/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { validate, version } from 'uuid'
import { editorExtensions } from '../../src/TextBlockEditor/editor/extensions'
import { createParagraph, type NoteDocument } from '../../src/TextBlockEditor/editor/model/noteDocument'
import { paragraphText } from '../../src/TextBlockEditor/editor/paragraph/model'
import { noteDocumentToTiptap, tiptapToNoteDocument } from '../../src/TextBlockEditor/editor/model/noteDocumentConverter'
import { createDocumentTransfer, createRestDelivery, type BlockOperation, type BlocksClient } from '../../src/TextBlockEditor/transfer/index'

const id = (n: number) => `019a0000-0000-7000-8000-${String(n).padStart(12, '0')}`
const block = (n: number, value: string) => createParagraph(id(n), value)
const shape = (document: NoteDocument) => document.map(item => {
  if (item.type !== 'paragraph') throw new Error('Expected a paragraph in text selection test')
  return { id: item.id, text: paragraphText(item) }
})
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms)
type Body = { noteId: string; operations: BlockOperation[] }
type Request = { method: 'PUT'; path: string; body: NoteDocument[number] & { noteId: string } }
  | { method: 'POST'; path: string; body: Body }

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>(yes => { resolve = yes })
  return { promise, resolve }
}

// This replica consumes only REST bodies and never receives an editor snapshot or a diff.
function serverFrom(initial: NoteDocument, postGate?: Promise<void>) {
  let document = structuredClone(initial)
  const requests: Request[] = []
  let active = 0
  let maximumActive = 0
  const client: BlocksClient = {
    async updateBlock(blockId, body) {
      active++
      maximumActive = Math.max(active, maximumActive)
      requests.push({ method: 'PUT', path: `/blocks/${blockId}`, body: structuredClone(body) })
      expect(body.noteId).toBe('note-1')
      expect(body.id).toBe(blockId)
      const index = document.findIndex(item => item.id === blockId)
      expect(index).toBeGreaterThanOrEqual(0)
      document[index] = structuredClone(body)
      active--
    },
    async updateBlocksOperations(body) {
      active++
      maximumActive = Math.max(active, maximumActive)
      requests.push({ method: 'POST', path: '/blocks/operations', body: structuredClone(body) })
      expect(body.noteId).toBe('note-1')
      if (postGate) await postGate
      for (const operation of body.operations) {
        if (operation.operation === 'DELETE') {
          expect(new Set(operation.ids).size).toBe(operation.ids.length)
          for (const blockId of operation.ids) {
            const index = document.findIndex(item => item.id === blockId)
            expect(index).toBeGreaterThanOrEqual(0)
            document.splice(index, 1)
          }
        } else {
          const { after, before } = operation.position
          const index = after === null ? 0 : document.findIndex(item => item.id === after) + 1
          expect(index).toBeGreaterThanOrEqual(0)
          if (after !== null) expect(document[index - 1]?.id).toBe(after)
          expect(document[index]?.id ?? null).toBe(before)
          for (const item of operation.blocks) expect(document.some(existing => existing.id === item.id)).toBe(false)
          document.splice(index, 0, ...structuredClone(operation.blocks))
        }
      }
      active--
    },
  }
  return { client, requests, get document() { return document }, get maximumActive() { return maximumActive } }
}

const live: Array<{ close(): void }> = []
function harness(initial: NoteDocument, postGate?: Promise<void>) {
  const server = serverFrom(initial, postGate)
  const issues: unknown[] = []
  const transfer = createDocumentTransfer({
    noteId: 'note-1', confirmed: initial, deliver: createRestDelivery(server.client),
    onIssue: issue => issues.push(issue),
  })
  const editor = new Editor({
    extensions: editorExtensions,
    content: noteDocumentToTiptap(initial),
    onUpdate: ({ editor: current }) => transfer.update(tiptapToNoteDocument(current.getJSON())),
  })
  const result = {
    editor, server, issues,
    snapshot: () => tiptapToNoteDocument(editor.getJSON()),
    close: () => { transfer.close(); editor.destroy() },
  }
  live.push(result)
  return result
}

function clearAll(editor: Editor, selection: 'ctrl+a' | 'text range') {
  if (selection === 'ctrl+a') {
    expect(editor.view.someProp('handleKeyDown', handler => handler(editor.view, new KeyboardEvent('keydown', { key: 'a', ctrlKey: true })))).toBe(true)
  } else {
    expect(editor.commands.setTextSelection({ from: 1, to: editor.state.doc.content.size - 1 })).toBe(true)
  }
  expect(editor.view.someProp('handleKeyDown', handler => handler(editor.view, new KeyboardEvent('keydown', { key: 'Backspace' })))).toBe(true)
}

function expectFreshEmpty(document: NoteDocument, oldIds: string[]) {
  expect(document).toHaveLength(1)
  if (document[0].type !== 'paragraph') throw new Error('Expected a paragraph after deletion')
  expect(paragraphText(document[0])).toBe('')
  expect(oldIds).not.toContain(document[0].id)
  expect(validate(document[0].id) && version(document[0].id) === 7).toBe(true)
}

function expectPost(requests: Request[], deletedIds: string[], created: NoteDocument, after: string | null, before: string | null) {
  expect(requests).toEqual([{ method: 'POST', path: '/blocks/operations', body: {
    noteId: 'note-1', operations: [
      { operation: 'DELETE', ids: deletedIds },
      { operation: 'CREATE', blocks: created, position: { after, before } },
    ],
  } }])
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => { for (const item of live.splice(0)) item.close(); vi.useRealTimers() })

describe('real editor selection and REST transfer', () => {
  it.each([
    ['ctrl+a', [block(1, 'alpha')]],
    ['text range', [block(1, 'alpha')]],
    ['ctrl+a', [block(1, 'alpha'), block(2, 'beta')]],
    ['text range', [block(1, 'alpha'), block(2, 'beta')]],
  ] as const)('full deletion via %s produces a retained UUID v7', (selection, initial) => {
    const { editor, snapshot } = harness([...initial])
    clearAll(editor, selection)
    const empty = snapshot()
    expectFreshEmpty(empty, initial.map(item => item.id))
    expect(editor.commands.insertContent('next')).toBe(true)
    expect(shape(snapshot())).toEqual([{ id: empty[0].id, text: 'next' }])
  })

  it('keeps the original ID and PUTs when text selection leaves one character', async () => {
    const { editor, snapshot, server, issues } = harness([block(1, 'alpha')])
    expect(editor.commands.setTextSelection({ from: 2, to: editor.state.doc.content.size })).toBe(true)
    expect(editor.commands.deleteSelection()).toBe(true)
    expect(shape(snapshot())).toEqual([{ id: id(1), text: 'a' }])
    await tick(1000)
    expect(server.requests).toEqual([{ method: 'PUT', path: `/blocks/${id(1)}`, body: { ...createParagraph(id(1), 'a'), noteId: 'note-1' } }])
    expect(shape(server.document)).toEqual(shape(snapshot()))
    expect(issues).toEqual([])
  })

  it('coalesces full deletion and input before one second into one POST with null anchors', async () => {
    const initial = [block(1, 'alpha'), block(2, 'beta')]
    const { editor, snapshot, server, issues } = harness(initial)
    clearAll(editor, 'ctrl+a')
    const empty = snapshot()
    expectFreshEmpty(empty, initial.map(item => item.id))
    await tick(400)
    editor.commands.insertContent('new text')
    await tick(999)
    expect(server.requests).toEqual([])
    await tick(1)
    expectPost(server.requests, [id(1), id(2)], [createParagraph(empty[0].id, 'new text')], null, null)
    expect(shape(server.document)).toEqual(shape(snapshot()))
    expect(issues).toEqual([])
  })

  it('replaces the ID when one block is retyped with identical text', async () => {
    const { editor, snapshot, server } = harness([block(1, 'same')])
    clearAll(editor, 'text range')
    const replacementId = snapshot()[0].id
    expectFreshEmpty(snapshot(), [id(1)])
    editor.commands.insertContent('same')
    await tick(1000)
    expectPost(server.requests, [id(1)], [createParagraph(replacementId, 'same')], null, null)
    expect(shape(server.document)).toEqual(shape(snapshot()))
  })

  it('sends one PUT after the empty replacement is confirmed', async () => {
    const { editor, snapshot, server, issues } = harness([block(1, 'alpha'), block(2, 'beta')])
    clearAll(editor, 'ctrl+a')
    const replacementId = snapshot()[0].id
    await tick(1000)
    expectPost(server.requests, [id(1), id(2)], [createParagraph(replacementId)], null, null)
    expect(shape(server.document)).toEqual(shape(snapshot()))
    editor.commands.insertContent('first')
    await tick(300)
    editor.commands.insertContent(' last')
    await tick(999)
    expect(server.requests).toHaveLength(1)
    await tick(1)
    expect(server.requests[1]).toEqual({ method: 'PUT', path: `/blocks/${replacementId}`, body: { ...createParagraph(replacementId, 'first last'), noteId: 'note-1' } })
    expect(server.requests).toHaveLength(2)
    expect(server.maximumActive).toBe(1)
    expect(shape(server.document)).toEqual(shape(snapshot()))
    expect(issues).toEqual([])
  })

  it('holds input during a delayed POST and follows it with exactly one PUT', async () => {
    const gate = deferred()
    const { editor, snapshot, server, issues } = harness([block(1, 'alpha'), block(2, 'beta')], gate.promise)
    clearAll(editor, 'ctrl+a')
    const replacementId = snapshot()[0].id
    await tick(1000)
    expectPost(server.requests, [id(1), id(2)], [createParagraph(replacementId)], null, null)
    editor.commands.insertContent('first')
    await tick(300)
    editor.commands.insertContent(' last')
    await tick(1000)
    expect(server.requests).toHaveLength(1)
    expect(server.maximumActive).toBe(1)
    gate.resolve()
    await tick(0)
    expect(server.requests[1]).toEqual({ method: 'PUT', path: `/blocks/${replacementId}`, body: { ...createParagraph(replacementId, 'first last'), noteId: 'note-1' } })
    expect(server.requests).toHaveLength(2)
    expect(server.maximumActive).toBe(1)
    expect(shape(server.document)).toEqual(shape(snapshot()))
    expect(issues).toEqual([])
  })

  it('applies a middle replacement between external neighbors using REST anchors', async () => {
    const initial = [block(1, 'left'), block(2, 'middle one'), block(3, 'middle two'), block(4, 'right')]
    const { editor, snapshot, server, issues } = harness(initial)
    const from = editor.state.doc.child(0).nodeSize + 1
    const to = from + editor.state.doc.child(1).nodeSize + editor.state.doc.child(2).nodeSize - 2
    expect(editor.commands.setTextSelection({ from, to })).toBe(true)
    expect(editor.commands.deleteSelection()).toBe(true)
    editor.commands.insertContent('replacement')
    await tick(1000)
    const latest = snapshot()
    expect(latest[0].id).toBe(id(1))
    expect(latest.at(-1)?.id).toBe(id(4))
    expectPost(server.requests, [id(2), id(3)], latest.slice(1, -1), id(1), id(4))
    expect(shape(server.document)).toEqual(shape(latest))
    expect(issues).toEqual([])
  })
})
