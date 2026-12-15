/**
 * Screenshot every step of every scene, plus the component gallery, into `shots/`:
 * `shots/<scene-id>/<step>.png` (1-based steps; a `/` in a scene id becomes a nested folder)
 * and `shots/gallery.png`.
 *
 *   npm run shots [-- <scene-id>…]
 *
 * With scene ids, only those scenes are shot (and the gallery is skipped). The script starts its
 * own dev server and stops it at the end; set SHOTS_URL to shoot a server that is already running
 * (for example one started with VITE_TEST_SCENES=1 to include the fixture scenes).
 */
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { chromium } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { findSceneFile, importScene, listSceneFiles, rootsOf } from '../server/sceneFiles'

const OUT = join(process.cwd(), 'shots')
const VIEWPORT = { width: 1400, height: 850 }
const SETTLE_MS = 1000
const ONLY = process.argv.slice(2)
const roots = rootsOf()

/** The server to shoot: SHOTS_URL when set, otherwise a dev server of our own on a free port. */
async function serve(): Promise<{ base: string; server?: ViteDevServer }> {
  if (process.env.SHOTS_URL) return { base: process.env.SHOTS_URL.replace(/\/$/, '') }
  const server = await createServer({ server: { port: 5199, host: '127.0.0.1' }, logLevel: 'warn' })
  await server.listen()
  const base = server.resolvedUrls?.local[0]
  if (!base) throw new Error('the dev server did not report its address')
  return { base: base.replace(/\/$/, ''), server }
}

async function shoot(BASE: string) {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: VIEWPORT })
  try {
    await page.goto(`${BASE}/#/`)
  } catch {
    throw new Error(`no dev server at ${BASE}`)
  }
  // Scenes come from the files, not from the index page (which shows folders, not every scene).
  const fixtures = process.env.VITE_TEST_SCENES === '1'
  const files = ONLY.length
    ? ONLY.map((id) => {
        const found = findSceneFile(roots, id, { fixtures: true })
        if (!found) throw new Error(`unknown scene id: ${id}`)
        return found
      })
    : listSceneFiles(roots, { fixtures })
  const scenes = await Promise.all(files.map(async (f) => ({ id: f.id, steps: (await importScene(f.file)).steps.length })))

  for (const { id, steps } of scenes) {
    for (let n = 1; n <= steps; n++) {
      // A fresh load per step, so every shot starts from the scene's initial fit.
      await page.goto('about:blank')
      await page.goto(`${BASE}/#/${id}/${n}`)
      await page.locator('.viewer .stage').waitFor({ timeout: 10_000 }).catch(() => {
        throw new Error(`scene ${id} did not render at step ${n} (errors in the scene, or this server does not serve it)`)
      })
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(SETTLE_MS)
      const file = join(OUT, ...id.split('/'), `${n}.png`)
      mkdirSync(dirname(file), { recursive: true })
      await page.screenshot({ path: file })
    }
    console.log(`${id}: ${steps} step${steps === 1 ? '' : 's'}`)
  }

  if (ONLY.length) return browser.close()
  await page.goto(`${BASE}/#/gallery`)
  await page.locator('.gallery-card').first().waitFor()
  await page.evaluate(() => document.fonts.ready)
  // The page scrolls inside `.app-main`, not the document: grow the viewport to its full height.
  const height = await page.evaluate(() => {
    const main = document.querySelector('.app-main')!
    return document.documentElement.clientHeight - main.clientHeight + main.scrollHeight
  })
  await page.setViewportSize({ width: VIEWPORT.width, height })
  await page.waitForTimeout(SETTLE_MS)
  mkdirSync(OUT, { recursive: true })
  await page.screenshot({ path: join(OUT, 'gallery.png') })
  console.log('gallery')
  await browser.close()
}

async function main() {
  const { base, server } = await serve()
  try {
    await shoot(base)
  } finally {
    await server?.close()
  }
}

main().then(() => process.exit(0), (e: unknown) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
