import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ApiResponse } from '../../src/editor/api'
import { SAVE_DELAY_MS, Store, type SaveHost } from '../../src/editor/store'
import type { Scene } from '../../src/model/types'

const scene = (): Scene => ({
  id: 't', title: 'T',
  nodes: { a: { type: 'box', at: [0, 0] }, b: { type: 'box', at: [2, 0] } },
  edges: { ab: { from: 'a', to: 'b' } },
  steps: [{ title: 'One', show: '*' }, { title: 'Two' }],
})
const titled = (s: Scene, title: string): Scene => ({ ...s, title })

function setup(answers: ApiResponse[] = []) {
  const calls: Record<string, unknown>[] = []
  const asked: string[] = []
  const host: SaveHost & { flatten: boolean; rewrite: boolean; conflict: 'overwrite' | 'reload'; renamedTo: string | null; reloads: number } = {
    flatten: true, rewrite: true, conflict: 'overwrite', renamedTo: null, reloads: 0,
    save: async (payload) => {
      calls.push(payload)
      return answers.shift() ?? { status: 200, body: { id: (payload.scene as Scene).id, hash: `h${calls.length}`, flattened: [], moved: false } }
    },
    confirmFlatten: async (paths) => { asked.push(`flatten:${paths.join(',')}`); return host.flatten },
    confirmRewrite: async (reason) => { asked.push(`rewrite:${reason}`); return host.rewrite },
    resolveConflict: async () => { asked.push('conflict'); return host.conflict },
    reload: async () => { host.reloads++ },
    renamed: (id) => { host.renamedTo = id },
  }
  const store = new Store(scene(), 0, 'h0', host)
  return { store, host, calls, asked }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe('history', () => {
  it('undoes and redoes whole scenes, with the step and selection of the time', () => {
    const { store } = setup()
    const first = store.scene
    store.select(['a'])
    store.commit(titled(first, 'X'), { step: 1, select: ['b'] })
    expect([store.scene.title, store.step, store.selection]).toEqual(['X', 1, ['b']])
    expect(store.canUndo).toBe(true)
    store.undo()
    expect([store.scene, store.step, store.selection]).toEqual([first, 0, ['a']])
    expect(store.canUndo).toBe(false)
    store.redo()
    expect([store.scene.title, store.step, store.selection]).toEqual(['X', 1, ['b']])
    expect(store.canRedo).toBe(false)
  })

  it('merges commits with the same merge key into one undo step', () => {
    const { store } = setup()
    const first = store.scene
    store.commit(titled(first, 'A'), { merge: 'title' })
    store.commit(titled(first, 'AB'), { merge: 'title' })
    store.commit(titled(first, 'ABC'), { merge: 'title' })
    store.undo()
    expect(store.scene).toBe(first)
  })

  it('does not merge different keys, or the same key after a pause', () => {
    const { store } = setup()
    const first = store.scene
    store.commit(titled(first, 'A'), { merge: 'title' })
    store.commit({ ...store.scene, summary: 's' }, { merge: 'summary' })
    store.undo()
    expect(store.scene.title).toBe('A')
    store.commit(titled(first, 'B'), { merge: 'title' })
    vi.advanceTimersByTime(5000)
    store.commit(titled(first, 'BC'), { merge: 'title' })
    store.undo()
    expect(store.scene.title).toBe('B')
  })

  it('drops the redo branch on a new commit and ignores a commit that changes nothing', () => {
    const { store } = setup()
    const first = store.scene
    store.commit(titled(first, 'A'))
    store.undo()
    store.commit(titled(first, 'B'))
    expect(store.canRedo).toBe(false)
    store.undo()
    store.commit(first)
    expect(store.canUndo).toBe(false)
  })

  it('previews a drag without history and commits it as one step', () => {
    const { store, calls } = setup()
    const first = store.scene
    const seen: boolean[] = []
    store.on((c) => { if (c.scene) seen.push(c.transient === true) })
    store.preview(titled(first, 'drag 1'))
    store.preview(titled(first, 'drag 2'))
    expect(store.canUndo).toBe(false)
    store.cancelPreview()
    expect(store.scene).toBe(first)
    store.preview(titled(first, 'drag 3'))
    store.commit(titled(first, 'dropped'))
    expect(seen).toEqual([true, true, false, true, false])
    store.undo()
    expect(store.scene).toBe(first)
    expect(calls).toHaveLength(0)
  })

  it('keeps the step and the selection inside the scene', () => {
    const { store } = setup()
    store.setStep(9)
    expect(store.step).toBe(1)
    store.select(['a', 'nope', 'a', 'ab'])
    expect(store.selection).toEqual(['a', 'ab'])
    const { b: _b, ...nodes } = store.scene.nodes
    store.commit({ ...store.scene, nodes, edges: {}, steps: [store.scene.steps[0]] })
    expect([store.step, store.selection]).toEqual([0, ['a']])
  })
})

describe('saving', () => {
  it('saves a while after the last change, once', async () => {
    const { store, calls } = setup()
    store.commit(titled(store.scene, 'A'))
    expect(store.status.kind).toBe('dirty')
    vi.advanceTimersByTime(SAVE_DELAY_MS - 1)
    store.commit(titled(store.scene, 'AB'))
    vi.advanceTimersByTime(SAVE_DELAY_MS - 1)
    expect(calls).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(2)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ id: 't', baseHash: 'h0' })
    expect((calls[0].scene as Scene).title).toBe('AB')
    expect(store.status.kind).toBe('saved')
    expect(store.wrote).toBe(true)
    store.commit(titled(store.scene, 'ABC'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(calls[1]).toMatchObject({ baseHash: 'h1' })
  })

  it('is saved again when undo comes back to what is on disk', async () => {
    const { store, calls } = setup()
    store.commit(titled(store.scene, 'A'))
    store.undo()
    expect(store.status.kind).toBe('saved')
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS * 2)
    expect(calls).toHaveLength(0)
  })

  it('asks before turning code into data, and repeats the save with the answer', async () => {
    const { store, calls, asked } = setup([{ status: 409, body: { error: 'x', needsConfirm: { flattened: ['nodes.a.at'] } } }])
    store.commit(titled(store.scene, 'A'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(asked).toEqual(['flatten:nodes.a.at'])
    expect(calls).toHaveLength(2)
    expect(calls[1]).toMatchObject({ confirm: true })
    expect(store.status.kind).toBe('saved')
  })

  it('stays unsaved after a "no", and does not ask again until saved by hand', async () => {
    const answers = [
      { status: 409, body: { error: 'x', needsConfirm: { flattened: ['nodes.a.at'] } } },
      { status: 409, body: { error: 'x', needsConfirm: { flattened: ['nodes.a.at'] } } },
    ]
    const { store, host, calls, asked } = setup(answers)
    host.flatten = false
    store.commit(titled(store.scene, 'A'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(store.status.kind).toBe('blocked')
    store.commit(titled(store.scene, 'AB'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS * 3)
    expect(calls).toHaveLength(1)
    host.flatten = true
    await store.save()
    expect(asked).toHaveLength(2)
    expect(calls[2]).toMatchObject({ confirm: true })
    expect(store.status.kind).toBe('saved')
  })

  it('offers a full rewrite when the file cannot be patched', async () => {
    const { store, calls, asked } = setup([{ status: 409, body: { error: 'x', needsConfirm: { rewrite: true, reason: 'not defineScene' } } }])
    store.commit(titled(store.scene, 'A'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(asked).toEqual(['rewrite:not defineScene'])
    expect(calls[1]).toMatchObject({ rewrite: true })
    expect(store.status.kind).toBe('saved')
  })

  it('on a conflict overwrites with the new hash, or reloads', async () => {
    const one = setup([{ status: 409, body: { error: 'x', conflict: true, hash: 'disk' } }])
    one.store.commit(titled(one.store.scene, 'A'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(one.asked).toEqual(['conflict'])
    expect(one.calls[1]).toMatchObject({ baseHash: 'disk' })
    expect(one.store.status.kind).toBe('saved')

    const two = setup([{ status: 409, body: { error: 'x', conflict: true, hash: 'disk' } }])
    two.host.conflict = 'reload'
    two.store.commit(titled(two.store.scene, 'A'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(two.calls).toHaveLength(1)
    expect(two.host.reloads).toBe(1)
  })

  it('reports an error and saves again on the next change', async () => {
    const { store, calls } = setup([{ status: 500, body: { error: 'disk full' } }])
    store.commit(titled(store.scene, 'A'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(store.status).toEqual({ kind: 'error', message: 'disk full' })
    store.commit(titled(store.scene, 'AB'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(calls).toHaveLength(2)
    expect(store.status.kind).toBe('saved')
  })

  it('follows a renamed scene to its new file', async () => {
    const { store, host, calls } = setup()
    store.commit({ ...store.scene, id: 'moved' })
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect([store.fileId, host.renamedTo]).toEqual(['moved', 'moved'])
    store.commit(titled(store.scene, 'A'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(calls[1]).toMatchObject({ id: 'moved' })
  })

  it('saves what changed while a save was in flight', async () => {
    const { store, calls } = setup()
    store.commit(titled(store.scene, 'A'))
    vi.advanceTimersByTime(SAVE_DELAY_MS)
    store.commit(titled(store.scene, 'AB'))
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS * 3)
    expect(calls.map((c) => (c.scene as Scene).title)).toEqual(['A', 'AB'])
    expect(store.status.kind).toBe('saved')
  })

  it('sends a last save on close, and nothing after abandon', async () => {
    const one = setup()
    one.store.commit(titled(one.store.scene, 'A'))
    one.store.close()
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
    expect(one.calls).toHaveLength(1)

    const two = setup()
    two.store.commit(titled(two.store.scene, 'A'))
    two.store.abandon()
    two.store.close()
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS * 2)
    expect(two.calls).toHaveLength(0)
  })

  it('reset takes a scene from disk and forgets the history', () => {
    const { store } = setup()
    store.commit(titled(store.scene, 'A'))
    const disk = titled(scene(), 'Disk')
    store.reset(disk, 'h9')
    expect([store.scene, store.canUndo, store.canRedo, store.status.kind]).toEqual([disk, false, false, 'saved'])
  })
})
