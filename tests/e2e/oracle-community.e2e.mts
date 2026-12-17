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
// The LEGACY single-connection store, as a pre-picker install leaves it: qwen38, which the models
// migration must upgrade to qwen4 when it seeds the list the picker and Settings now read.
writeFileSync(join(profile, 'oracle-connection.json'), JSON.stringify({ connection: { host: 'aw', address: '127.0.0.1', model: 'qwen38' } }))
const reference = join(install, 'reference/discord')
await runtimeFixture(reference)
await updateRuntimeCheck(reference, '2026-10-24T12:45:28Z')
const launched = await launchApp({ userData: profile, installDir: install })
try {
  const page = await mainWindow(launched.app)
  // Registered FIRST, before any evaluate: renderer errors during initial load count too (critic).
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  // MIGRATION: the legacy qwen38 connection seeds the model list, upgraded to qwen4 and active.
  const migrated = await page.evaluate(() => window.eq.listOracleModels())
  assert.equal(migrated.models.length, 1)
  assert.deepEqual({ host: migrated.models[0].host, address: migrated.models[0].address, model: migrated.models[0].model },
    { host: 'aw', address: '127.0.0.1', model: 'qwen4' })
  assert.equal(migrated.activeId, migrated.models[0].id)
  // The isolated profile's first-run notice, answered before interacting.
  const notice = page.getByTestId('telemetry-notice')
  if (await notice.isVisible()) {
    await page.getByTestId('telemetry-notice-off').click()
    await notice.waitFor({ state: 'hidden' })
  }
  await page.locator('[data-testid="nav-oracle"]').click()
  await page.locator('[data-testid="oracle-view"]').waitFor()
  // The picker under the chat, and its deep link into the Assistant preferences section.
  await page.locator('[data-testid="oracle-model-picker"]').waitFor()
  await page.locator('[data-testid="oracle-model-manage"]').click()
  await page.locator('[data-testid="pref-assistant-row"]').first().waitFor()
  assert.match(await page.locator('[data-testid="pref-assistant-row"]').first().innerText(), /qwen4/)
  // Retype the migrated model through the card: an unreachable computer, so every later answer is
  // the explicit reference-search fallback - never simulated AI. No game log is present, so this
  // also proves the Oracle tab works without a character.
  await page.locator('[data-testid="pref-assistant-edit"]').first().click()
  await page.locator('[data-testid="pref-assistant-form-name"]').fill('Broken test model')
  await page.locator('[data-testid="pref-assistant-form-host"]').fill('nonexistent-eqo-test.invalid')
  await page.locator('[data-testid="pref-assistant-save"]').click()
  await page.getByText('Model saved.', { exact: true }).waitFor()
  // Add a second model through the card's add form.
  await page.locator('[data-testid="pref-assistant-add"]').click()
  await page.locator('[data-testid="pref-assistant-form-name"]').fill('Alt model')
  await page.locator('[data-testid="pref-assistant-form-host"]').fill('nonexistent-eqo-test.invalid')
  await page.locator('[data-testid="pref-assistant-save"]').click()
  assert.equal(await page.locator('[data-testid="pref-assistant-row"]').count(), 2)
  // Back to the tab: the picker re-read the list on mount and switches through the dropdown.
  await page.locator('[data-testid="nav-oracle"]').click()
  await page.locator('[data-testid="oracle-view"]').waitFor()
  await page.locator('[data-testid="oracle-model-select"]').click()
  await page.getByRole('option', { name: 'Alt model' }).click()
  assert.match(await page.locator('[data-testid="oracle-model-select"]').innerText(), /Alt model/)
  // The chat: one question, the explicit fallback, citations from the bundled references.
  await page.locator('[data-testid="oracle-chat-input"]').fill('What does Pillar of Fire do?')
  await page.locator('[data-testid="oracle-chat-send"]').click()
  await page.locator('[data-testid="oracle-msg-assistant"]').first().waitFor({ timeout: 70_000 })
  const first = await page.locator('[data-testid="oracle-msg-assistant"]').first().innerText()
  assert.match(first, /Reference search/)
  assert.match(first, /could not be found|Could not reach/)
  assert.ok(await page.locator('[data-testid="oracle-msg-assistant"]').first().locator('[data-testid="oracle-citation"]').count() > 0)
  const thread = await page.locator('[data-testid="oracle-messages"]').innerText()
  assert.match(thread, /Pillar of Fire/)
  // A no-evidence question must not invent an answer, or contact the model. The thread continues:
  // both turns live in one conversation, and only the second one is citation-free.
  await page.locator('[data-testid="oracle-chat-input"]').fill('unfindablezzzxxyz')
  await page.locator('[data-testid="oracle-chat-send"]').click()
  await page.getByText(/I could not find enough matching evidence/).waitFor()
  assert.equal(await page.locator('[data-testid="oracle-msg-user"]').count(), 2)
  assert.equal(await page.locator('[data-testid="oracle-msg-assistant"]').count(), 2)
  assert.equal(await page.locator('[data-testid="oracle-msg-assistant"]').nth(1).locator('[data-testid="oracle-citation"]').count(), 0)
  // Phase 2 sidebar verbs on the real thread: rename in place, then delete behind the confirm.
  await page.locator('[data-testid="oracle-conversation-menu"]').first().click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.locator('[data-testid="oracle-rename-input"]').fill('Renamed thread')
  await page.locator('[data-testid="oracle-rename-input"]').press('Enter')
  await page.getByText('Renamed thread', { exact: true }).waitFor()
  await page.locator('[data-testid="oracle-conversation-menu"]').first().click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByText(/permanently removed/).waitFor()
  await page.locator('[data-testid="oracle-delete-confirm"]').click()
  await page.locator('[data-testid="oracle-conversation-row"]').first().waitFor({ state: 'detached' })
  const address = process.env.EQ_ORACLE_LIVE_ADDRESS
  if (address) {
    // The live path: retype the broken model to the real address, test it, and answer for real.
    await page.evaluate(async addr => {
      const l = await window.eq.listOracleModels()
      const mine = l.models.find(m => m.label === 'Broken test model')
      if (!mine) throw new Error('live-test model not found')
      const updated = await window.eq.saveOracleModel({ ...mine, host: 'aw', address: addr })
      const active = updated.models.find(m => m.id === mine.id)
      if (!active) throw new Error('model not updated')
      await window.eq.setActiveOracleModel(active.id)
      const t = await window.eq.testOracleModel(active.id)
      if (!t.available) throw new Error(t.message)
    }, address)
    await page.locator('[data-testid="oracle-chat-input"]').fill('What does Pillar of Fire do?')
    await page.locator('[data-testid="oracle-chat-send"]').click()
    const last = page.locator('[data-testid="oracle-msg-assistant"]').last()
    await last.getByText('Answer · qwen4', { exact: true }).waitFor({ timeout: 70_000 })
    assert.ok(await last.locator('[data-testid="oracle-citation"]').count() > 0)
    await last.locator('[data-testid="oracle-citation"]').first().click()
    await page.getByRole('button', { name: 'Open source', exact: true }).first().waitFor()
    console.log('PASS: picker + settings, live qwen4 answered through catalog citations')
  }
  assert.deepEqual(errors, [])
  const artifacts = join(ROOT, 'tests/e2e/artifacts/oracle-community')
  mkdirSync(artifacts, { recursive: true })
  await page.screenshot({ path: join(artifacts, 'oracle.png'), fullPage: false })
  console.log('PASS: models migration, picker switch, card management, chat fallback, multi-turn, sidebar rename/delete, no-character access')
} finally { await launched.close(); await removeUserData(profile) }
