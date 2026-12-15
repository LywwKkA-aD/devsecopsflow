/** The editor's state: the scene being edited, the step and selection, undo history, and saving. */
import { allIds } from '../model/resolve'
import type { Scene } from '../model/types'
import type { ApiResponse } from './api'

export interface Change { scene?: boolean; step?: boolean; selection?: boolean; status?: boolean; transient?: boolean }
export type SaveStatus =
  | { kind: 'saved' } | { kind: 'dirty' } | { kind: 'saving' }
  | { kind: 'error'; message: string } | { kind: 'blocked'; message: string }

interface Entry { scene: Scene; step: number; selection: string[] }

/** Commits with the same merge key closer together than this are one undo step (typing, nudging). */
const MERGE_MS = 1500
const HISTORY = 200
/** Quiet time after the last change before saving. */
export const SAVE_DELAY_MS = 500

/** What saving needs from the outside: the server call, and the questions only a person can answer. */
export interface SaveHost {
  save(payload: Record<string, unknown>, keepalive: boolean): Promise<ApiResponse>
  /** Code-generated parts would become plain data: go on? */
  confirmFlatten(paths: string[]): Promise<boolean>
  /** The file cannot be patched: rewrite it whole? */
  confirmRewrite(reason: string): Promise<boolean>
  /** The file changed on disk: 'overwrite' it with the editor's scene, or 'reload' it. */
  resolveConflict(): Promise<'overwrite' | 'reload'>
  /** Reload the scene from disk (after a conflict). */
  reload(): Promise<void>
  /** The scene was saved under a new id (its file moved). */
  renamed(id: string): void
}

export class Store {
  scene: Scene
  step: number
  selection: string[] = []
  status: SaveStatus = { kind: 'saved' }
  /** The id the file currently has on disk (differs from `scene.id` until a rename is saved). */
  fileId: string
  /** Whether anything was written during this session. */
  wrote = false

  private past: Entry[] = []
  private future: Entry[] = []
  private mergeKey: string | null = null
  private mergeAt = 0
  private dragBase: Scene | null = null
  private listeners = new Set<(c: Change) => void>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private saving = false
  private saved: Scene
  private stopped = false

  constructor(scene: Scene, step: number, private hash: string, private readonly host: SaveHost) {
    this.scene = scene
    this.saved = scene
    this.fileId = scene.id
    this.step = Math.min(Math.max(0, step), scene.steps.length - 1)
  }

  on(fn: (c: Change) => void): () => void {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  private emit(c: Change): void {
    for (const fn of [...this.listeners]) fn(c)
  }

  get canUndo(): boolean { return this.past.length > 0 }
  get canRedo(): boolean { return this.future.length > 0 }

  /**
   * Make `next` the scene. One undo step, unless `merge` names the same edit as the previous
   * commit (so typing a label is one undo, not one per letter).
   */
  commit(next: Scene, opts: { merge?: string; select?: string[]; step?: number } = {}): void {
    const base = this.dragBase ?? this.scene
    this.dragBase = null
    const changed = next !== base
    if (changed) {
      const now = Date.now()
      const merges = opts.merge !== undefined && opts.merge === this.mergeKey && now - this.mergeAt < MERGE_MS
      if (!merges) {
        this.past.push({ scene: base, step: this.step, selection: this.selection })
        if (this.past.length > HISTORY) this.past.shift()
      }
      this.mergeKey = opts.merge ?? null
      this.mergeAt = now
      this.future = []
      this.scene = next
    } else {
      this.scene = base
    }
    this.settle(opts.select, opts.step)
    this.emit({ scene: true, step: true, selection: true })
    if (changed) this.schedule()
  }

  /** Show `next` while a drag is in progress: no history, no saving. `commit` or `cancelPreview` ends it. */
  preview(next: Scene): void {
    this.dragBase ??= this.scene
    this.scene = next
    this.emit({ scene: true, transient: true })
  }
  cancelPreview(): void {
    if (!this.dragBase) return
    this.scene = this.dragBase
    this.dragBase = null
    this.emit({ scene: true })
  }

  undo(): void { this.travel(this.past, this.future) }
  redo(): void { this.travel(this.future, this.past) }
  private travel(from: Entry[], to: Entry[]): void {
    const entry = from.pop()
    if (!entry) return
    to.push({ scene: this.scene, step: this.step, selection: this.selection })
    this.scene = entry.scene
    this.mergeKey = null
    this.settle(entry.selection, entry.step)
    this.emit({ scene: true, step: true, selection: true })
    this.schedule()
  }

  select(ids: string[]): void {
    const known = allIds(this.scene)
    const next = [...new Set(ids)].filter((id) => known.has(id))
    if (next.length === this.selection.length && next.every((id, i) => id === this.selection[i])) return
    this.selection = next
    this.emit({ selection: true })
  }

  setStep(i: number): void {
    const next = Math.min(Math.max(0, i), this.scene.steps.length - 1)
    if (next === this.step) return
    this.step = next
    this.mergeKey = null
    this.emit({ step: true })
  }

  /** Replace everything with a scene loaded from disk (history is dropped). */
  reset(scene: Scene, hash: string): void {
    this.scene = scene
    this.saved = scene
    this.fileId = scene.id
    this.hash = hash
    this.past = []
    this.future = []
    this.dragBase = null
    this.settle(this.selection, this.step)
    this.setStatus({ kind: 'saved' })
    this.emit({ scene: true, step: true, selection: true })
  }

  private settle(selection: string[] | undefined, step: number | undefined): void {
    if (step !== undefined) this.step = step
    this.step = Math.min(Math.max(0, this.step), this.scene.steps.length - 1)
    const known = allIds(this.scene)
    this.selection = (selection ?? this.selection).filter((id) => known.has(id))
  }

  // ---- saving ----------------------------------------------------------------------------------------

  private setStatus(s: SaveStatus): void {
    this.status = s
    this.emit({ status: true })
  }

  private schedule(): void {
    if (this.stopped) return
    if (this.scene === this.saved) return this.setStatus({ kind: 'saved' })
    // The person said no to the only way this could be saved: wait for them to save by hand (or undo).
    if (this.status.kind === 'blocked') return
    this.setStatus({ kind: 'dirty' })
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.save(), SAVE_DELAY_MS)
  }

  /** Save now if there is anything to save. `keepalive` lets the request outlive the page. */
  async save(keepalive = false): Promise<void> {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (this.saving || this.scene === this.saved) return
    this.saving = true
    const sent = this.scene
    this.setStatus({ kind: 'saving' })
    let extra: Record<string, unknown> = {}
    try {
      for (;;) {
        const res = await this.host.save({ id: this.fileId, scene: sent, baseHash: this.hash, ...extra }, keepalive)
        if (res.status === 200) {
          this.hash = String(res.body.hash)
          this.saved = sent
          this.wrote = true
          if (res.body.id !== this.fileId) {
            this.fileId = String(res.body.id)
            this.host.renamed(this.fileId)
          }
          break
        }
        const needs = res.body.needsConfirm as { flattened?: string[]; rewrite?: boolean; reason?: string } | undefined
        if (res.status === 409 && res.body.conflict) {
          if ((await this.host.resolveConflict()) === 'reload') {
            this.saving = false
            await this.host.reload()
            return
          }
          this.hash = String(res.body.hash)
        } else if (res.status === 409 && needs?.flattened) {
          if (!(await this.host.confirmFlatten(needs.flattened))) return this.block('Not saved: the change touches a part produced by code. Undo it, or save again and accept the rewrite.')
          extra = { ...extra, confirm: true }
        } else if (res.status === 409 && needs?.rewrite) {
          if (!(await this.host.confirmRewrite(needs.reason ?? String(res.body.error)))) return this.block('Not saved: the file can only be saved by rewriting it.')
          extra = { ...extra, rewrite: true }
        } else {
          this.saving = false
          return this.setStatus({ kind: 'error', message: String(res.body.error ?? `the server answered ${res.status}`) })
        }
      }
    } catch (e) {
      this.saving = false
      return this.setStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
    }
    this.saving = false
    if (this.scene === this.saved) this.setStatus({ kind: 'saved' })
    else this.schedule()
  }

  private block(message: string): void {
    this.saving = false
    this.setStatus({ kind: 'blocked', message })
  }

  /** Stop for good without saving: the file is gone (the scene was deleted). */
  abandon(): void {
    this.saved = this.scene
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
  }

  /** Stop saving (the editor is closing); a last save goes out if something is unsaved. */
  close(): void {
    if (this.scene !== this.saved && !this.saving) void this.save(true)
    this.stopped = true
    if (this.timer) clearTimeout(this.timer)
  }
}
