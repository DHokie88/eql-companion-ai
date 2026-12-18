import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, symlinkSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorkspace } from '../src/main/oracle/workspace/index.ts'
import { scopeDirectory } from '../src/main/oracle/workspace/paths.ts'

test('fresh profile initializes both databases, isolates subjects and refuses redirected note storage', async t => {
  const base = mkdtempSync(join(tmpdir(), 'oracle-profile-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const first = createWorkspace(base, 'A')
  const second = createWorkspace(base, 'B')
  try {
    first.initialize()
    for (const name of ['workspace.sqlite', 'cache.sqlite']) assert.ok(existsSync(join(scopeDirectory(base, 'A'), name)))
    await first.save('Baking', 'Cupcake recipe')
    assert.equal((await first.search('cupcake')).length, 1)
    assert.deepEqual(await second.search('cupcake'), [])
    const dir = scopeDirectory(base, 'B')
    mkdirSync(dir, { recursive: true })
    symlinkSync(base, join(dir, 'notes'), 'junction')
    await assert.rejects(second.save('outside', 'no'), /Unsafe/)
    assert.equal(existsSync(join(base, 'outside.md')), false)
  } finally { first.close(); second.close() }
})
