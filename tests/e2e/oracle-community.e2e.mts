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
// The LEGACY single-connection store, as a pre-picker install leaves it: the models migration
// seeds the list the picker and Settings now read from it, on first launch.
writeFileSync(join(profile, 'oracle-connection.json'), JSON.stringify({ connection: { host: 'aw', address: '127.0.0.1', model: 'qwen4' } }))
// A seeded conversation store, so the sidebar's archive behavior is covered without a live model:
// one open thread (resumed on mount) and one archived thread (hidden from the list) (critic).
writeFileSync(join(profile, 'oracle-conversations.json'), JSON.stringify({ conversations: [
  { id: 'seed-open-1', title: 'Seeded open thread', titleSource: 'auto', scope: 'all', messages: [
    { id: 'legacy-user', role: 'user', text: 'Legacy question', citations: [], createdAt: 1 },
    { id: 'legacy-answer', role: 'assistant', text: 'Legacy answer', mode: 'sources', citations: [], createdAt: 2 }
  ], createdAt: 1, updatedAt: 3, archived: false },
  { id: 'seed-archived-1', title: 'Seeded archived thread', titleSource: 'auto', scope: 'all', messages: [], createdAt: 1, updatedAt: 2, archived: true }
] }))
const reference = join(install, 'reference/discord')
await runtimeFixture(reference)
await updateRuntimeCheck(reference, '2026-10-24T12:45:28Z')
const launched = await launchApp({ userData: profile, installDir: install })
try {
  const page = await mainWindow(launched.app)
  // Registered FIRST, before any evaluate: renderer errors during initial load count too (critic).
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  // MIGRATION: the legacy connection seeds the model list as the first, active model.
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
  // The seeded store: the open thread resumed on mount, the archived thread hidden from the list.
  const seededRow = page.locator('[data-testid="oracle-conversation-row"]', { hasText: 'Seeded open thread' })
  await seededRow.first().waitFor()
  assert.equal(await page.locator('[data-testid="oracle-conversation-row"]', { hasText: 'Seeded archived thread' }).count(), 0)
  // Exchanges from before character binding remain readable, never replayable into this session.
  await page.getByText('Legacy answer', { exact: true }).first().waitFor()
  assert.equal(await page.getByTestId('oracle-msg-regenerate').isDisabled(), true)
  await assert.rejects(page.evaluate(() => window.eq.regenerateOracleTurn('seed-open-1', 1)), /older exchange/i)
  // Archive is a soft hide: the row leaves the list when archived (critic: archive behavior uncovered).
  await seededRow.first().locator('[data-testid="oracle-conversation-menu"]').click()
  await page.getByRole('menuitem', { name: 'Archive' }).click()
  await seededRow.first().waitFor({ state: 'detached' })
  // The picker under the chat; the manage action lives INSIDE the dropdown (owner, like the Hermes
  // app's model menu) - open it and pick the action row to reach the Assistant section.
  await page.locator('[data-testid="oracle-model-picker"]').waitFor()
  await page.locator('[data-testid="oracle-model-select"]').locator('[role="combobox"], [role="button"]').first().click()
  await page.getByRole('option', { name: 'Manage models…' }).click()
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
  await page.locator('[data-testid="pref-assistant-row"]').nth(1).waitFor()
  assert.equal(await page.locator('[data-testid="pref-assistant-row"]').count(), 2)
  // Back to the tab: the picker re-read the list on mount and switches through the dropdown.
  await page.locator('[data-testid="nav-oracle"]').click()
  await page.locator('[data-testid="oracle-view"]').waitFor()
  // MUI's Select wrapper is not the interactive node - the nested combobox is what opens the menu
  // (critic, confirmed in the rendered markup). Then the option row, then the selected value.
  const picker = page.locator('[data-testid="oracle-model-select"]')
  await picker.locator('[role="combobox"], [role="button"]').first().click()
  await page.getByRole('option', { name: 'Alt model' }).waitFor()
  await page.getByRole('option', { name: 'Alt model' }).click()
  // Selection is controlled by the saved list returned from main, not by the option click.
  await picker.getByText('Alt model', { exact: true }).waitFor()
  assert.match(await picker.innerText(), /Alt model/)
  assert.equal(await page.evaluate(async () => {
    const list = await window.eq.listOracleModels()
    return list.models.find(model => model.id === list.activeId)?.label
  }), 'Alt model')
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
  const linked = page.getByTestId('oracle-msg-assistant').first().getByTestId('oracle-citation')
    .filter({ has: page.getByText('Open source', { exact: true }) }).first()
  await linked.locator('[aria-expanded]').click()
  await linked.getByRole('button', { name: 'Open source', exact: true }).waitFor()
  // Dependent follow-ups (critic's sequences, deterministic against the broken model host): a
  // pronoun-only question carries no terms of its own, so retrieval widens to the thread's recent
  // questions and the answer keeps the anchored subject's citations.
  await page.locator('[data-testid="oracle-chat-input"]').fill('And what about it?')
  await page.locator('[data-testid="oracle-chat-send"]').click()
  await page.locator('[data-testid="oracle-msg-assistant"]').nth(1).waitFor({ timeout: 70_000 })
  assert.ok(await page.locator('[data-testid="oracle-msg-assistant"]').nth(1).locator('[data-testid="oracle-citation"]').count() > 0)
  // A second pronoun-only question: the newest question has no terms either, so the bounded walk
  // reaches the anchored one - the subject survives across dependent turns.
  await page.locator('[data-testid="oracle-chat-input"]').fill('And what about that?')
  await page.locator('[data-testid="oracle-chat-send"]').click()
  await page.locator('[data-testid="oracle-msg-assistant"]').nth(2).waitFor({ timeout: 70_000 })
  assert.ok(await page.locator('[data-testid="oracle-msg-assistant"]').nth(2).locator('[data-testid="oracle-citation"]').count() > 0)
  assert.equal(await page.locator('[data-testid="oracle-msg-user"]').count(), 3)
  // A genuine miss inherits nothing: IN THE ANCHORED THREAD a self-contained question with no match
  // answers honestly from zero citations - one search and no provider request for the answer (the
  // background thread-title attempt after a first exchange is separate) - and never widens to the
  // thread's earlier evidence (critic).
  await page.locator('[data-testid="oracle-chat-input"]').fill('unfindablezzzxxyz')
  await page.locator('[data-testid="oracle-chat-send"]').click()
  await page.locator('[data-testid="oracle-msg-assistant"]').nth(3).waitFor({ timeout: 70_000 })
  assert.equal(await page.locator('[data-testid="oracle-msg-assistant"]').nth(3).locator('[data-testid="oracle-citation"]').count(), 0)
  assert.match(await page.locator('[data-testid="oracle-msg-assistant"]').nth(3).innerText(), /could not find enough matching evidence/i)
  assert.equal(await page.locator('[data-testid="oracle-msg-user"]').count(), 4)
  // Deferred-reply ownership (critic's regression, with the saved-thread detour): send from an
  // unsaved chat, VISIT A SAVED THREAD while it answers, then open a second unsaved chat. The
  // second pane stays blank on both sides of completion - unsaved identities are never reused,
  // so the first chat's echo and its late reply cannot land there - and the completed chat
  // remains in the sidebar.
  await page.locator('[data-testid="oracle-new-chat"]').click()
  await page.locator('[data-testid="oracle-chat-input"]').fill('What does Journeyman Boots give?')
  await page.locator('[data-testid="oracle-chat-send"]').click()
  // The hold-check (critic): the busy contract - the helper text while the turn is in flight -
  // proves the reply is pending before the detour runs.
  await page.getByText('An answer is in progress - sending resumes when it lands.').waitFor()
  // The detour, confirmed (critic): click the anchored thread's row and WAIT for its selection to
  // land - the active row's ButtonBase carries aria-current - before opening the second unsaved chat.
  const anchoredRow = page.locator('[data-testid="oracle-conversation-row"]', { hasText: 'Pillar of Fire' })
  await anchoredRow.click()
  await anchoredRow.locator('[aria-current="true"]').waitFor()
  await page.locator('[data-testid="oracle-new-chat"]').click()
  assert.equal(await page.locator('[data-testid="oracle-msg-user"]').count(), 0)
  assert.equal(await page.locator('[data-testid="oracle-msg-assistant"]').count(), 0)
  await page.locator('[data-testid="oracle-conversation-row"]', { hasText: 'Journeyman Boots' }).waitFor({ timeout: 70_000 })
  assert.equal(await page.locator('[data-testid="oracle-msg-user"]').count(), 0)
  assert.equal(await page.locator('[data-testid="oracle-msg-assistant"]').count(), 0)
  // Phase 2 sidebar verbs on the real thread: rename in place, then delete behind the confirm.
  await page.locator('[data-testid="oracle-conversation-menu"]').first().click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  await page.locator('[data-testid="oracle-rename-input"]').fill('Renamed thread')
  await page.locator('[data-testid="oracle-rename-input"]').press('Enter')
  // Scoped to the sidebar row: the header can show the same title, and an unscoped exact match
  // would resolve to both (critic).
  await page.locator('[data-testid="oracle-conversation-row"]', { hasText: 'Renamed thread' }).first().waitFor()
  await page.locator('[data-testid="oracle-conversation-menu"]').first().click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByText(/permanently removed/).waitFor()
  await page.locator('[data-testid="oracle-delete-confirm"]').click()
  // The deleted row is gone and exactly one thread remains: an unscoped .first() would now match
  // the survivor, which is still attached (critic).
  await page.locator('[data-testid="oracle-conversation-row"]', { hasText: 'Renamed thread' }).waitFor({ state: 'detached' })
  assert.equal(await page.locator('[data-testid="oracle-conversation-row"]').count(), 1)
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
    // Every bubble probe is keyed to the assistant COUNT rising: .last() can already match the
    // previous answer before a new bubble exists (critic).
    const beforeFirst = await page.locator('[data-testid="oracle-msg-assistant"]').count()
    await page.locator('[data-testid="oracle-chat-input"]').fill('What does Pillar of Fire do?')
    await page.locator('[data-testid="oracle-chat-send"]').click()
    const firstLive = page.locator('[data-testid="oracle-msg-assistant"]').nth(beforeFirst)
    await firstLive.waitFor()
    await firstLive.getByText('Answer · qwen4', { exact: true }).waitFor({ timeout: 70_000 })
    assert.ok(await firstLive.locator('[data-testid="oracle-citation"]').count() > 0)
    // The model may cite local evidence before a link. Check the actual summary control,
    // not the accordion wrapper, and verify the linked catalog result separately below.
    const card = firstLive.getByTestId('oracle-citation').first()
    await card.locator('[aria-expanded]').click()
    await card.locator('[aria-expanded="true"]').waitFor()
    await card.locator('[role="region"]').waitFor()
    // The follow-up that cannot succeed on its own text: retrieval widens to the thread's recent
    // questions, so the context carries and the answer is grounded, not a no-evidence fallback
    // (critic's exact probe).
    const beforeFollow = await page.locator('[data-testid="oracle-msg-assistant"]').count()
    await page.locator('[data-testid="oracle-chat-input"]').fill('And what about it?')
    await page.locator('[data-testid="oracle-chat-send"]').click()
    const follow = page.locator('[data-testid="oracle-msg-assistant"]').nth(beforeFollow)
    await follow.waitFor()
    await follow.getByText('Answer · qwen4', { exact: true }).waitFor({ timeout: 70_000 })
    assert.ok(await follow.locator('[data-testid="oracle-citation"]').count() > 0)
    console.log('PASS: picker + settings, live qwen4 answered through catalog citations, contextual follow-up')
  }
  assert.deepEqual(errors, [])
  const artifacts = join(ROOT, 'tests/e2e/artifacts/oracle-community')
  mkdirSync(artifacts, { recursive: true })
  await page.screenshot({ path: join(artifacts, 'oracle.png'), fullPage: false })
  console.log('PASS: models migration, seeded sidebar with archive hide, picker switch, card management, chat fallback, pronoun follow-ups, anchored genuine miss, deferred-reply ownership with saved-thread detour, sidebar rename/delete, no-character access')
} finally { await launched.close(); await removeUserData(profile) }
