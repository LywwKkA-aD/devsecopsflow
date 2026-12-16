import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, type Page } from '@playwright/test'

// The editor writes real files. These tests only touch the sandbox fixture (restored after each
// test) and scenes they create themselves (removed again).
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const FIXTURES = join(ROOT, 'tests', 'fixtures', 'scenes')
const SANDBOX = join(FIXTURES, 'editor-sandbox.ts')
const ORIGINAL = readFileSync(SANDBOX, 'utf8')
const source = () => readFileSync(SANDBOX, 'utf8')

const hit = (page: Page, id: string) => page.locator(`[data-hit="${id}"]`).first()
const field = (page: Page, key: string) => page.locator(`[data-key="${key}"]`)
const status = (page: Page) => page.locator('.ed-status')
const saved = (page: Page) => expect(status(page)).toHaveText('Saved')
const open = async (page: Page, step = 2) => {
  await page.goto(`/#/edit/editor-sandbox/${step}`)
  await expect(page.locator('.ed-hit-node')).toHaveCount(4)
}
const center = async (page: Page, id: string) => {
  const box = (await hit(page, id).boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
const drag = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
  await page.mouse.move(to.x, to.y, { steps: 4 })
  await page.mouse.up()
}

test.describe.configure({ mode: 'serial' })
test.afterEach(() => {
  for (const f of readdirSync(FIXTURES)) if (f.startsWith('editor-sandbox-')) rmSync(join(FIXTURES, f))
  if (!existsSync(SANDBOX) || source() !== ORIGINAL) writeFileSync(SANDBOX, ORIGINAL)
})

test('opens a scene with palette, canvas, steps and inspector', async ({ page }) => {
  await open(page)
  await expect(page.locator('.ed-tile')).not.toHaveCount(0)
  await expect(page.locator('.ed-step')).toHaveCount(3)
  await expect(page.locator('.ed-step-btn[aria-current=step]')).toContainText('The backend')
  await expect(page.locator('.ed-panel-head .ed-title')).toHaveText(/^Step \d+ of 3$/)
  await saved(page)
  await expect(page.locator('.ed-problems-btn')).toBeHidden()
})

test('a typed label is drawn at once and saved into the file, comments kept', async ({ page }) => {
  await open(page)
  await hit(page, 'gateway').click()
  await expect(page.locator('.ed-panel-head .ed-title')).toHaveText('Block')
  await field(page, 'node:gateway.label').fill('Edge gateway')
  await expect(field(page, 'node:gateway.label')).toBeFocused()
  await expect(page.locator('.ed-content .node[data-id="gateway"]')).toContainText('Edge gateway')
  await saved(page)
  expect(source()).toContain("label: 'Edge gateway'")
  expect(source()).toContain('// the only stateful part')
})

test('dragging a node moves it on the grid, and undo brings it back', async ({ page }) => {
  await open(page)
  const user = await center(page, 'user')
  const gateway = await center(page, 'gateway')
  const cell = (gateway.x - user.x) / 2
  await drag(page, user, { x: user.x, y: user.y + cell })
  await saved(page)
  expect(source()).toMatch(/user: \{ type: 'user', at: \[0, 2\]/)
  await page.keyboard.press('Control+z')
  await saved(page)
  expect(source()).toMatch(/user: \{ type: 'user', at: \[0, 1\]/)
})

test('the connect handle draws an edge to another node', async ({ page }) => {
  await open(page)
  await hit(page, 'user').click()
  const plug = (await page.locator('.ed-handle-connect').boundingBox())!
  await drag(page, { x: plug.x + plug.width / 2, y: plug.y + plug.height / 2 }, await center(page, 'service'))
  await saved(page)
  expect(source()).toMatch(/userService: \{ from: 'user', to: 'service' \}/)
  await expect(page.locator('.ed-panel-head .ed-title')).toHaveText('Arrow')
})

test('the line of a new arrow stays on screen while the wheel zooms', async ({ page }) => {
  await open(page)
  await hit(page, 'user').click()
  const plug = (await page.locator('.ed-handle-connect').boundingBox())!
  await page.mouse.move(plug.x + plug.width / 2, plug.y + plug.height / 2)
  await page.mouse.down()
  await page.mouse.move(plug.x + 90, plug.y + 70, { steps: 4 })
  const line = page.locator('.ed-rubber')
  await expect(line).toHaveCount(1)
  // The overlay is drawn again on every frame of the glide; the pointer does not move meanwhile.
  await page.mouse.wheel(0, -200)
  await page.waitForTimeout(250)
  expect(await line.count()).toBe(1)
  await page.mouse.up()
  await expect(line).toHaveCount(0)
})

test('a component from the palette becomes a node shown from the current step', async ({ page }) => {
  await open(page)
  await page.locator('.ed-search').fill('queue')
  await page.locator('.ed-tile[data-type="queue"]:visible').click()
  await saved(page)
  expect(source()).toMatch(/queue: \{ type: 'queue', at: \[/)
  expect(source()).toMatch(/title: 'The backend',\s+show: \[[^\]]*'queue'/)
  await page.keyboard.press('Delete')
  await saved(page)
  expect(source()).not.toContain("type: 'queue'")
})

test('a flow is added by clicking its path on the canvas', async ({ page }) => {
  await open(page, 3)
  await field(page, 'step.flows:add').click()
  await expect(page.locator('.ed-pick-banner')).toBeVisible()
  for (const id of ['user', 'gateway', 'service']) await hit(page, id).click()
  await field(page, 'pick:done').click()
  await saved(page)
  expect(source()).toContain("flows: [{ path: ['user', 'gateway', 'service'] }]")
  await field(page, 'step.flows[0].kind').selectOption({ label: 'data' })
  await saved(page)
  expect(source()).toContain("flows: [{ path: ['user', 'gateway', 'service'], kind: 'data' }]")
})

test('renaming an element updates every reference to it', async ({ page }) => {
  await open(page, 3)
  await hit(page, 'db').click()
  await field(page, 'more:node').click()
  await field(page, 'node:db#id').fill('orders')
  await field(page, 'node:db#id').press('Enter')
  await saved(page)
  const text = source().replace(/Orders DB/g, '')
  expect(text).not.toMatch(/\bdb\b/)
  expect(text).toContain("nodes: ['service', 'orders']")
  expect(text).toContain("path: ['service', 'orders']")
})

test('an element hidden in a step stays on the canvas, faded', async ({ page }) => {
  await open(page, 3)
  await hit(page, 'db').click()
  await field(page, 'instep:db.visible=Hidden').click()
  await saved(page)
  expect(source()).toContain("hide: ['db']")
  await expect(page.locator('.ed-content .node[data-id="db"]')).not.toHaveClass(/is-visible/)
  await expect(hit(page, 'db')).toBeVisible()
})

test('a broken scene still opens and the problems point at the element', async ({ page }) => {
  writeFileSync(SANDBOX, ORIGINAL.replace("type: 'api', at", "type: 'no-such-component', at"))
  await open(page)
  await expect(page.locator('.ed-problems-btn')).toHaveText('1 to fix')
  await page.locator('.ed-problems-btn').click()
  await page.locator('.ed-problem-item.is-error .ed-problem-go').first().click()
  await expect(page.locator('.ed-panel-head .ed-title')).toHaveText('Block')
  await expect(field(page, 'node:service.label')).toHaveValue('Service')
  await field(page, 'node:service.type').selectOption({ label: 'api' })
  await saved(page)
  await expect(page.locator('.ed-problems-btn')).toBeHidden()
  expect(source()).toBe(ORIGINAL)
})

test('duplicate, rename and delete work on scene files', async ({ page }) => {
  await open(page)
  await page.locator('.ed-menu > summary').click()
  await page.locator('.ed-menu-list').getByText('Copy this scene…').click()
  await page.locator('dialog input[name="id"]').fill('gallery/x')
  await page.locator('dialog button[type=submit]').click()
  await expect(page.locator('dialog .ed-error')).toContainText('page of the app')
  await page.locator('dialog input[name="id"]').fill('editor-sandbox-copy')
  await page.locator('dialog button[type=submit]').click()
  await expect(page).toHaveURL(/#\/edit\/editor-sandbox-copy\/1$/)
  await expect(page.locator('.ed-hit-node')).toHaveCount(4)
  const copy = join(FIXTURES, 'editor-sandbox-copy.ts')
  expect(readFileSync(copy, 'utf8')).toContain('// the only stateful part')

  await page.locator('.ed-scene-title').click()
  await field(page, 'more:scene').click()
  await field(page, 'scene.id').fill('editor-sandbox-moved')
  await field(page, 'scene.id').press('Enter')
  await expect(page).toHaveURL(/#\/edit\/editor-sandbox-moved\/1$/)
  await saved(page)
  const moved = join(FIXTURES, 'editor-sandbox-moved.ts')
  expect(existsSync(moved) && !existsSync(copy)).toBe(true)

  await page.locator('.ed-menu > summary').click()
  await page.locator('.ed-menu-list').getByText('Delete this scene…').click()
  await page.getByRole('button', { name: 'Delete the scene' }).click()
  await expect(page).toHaveURL(/#\/$/)
  expect(existsSync(moved)).toBe(false)
  const trash = join(ROOT, '.trash', 'scenes')
  const kept = readdirSync(trash).filter((f) => f.startsWith('editor-sandbox-moved.'))
  expect(kept.length).toBeGreaterThan(0)
  for (const f of kept) rmSync(join(trash, f))
})

test('the viewer links to the editor on the dev server', async ({ page }) => {
  await page.goto('/#/editor-sandbox/2')
  await page.locator('.panel-tools .edit').click()
  await expect(page).toHaveURL(/#\/edit\/editor-sandbox\/2$/)
  await expect(page.locator('.ed-step-btn[aria-current=step]')).toContainText('The backend')
})
