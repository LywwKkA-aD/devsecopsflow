import { expect, type Locator } from '@playwright/test'

/**
 * Waits until the camera stands still and returns its viewBox. A wheel zoom glides for a moment,
 * longer on a slow machine, so a fixed pause would read the view while it still moves.
 */
export async function viewAtRest(svg: Locator): Promise<string | null> {
  let last = await svg.getAttribute('viewBox')
  await expect.poll(async () => {
    const before = last
    await svg.page().waitForTimeout(150)
    last = await svg.getAttribute('viewBox')
    return last === before
  }, { timeout: 10_000 }).toBe(true)
  return last
}
