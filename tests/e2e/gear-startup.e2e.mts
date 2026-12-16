// Real Gear IPC/startup and corpus-witness regression, using the isolated fixture profile.
import { check, settleCount } from './appHarness.mjs'
import { runGearSuite } from './gearSuiteRunner.mjs'

await runGearSuite('gear-startup', async (_app, page) => {
  const hasRows = await settleCount(page, '[data-testid="gear-row"]', 1, { timeoutMs: 30_000 }) > 0
  check('Gear rows load over IPC', hasRows)
  const hasButton = await settleCount(page, '[data-testid="gear-archery-compare"]', 1, { timeoutMs: 15_000 }) > 0
  check('Archery Compare button appears', hasButton)
  if (!hasButton) return
  await page.locator('[data-testid="gear-archery-compare"]').click()
  const panelVisible = await settleCount(page, '[data-testid="gear-archery-panel"]', 1, { timeoutMs: 10_000 }) > 0
  check('Archery panel opens', panelVisible)
  if (!panelVisible) return
  const panel = page.locator('[data-testid="gear-archery-panel"]')
  const arrow = panel.locator('.MuiFormControl-root').filter({ has: page.locator('label', { hasText: 'Select Arrow' }) }).getByRole('combobox')
  await arrow.click()
  const names = await page.getByRole('option').allTextContents()
  check('real IPC witness exposes skill-less Shardwing and Blessed Guardian', names.includes('Shardwing Arrow') && names.includes('Blessed Guardian Arrows'), names.join(', '))
  check('throwing knife excluded and at most ten arrows', !names.includes('Halfling Knife') && names.length <= 12, `options=${names.length}`)
  await page.getByRole('option', { name: 'Blessed Guardian Arrows', exact: true }).click()
  check('selected arrow survives renderer classification', (await arrow.textContent())?.includes('Blessed Guardian Arrows') === true)
  const bow = panel.locator('.MuiFormControl-root').filter({ has: page.locator('label', { hasText: 'Select Bow' }) }).getByRole('combobox')
  await bow.click()
  await page.getByRole('option', { name: 'Wind Saber', exact: true }).click()
  const bowRow = panel.locator('table').first().locator('tbody tr').filter({ hasText: 'Wind Saber' })
  await bowRow.waitFor({ state: 'visible', timeout: 10_000 })
  const cells = await bowRow.locator('td').allTextContents()
  check('real Wind Saber + Guardian physical ratio is modeled (13+11)/22', cells[1] === '~13' && cells[4] === '~11' && cells[5] === '~24' && cells[6] === '~1.091', cells.join(' | '))
  const guardianRow = panel.locator('table').nth(1).locator('tbody tr').filter({ hasText: 'Blessed Guardian Arrows' })
  check('cold damage is displayed separately, not added to physical total', (await guardianRow.textContent())?.includes('COLD: 4') === true)
  await page.locator('[data-testid="gear-archery-compare"]').click()
  await panel.waitFor({ state: 'hidden', timeout: 5_000 })
  check('panel closes', await panel.isHidden())
}, async (_app, page) => {
  check('Gear rows load on relaunch', await settleCount(page, '[data-testid="gear-row"]', 1, { timeoutMs: 30_000 }) > 0)
  check('Archery Compare button returns on relaunch', await settleCount(page, '[data-testid="gear-archery-compare"]', 1, { timeoutMs: 15_000 }) > 0)
})
