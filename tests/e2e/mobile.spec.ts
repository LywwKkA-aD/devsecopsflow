import { expect, test, type Page } from '@playwright/test'

const PHONE = { width: 390, height: 844 }

const inViewport = (page: Page, selector: string) => page.locator(selector).evaluate((el) => {
  const r = el.getBoundingClientRect()
  return r.top >= 0 && r.bottom <= innerHeight && r.height > 0
})

test.describe('narrow screens', () => {
  test.use({ viewport: PHONE, hasTouch: true, isMobile: true })

  for (const id of ['cicd-security-gates', 'secrets-leak-response']) {
    test(`${id}: step nav is on screen without scrolling, and Next keeps the diagram in view`, async ({ page }) => {
      await page.goto(`/#/${id}/1`)
      await expect(page.locator('.viewer .stage')).toBeVisible()
      for (const sel of ['.panel-nav .prev', '.panel-nav .autoplay', '.panel-nav .next', '.panel-nav .nav-counter']) {
        expect(await inViewport(page, sel), sel).toBe(true)
      }
      await expect(page.locator('.panel-nav .nav-counter')).toHaveText(/^1 \/ \d+$/)
      await page.locator('.panel-nav .next').tap()
      await expect.poll(() => page.evaluate(() => location.hash)).toBe(`#/${id}/2`)
      await expect(page.locator('.panel-nav .nav-counter')).toHaveText(/^2 \/ \d+$/)
      await page.waitForTimeout(300)
      expect(await page.locator('.app-main').evaluate((m) => m.scrollTop)).toBe(0)
      const stage = await page.locator('.viewer-stage').evaluate((el) => el.getBoundingClientRect().toJSON())
      expect(stage.top).toBeGreaterThanOrEqual(0)
      expect(stage.bottom).toBeLessThanOrEqual(PHONE.height)
      expect(await inViewport(page, '.panel-nav .next')).toBe(true)
    })
  }

  test('a vertical swipe over the diagram may scroll the page (touch-action: pan-y)', async ({ page }) => {
    await page.goto('/#/cicd-security-gates/1')
    await expect(page.locator('.viewer .stage')).toBeVisible()
    expect(await page.locator('.viewer-stage').evaluate((el) => getComputedStyle(el).touchAction)).toBe('pan-y')
  })
})

test('wide screens: no duplicate counter in the nav, the stage keeps every touch gesture', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 850 })
  await page.goto('/#/cicd-security-gates/1')
  await expect(page.locator('.viewer .stage')).toBeVisible()
  await expect(page.locator('.panel-nav .nav-counter')).toBeHidden()
  expect(await page.locator('.viewer-stage').evaluate((el) => getComputedStyle(el).touchAction)).toBe('none')
})
