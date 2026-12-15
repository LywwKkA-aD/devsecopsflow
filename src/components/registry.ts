import type { NodeDef } from '../model/types'
import type { Sketch } from '../render/sketch'
import { CATALOG, type Category } from './catalog'

export type { Category } from './catalog'

/** Height in px of the label band at the bottom of every node rect (not part of the shape area). */
export const LABEL_BAND = 24

/** Local-coordinate size of a component's shape area: node rect minus the label band. */
export interface ShapeBox { w: number; h: number }

export interface ComponentDef {
  category: Category
  /**
   * Draws the shape in local coords `0..box.w`, `0..box.h`, only through Sketch primitives.
   * Draw optional/variant parts (variants, badges, conditional details) via `s.sub('name')` so
   * they get their own seeds and never shift the strokes of the base shape.
   */
  draw(s: Sketch, box: ShapeBox, node: NodeDef): void
}

const components = new Map<string, ComponentDef>()

export function registerComponent(type: string, def: ComponentDef): void {
  if (components.has(type)) throw new Error(`component "${type}" is already registered`)
  components.set(type, def)
}

export const getComponent = (type: string): ComponentDef | undefined => components.get(type)
export const hasComponent = (type: string): boolean => components.has(type)
export const listComponents = (): { type: string; def: ComponentDef }[] =>
  [...components].map(([type, def]) => ({ type, def }))

/** Every component type that must be registered, by category: the keys of the catalog. */
export const REQUIRED_TYPES = Object.fromEntries(
  Object.entries(CATALOG).map(([category, types]) => [category, Object.keys(types)]),
) as Record<Category, string[]>
