export type GridPos = [number, number] // [col, row], fractions allowed
export type Side = 'top' | 'right' | 'bottom' | 'left'
export type Tone = 'neutral' | 'blue' | 'green' | 'amber' | 'red' | 'violet' | 'teal' | 'orange'
export type NodeState = 'ok' | 'busy' | 'warn' | 'error' | 'off' | 'focus' | 'queued' | 'running'
  | 'done' | 'failed' | 'degraded' | 'locked' | 'planned' | 'legacy'
export type FlowKind = 'req' | 'res' | 'data' | 'ping' | 'event' | 'secret' | 'alert' | 'attack'
  | 'blocked' | 'email' | 'metric' | 'log' | 'git' | 'image' | 'deploy' | 'approval' | 'token'
  | 'query' | 'retry'
export interface Tag { text: string; tone?: Tone }
export interface NodeDef { type: string; at: GridPos; size?: [number, number]; label?: string;
  sublabel?: string; variant?: string; badge?: string; stack?: number; link?: string }
export interface EdgeDef { from: string; to: string; label?: string; style?: 'solid' | 'dashed' | 'dotted';
  weight?: 1 | 2 | 3; dir?: 'forward' | 'back' | 'both' | 'none'; via?: GridPos[]; bend?: 'h' | 'v';
  fromSide?: Side; toSide?: Side }
export interface GroupDef { label: string; nodes?: string[]; groups?: string[]; tone?: Tone;
  style?: 'solid' | 'dashed'; hatch?: boolean; link?: string }
export interface Effects { state?: Record<string, NodeState | null>; tags?: Record<string, Tag[] | null>;
  labels?: Record<string, string> }
export interface Flow { id?: string; path: string[]; kind?: FlowKind; label?: string; bounce?: boolean;
  loop?: boolean; rate?: number; count?: number; color?: Tone; delay?: number; after?: string;
  on?: { arrive?: Effects } }
export interface Callout { kind: 'tip' | 'insight' | 'warn' | 'danger'; text: string }
export interface Step extends Effects { title: string; short?: string; body?: string | string[];
  callout?: Callout; show?: string[] | '*'; hide?: string[]; flows?: Flow[]; sequence?: Flow[];
  repeat?: boolean; duration?: number; metrics?: Record<string, string | number | null>; focus?: string[] }
export interface Scene { id: string; title: string; summary?: string; tags?: string[]; private?: boolean;
  /** Index page section; scenes without one are listed first. `order` sorts inside it, then id. */
  folder?: string; order?: number;
  grid?: { cell?: number }; nodes: Record<string, NodeDef>; edges?: Record<string, EdgeDef>;
  groups?: Record<string, GroupDef>; steps: Step[] }
export interface Hop { edgeId: string; reversed: boolean }
export interface ResolvedFlow { id: string; hops: Hop[]; kind: FlowKind; label?: string; bounce: boolean;
  loop: boolean; rate: number; count: number | null; color?: Tone; delay: number; after?: string;
  seqIndex?: number; arrive?: Effects }
/** Node states, tags and label overrides: the part of a step's look that effects change. */
export interface Picture { state: Record<string, NodeState>; tags: Record<string, Tag[]>; labels: Record<string, string> }
/**
 * One step, resolved. `state`/`tags`/`labels` are the final picture (all `on.arrive` effects
 * applied: what a jump or deep link shows, and what the next step builds on); `entry` is the
 * picture before any packet arrives.
 */
export interface Snapshot extends Picture { index: number; step: Step; visible: Set<string>; entry: Picture;
  metrics: Record<string, string | number>; flows: ResolvedFlow[]; hasTimeline: boolean; repeat: boolean }
export type Route = { page: 'index' } | { page: 'gallery' } | { page: 'folder'; name: string }
  | { page: 'scene'; id: string; step: number }
  /** The editor of a scene; served by the dev server only. */
  | { page: 'edit'; id: string; step: number }
