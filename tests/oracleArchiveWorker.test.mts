// Exercise the real worker with synthetic roots, a private test database and no Electron app.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { Worker } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import type { ArchiveJob } from '../src/main/oracle/archive/client'

const log = 'eqlog_Test_freeport.txt'
const entered = '[Thu Sep 10 23:02:11 2026] You have entered Befallen.\n'
const slain = '[Thu Sep 10 23:03:32 2026] You have slain a cracked skeleton!\n'
const signal = new AbortController().signal

async function harness(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'oracle-archive-worker-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const one = join(dir, 'one')
  const two = join(dir, 'two')
  mkdirSync(one)
  mkdirSync(two)
  writeFileSync(join(one, log), entered)
  writeFileSync(join(one, 'eqlog_Test_freeport_2026-09.txt'), slain)
  writeFileSync(join(one, 'eqlog_Other_freeport.txt'), slain.repeat(3))
  writeFileSync(join(two, log), entered.replace('Befallen', 'Commons'))
  const selected = (root: string) => ({ name: 'Test', server: 'freeport', logPath: join(root, log) })
  const current = { root: one, character: selected(one) as ReturnType<typeof selected> | null }
  const workers: Worker[] = []
  const { createArchiveLane } = await import('../src/main/oracle/archive/client.ts')
  const workerPath = fileURLToPath(new URL('../src/main/oracle/archive/worker.ts', import.meta.url))
  const lane = createArchiveLane({
    active: () => current.character,
    generation: () => 1,
    characterId: c => `${c.name}_${c.server}`.toLowerCase(),
    logsDir: () => current.root,
    databasePath: () => join(dir, 'oracle', 'archive-index.sqlite'),
    spawn(job: ArchiveJob) {
      const worker = new Worker(`require('tsx/cjs'); require(${JSON.stringify(workerPath)})`,
        { eval: true, workerData: job, execArgv: [] })
      workers.push(worker)
      return worker
    }
  })
  return { lane, current, selected, one, two, workers, dir }
}

test('archive worker refuses a redirected Oracle directory and recovers on the next job', async t => {
  const { dir, lane } = await harness(t)
  const folder = join(dir, 'oracle')
  const target = join(dir, 'outside')
  mkdirSync(target)
  symlinkSync(target, folder, 'junction')
  await assert.rejects(lane.indexArchives(signal), /Archive indexing stopped/)
  assert.deepEqual(readdirSync(target), [])
  assert.equal(lane.archiveIndexCoverage().sourceCount, 0)
  unlinkSync(folder)
  const run = await lane.indexArchives(signal)
  assert.equal(run.outcomes.length, 2)
  assert.ok(readdirSync(folder).includes('archive-index.sqlite'))
})

test('the archive entry runs indexing and evidence in a worker bound to the active log', async t => {
  const config = readFileSync(new URL('../electron.vite.config.ts', import.meta.url), 'utf8')
  assert.ok(config.includes("oracleArchiveWorker: resolve(__dirname, 'src/main/oracle/archive/worker.ts')"))
  const { lane, current, two, selected, workers } = await harness(t)
  assert.deepEqual(await lane.archiveEvidence('what is haste?', signal), [])
  assert.equal(workers.length, 0)
  const [run, records] = await Promise.all([lane.indexArchives(signal), lane.archiveEvidence('my kill history', signal)])
  assert.equal(run.outcomes.length, 2)
  assert.match(records[0].text, /Kills: 1\./)
  assert.equal(lane.archiveIndexCoverage().sourceCount, 2)
  assert.equal(lane.archiveIndexCoverage().scannedBytes, 0)
  current.root = two
  assert.equal(lane.archiveIndexCoverage().firstTs, null)
  assert.equal((await lane.indexArchives(signal)).outcomes.length, 0, 'stale character path')
  current.character = selected(two)
  const other = await lane.archiveEvidence('my kill history', signal)
  assert.match(other[0].text, /Kills: 0\./)
  assert.equal(lane.archiveIndexCoverage().sourceCount, 1)
  assert.equal(lane.archiveIndexCoverage().firstTs, lane.archiveIndexCoverage().lastTs)
  current.character = null
  assert.equal((await lane.archiveEvidence('my history', signal))[0].kind, 'notes')
  assert.equal(lane.archiveIndexCoverage().sourceCount, 0)
  assert.equal(workers.length, 3)
})

test('a cancellation during the warm pass cannot publish stale evidence', async t => {
  const { lane, current, one, selected } = await harness(t)
  writeFileSync(join(one, log), `${entered.repeat(1200)}${slain.repeat(20)}`)
  const controller = new AbortController()
  const started = lane.indexArchives(controller.signal)
  controller.abort()
  await assert.rejects(started)
  current.character = selected(one)
  assert.equal(lane.archiveIndexCoverage().sourceCount, 0)
  assert.match((await lane.archiveEvidence('my kill history', new AbortController().signal))[0].text, /Kills: 21\./)
})
