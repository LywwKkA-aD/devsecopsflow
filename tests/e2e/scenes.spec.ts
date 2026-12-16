import { expect, test } from '@playwright/test'
import release from '../fixtures/scenes/rollout-gate'

/** rollout-gate "New pods wait behind a readiness gate": four arrivals change the new pod in turn. */
const READY_STEP = release.steps.findIndex((s) => s.title === 'New pods wait behind a readiness gate') + 1

test.describe('on.arrive effects', () => {
  test('apply when their packet arrives, ending on the final picture', async ({ page }) => {
    expect(READY_STEP).toBeGreaterThan(0)
    await page.goto(`/#/${release.id}/${READY_STEP}`)
    const node = page.locator('.viewer .stage [data-id="rsNew"]')
    await expect(node).toBeAttached()
    // Right after entry: the step's own state, none of the arrivals yet.
    const start = await node.evaluate((n) => ({ cls: n.getAttribute('class'), title: n.querySelector('title')?.textContent }))
    expect(start.cls).toContain('state-queued')
    expect(start.title).not.toContain('new: 1 pod ready')
    // The first arrival ('image → vX.Y.Z') sets running with the 1-pod label.
    await expect(node).toHaveClass(/state-running/)
    await expect(node.locator('title').first()).toHaveText(/^new: 1 pod\n/)
    // The last one ('200: ready') leaves the final picture.
    await expect(node).toHaveClass(/state-done/, { timeout: 15_000 })
    await expect(node.locator('title').first()).toHaveText(/^new: 1 pod ready\n/)
  })

  test('export saves the final picture even while the packets still run', async ({ page }) => {
    await page.goto(`/#/${release.id}/${READY_STEP}`)
    const node = page.locator('.viewer .stage [data-id="rsNew"]')
    await expect(node).toHaveClass(/state-queued/)
    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('.export').click()])
    const { readFileSync } = await import('node:fs')
    expect(readFileSync(await download.path(), 'utf8')).toContain('new: 1 pod ready')
    expect(await node.getAttribute('class')).not.toContain('state-done') // the live view carries on
  })
})

test.describe('on.arrive effects under reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })
  test('show the final picture at once', async ({ page }) => {
    await page.goto(`/#/${release.id}/${READY_STEP}`)
    const node = page.locator('.viewer .stage [data-id="rsNew"]')
    await expect(node).toBeAttached()
    expect(await node.getAttribute('class')).toContain('state-done')
    expect(await node.locator('title').first().textContent()).toMatch(/^new: 1 pod ready\n/)
  })

  for (const [id, n] of [['cicd-security-gates', 9], ['secrets-leak-response', 6]] as const) {
    test(`${id} ${n}: the blocked flow shows its ✕ at the target, its marker in the kind color`, async ({ page }) => {
      await page.goto(`/#/${id}/${n}`)
      const marker = page.locator('.viewer .stage .seq-marker.kind-blocked')
      await expect(marker).toHaveCount(1)
      await expect(page.locator('.viewer .stage .packet-cross')).toHaveCount(1)
      const [stroke, want] = await marker.locator('.seq-arrow').evaluate((a) => {
        const probe = document.createElement('span')
        probe.style.color = 'var(--flow-blocked)'
        document.body.appendChild(probe)
        const c = getComputedStyle(probe).color
        probe.remove()
        return [getComputedStyle(a).stroke, c]
      })
      expect(stroke).toBe(want)
    })
  }
})

test.describe('camera on steps without focus', () => {
  /** [scene, step reached with ArrowRight from the step before it (1-based)] */
  const cases: [string, number][] = [
    ['request-lifecycle', 2],
    ['request-lifecycle', 6],
    ['cicd-security-gates', 7],
    ['secrets-leak-response', 2],
    ['secrets-leak-response', 6],
  ]
  for (const [id, n] of cases) {
    test(`${id} ${n - 1}→${n} by keyboard frames like a deep link to ${n}`, async ({ page }) => {
      await page.setViewportSize({ width: 1400, height: 850 })
      const svg = page.locator('.viewer .stage')
      await page.goto(`/#/${id}/${n}`)
      await expect(svg).toBeVisible()
      await page.waitForTimeout(100)
      const direct = await svg.getAttribute('viewBox')
      await page.goto('about:blank')
      await page.goto(`/#/${id}/${n - 1}`)
      await expect(svg).toBeVisible()
      await page.waitForTimeout(600) // the previous step's own focus animation
      await page.keyboard.press('ArrowRight')
      await expect.poll(() => page.evaluate(() => location.hash)).toBe(`#/${id}/${n}`)
      await page.waitForTimeout(600) // the 400 ms camera animation
      expect(await svg.getAttribute('viewBox')).toBe(direct)
    })
  }

  test('a manual zoom in the current step is kept on the next unfocused step only', async ({ page }) => {
    await page.setViewportSize({ width: 1400, height: 850 })
    const svg = page.locator('.viewer .stage')
    // request-lifecycle steps 2, 3 and 4 have no focus.
    await page.goto('/#/request-lifecycle/2')
    await expect(svg).toBeVisible()
    await page.waitForTimeout(100)
    const fit = await svg.getAttribute('viewBox')
    const box = (await svg.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.wheel(0, -300)
    // A wheel notch glides for a moment: read the view once it stands still.
    await page.waitForTimeout(700)
    const zoomed = await svg.getAttribute('viewBox')
    expect(zoomed).not.toBe(fit)
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(600)
    expect(await svg.getAttribute('viewBox')).toBe(zoomed)
    await page.keyboard.press('ArrowRight')
    await page.waitForTimeout(600)
    expect(await svg.getAttribute('viewBox')).toBe(fit)
  })
})
