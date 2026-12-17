import assert from 'node:assert/strict'
import { buildIfStale, dumpArtifacts, reportRun } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

async function main(): Promise<void> {
  buildIfStale()
  const userData = makeUserData()
  const log = stageFixture('e2e-planner.log', { inventory: 'Primitive_freeport-Inventory.txt' })
  let launched = await launchOnFixture(log, { userData })
  try {
    let page = await mainWindow(launched.app)
    try {
      await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60000 })
      if (await page.locator('[data-testid="telemetry-notice-off"]').count()) await page.click('[data-testid="telemetry-notice-off"]')
      const overviewTop = (await page.locator('[data-testid="nav-overview"]').boundingBox())?.y
      await page.locator('#sidebar-live').evaluate((el) => { const list = el.closest('ul'); if (list) list.scrollTop = list.scrollHeight })
      assert.equal((await page.locator('[data-testid="nav-overview"]').boundingBox())?.y, overviewTop)
      await page.locator('#sidebar-live').evaluate((el) => { const list = el.closest('ul'); if (list) list.scrollTop = 0 })
      const live = page.getByRole('button', { name: /^LIVE TOOLS/ })
      const character = page.getByRole('button', { name: /^CHARACTER/ })
      await live.click()
      await character.click()
      assert.equal(await live.getAttribute('aria-expanded'), 'false')
      assert.equal(await character.getAttribute('aria-expanded'), 'false')
      await page.click('[data-testid="nav-gear"]')
      await page.click('[data-testid="tab-build"]')
      const items = page.getByRole('button', { name: /^ITEMS & GEAR/ })
      await items.click()
      assert.match(await items.innerText(), /· GEAR$/)
      await items.click()
      await page.getByRole('button', { name: 'Pin Gear to favorites' }).click()
      await page.getByRole('button', { name: 'Pin Bazaar to favorites' }).click()
      await page.getByRole('button', { name: 'Pin Item Search to favorites' }).click()
      await page.getByRole('button', { name: 'Pin Loot History to favorites' }).click()
      assert.match(await page.getByRole('status').innerText(), /three favorites/i)
      assert.equal(await page.locator('[data-testid^="favorite-"]').count(), 3)
      await page.click('[data-testid="nav-overview"]')
      await page.click('[data-testid="favorite-gear"]')
      assert.equal(await page.locator('[data-testid="tab-build"]').getAttribute('aria-selected'), 'true')
      assert.equal(await page.locator('[data-testid="favorite-gear"]').evaluate((el) => el.classList.contains('Mui-selected')), true)
      await page.getByRole('button', { name: 'Unpin Bazaar from favorites' }).first().click()
      assert.equal(await page.locator('[data-testid^="favorite-"]').count(), 2)
    } catch (error) { await dumpArtifacts(page, 'sidebar-FAIL'); throw error }
    await launched.close()
    launched = await launchOnFixture(log, { userData })
    page = await mainWindow(launched.app)
    await page.waitForSelector('[data-testid="nav-overview"]', { timeout: 60000 })
    assert.equal(await page.getByRole('button', { name: /^LIVE TOOLS/ }).getAttribute('aria-expanded'), 'false')
    assert.equal(await page.getByRole('button', { name: /^CHARACTER/ }).getAttribute('aria-expanded'), 'false')
    assert.equal(await page.locator('[data-testid="favorite-gear"]').count(), 1)
    assert.equal(await page.locator('[data-testid="favorite-items"]').count(), 1)
  } finally { await launched.close(); await removeUserData(userData); await log.dispose() }
  reportRun()
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1 })
