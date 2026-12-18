import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, symlink, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { install, restore } from '../src/main/oracle/mcpHost/install.ts'

test('partial download does not commit or accept arbitrary content', async t => {
  const root = await mkdtemp(join(tmpdir(), 'eqo-reference-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  assert.equal(await restore(root), false)
  let attempts = 0
  await assert.rejects(install(root, async url => {
    assert.ok(url.startsWith('https://raw.githubusercontent.com/ArtSabintsev/'))
    attempts++
    return Buffer.from('untrusted')
  }), /Unverified/)
  assert.equal(attempts, 1)
  assert.deepEqual(await readdir(join(root, 'oracle')), [])
})

test('a workspace junction cannot redirect the snapshot outside the profile', async t => {
  const root = await mkdtemp(join(tmpdir(), 'eqo-reference-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const game = join(root, 'game')
  await mkdir(game)
  await symlink(game, join(root, 'oracle'), 'junction')
  await assert.rejects(install(root, async () => { throw new Error('unexpected request') }), /folder/)
  assert.equal(await restore(root), false)
  assert.deepEqual(await readdir(game), [])
})
