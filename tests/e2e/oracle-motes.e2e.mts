import assert from 'node:assert/strict'
import { buildIfStale } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'

async function main(): Promise<void> {
  buildIfStale()
  const { app, close } = await launchOnFixture('e2e-leveling.log')
  try {
    const page = await mainWindow(app)
    page.setDefaultTimeout(20000)
    await page.getByTestId('nav-overview').waitFor({ timeout: 60000 })
    if (await page.getByTestId('telemetry-notice').count()) await page.getByTestId('telemetry-notice-off').click()
    await page.getByTestId('nav-motes').click()
    const count = page.getByLabel('Fragment of Infinitesimal Potential', { exact: true })
    await count.fill('1')
    const pick = page.getByTestId('motes-pick-spell')
    await pick.getByRole('button', { name: '0', exact: true }).click()
    await pick.getByRole('button', { name: '1', exact: true }).click()
    const result = page.getByTestId('motes-outcome')
    assert.match(await result.innerText(), /Reaches 1/)
    await page.getByTestId('motes-spell-use').getByRole('button', { name: 'Motes', exact: true }).click()
    assert.match(await result.innerText(), /1 XP short/)
    await page.getByTestId('nav-overview').click()
    await page.getByTestId('nav-motes').click()
    assert.equal(await count.inputValue(), '1')
    await page.getByRole('button', { name: 'Clear counts' }).click()
    assert.equal(await count.inputValue(), '')
  } finally {
    await close()
  }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1 })
