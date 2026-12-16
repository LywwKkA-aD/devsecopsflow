import { expect, test, type Page } from '@playwright/test'
import { CATALOG } from '../../src/components/catalog'
import { LABEL_FONT, textWidth } from '../../src/render/labels'
import scene from '../fixtures/scenes/request-lifecycle'
import { viewAtRest } from './camera'

const ID = scene.id
const LAST = scene.steps.length
const seqStep = scene.steps.findIndex((s) => s.sequence !== undefined) + 1
/** The scene's Cyrillic node label (the user's name), measured by the font test. */
const CYRILLIC = scene.nodes.user.label!
/** A step shown at the fit view, and a later step that zooms in with `focus`. */
const fitStep = scene.steps.findIndex((s) => s.focus === undefined) + 1
const focusStep = scene.steps.findIndex((s, i) => i >= fitStep && s.focus !== undefined) + 1
/** The zone with a drill-down link, and the first step that shows it. */
const [linkZone, { link: linkTarget }] = Object.entries(scene.groups ?? {}).find(([, g]) => g.link !== undefined)!
const linkStep = scene.steps.findIndex((s) => Array.isArray(s.show) && s.show.includes(linkZone)) + 1
const hash = (page: Page) => page.evaluate(() => location.hash)
const panelTitle = (page: Page) => page.locator('.panel-title')

/** Tracks pending requestAnimationFrame callbacks, so a test can assert a single loop. */
const trackRaf = () => {
  const pending = new Set<number>()
  const raf = window.requestAnimationFrame.bind(window)
  const caf = window.cancelAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => {
    const id = raf((t) => {
      pending.delete(id)
      cb(t)
    })
    pending.add(id)
    return id
  }
  window.cancelAnimationFrame = (id) => {
    pending.delete(id)
    caf(id)
  }
  ;(window as unknown as { rafPending: () => number }).rafPending = () => pending.size
}

async function openStep(page: Page, step: number) {
  await page.goto(`/#/${ID}/${step}`)
  await expect(page.locator('.viewer .stage')).toBeVisible()
}

test('index lists request-lifecycle and opens it at step 1', async ({ page }) => {
  await page.goto('/#/')
  const card = page.locator('.scene-card', { hasText: scene.title })
  await expect(card).toBeVisible()
  await expect(card).toContainText(`${LAST} steps`)
  await card.click()
  await expect.poll(() => hash(page)).toBe(`#/${ID}/1`)
  await expect(panelTitle(page)).toHaveText(scene.steps[0].title)
})

test('ArrowRight moves to the next step, updates URL and panel', async ({ page }) => {
  await openStep(page, 1)
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => hash(page)).toBe(`#/${ID}/2`)
  await expect(panelTitle(page)).toHaveText(scene.steps[1].title)
  await page.keyboard.press('End')
  await expect.poll(() => hash(page)).toBe(`#/${ID}/${LAST}`)
  await page.keyboard.press('Home')
  await expect.poll(() => hash(page)).toBe(`#/${ID}/1`)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(() => hash(page)).toBe(`#/${ID}/1`)
  await page.locator('.step-list button').nth(1).click()
  await expect(panelTitle(page)).toHaveText(scene.steps[1].title)
  await page.goBack()
  await expect.poll(() => hash(page)).toBe(`#/${ID}/1`)
  await expect(panelTitle(page)).toHaveText(scene.steps[0].title)
})

test.describe('bad URLs (Review Focus 1)', () => {
  for (const [given, want] of [['99', LAST], ['0', 1], ['-3', 1], ['abc', 1]] as const) {
    test(`#/${ID}/${given} is rewritten to step ${want}`, async ({ page }) => {
      await page.goto(`/#/${ID}/${given}`)
      await expect.poll(() => hash(page)).toBe(`#/${ID}/${want}`)
      await expect(panelTitle(page)).toHaveText(scene.steps[want - 1].title)
    })
  }
  test('#/nope shows Scene not found with a link to the index', async ({ page }) => {
    await page.goto('/#/nope')
    await expect(page.getByText('Scene not found')).toBeVisible()
    await page.locator('.not-found a[href="#/"]').click()
    await expect(page.locator('.scene-card').first()).toBeVisible()
  })
})

test('gallery shows a card per registered component', async ({ page }) => {
  await page.goto('/#/gallery')
  await expect(page.locator('.gallery-card').first()).toBeVisible()
  expect(await page.locator('.gallery-card').count()).toBe(Object.values(CATALOG).flatMap((c) => Object.keys(c)).length)
  const box = page.locator('.gallery-card[data-type="box"]')
  await expect(box).toContainText('box')
  for (const state of ['ok', 'warn', 'error', 'off', 'planned']) {
    await expect(box.locator(`.node.state-${state}`)).toHaveCount(1)
  }
})

test('Cyrillic labels render in Inter (Review Focus 3)', async ({ page }) => {
  await openStep(page, LAST)
  await expect(page.locator('.node-label tspan', { hasText: CYRILLIC })).toHaveCount(1)
  const r = await page.evaluate(async (text) => {
    await document.fonts.ready
    /** Whether a CSS unicode-range ("U+0400-045F, U+0490, U+04??") contains code point `cp`. */
    const covers = (range: string, cp: number) => range.split(',').some((part) => {
      const m = /U\+([0-9A-F?]+)(?:-([0-9A-F]+))?/i.exec(part.trim())
      if (!m) return false
      const lo = parseInt(m[1].replace(/\?/g, '0'), 16)
      const hi = m[2] ? parseInt(m[2], 16) : parseInt(m[1].replace(/\?/g, 'F'), 16)
      return cp >= lo && cp <= hi
    })
    const cyrillicFaceLoaded = [...document.fonts].some((f) =>
      f.family.replace(/['"]/g, '') === 'Inter' && f.status === 'loaded' && covers(f.unicodeRange, 'Ж'.codePointAt(0)!))
    const tspan = [...document.querySelectorAll<SVGTSpanElement>('.node-label tspan')].find((t) => t.textContent === text)!
    const label = tspan.parentNode as SVGTextElement
    // Same class and size, with only the font family swapped ('' keeps the label's own). The text is
    // repeated: on three letters two faces can be within a pixel of each other.
    const widthIn = (family: string) => {
      const probe = label.cloneNode(false) as SVGTextElement
      probe.textContent = (tspan.textContent ?? '').repeat(8)
      if (family) probe.style.fontFamily = family
      label.parentNode!.appendChild(probe)
      const w = probe.getComputedTextLength()
      probe.remove()
      return w
    }
    return {
      cyrillicFaceLoaded,
      inter: widthIn(''),
      fallback: widthIn('serif'),
      mono: widthIn('monospace'),
    }
  }, CYRILLIC)
  expect(r.cyrillicFaceLoaded).toBe(true)
  // The label is as wide as Inter's own glyphs make it (the estimate runs up to a few percent wide),
  // and not as wide as both a serif and a monospace face. One of those two may happen to match
  // Inter on a given machine, so only the larger difference is checked.
  const inter = textWidth(CYRILLIC.repeat(8), LABEL_FONT)
  expect(r.inter).toBeLessThanOrEqual(inter + 0.5)
  expect(r.inter).toBeGreaterThan(inter / 1.06)
  expect(Math.max(Math.abs(r.inter - r.fallback), Math.abs(r.inter - r.mono))).toBeGreaterThan(2)
})

test('node labels fit their cell in a real browser (Review Focus 2)', async ({ page }) => {
  await openStep(page, LAST)
  await page.evaluate(() => document.fonts.ready)
  const cell = scene.grid?.cell ?? 140
  for (const [id, n] of Object.entries(scene.nodes)) {
    const max = (n.size?.[0] ?? 1) * cell - 8 + 2
    const widths = await page.locator(`[data-id="${id}"] .node-label tspan`).evaluateAll((ts) =>
      ts.map((t) => (t as SVGTextContentElement).getComputedTextLength()))
    expect(widths.length, id).toBeGreaterThan(0)
    for (const w of widths) expect(w, `${id} label width`).toBeLessThanOrEqual(max)
  }
})

test('the glyph width table agrees with the browser', async ({ page }) => {
  await openStep(page, LAST)
  await page.evaluate(() => document.fonts.ready)
  const samples = ['Load balancer', 'k8s-control-plane', 'WWW MMM @@@', 'illicit little lilt', '10.0.0.0/16 -> :443', 'Сервер баз данных', 'Ωμέγα σύστημα', 'Příliš žluťoučký kůň', 'GET /api/v1/orders?id=42']
  for (const font of [11, 14]) {
    const real = await page.evaluate(async ({ samples, font }) => {
      await document.fonts.load(`${font}px Inter`, samples.join(''))
      const label = document.querySelector('.node-label')!
      return samples.map((text) => {
        const probe = label.cloneNode(false) as SVGTextElement
        probe.setAttribute('font-size', String(font))
        probe.textContent = text
        label.parentNode!.appendChild(probe)
        const w = probe.getComputedTextLength()
        probe.remove()
        return w
      })
    }, { samples, font })
    samples.forEach((text, i) => {
      const table = textWidth(text, font)
      // The estimate has no kerning and a small margin: it may run a little wide, and never short.
      expect(table, `${text} at ${font}px`).toBeGreaterThanOrEqual(real[i] - 0.5)
      expect(table, `${text} at ${font}px`).toBeLessThan(real[i] * 1.06 + 1)
    })
  }
})

test('rapid navigation leaves only the current step packets and one rAF loop (Review Focus 4)', async ({ page }) => {
  await page.addInitScript(trackRaf)
  await openStep(page, 1)
  for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight')
  await expect.poll(() => hash(page)).toBe(`#/${ID}/${LAST}`)
  await page.waitForTimeout(1000)
  const flows = scene.steps[LAST - 1].flows ?? []
  expect(flows.length).toBeGreaterThan(0)
  // A snapshot, not a polling assertion: packets come and go, the count must be right at ~1 s.
  expect(await page.locator('.packet').count()).toBe(flows.length)
  const owners = await page.locator('.packet').evaluateAll((ps) => new Set(ps.map((p) => (p as SVGElement).dataset.flow)).size)
  expect(owners).toBe(flows.length)
  expect(await page.evaluate(() => (window as unknown as { rafPending: () => number }).rafPending())).toBe(1)
})

test.describe('reduced motion (Review Focus 5)', () => {
  test.use({ reducedMotion: 'reduce' })
  test('no packets; a sequence step shows numbered static markers', async ({ page }) => {
    expect(seqStep).toBeGreaterThan(0)
    await openStep(page, seqStep)
    await expect(page.locator('.seq-marker').first()).toBeAttached()
    await expect(page.locator('.seq-marker .seq-index').first()).toHaveText('1')
    await page.waitForTimeout(500)
    await expect(page.locator('.packet')).toHaveCount(0)
  })
})

test('hovering a [[term|id]] highlights that element', async ({ page }) => {
  await openStep(page, 1)
  const term = page.locator('.panel-body .term[data-ref]').first()
  const ref = await term.getAttribute('data-ref')
  await term.hover()
  await expect(page.locator(`.stage [data-id="${ref}"]`)).toHaveClass(/is-highlight/)
  await page.locator('.panel-title').hover()
  await expect(page.locator('.stage .is-highlight')).toHaveCount(0)
})

test('panel shows sequence markers, legend and metrics', async ({ page }) => {
  await openStep(page, seqStep)
  const labelled = (scene.steps[seqStep - 1].sequence ?? []).filter((f) => f.label)
  await expect(page.locator('.panel-sequence li')).toHaveCount(labelled.length)
  await expect(page.locator('.panel-sequence li').first()).toContainText(labelled[0].label!)
  await expect(page.locator('.legend')).toContainText('Request')
  await expect(page.locator('.legend')).not.toContainText('Attack')
  await expect(page.locator('.panel-metrics')).toBeVisible()
})

test('clicking a linked zone drills down and the breadcrumb goes back', async ({ page }) => {
  expect(linkStep).toBeGreaterThan(0)
  await openStep(page, linkStep)
  const hit = page.locator('.group.has-link .group-hit').first()
  const box = (await hit.boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height * 0.9
  const top = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.getAttribute('class'), [x, y])
  expect(top).toContain('group-hit')
  await page.mouse.click(x, y)
  await expect.poll(() => hash(page)).toBe(`#/${linkTarget}/1`)
  const back = page.locator('.breadcrumb')
  await expect(back).toHaveText(`← back to ${scene.title}`)
  await page.keyboard.press('ArrowRight')
  await expect(back).toBeVisible()
  await back.click()
  await expect.poll(() => hash(page)).toBe(`#/${ID}/${linkStep}`)
  await expect(page.locator('.breadcrumb')).toHaveCount(0)
})

test('dragging inside a linked zone pans and does not navigate (R12)', async ({ page }) => {
  await openStep(page, linkStep)
  const svg = page.locator('.viewer .stage')
  const before = await svg.getAttribute('viewBox')
  const box = (await page.locator('.group.has-link .group-hit').first().boundingBox())!
  const x = box.x + box.width / 2
  const y = box.y + box.height * 0.9
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 60, y + 20, { steps: 6 })
  await page.mouse.up()
  expect(await svg.getAttribute('viewBox')).not.toBe(before)
  await page.waitForTimeout(200)
  expect(await hash(page)).toBe(`#/${ID}/${linkStep}`)
  await expect(page.locator('.breadcrumb')).toHaveCount(0)
})

test('the initial view is fit to the laid-out pane, horizontally centered (R13)', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 850 })
  await openStep(page, 2)
  await page.waitForTimeout(400)
  const m = await page.evaluate(() => {
    const pane = document.querySelector('.viewer-stage')!.getBoundingClientRect()
    // Every scene node, hidden ones included: the fit covers the whole cast so steps never jump.
    const rs = [...document.querySelectorAll('.viewer .stage .node')].map((n) => n.getBoundingClientRect())
    return { l: pane.left, w: pane.width, nl: Math.min(...rs.map((r) => r.left)), nr: Math.max(...rs.map((r) => r.right)) }
  })
  expect(Math.abs((m.nl + m.nr) / 2 - (m.l + m.w / 2))).toBeLessThanOrEqual(m.w * 0.05)
})

test('0 fits the view after a focus step', async ({ page }) => {
  expect(fitStep).toBeGreaterThan(0)
  expect(focusStep).toBeGreaterThan(fitStep)
  await openStep(page, fitStep)
  const svg = page.locator('.viewer .stage')
  const fit = await svg.getAttribute('viewBox')
  await page.locator('.step-list button').nth(focusStep - 1).click()
  await expect.poll(() => svg.getAttribute('viewBox')).not.toBe(fit)
  await page.waitForTimeout(600)
  await page.keyboard.press('0')
  await expect.poll(() => svg.getAttribute('viewBox')).toBe(fit)
})

test('Space autoplays to the last step and stops there', async ({ page }) => {
  await openStep(page, LAST - 1)
  const toggle = page.locator('.autoplay')
  await page.keyboard.press(' ')
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => hash(page), { timeout: 10_000 }).toBe(`#/${ID}/${LAST}`)
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
})

test('export downloads a standalone SVG of the current step', async ({ page }) => {
  await openStep(page, 1)
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.export').click()])
  expect(download.suggestedFilename()).toBe(`${ID}-1.svg`)
  const path = await download.path()
  const { readFileSync } = await import('node:fs')
  const text = readFileSync(path, 'utf8')
  expect(text).toContain('<svg')
  expect(text).toContain('xmlns="http://www.w3.org/2000/svg"')
  expect(text).not.toContain('var(--')
})

test('export frames the drawing, not the camera, and embeds Inter so it renders alone', async ({ page, browser }, info) => {
  await page.setViewportSize({ width: 1400, height: 850 })
  const { readFileSync } = await import('node:fs')
  let n = 0
  const exported = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.export').click()])
    const path = info.outputPath(`export-${++n}.svg`) // an .svg name, so file:// opens it as SVG
    await download.saveAs(path)
    return { path, text: readFileSync(path, 'utf8') }
  }
  const attr = (text: string, name: string) => new RegExp(`<svg[^>]* ${name}="([^"]*)"`).exec(text)?.[1]
  await openStep(page, LAST)
  await page.waitForTimeout(600)
  const plain = await exported()
  // Zoom in hard: the file must not change its frame or size.
  const box = (await page.locator('.viewer .stage').boundingBox())!
  await page.mouse.move(box.x + box.width / 3, box.y + box.height / 3)
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -400)
  // The wheel zoom glides: export once it has arrived.
  await viewAtRest(page.locator('.viewer .stage'))
  const zoomed = await exported()
  expect(attr(zoomed.text, 'viewBox')).toBe(attr(plain.text, 'viewBox'))
  const [, , w, h] = attr(plain.text, 'viewBox')!.split(' ').map(Number)
  expect(attr(plain.text, 'width')).toBe(String(Math.round(w)))
  expect(attr(plain.text, 'height')).toBe(String(Math.round(h)))
  // Every visible node is inside the file's frame.
  expect(w).toBeGreaterThan(600)
  expect(plain.text).toContain('@font-face')
  expect(plain.text).toContain('data:font/woff2;base64,')

  // Opened on its own, in a page without the app's fonts, the labels are set in Inter.
  const alone = await browser.newPage()
  await alone.goto(`file://${plain.path}`)
  await expect.poll(() => alone.evaluate(() =>
    [...document.fonts].filter((f) => f.family.replace(/['"]/g, '') === 'Inter' && f.status === 'loaded').length,
  )).toBeGreaterThan(0)
  await alone.close()
})

test('theme toggle sets data-theme and is remembered', async ({ page }) => {
  await page.goto('/#/')
  const before = await page.evaluate(() => document.documentElement.dataset.theme)
  await page.locator('.theme-toggle').click()
  const after = await page.evaluate(() => document.documentElement.dataset.theme)
  expect(after).not.toBe(before)
  expect(['light', 'dark']).toContain(after)
  await page.reload()
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(after)
})

test('a scene with validation errors shows the error overlay', async ({ page }) => {
  // The example scenes are valid; the overlay itself is exercised through the exported helper.
  await page.goto('/#/')
  await page.evaluate(async (path) => {
    const { showErrors } = await import(/* @vite-ignore */ path)
    const root = document.createElement('div')
    root.id = 'err-root'
    document.body.appendChild(root)
    showErrors(root, [{ path: 'steps[0].flows[0].path[1]', message: 'no edge a→b' }], 'broken')
  }, '/src/ui/errorOverlay.ts')
  const overlay = page.locator('#err-root .error-overlay')
  await expect(overlay).toContainText('broken')
  await expect(overlay.locator('li code')).toHaveText('steps[0].flows[0].path[1]')
  await expect(overlay.locator('li')).toContainText('no edge a→b')
})

test('each navigation mounts its page once', async ({ page }) => {
  await page.addInitScript(() => {
    const counts: Record<string, number> = {}
    ;(window as unknown as { mounts: Record<string, number> }).mounts = counts
    new MutationObserver((records) => {
      for (const r of records) for (const n of r.addedNodes) {
        if (!(n instanceof HTMLElement)) continue
        for (const cls of ['gallery-page', 'viewer']) if (n.classList.contains(cls)) counts[cls] = (counts[cls] ?? 0) + 1
        if (n.querySelector('.scene-cards')) counts.index = (counts.index ?? 0) + 1
      }
    }).observe(document, { childList: true, subtree: true })
  })
  const mounts = () => page.evaluate(() => ({ ...(window as unknown as { mounts: Record<string, number> }).mounts }))
  await page.goto('/#/')
  await expect(page.locator('.scene-card').first()).toBeVisible()
  await page.locator('.app-nav a[href="#/gallery"]').click()
  await expect(page.locator('.gallery-card').first()).toBeVisible()
  await page.waitForTimeout(300)
  expect((await mounts())['gallery-page']).toBe(1)
  await page.goBack()
  await expect(page.locator('.scene-card').first()).toBeVisible()
  await page.waitForTimeout(300)
  expect((await mounts()).index).toBe(2)
  await page.goForward()
  await expect(page.locator('.gallery-card').first()).toBeVisible()
  await page.waitForTimeout(300)
  expect((await mounts())['gallery-page']).toBe(2)
})

test('Space on a focused button activates it instead of toggling autoplay', async ({ page }) => {
  await openStep(page, 1)
  await page.locator('.panel-nav .next').focus()
  await page.keyboard.press(' ')
  await expect.poll(() => hash(page)).toBe(`#/${ID}/2`)
  await expect(page.locator('.autoplay')).toHaveAttribute('aria-pressed', 'false')
  // Elsewhere Space still toggles autoplay.
  await page.locator('.panel-title').click()
  await page.keyboard.press(' ')
  await expect(page.locator('.autoplay')).toHaveAttribute('aria-pressed', 'true')
})
