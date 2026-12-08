/** Browse feedback through the real query worker and renderer, using synthetic client records. */
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { SPELL_SOURCE_FILES } from '../../src/shared/spellLibrary'
import { spellBundle, spellFields } from '../fixtures/spell-library/synthetic'
import { buildIfStale, settle, dumpArtifacts } from './appHarness.mjs'
import { mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { launchOnFixture, stageFixture } from './logFixture.mjs'

function rows(): string[][] {
  const records = Array.from({ length: 50 }, (_, index) => {
    const fields = spellFields(200 + index, `Test Bolt ${50 - index}`)
    fields[47] = String(index + 1); fields[14] = String(index + 1); fields[172] = `1|79|-${(index + 1) * 10}|0|100|0`
    return fields
  })
  const hymn = spellFields(7, 'Test Hymn of Restoration With a Long Wrapped Name'); hymn[47] = '255'; hymn[43] = '6'; hymn[28] = '1'; hymn[14] = '0'; hymn[172] = '1|100|10|0|100|0'; hymn[11] = '5'
  const dot = spellFields(900, 'Test Burn'); dot[47] = '20'; dot[11] = '5'; dot[172] = '1|0|-10|0|100|0'
  const ae = spellFields(901, 'Test Area'); ae[47] = '5'; ae[30] = '8'
  const heal = spellFields(902, 'Test Heal'); heal[28] = '1'; heal[47] = '30'; heal[172] = '1|79|80|0|100|0'
  const buff = spellFields(903, 'Test Ward'); buff[28] = '1'; buff[47] = '1'; buff[172] = '1|1|10|0|100|0'
  const npc = spellFields(904, 'Test Internal'); npc[47] = '255'
  return [hymn, ...records, dot, ae, heal, buff, npc]
}
async function visibleIds(page: Page): Promise<number[]> {
  return page.locator('[data-testid="spells-record"]').evaluateAll((elements) => elements.map((e) => Number(e.querySelector('td')?.textContent)))
}
async function expectIds(page: Page, expected: number[]): Promise<void> {
  const result = await settle(async () => ({ ids: await visibleIds(page), loading: await page.getByLabel('Searching spells').count() }),
    ({ ids, loading }) => !loading && ids.join(',') === expected.join(','), { timeoutMs: 30_000 })
  assert.deepEqual(result.ids, expected)
}
async function firstId(page: Page, id: number): Promise<void> {
  const result = await settle(async () => ({ ids: await visibleIds(page), loading: await page.getByLabel('Searching spells').count() }),
    (state) => !state.loading && state.ids[0] === id, { timeoutMs: 30_000 })
  assert.equal(result.ids[0], id)
}
async function choose(page: Page, testId: string, label: string): Promise<void> {
  await page.getByTestId(testId).click(); await page.getByRole('option', { name: label, exact: true }).click()
}

async function progressionColumns(page: Page): Promise<void> {
  await page.getByTestId('spells-tab-by-level').click()
  await page.getByRole('tab', { name: 'Upcoming', exact: true }).click()
  await page.getByTestId('spells-min-level').fill('5')
  await page.getByTestId('spells-max-level').fill('12')
  await page.getByTestId('spells-max-level').press('Enter')
  await page.getByTestId('by-level-record').first().waitFor()
  const table = page.getByRole('table', { name: 'Client spell eligibility by level' })
  assert.equal(await table.getByTestId('spells-sort-level').count(), 1)
  assert.equal(await table.getByRole('columnheader', { name: 'Preview', exact: true }).count(), 1)
  await page.getByTestId('spells-columns').click()
  const enabled = await page.getByRole('option', { selected: true }).evaluateAll((options) => options.map((option) => option.getAttribute('data-testid')!))
  for (const testId of enabled) await page.getByTestId(testId).click()
  await page.keyboard.press('Escape')
  assert.deepEqual((await table.getByRole('columnheader').allTextContents()).map((value) => value.trim()), ['Spell'])
  assert.equal(await table.getByText(/Eligible at level/).count(), 0)
  await page.getByTestId('by-level-record').first().waitFor()
  await page.getByTestId('spells-tab-browse').click()
  await page.getByTestId('spells-tab-by-level').click()
  await table.waitFor()
  assert.deepEqual((await table.getByRole('columnheader').allTextContents()).map((value) => value.trim()), ['Spell'])
}


/** Browse Level follows the selected class, independently of the full Class/Level column. */
async function browseLevelColumn(page: Page, installDir: string): Promise<void> {
  const pal20 = spellFields(910, 'Test Shared A'); pal20[47] = '255'; pal20[37] = '5'; pal20[38] = '20'
  const pal10 = spellFields(911, 'Test Shared B'); pal10[47] = '255'; pal10[37] = '30'; pal10[38] = '10'
  const sources = spellBundle([pal20.join('^'), pal10.join('^')])
  const prior = await page.evaluate(() => window.eq.spellLibrary.status())
  for (const file of SPELL_SOURCE_FILES) writeFileSync(join(installDir, file), sources[file])
  await page.evaluate(() => window.eq.spellLibrary.check())
  const current = await settle(() => page.evaluate(() => window.eq.spellLibrary.status()),
    (status) => status.phase === 'ready' && status.dataset?.contentId !== prior.dataset?.contentId, { timeoutMs: 120_000 })
  assert.equal(current.phase, 'ready')
  assert.notEqual(current.dataset?.contentId, prior.dataset?.contentId)
  await page.getByTestId('spells-tab-browse').click()
  await page.getByTestId('spells-classes').click(); await page.getByTestId('spells-classes-none').click()
  await page.getByTestId('spells-classes').click(); await page.getByRole('option', { name: 'PAL', exact: true }).click(); await page.keyboard.press('Escape')
  await page.getByTestId('spells-columns').click()
  await page.getByTestId('spells-column-level').click()
  await page.getByTestId('spells-column-classes').click()
  await page.keyboard.press('Escape')
  const table = page.getByRole('table', { name: 'Spell catalog' })
  assert.equal(await table.getByTestId('spells-sort-classes').count(), 0)
  assert.equal(await table.getByTestId('spells-sort-level').count(), 1)
  await table.getByTestId('spells-sort-level').click()
  const rows = async (): Promise<{ id: number; level: string }[]> => table.getByTestId('spells-record').evaluateAll((elements) => elements.map((element) => ({
    id: Number(element.getAttribute('data-spell-id')), level: element.querySelector('td')?.textContent?.trim() ?? ''
  })))
  const expected = [{ id: 911, level: '10' }, { id: 910, level: '20' }]
  assert.deepEqual(await settle(rows, (value) => JSON.stringify(value) === JSON.stringify(expected)), expected)
  await table.getByTestId('spells-sort-level').click()
  assert.deepEqual(await settle(rows, (value) => JSON.stringify(value) === JSON.stringify([...expected].reverse())), [...expected].reverse())
  await page.getByTestId('spells-classes').click(); await page.getByRole('option', { name: 'CLR', exact: true }).click(); await page.keyboard.press('Escape')
  const both = [{ id: 911, level: '10' }, { id: 910, level: '5' }]
  assert.deepEqual(await settle(rows, (value) => JSON.stringify(value) === JSON.stringify(both)), both)
}

buildIfStale()
const staged = stageFixture('e2e-combat.log'), profile = makeUserData()
const sources = spellBundle(rows().map((r) => r.join('^')))
for (const file of SPELL_SOURCE_FILES) writeFileSync(join(staged.installDir, file), sources[file])
const launched = await launchOnFixture(staged, { userData: profile })
const page = await mainWindow(launched.app)
page.setDefaultTimeout(20_000)
try {
  await settle(() => page.evaluate(() => window.eq.spellLibrary.status()), (s) => s.phase === 'ready', { timeoutMs: 120_000 })
  const notice = page.getByTestId('telemetry-notice-off')
  if (await notice.isVisible()) await notice.click()
  await page.getByTestId('nav-spells').click()
  await page.getByTestId('spells-classes').click(); await page.getByTestId('spells-classes-all').click()
  assert.equal(await page.getByTestId('spells-level').count(), 0)
  assert.equal(await page.getByTestId('spells-level-picker').count(), 0)
  assert.equal(await page.getByTestId('spells-show-mine').count(), 0)
  assert.equal(await page.locator('[data-testid^="spells-highlight-"]').count(), 0)
  assert.equal(await page.getByTestId('spells-min-level').inputValue(), '0')
  await page.getByTestId('spells-sort-id').click()
  await firstId(page, 7)
  const nameStyle = await page.getByTestId('spells-open-7').evaluate((button) => {
    const style = getComputedStyle(button)
    return { textAlign: style.textAlign, justifyContent: style.justifyContent, paddingLeft: style.paddingLeft }
  })
  assert.deepEqual(nameStyle, { textAlign: 'left', justifyContent: 'flex-start', paddingLeft: '0px' })
  const tableFits = await page.locator('table[aria-label="Spell catalog"]').evaluate((table) => {
    const container = table.parentElement
    return !!container && container.scrollWidth <= container.clientWidth + 2
  })
  assert.ok(tableFits, 'all Browse columns fit the default desktop width')
  await page.getByTestId('spells-search').evaluate((input) => input.scrollIntoView({ block: 'start' }))
  await dumpArtifacts(page, 'browse-controls-ready')
  const win = await launched.app.browserWindow(page)
  await win.evaluate((w) => { if (w.isMaximized()) w.unmaximize(); w.setBounds({ ...w.getBounds(), width: 900, height: 860 }) })
  await dumpArtifacts(page, 'browse-controls-narrow')
  await win.evaluate((w) => { w.setBounds({ ...w.getBounds(), width: 1280, height: 860 }) })
  assert.equal(await page.getByTestId('spells-sort-recast').count(), 1)
  assert.equal(await page.getByTestId('spells-sort-recovery').count(), 0)
  assert.equal(await page.locator('table[aria-label="Spell catalog"] th [data-testid^="spells-sort-"]').count(), 11)
  await page.getByTestId('spells-sort-id').click(); await firstId(page, 903)
  assert.equal(await page.getByTestId('spells-sort-id').locator('..').getAttribute('aria-sort'), 'descending')
  const arrow = await page.getByTestId('spells-sort-id').evaluate((header) => {
    const icon = header.querySelector('svg')!.getBoundingClientRect()
    const label = header.children[1].getBoundingClientRect()
    return { above: icon.bottom <= label.top, centered: Math.abs((icon.left + icon.right) / 2 - (header.getBoundingClientRect().left + header.getBoundingClientRect().right) / 2) < 2 }
  })
  assert.deepEqual(arrow, { above: true, centered: true }, 'sort direction sits above its own column label')
  await page.getByTestId('spells-sort-id').click(); await firstId(page, 7)
  await page.getByTestId('spells-sort-mana').click(); await firstId(page, 7)
  await page.getByTestId('spells-sort-mana').click(); await firstId(page, 249)
  await page.getByRole('button', { name: 'Go to page 2', exact: true }).click()
  await firstId(page, 213)
  await page.getByTestId('spells-sort-name').click(); await firstId(page, 901)
  assert.equal(await page.getByRole('button', { name: 'page 1', exact: true }).getAttribute('aria-current'), 'page')

  await page.getByTestId('spells-min-level').fill('20')
  await page.getByTestId('spells-max-level').fill('25')
  await page.getByTestId('spells-max-level').press('Enter')
  await expectIds(page, [224, 223, 222, 221, 220, 219, 900])
  const manualMax = await page.getByTestId('spells-max-level').inputValue()
  await page.getByTestId('spells-search').fill('Test')
  await page.getByTestId('spells-search').fill('')
  assert.equal(await page.getByTestId('spells-min-level').inputValue(), '20')
  assert.equal(await page.getByTestId('spells-max-level').inputValue(), manualMax)
  await page.getByTestId('spells-min-level').fill('26')
  await page.getByTestId('spells-min-level').press('Enter')
  await page.getByText('Minimum spell level must not exceed maximum spell level.', { exact: true }).waitFor()
  await page.getByTestId('spells-reset-filters').click(); await firstId(page, 901)
  assert.equal(await page.getByTestId('spells-min-level').inputValue(), '0')
  await page.getByTestId('spells-type-hot').click(); await expectIds(page, [7])
  await page.getByTestId('spells-type-dot').click(); await expectIds(page, [900])
  await page.getByTestId('spells-type-aoe').click(); await expectIds(page, [901])
  await page.getByTestId('spells-type-heal').click(); await expectIds(page, [902])
  await page.getByTestId('spells-type-other').click(); await expectIds(page, [903])
  await page.getByTestId('spells-type-all').click(); await firstId(page, 901)
  await page.getByTestId('spells-type-healing').click(); await expectIds(page, [902, 7])
  await choose(page, 'spells-polarity', 'Harmful'); await expectIds(page, [])
  await page.getByText('No matching spells in this captured dataset.', { exact: true }).waitFor()
  await page.getByTestId('spells-reset-filters').click(); await page.getByTestId('spells-group-all').click(); await firstId(page, 901)
  await choose(page, 'spells-category', 'Test category')
  await choose(page, 'spells-subcategory', 'Test subcategory')
  await page.getByTestId('spells-effect').fill('100'); await expectIds(page, [7])
  await page.getByTestId('spells-compare-7').click()
  await page.getByTestId('spells-reset-filters').click(); await firstId(page, 901)
  await page.getByTestId('spells-compare-901').click()
  await page.getByTestId('spells-sort-selected').click(); await page.getByTestId('spells-sort-selected').click()
  await firstId(page, 7)
  assert.deepEqual((await visibleIds(page)).slice(0, 2), [7, 901])
  await page.getByTestId('spells-open-7').click(); await page.getByTestId('spells-detail').waitFor()
  await page.getByTestId('spells-detail-back').click()
  await page.getByTestId('spells-tab-compare').click()
  await page.getByTestId('spells-calculation').first().waitFor()
  const selectedTable = page.getByTestId('spells-compare').locator('table').first()
  assert.equal(await selectedTable.getByTestId('spells-sort-classes').count(), 1)
  assert.equal(await selectedTable.getByTestId('spells-sort-recast').count(), 1)
  assert.equal(await selectedTable.getByTestId('spells-sort-recovery').count(), 0)
  assert.equal(await selectedTable.locator('th [data-testid^="spells-sort-"]').count(), 10)
  await selectedTable.getByTestId('spells-sort-name').click()
  await settle(() => selectedTable.getByTestId('spells-calculation').first().innerText(), (text) => text.includes('Test Area'))
  assert.equal(await selectedTable.getByTestId('spells-open-7').evaluate((e) => getComputedStyle(e).textAlign), 'left')
  await page.getByTestId('spells-tab-browse').click()
  await firstId(page, 7)
  assert.equal(await page.getByTestId('spells-era-switch').count(), 0)
  assert.equal(await page.getByTestId('spells-era-label').count(), 0)
  await page.getByTestId('spells-columns').click()
  assert.equal(await page.getByTestId('spells-column-era').count(), 0)
  await page.getByTestId('spells-column-spa').click()
  await page.keyboard.press('Escape')
  assert.match(await page.getByTestId('spell-spa-7').innerText(), /SPA 100/)
  await page.getByTestId('spells-sort-classes').click(); await firstId(page, 7)
  await page.getByRole('button', { name: 'Go to page 2', exact: true }).click(); await firstId(page, 235)
  assert.equal((await visibleIds(page)).at(-1), 249, 'Class/Level ascending page 2 is the tail of the full numeric order')
  await page.getByTestId('spells-sort-classes').click(); await firstId(page, 249)
  await page.getByRole('button', { name: 'Go to page 2', exact: true }).click(); await firstId(page, 211)
  assert.equal((await visibleIds(page)).at(-1), 7, 'Class/Level descending keeps the lowest class on the last page')
  await progressionColumns(page)
  await browseLevelColumn(page, staged.installDir)
  console.log('PASS spell Browse controls: wrapped-name alignment, all data headers, global sorting/pagination, Class/Level numeric order across pages, level bounds and validation, type/category/subcategory/SPA/helpful-harmful filters, reset, selection, detail/back and Compare sorting.')
} catch (error) { await dumpArtifacts(page, 'spell-browse-controls-failure'); throw error }
finally { await launched.close(); await staged.dispose(); await removeUserData(profile) }
