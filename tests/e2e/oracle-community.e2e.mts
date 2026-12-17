/** Built worker + IPC + UI. Real references; model failure is explicit, never simulated AI. */
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildIfStale, ROOT } from './appHarness.mjs'
import { launchApp, mainWindow, makeUserData, removeUserData } from './appWindow.mjs'
import { runtimeFixture, updateRuntimeCheck } from '../discordRuntimeFixture.mts'

buildIfStale()
const profile = makeUserData()
const install = join(profile, 'empty-game')
mkdirSync(join(install, 'Logs'), { recursive: true })
// An empty install has no character log for auto-discovery; use the normal saved folder setting.
writeFileSync(join(profile, 'everquest-companion-progress.json'), JSON.stringify({ eqInstallDir: install }))
writeFileSync(join(profile, 'oracle-connection.json'), JSON.stringify({ connection: { host: 'aw', address: '127.0.0.1', model: 'qwen38' } }))
const reference = join(install, 'reference/discord')
await runtimeFixture(reference)
await updateRuntimeCheck(reference, '2026-10-24T12:45:28Z')
const launched = await launchApp({ userData: profile, installDir: install })
try {
  const page = await mainWindow(launched.app)
  const migrated = await page.evaluate(() => window.eq.getOracleStatus())
  assert.deepEqual(migrated.connection, { host: 'aw', address: '127.0.0.1', model: 'qwen4' })
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  // The "New in EQL" community tab was retired (owner, 2026-12-17); its feed and coverage
  // assertions left with it. This spec now drives the Oracle reference desk only. Answer the
  // isolated profile's first-run notice before interacting with it.
  const notice = page.getByTestId('telemetry-notice')
  if (await notice.isVisible()) {
    await page.getByTestId('telemetry-notice-off').click()
    await notice.waitFor({ state: 'hidden' })
  }
  await page.locator('[data-testid="nav-oracle"]').click()
  await page.locator('[data-testid="oracle-view"]').waitFor()
  // No game log is present: the Oracle reference desk must work without a character.
  await page.evaluate(() => window.eq.configureOracle({ host: 'nonexistent-eqo-test.invalid', address: '', model: 'qwen4' }))
  await page.locator('[data-testid="oracle-question"]').fill('What does Pillar of Fire do?')
  await page.locator('[data-testid="oracle-submit"]').click()
  await page.locator('[data-testid="oracle-answer"]').waitFor({ timeout: 70_000 })
  const fallback = await page.locator('[data-testid="oracle-answer"]').innerText()
  assert.match(fallback, /Reference search/)
  assert.match(fallback, /Pillar of Fire/)
  assert.match(fallback, /could not be found|Could not reach/)
  assert.ok(await page.locator('[data-testid="oracle-citation"]').count() > 0)
  // A no-evidence question must not invent an answer, or contact the model.
  await page.locator('[data-testid="oracle-question"]').fill('unfindablezzzxxyz')
  await page.locator('[data-testid="oracle-submit"]').click()
  await page.getByText(/I could not find enough matching evidence/).waitFor()
  assert.equal(await page.locator('[data-testid="oracle-citation"]').count(), 0)
  const address = process.env.EQ_ORACLE_LIVE_ADDRESS
  if (address) {
    await page.evaluate(address => window.eq.configureOracle({ host: 'aw', address, model: 'qwen4' }), address)
    const status = await page.evaluate(() => window.eq.testOracleConnection())
    assert.ok(status.available, status.message)
    await page.locator('[data-testid="oracle-question"]').fill('What does Pillar of Fire do?')
    await page.locator('[data-testid="oracle-submit"]').click()
    await page.getByText('Answer · qwen4', { exact: true }).waitFor({ timeout: 70_000 })
    assert.ok(await page.locator('[data-testid="oracle-citation"]').count() > 0)
    await page.locator('[data-testid="oracle-citation"]').first().click()
    await page.getByRole('button', { name: 'Open source', exact: true }).first().waitFor()
    console.log('PASS: built Electron UI answered through local qwen4 with catalog citations')
  }
  assert.deepEqual(errors, [])
  const artifacts = join(ROOT, 'tests/e2e/artifacts/oracle-community')
  mkdirSync(artifacts, { recursive: true })
  await page.screenshot({ path: join(artifacts, 'oracle.png'), fullPage: false })
  console.log('PASS: global question box, offline fallback, no evidence, no-character access')
} finally { await launched.close(); await removeUserData(profile) }
