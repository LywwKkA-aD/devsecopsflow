import type { Callout, EdgeDef, Effects, Flow, GroupDef, NodeDef, Scene, Step, Tag } from './types'

/** A list of every key of `T`; leaving one out is a type error, so the lists follow the model. */
const keys = <T>() => <const K extends readonly (keyof T)[]>(list: K & ([keyof T] extends [K[number]] ? unknown : never)): K => list

/** The order keys are written in, per model type: what scene files look like and what the editor writes. */
export const SCENE_KEYS = keys<Scene>()(['id', 'title', 'summary', 'tags', 'private', 'folder', 'order', 'grid', 'nodes', 'edges', 'groups', 'steps'])
export const NODE_KEYS = keys<NodeDef>()(['type', 'at', 'size', 'label', 'sublabel', 'variant', 'badge', 'stack', 'link'])
export const EDGE_KEYS = keys<EdgeDef>()(['from', 'to', 'label', 'style', 'weight', 'dir', 'via', 'bend', 'fromSide', 'toSide'])
export const GROUP_KEYS = keys<GroupDef>()(['label', 'nodes', 'groups', 'tone', 'style', 'hatch', 'link'])
export const STEP_KEYS = keys<Step>()(['title', 'short', 'body', 'callout', 'show', 'hide', 'state', 'tags', 'labels', 'metrics', 'flows',
  'sequence', 'repeat', 'duration', 'focus'])
export const FLOW_KEYS = keys<Flow>()(['id', 'path', 'kind', 'label', 'color', 'bounce', 'loop', 'count', 'rate', 'delay', 'after', 'on'])
export const CALLOUT_KEYS = keys<Callout>()(['kind', 'text'])
export const TAG_KEYS = keys<Tag>()(['text', 'tone'])
export const GRID_KEYS = keys<NonNullable<Scene['grid']>>()(['cell'])
export const ARRIVE_KEYS = keys<NonNullable<Flow['on']>>()(['arrive'])
export const EFFECT_KEYS = keys<Effects>()(['state', 'tags', 'labels'])

/** `obj` with its keys in `order` (then any others), without keys whose value is undefined. */
export function orderKeys<T extends object>(obj: T, order: readonly PropertyKey[]): T {
  const src = obj as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of order) if (typeof k === 'string' && Object.hasOwn(src, k) && src[k] !== undefined) out[k] = src[k]
  for (const k of Object.keys(src)) if (!Object.hasOwn(out, k) && src[k] !== undefined) out[k] = src[k]
  return out as T
}
