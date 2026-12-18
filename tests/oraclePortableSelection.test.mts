import assert from 'node:assert/strict'
import test from 'node:test'
import { isPersonalSafeModel } from '../src/shared/oracleModels.ts'
import { harness } from './oraclePortableHarness.mts'

const ssh = { host: 'box', address: '', model: 'synthetic' }
const local = { ...ssh, host: '127.0.0.1', loopbackPort: 8080 }

test('personal evidence requires a validated, explicitly on-device model, never SSH or cloud', () => {
  assert.equal(isPersonalSafeModel(local), true)
  for (const candidate of [null, undefined, ssh, { ...ssh, host: 'aw' }, { ...ssh, host: '127.0.0.1' },
    { ...ssh, address: '127.0.0.1' }, { ...ssh, host: 'cloud.example' }, { ...local, host: 'cloud.example' },
    { ...local, address: 'cloud.example' }, { ...local, model: '' }, { ...local, loopbackPort: 22 },
    { ...local, loopbackPort: '8080' }, { ...local, loopbackPort: NaN }]) {
    assert.equal(isPersonalSafeModel(candidate), false)
  }
})

test('an explicit loopback port never yields an SSH command, even when invalid or cancelled', async () => {
  const { launch, calls } = harness()
  const app = launch()
  assert.throws(() => app.providerArgs(local), /SSH/)
  for (const loopbackPort of [0, 22, 65_536, NaN]) {
    await assert.rejects(app.requestLocalModel({ ...ssh, loopbackPort }, { probe: true }), /port/)
  }
  await assert.rejects(app.requestLocalModel(local, { probe: true }, AbortSignal.abort()), /cancelled/i)
  assert.deepEqual(calls, [])
})

test('invalid or ambiguous saved routes disable the model instead of picking SSH or a cloud route', async () => {
  const { launch, calls, stores } = harness(ssh)
  const app = launch()
  const { activeId, models } = app.listModels()
  assert.deepEqual(app.connection(), ssh)
  assert.ok(activeId)
  const store = stores.get('oracle-models')!
  for (const bad of [{ ...local, loopbackPort: 22 }, { ...local, host: 'aw' }, { ...ssh, transport: 'cloud' }]) {
    store.models = [{ ...models[0], ...bad }, { ...models[0], id: 'other' }]
    assert.equal(app.connection(), null)
    assert.equal((await app.testModel(activeId)).available, false)
  }
  assert.deepEqual(calls, [])
})

test('unknown transports cannot degrade into an SSH request through a legacy record, save or provider', async () => {
  const cloud = { ...ssh, host: 'cloud.example', transport: 'cloud' }
  const { launch, calls } = harness(cloud)
  const app = launch()
  assert.equal(app.connection(), null)
  assert.throws(() => app.saveModel({ ...cloud, label: 'Invalid' }), /connection/)
  assert.throws(() => app.providerArgs(cloud), /connection/)
  await assert.rejects(app.requestLocalModel(cloud, { probe: true }), /connection/)
  assert.deepEqual(calls, [])
})
