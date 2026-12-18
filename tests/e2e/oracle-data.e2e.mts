import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import { join, relative, isAbsolute } from 'node:path'
import { buildIfStale } from './appHarness.mjs'
import { mainWindow } from './appWindow.mjs'
import { launchOnFixture } from './logFixture.mjs'

// Exercise the production IPC, SQLite, engine and archive worker, without a saved model or network.
buildIfStale()
const launched = await launchOnFixture('e2e-combat.log', { inventory: 'Primitive_freeport-Inventory.txt' })
try {
  const page = await mainWindow(launched.app)
  const status = await page.evaluate(() => window.eq.oracleDataStatus())
  assert.match(status.subject, /Primitive on freeport/i)
  assert.equal(status.model, 'Sources only')
  assert.deepEqual(status.options, { mode: 'off', discovery: 'none' })
  const path = relative(launched.userData, status.workspace)
  assert.ok(!isAbsolute(path) && !path.startsWith('..'))
  assert.ok(existsSync(join(status.workspace, 'workspace.sqlite')))
  const inventory = await page.evaluate(() => window.eq.askOracle({
    id: 'inventory', scope: 'character', question: 'Do I have Valorium Helmet?'
  }))
  assert.equal(inventory.mode, 'sources')
  assert.ok(inventory.citations.some(row => row.date && row.text.includes('Valorium Helmet')), JSON.stringify(inventory.citations.map(row => row.title)))
  const fight = await page.evaluate(() => window.eq.askOracle({
    id: 'combat', scope: 'character', question: 'What was my DPS in the last fight?'
  }))
  assert.ok(fight.citations.some(row => row.id.startsWith('combat:last-fight-dps:') && row.text.includes('Nagafen')), JSON.stringify(fight.citations.map(row => row.text.slice(0, 100))))
  const personalBest = await page.evaluate(() => window.eq.chatOracle({
    conversationId: null, text: 'what is my highest dps on any mob?', scope: 'all'
  }))
  const bestAnswer = personalBest.conversation?.messages.at(-1)
  assert.equal(bestAnswer?.mode, 'local')
  assert.match(bestAnswer?.text ?? '', /personal fight DPS/i)
  assert.match(bestAnswer?.text ?? '', /not per-mob damage/i)
  const vague = await page.evaluate(() => window.eq.chatOracle({
    conversationId: null, text: 'what is my next step?', scope: 'all'
  }))
  assert.match(vague.conversation?.messages.at(-1)?.text ?? '', /which next step/i)
  const noteId = await page.evaluate(subject => window.eq.saveOracleData({
    subject, kind: 'note', title: 'Fixture plan', text: 'Zebracrystal research'
  }), status.key)
  await page.evaluate(() => window.eq.rebuildOracleData())
  const note = await page.evaluate(() => window.eq.askOracle({ id: 'note', scope: 'notes', question: 'Zebracrystal' }))
  assert.ok(note.citations.some(row => row.id === noteId && row.text.includes('Zebracrystal')))
  assert.equal(readdirSync(join(status.workspace, 'notes')).length, 1)
  assert.equal(existsSync(join(launched.log.installDir, 'oracle')), false)
  const { conversation } = await page.evaluate(() => window.eq.chatOracle({
    conversationId: null, text: 'Do I have Valorium Helmet?', scope: 'character'
  }))
  assert.ok(conversation)
  const report = await page.evaluate(thread => window.eq.saveOracleData({
    kind: 'report', thread: thread.id, index: 1, message: thread.messages[1].id
  }), conversation)
  await page.evaluate(() => window.eq.rebuildOracleData())
  const restored = await page.evaluate(() => window.eq.askOracle({ id: 'report', scope: 'notes', question: 'Valorium Helmet' }))
  assert.ok(restored.citations.some(row => row.id === report && row.text.includes('Valorium Helmet')))
  const history = await page.evaluate(() => window.eq.askOracle({ id: 'history', scope: 'history', question: 'Show my kill history' }))
  assert.ok(history.citations.some(row => row.id.startsWith('oracle-archive:')), JSON.stringify(history.citations.map(row => row.title)))
  console.log('PASS: clean profile, scoped inventory, engine DPS, note rebuild, archive worker and model-free answers')
} finally { await launched.close() }
