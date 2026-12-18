import assert from 'node:assert/strict'
import test from 'node:test'
import { oracleConnection } from '../src/shared/oracle.ts'
import { oracleModelInput } from '../src/shared/oracleModels.ts'
import { dataOptions, saveRequest, defaultOptions } from '../src/shared/oracleData.ts'

const base = { host: 'box', address: '', model: 'local-test' }
test('on-device model port is explicit, validated and never becomes an SSH alias', () => {
  assert.deepEqual(oracleConnection(base), base)
  for (const loopbackPort of [0, 22, -1, 65536, 1.5, '8080', null, NaN]) {
    assert.throws(() => oracleConnection({ ...base, loopbackPort }))
  }
  assert.deepEqual(oracleModelInput({ ...base, label: 'Test', address: 'somewhere', loopbackPort: 8080 }),
    { ...base, label: 'Test', host: '127.0.0.1', loopbackPort: 8080 })
})

test('research is off by default and discovery is a separate opt-in only in public mode', () => {
  assert.deepEqual(defaultOptions, { mode: 'off', discovery: 'none' })
  assert.deepEqual(dataOptions({ mode: 'public', discovery: 'aw', arbitrary: 'ignored' }), { mode: 'public', discovery: 'aw' })
  for (const invalid of [null, {}, { mode: 'enabled' }, { mode: 'off', discovery: 'aw' },
    { mode: 'public', discovery: 'http://localhost' }, { mode: 'preferred', discovery: 'aw' }]) assert.throws(() => dataOptions(invalid))
})

test('save accepts bounded notes or an exact persisted reply reference, not arbitrary report content or paths', () => {
  const report = { kind: 'report', thread: 'abc-123', index: 1, message: 'abc-456' }
  assert.deepEqual(saveRequest({ ...report, path: 'bad', text: 'forged' }), report)
  const subject = 'a'.repeat(64)
  assert.throws(() => saveRequest({ kind: 'note', title: 'Gear', text: 'Plan' }))
  assert.deepEqual(saveRequest({ kind: 'note', subject, title: ' Gear ', text: ' Plan ' }), { kind: 'note', subject, title: 'Gear', text: 'Plan' })
  for (const invalid of [null, {}, { ...report, thread: '../' }, { ...report, index: -1 }, { ...report, index: 1.2 },
    { kind: 'note', title: 'Empty', text: '  ' }, { kind: 'note', title: 'Big', text: 't'.repeat(16001) }]) assert.throws(() => saveRequest(invalid))
})
