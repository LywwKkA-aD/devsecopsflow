/** Calls to the dev server's editor endpoints (`server/editorPlugin.ts`). */
import type { Scene } from '../model/types'

const token = (): string | null => document.querySelector<HTMLMetaElement>('meta[name="editor-token"]')?.content ?? null

/** Whether this page can edit scene files: a dev server with the editor plugin gave it a token. */
export const editorAvailable = (): boolean => token() !== null

export interface ApiResponse { status: number; body: Record<string, unknown> }

export async function call(action: string, payload: Record<string, unknown>, opts: { keepalive?: boolean } = {}): Promise<ApiResponse> {
  try {
    const res = await fetch(`/__editor/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-editor-token': token() ?? '' },
      body: JSON.stringify(payload),
      keepalive: opts.keepalive,
    })
    let body: Record<string, unknown> = {}
    try {
      body = (await res.json()) as Record<string, unknown>
    } catch { /* not JSON: the status says enough */ }
    return { status: res.status, body }
  } catch (e) {
    return { status: 0, body: { error: e instanceof Error ? e.message : 'the dev server did not answer' } }
  }
}

export interface LoadedScene { id: string; scene: Scene; hash: string; file: string }
