/** Compare controls stay beside spell names, including in a horizontally overflowing table. */
import assert from 'node:assert/strict'
import type { Page } from 'playwright-core'
import { buildIfStale, dumpArtifacts, settle } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'
import { stageAnalysisSources } from './spellAnalysisFixture.mjs'
import { chooseSpellExpansion } from './spellExpansionSteps.mjs'

async function choose(page: Page, id: string, name: string): Promise<void> {
  await page.getByTestId(id).click()
  await page.getByRole('option', { name, exact: true }).click()
}
async function globalRank(page: Page, rank: number): Promise<void> {
  const slider = page.getByRole('slider', { name: 'Spell rank' })
  await slider.focus()
  await page.keyboard.press('Home')
  for (let step = 1; step < rank; step++) await page.keyboard.press('ArrowRight')
  const roman = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][rank]
  assert.equal(await settle(() => page.getByTestId('spells-rank-label').innerText(), (text) => text === roman), roman)
}
async function selectSpell(page: Page, id: number): Promise<void> {
  await page.getByTestId('spells-search').fill(String(id))
  await page.getByTestId(`spells-compare-${id}`).click()
}
async function emptyComparison(page: Page): Promise<void> {
  await page.getByText('Add up to four spells from Browse or Progression.', { exact: true }).waitFor()
  assert.equal(await page.getByTestId('spells-calculation').count(), 0)
  assert.equal(await page.getByTestId('spells-compare').locator('table').count(), 0)
  assert.equal(await page.getByTestId('spells-tab-compare').textContent(), 'Compare')
  assert.equal(await page.getByTestId('spells-clear-comparison').isDisabled(), true)
}
async function compareControls(page: Page): Promise<void> {
  await page.getByTestId('spells-tab-compare').click()
  assert.equal(await settle(() => page.getByTestId('spells-calculation').count(), (n) => n === 4), 4)
  assert.equal(await page.getByTestId('spells-tab-compare').textContent(), 'Compare (4/4)')
  await choose(page, 'compare-reference', 'Lava Storm (302)')
  await globalRank(page, 5)
  await page.getByTestId('spell-preview-rank-301').click()
  await page.getByRole('menuitem', { name: 'III', exact: true }).click()
  const summary = page.getByTestId('compare-effects-738')
  assert.match(await summary.innerText(), /Slows attacks by 30%/)
  assert.match(await summary.innerText(), /Slows movement by 80%/)
  await page.getByTestId('spells-columns').click()
  for (const field of ['id', 'description', 'spa', 'hits']) await page.getByTestId(`spells-column-${field}`).click()
  await page.keyboard.press('Escape')
  assert.match(await page.getByTestId('spell-spa-302').innerText(), /SPA 79/)
  assert.equal(await page.getByRole('columnheader', { name: 'Era', exact: true }).count(), 0)
  assert.equal(await page.getByTestId('spells-sort-description').count(), 1)
  assert.equal(await page.getByTestId('spells-sort-hits').count(), 1)
  await page.getByTestId('spells-columns').click()
  for (const field of ['id', 'description', 'spa', 'hits']) await page.getByTestId(`spells-column-${field}`).click()
  await page.keyboard.press('Escape')
  await page.getByTestId('spells-open-738').click()
  assert.match(await page.getByTestId('spell-description').innerText(), /Slows attacks by 30%/)
  assert.match(await page.getByTestId('spell-description').innerText(), /Slows movement by 80%/)
  await page.getByTestId('spells-detail-back').click()
  const positions = await page.getByTestId('spells-compare').locator('[data-testid^="spells-remove-"]').evaluateAll((buttons) => buttons.map((button) => {
    const bounds = button.getBoundingClientRect()
    const container = button.closest('table')!.parentElement!
    return { inViewport: bounds.left >= 0 && bounds.right <= window.innerWidth, scrollLeft: container.scrollLeft }
  }))
  assert.equal(positions.length, 4)
  assert.ok(positions.every((position) => position.inViewport && position.scrollLeft === 0), 'every remove control is accessible without horizontal scrolling')
  await summary.scrollIntoViewIfNeeded()
  await dumpArtifacts(page, 'spell-compare-controls-ready')
  await page.getByRole('button', { name: 'Remove Lava Storm from comparison', exact: true }).click()
  assert.equal(await settle(() => page.getByTestId('spells-calculation').count(), (n) => n === 3), 3)
  assert.equal(await page.getByTestId('spells-remove-302').count(), 0)
  for (const id of [201, 301, 738]) assert.equal(await page.getByTestId(`spells-remove-${id}`).count(), 1)
  assert.equal(await page.getByTestId('spells-tab-compare').textContent(), 'Compare (3/4)')
  assert.match(await page.getByTestId('compare-reference').innerText(), /Test New Fifty \(201\)/)
  await page.getByTestId('spells-clear-comparison').click()
  await emptyComparison(page)
  await page.getByTestId('spells-tab-browse').click()
  await selectSpell(page, 301)
  await page.getByTestId('spells-tab-compare').click()
  await page.getByTestId('spell-preview-rank-301').waitFor()
  assert.match(await page.getByTestId('spells-rank-label').innerText(), /V/)
  assert.match(await page.getByTestId('spell-preview-rank-301').innerText(), /III manual/)
  await page.getByTestId('spells-clear-comparison').click()
  await page.getByTestId('spells-tab-browse').click()
  await page.getByTestId('spells-tab-compare').click()
  await emptyComparison(page)
}

async function compareMetricAndPreset(page: Page): Promise<void> {
  await page.getByTestId('nav-preferences').click()
  await page.getByTestId('prefs-rail-spell-columns').click()
  await choose(page, 'pref-spell-preset-select', 'Debuffs')
  assert.equal(await page.getByTestId('pref-spell-preset-column-era').count(), 0)
  const description = page.getByTestId('pref-spell-preset-column-description').getByRole('checkbox')
  assert.equal(await description.isChecked(), true)
  await description.uncheck()
  await page.getByTestId('nav-spells').click()
  await page.getByTestId('spells-tab-browse').click()
  await selectSpell(page, 738)
  await page.getByTestId('spells-tab-compare').click()
  await settle(() => page.getByTestId('spells-metric').innerText(), (text) => text.includes('Auto · Debuffs'))
  assert.match(await page.getByTestId('compare-effect-list-738').innerText(), /Slows attacks by 30%/)
  await choose(page, 'spells-column-preset', 'Default')
  await page.getByRole('columnheader', { name: 'Effect duration', exact: true }).waitFor()
  await choose(page, 'spells-column-preset', 'Debuffs')
  assert.equal(await page.getByRole('columnheader', { name: 'Description', exact: true }).count(), 0, 'Compare uses the saved preset columns')
  await choose(page, 'spells-metric', 'Healing')
  await page.getByRole('button', { name: 'One-target full cast', exact: true }).waitFor()
  assert.equal(await page.getByRole('columnheader', { name: 'Effect duration', exact: true }).count(), 0)
  await choose(page, 'spells-metric', 'Auto')
  await page.getByTestId('compare-effect-list-738').waitFor()
  await page.getByTestId('spells-columns').click()
  const enabled = await page.getByRole('option', { selected: true }).evaluateAll((options) => options.map((option) => option.getAttribute('data-testid')!))
  for (const testId of enabled) await page.getByTestId(testId).click()
  await page.keyboard.press('Escape')
  const table = page.getByRole('table', { name: 'Selected spell comparison' })
  assert.deepEqual((await table.getByRole('columnheader').allTextContents()).map((value) => value.trim()), ['Spell'])
  assert.equal(await table.getByTestId('spells-remove-738').count(), 0)
  const nameCell = table.getByTestId('spells-open-738').locator('..')
  assert.match(await nameCell.innerText(), /^Test Binding Song$/i)
}

buildIfStale()
const staged = stageFixture('e2e-combat.log'), count = stageAnalysisSources(staged)
const launch = await launchOnFixture(staged)
const page = await mainWindow(launch.app)
page.setDefaultTimeout(20_000)
try {
  await settle(() => page.evaluate(() => window.eq.spellLibrary.status()), (s) => s.dataset?.recordCount === count, { timeoutMs: 120_000 })
  const notice = page.getByTestId('telemetry-notice-off')
  if (await notice.isVisible()) await notice.click()
  const win = await launch.app.browserWindow(page)
  await win.evaluate((w) => { if (w.isMaximized()) w.unmaximize(); w.setBounds({ ...w.getBounds(), width: 900, height: 950 }) })
  await settle(() => page.evaluate(() => window.innerWidth), (width) => width <= 920)
  await page.getByTestId('nav-spells').click()
  await page.getByTestId('spells-classes').click(); await page.getByTestId('spells-classes-all').click()
  await chooseSpellExpansion(page, 'all')
  await page.getByTestId('spells-group-all').click()
  for (const id of [201, 301, 302, 738]) await selectSpell(page, id)
  await compareControls(page)
  await compareMetricAndPreset(page)
  console.log('PASS Compare: removal, reference, ranks, automatic and manual metrics, saved column presets and base effect comparisons.')
} catch (error) { await dumpArtifacts(page, 'spell-compare-controls-failure'); throw error }
finally { await launch.close(); await staged.dispose() }
