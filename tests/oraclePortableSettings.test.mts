import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { harness } from './oraclePortableHarness.mts'

// Set up a browser before importing MUI. Only the preload boundary and storage are in-memory.
const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost', pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event'] as const) {
  Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true })
}
const React = await import('react')
Object.assign(globalThis, { React })
const { render, fireEvent, cleanup } = await import('@testing-library/react')
const { AssistantModelsSetting } = await import('../src/renderer/src/features/preferences/AssistantModelsSetting.tsx')

test('empty model picker describes source-only answers without suggesting an implicit SSH route', async t => {
  t.after(cleanup)
  const { ModelPicker } = await import('../src/renderer/src/features/oracle/ModelPicker.tsx')
  Object.assign(window, { eq: { listOracleModels: () => Promise.resolve({ models: [], activeId: null }) } })
  const view = render(React.createElement(ModelPicker, { onManageModels: () => undefined }))
  await view.findByText('No models')
  assert.match(view.container.textContent ?? '', /sources only/i)
  assert.doesNotMatch(view.container.textContent ?? '', /\b(aw|qwen4)\b/i)
})

function mount(legacy?: unknown) {
  const app = harness(legacy).launch()
  Object.assign(window, { eq: { listOracleModels: async () => app.listModels(), saveOracleModel: async (form: unknown) => app.saveModel(form) } })
  const view = render(React.createElement(AssistantModelsSetting))
  const input = (key: string) => view.getByTestId(`pref-assistant-form-${key}`) as HTMLInputElement
  return { app, view, input }
}

test('first setup has no owner alias or model and saves only an explicit on-device selection', async t => {
  t.after(cleanup)
  const { app, view, input } = mount()
  await view.findByTestId('pref-assistant-empty')
  fireEvent.click(view.getByTestId('pref-assistant-add'))
  assert.equal(input('model').value, '')
  assert.equal((view.getByRole('checkbox') as HTMLInputElement).checked, true)
  assert.doesNotMatch(view.container.textContent ?? '', /\b(aw|qwen4)\b/i)
  fireEvent.click(view.getByRole('checkbox'))
  assert.equal(input('host').value, '')
  fireEvent.click(view.getByRole('checkbox'))
  fireEvent.change(input('name'), { target: { value: 'Local' } })
  fireEvent.change(input('model'), { target: { value: 'fixture' } })
  fireEvent.change(view.getByLabelText('Local port'), { target: { value: '11434' } })
  assert.equal(app.connection(), null)
  fireEvent.click(view.getByTestId('pref-assistant-save'))
  await view.findByTestId('pref-assistant-active')
  assert.deepEqual(app.connection(), { host: '127.0.0.1', address: '', model: 'fixture', loopbackPort: 11434 })
})

test('an existing SSH user keeps their connection and can add another SSH computer without owner defaults', async t => {
  t.after(cleanup)
  const legacy = { host: 'configured', address: '192.0.2.1', model: 'my-model' }
  const { app, view, input } = mount(legacy)
  await view.findByTestId('pref-assistant-active')
  fireEvent.click(view.getByTestId('pref-assistant-edit'))
  assert.equal(input('host').value, legacy.host)
  assert.equal(input('address').value, legacy.address)
  assert.equal(input('model').value, legacy.model)
  fireEvent.click(view.getByTestId('pref-assistant-add'))
  assert.equal((view.getByRole('checkbox') as HTMLInputElement).checked, false)
  assert.equal(input('host').value, '')
  assert.equal(input('address').value, '')
  assert.equal(input('model').value, legacy.model)
  fireEvent.change(input('name'), { target: { value: 'Second' } })
  fireEvent.change(input('host'), { target: { value: 'other' } })
  fireEvent.click(view.getByTestId('pref-assistant-save'))
  await view.findByText('Model saved.')
  assert.equal(view.getAllByTestId('pref-assistant-row').length, 2)
  assert.deepEqual(app.connection(), legacy)
})
