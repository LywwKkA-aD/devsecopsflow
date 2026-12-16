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
  /**
   * `unset` is the label of the choice that removes the key (the model's default). `default` is that
   * default as a value, when it has one: a scene that writes it out shows the `unset` choice, not
   * a second one that looks the same. `names` gives a choice a friendlier caption; `swatch` shows
   * the choices as colors (the values are tones).
   */
  | { kind: 'select'; options: readonly (string | number)[]; unset?: string; default?: string | number; names?: Record<string, string>; swatch?: boolean }
  /** `default` is what a missing key means; `'auto'` offers default / yes / no. */
  | { kind: 'bool'; default: boolean | 'auto' }
  | { kind: 'custom'; editor: CustomEditor }

/**
 * `basic` fields are what the panel shows first; the others wait under "More options". Keep the
 * basic ones few: they are what a person changes nearly every time.
 *
 * The order of a table is the order on screen, so under "More options" the fields go from the
 * ones scenes use most to the ones they hardly ever use, top to bottom. Put a new field where it
 * belongs in that order, not at the end.
 */
export interface FieldSpec { label: string; help?: string; basic?: boolean; control: Control }
export type Fields<T> = Record<keyof Required<T>, FieldSpec>

const text = (label: string, help?: string, placeholder?: string): FieldSpec => ({ label, help, control: { kind: 'text', placeholder } })
const need = (label: string, help?: string, multiline?: boolean): FieldSpec => ({ label, help, control: { kind: 'text', required: true, multiline } })
const custom = (label: string, editor: CustomEditor, help?: string): FieldSpec => ({ label, help, control: { kind: 'custom', editor } })
const select = (label: string, options: readonly (string | number)[], unset?: string, help?: string, names?: Record<string, string>): FieldSpec =>
  ({ label, help, control: { kind: 'select', options, unset, names } })
const basic = (spec: FieldSpec): FieldSpec => ({ ...spec, basic: true })
/** `spec` (a select) with the value a missing key stands for. */
const defaults = (spec: FieldSpec, value: string | number): FieldSpec =>
  (spec.control.kind === 'select' ? { ...spec, control: { ...spec.control, default: value } } : spec)

const SIDES = ['top', 'right', 'bottom', 'left'] as const
const COLORS = TONE_VALUES.filter((t) => t !== 'neutral')
const color = (label: string, unset: string): FieldSpec => ({ label, control: { kind: 'select', options: COLORS, unset, default: 'neutral', swatch: true } })

export const SCENE_FIELDS: Fields<Scene> = {
  title: basic(need('Name of the scene')),
  summary: basic({ label: 'Short description', help: 'One line under the name in the list of scenes.', control: { kind: 'text', multiline: true } }),
  tags: custom('Tags', 'stringList', 'Comma separated.'),
  folder: text('Folder', 'Scenes with the same folder share one card in the list of scenes.'),
  order: { label: 'Order', help: 'Place inside the folder, lower first.', control: { kind: 'number', step: 1 } },
  id: custom('File name (id)', 'sceneId', 'The scene\'s path under src/scenes and its address. Changing it moves the file.'),
  private: custom('Private', 'privateNote'),
  grid: custom('Cell size', 'gridCell', 'Pixels per grid cell (140 when empty).'),
  nodes: custom('Blocks', 'onCanvas'),
  edges: custom('Arrows', 'onCanvas'),
  groups: custom('Zones', 'onCanvas'),
  steps: custom('Steps', 'onCanvas'),
}

export const NODE_FIELDS: Fields<NodeDef> = {
  label: basic(text('Name')),
  sublabel: basic(text('Small text under the name')),
  type: basic(custom('Picture', 'component')),
  size: custom('Size', 'size', 'Width and height in cells (1 × 1 when empty). Dragging the corner changes it.'),
  link: custom('Opens another scene', 'sceneLink', 'Clicking the block in the viewer opens that scene.'),
  stack: { label: 'Pile of copies', help: 'Draw it as a pile of this many.', control: { kind: 'number', min: 1, max: 99, step: 1, integer: true } },
  variant: custom('Variant of the picture', 'variant'),
  badge: text('Corner label', 'Small text on the top-right corner.'),
  at: custom('Position', 'position', 'Column and row of the top-left cell. Dragging the block changes it.'),
}

export const EDGE_FIELDS: Fields<EdgeDef> = {
  label: basic(text('Text on the arrow')),
  style: basic(defaults(select('Line', ['dashed', 'dotted'], 'solid'), 'solid')),
  dir: basic(defaults(select('Arrowheads', ['back', 'both', 'none'], 'one way', undefined, { back: 'backwards', both: 'both ways', none: 'none' }), 'forward')),
  bend: select('Corner', ['h', 'v'], 'straight', 'h: leave sideways, v: leave up or down. Ignored when the arrow has bend points.', { h: 'sideways first', v: 'up or down first' }),
  via: custom('Bend points', 'waypoints', 'Grid cells the line passes through. Double-click the arrow to add one, drag to move, double-click a point to remove.'),
  weight: defaults(select('Thickness', [2, 3], '1'), 1),
  from: custom('Starts at', 'nodeRef'),
  to: custom('Ends at', 'nodeRef'),
  fromSide: select('Leaves from', SIDES, 'auto'),
  toSide: select('Arrives at', SIDES, 'auto'),
}

export const GROUP_FIELDS: Fields<GroupDef> = {
  label: basic(need('Name')),
  tone: basic(color('Color', 'plain')),
  style: basic(defaults(select('Border', ['dashed'], 'solid'), 'solid')),
  nodes: custom('Blocks inside', 'nodeList'),
  groups: custom('Zones inside', 'groupList'),
  link: custom('Opens another scene', 'sceneLink', 'Clicking the zone in the viewer opens that scene.'),
  hatch: { label: 'Striped background', control: { kind: 'bool', default: false } },
}

export const STEP_FIELDS: Fields<Step> = {
  title: basic(need('Title')),
  body: basic(custom('What happens', 'body', 'The text the viewer shows next to the picture. An empty line starts a new paragraph.')),
  flows: basic(custom('Movement', 'flowList', 'Dots that travel along the arrows while this step is on screen.')),
  short: text('Short title', 'Shown in the step list instead of the title.'),
  callout: custom('Highlighted note', 'callout'),
  sequence: custom('Movement, one after another', 'flowList', 'These wait for each other; the ones above all start at once.'),
  focus: custom('Zoom in on', 'idList', 'The camera moves to these. Empty: the whole picture.'),
  metrics: custom('Numbers in the side panel', 'metrics', 'They stay until changed.'),
  state: custom('Status changes', 'stateMap', 'Statuses set in this step; they stay until changed.'),
  tags: custom('Tags', 'tagMap', 'Tag pills set in this step; they replace earlier tags of the same thing.'),
  show: custom('Appears in this step', 'show', 'What appears in this step and stays. "Show or hide things" above edits this list by clicking.'),
  hide: custom('Disappears in this step', 'idList'),
  labels: custom('New names from this step', 'labelMap'),
  repeat: { label: 'Play the movement again when it ends', control: { kind: 'bool', default: true } },
  duration: { label: 'Autoplay seconds', help: 'How long autoplay stays on this step (worked out when empty).', control: { kind: 'number', min: 0, step: 0.5 } },
}

export const FLOW_FIELDS: Fields<Flow> = {
  path: basic(custom('Route', 'flowPath', 'The blocks the dot visits; neighbours must be joined by an arrow.')),
  kind: basic(defaults(select('What travels', (Object.keys(FLOW_KINDS) as string[]).filter((k) => k !== 'req'), 'req (request)', undefined, { res: 'res (answer)' }), 'req')),
  label: basic(text('Text on the dot')),
  rate: { label: 'Dots per second', control: { kind: 'number', min: 0.1, max: 20, step: 0.1, placeholder: '1' } },
  on: custom('When it arrives', 'arrive', 'Changes made when the first dot arrives.'),
  delay: { label: 'Wait before starting, s', control: { kind: 'number', min: 0, step: 0.1, placeholder: '0' } },
  bounce: { label: 'There and back', control: { kind: 'bool', default: false } },
  loop: { label: 'Repeat forever', control: { kind: 'bool', default: 'auto' } },
  count: { label: 'How many dots', help: 'Send exactly this many.', control: { kind: 'number', min: 1, max: 500, step: 1, integer: true } },
  color: { label: 'Color', control: { kind: 'select', options: TONE_VALUES, unset: 'by kind', swatch: true } },
  id: text('Name of this movement', 'Other movements can wait for it with "Starts after".'),
  after: custom('Starts after', 'flowAfter', 'Wait until that movement arrives.'),
}

export const CALLOUT_FIELDS: Fields<Callout> = {
  kind: select('Kind', ['tip', 'insight', 'warn', 'danger']),
  text: need('Text', undefined, true),
}

export const TAG_FIELDS: Fields<Tag> = {
  text: need('Text'),
  tone: defaults(select('Color', COLORS, 'neutral'), 'neutral'),
}

export const STATE_OPTIONS = NODE_STATE_VALUES

/** Every table, for tests and docs. */
export const ALL_FIELDS = {
  scene: SCENE_FIELDS, node: NODE_FIELDS, edge: EDGE_FIELDS, group: GROUP_FIELDS, step: STEP_FIELDS, flow: FLOW_FIELDS,
  callout: CALLOUT_FIELDS, tag: TAG_FIELDS,
} as const
