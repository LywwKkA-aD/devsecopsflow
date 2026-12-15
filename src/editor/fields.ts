/**
 * What the inspector shows for every field of the scene model. Each table is typed over all keys
 * of its model type, so adding a field to `src/model/types.ts` without giving it a control here
 * fails `npm run typecheck`: the editor cannot fall behind the model.
 */
import { NODE_STATE_VALUES, TONE_VALUES } from '../model/validate'
import type { Callout, EdgeDef, Flow, GroupDef, NodeDef, Scene, Step, Tag } from '../model/types'
import { FLOW_KINDS } from '../render/flowKinds'

/** Controls that need more than a plain input; each name has a widget in `inspector.ts` (a test checks that). */
export type CustomEditor =
  | 'component' | 'variant' | 'position' | 'size' | 'sceneLink' | 'nodeRef' | 'waypoints' | 'nodeList' | 'groupList'
  | 'sceneId' | 'stringList' | 'privateNote' | 'gridCell' | 'onCanvas'
  | 'body' | 'callout' | 'show' | 'idList' | 'stateMap' | 'tagMap' | 'labelMap' | 'metrics' | 'flowList'
  | 'flowPath' | 'flowAfter' | 'arrive'

export type Control =
  /** `required`: the key stays when the text is empty (the model wants a string there). */
  | { kind: 'text'; multiline?: boolean; placeholder?: string; required?: boolean }
  | { kind: 'number'; min?: number; max?: number; step?: number; integer?: boolean; placeholder?: string }
  /** `unset` is the label of the choice that removes the key (the model's default). */
  | { kind: 'select'; options: readonly (string | number)[]; unset?: string }
  /** `default` is what a missing key means; `'auto'` offers default / yes / no. */
  | { kind: 'bool'; default: boolean | 'auto' }
  | { kind: 'custom'; editor: CustomEditor }

export interface FieldSpec { label: string; help?: string; control: Control }
export type Fields<T> = Record<keyof Required<T>, FieldSpec>

const text = (label: string, help?: string, placeholder?: string): FieldSpec => ({ label, help, control: { kind: 'text', placeholder } })
const need = (label: string, help?: string, multiline?: boolean): FieldSpec => ({ label, help, control: { kind: 'text', required: true, multiline } })
const custom = (label: string, editor: CustomEditor, help?: string): FieldSpec => ({ label, help, control: { kind: 'custom', editor } })
const select = (label: string, options: readonly (string | number)[], unset?: string, help?: string): FieldSpec =>
  ({ label, help, control: { kind: 'select', options, unset } })

const SIDES = ['top', 'right', 'bottom', 'left'] as const

export const SCENE_FIELDS: Fields<Scene> = {
  id: custom('Id', 'sceneId', 'The scene\'s path under src/scenes and its URL. Changing it moves the file.'),
  title: need('Title'),
  summary: { label: 'Summary', help: 'One line under the title on the index.', control: { kind: 'text', multiline: true } },
  tags: custom('Tags', 'stringList', 'Comma separated.'),
  private: custom('Private', 'privateNote'),
  folder: text('Folder', 'Scenes with the same folder share one card on the index.'),
  order: { label: 'Order', help: 'Place inside the folder, lower first.', control: { kind: 'number', step: 1 } },
  grid: custom('Cell size', 'gridCell', 'Pixels per grid cell (140 when empty).'),
  nodes: custom('Nodes', 'onCanvas'),
  edges: custom('Edges', 'onCanvas'),
  groups: custom('Zones', 'onCanvas'),
  steps: custom('Steps', 'onCanvas'),
}

export const NODE_FIELDS: Fields<NodeDef> = {
  type: custom('Component', 'component'),
  at: custom('Position', 'position', 'Column and row of the top-left cell.'),
  size: custom('Size', 'size', 'Width and height in cells (1 × 1 when empty).'),
  label: text('Label'),
  sublabel: text('Sublabel', 'A second, smaller line. With it the label keeps to one line.'),
  variant: custom('Variant', 'variant'),
  badge: text('Badge', 'Small text on the top-right corner.'),
  stack: { label: 'Stack', help: 'Draw as a pile of N copies.', control: { kind: 'number', min: 1, max: 99, step: 1, integer: true } },
  link: custom('Opens scene', 'sceneLink', 'Clicking the node in the viewer opens that scene.'),
}

export const EDGE_FIELDS: Fields<EdgeDef> = {
  from: custom('From', 'nodeRef'),
  to: custom('To', 'nodeRef'),
  label: text('Label'),
  style: select('Line', ['dashed', 'dotted'], 'solid'),
  weight: select('Weight', [2, 3], '1'),
  dir: select('Arrows', ['back', 'both', 'none'], 'forward'),
  via: custom('Waypoints', 'waypoints', 'Grid cells the line passes through. Double-click the edge to add one, drag to move, double-click a point to remove.'),
  bend: select('Elbow', ['h', 'v'], 'straight', 'h: leave horizontally, v: leave vertically. Ignored when the edge has waypoints.'),
  fromSide: select('Leaves from', SIDES, 'auto'),
  toSide: select('Arrives at', SIDES, 'auto'),
}

export const GROUP_FIELDS: Fields<GroupDef> = {
  label: need('Label'),
  nodes: custom('Nodes', 'nodeList'),
  groups: custom('Zones inside', 'groupList'),
  tone: select('Color', TONE_VALUES.filter((t) => t !== 'neutral'), 'neutral'),
  style: select('Border', ['dashed'], 'solid'),
  hatch: { label: 'Hatched background', control: { kind: 'bool', default: false } },
  link: custom('Opens scene', 'sceneLink', 'Clicking the zone in the viewer opens that scene.'),
}

export const STEP_FIELDS: Fields<Step> = {
  title: need('Title'),
  short: text('Short title', 'Shown in the step list instead of the title.'),
  body: custom('Text', 'body', '**bold**, `code`, [[term]], [[text|id]] links to an element, lines starting with "- " make a list, an empty line starts a paragraph.'),
  callout: custom('Callout', 'callout'),
  show: custom('Shows', 'show', 'Elements that appear in this step and stay.'),
  hide: custom('Hides', 'idList', 'Elements that disappear in this step.'),
  state: custom('States', 'stateMap', 'Node states set in this step; they stay until changed.'),
  tags: custom('Tags', 'tagMap', 'Tag pills set in this step; they replace the element\'s earlier tags.'),
  labels: custom('Label overrides', 'labelMap'),
  metrics: custom('Metrics', 'metrics', 'Numbers in the side panel; they stay until changed.'),
  flows: custom('Flows (run together)', 'flowList'),
  sequence: custom('Sequence (one after another)', 'flowList'),
  repeat: { label: 'Replay when finished', control: { kind: 'bool', default: true } },
  duration: { label: 'Autoplay seconds', help: 'How long autoplay stays on this step (computed when empty).', control: { kind: 'number', min: 0, step: 0.5 } },
  focus: custom('Camera focus', 'idList', 'The camera zooms to these elements. Empty: the whole scene.'),
}

export const FLOW_FIELDS: Fields<Flow> = {
  id: text('Id', 'A name other flows can wait for with "after".'),
  path: custom('Path', 'flowPath', 'Nodes the packet visits; neighbours must be joined by an edge.'),
  kind: select('Kind', (Object.keys(FLOW_KINDS) as string[]).filter((k) => k !== 'req'), 'req'),
  label: text('Label', 'Text carried by the packet.'),
  color: select('Color', TONE_VALUES, 'by kind'),
  bounce: { label: 'There and back', control: { kind: 'bool', default: false } },
  loop: { label: 'Repeat forever', control: { kind: 'bool', default: 'auto' } },
  count: { label: 'Packets', help: 'Send exactly this many.', control: { kind: 'number', min: 1, max: 500, step: 1, integer: true } },
  rate: { label: 'Per second', control: { kind: 'number', min: 0.1, max: 20, step: 0.1, placeholder: '1' } },
  delay: { label: 'Delay, s', control: { kind: 'number', min: 0, step: 0.1, placeholder: '0' } },
  after: custom('Starts after', 'flowAfter', 'Wait until that flow arrives.'),
  on: custom('On arrival', 'arrive', 'Changes applied when the first packet arrives.'),
}

export const CALLOUT_FIELDS: Fields<Callout> = {
  kind: select('Kind', ['tip', 'insight', 'warn', 'danger']),
  text: need('Text', undefined, true),
}

export const TAG_FIELDS: Fields<Tag> = {
  text: need('Text'),
  tone: select('Color', TONE_VALUES.filter((t) => t !== 'neutral'), 'neutral'),
}

export const STATE_OPTIONS = NODE_STATE_VALUES

/** Every table, for tests and docs. */
export const ALL_FIELDS = {
  scene: SCENE_FIELDS, node: NODE_FIELDS, edge: EDGE_FIELDS, group: GROUP_FIELDS, step: STEP_FIELDS, flow: FLOW_FIELDS,
  callout: CALLOUT_FIELDS, tag: TAG_FIELDS,
} as const
