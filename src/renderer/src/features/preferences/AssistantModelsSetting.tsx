// AssistantModelsSetting — where the assistant's models live (owner, 2026-12-17: "Global assistant
// connection should be simplified to a more model picker option. Model setup moved to settings
// somewhere and just picker remains here").
//
// Its own file for the reason SharingSetting.tsx and the rest carry: PreferencesView.tsx is the
// settings TABLE and a section's UI lives beside it. The Ask EQ Oracle tab keeps only the picker;
// this card is the whole setup - name, add, retype, test and remove the local models the assistant
// can answer through, and choose which one is active.
//
// NOTHING HERE TALKS TO A MODEL DIRECTLY. The card submits forms over IPC; main (oracle/models.ts)
// validates, stores, migrates the old single connection and runs the probe. The card shows what
// main says - the same division every other card in this pane follows.

import { useEffect, useState, type JSX } from 'react'
import { Button, Checkbox, Chip, FormControlLabel, Paper, Stack, TextField, Typography } from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import SmartToyIcon from '@mui/icons-material/SmartToy'
import type { OracleModelConfig, OracleModelForm, OracleModelList, OracleModelTestResult } from '@shared/oracleModels'
import { OracleDataSetting } from './OracleDataSetting'
import type { PrefSection } from './PreferencesView'

/** A suggestion only: no connection exists until the user names and saves a model. */
const BLANK: OracleModelForm = { label: '', host: '127.0.0.1', address: '', model: '', loopbackPort: 8080 }

function newModel(list: OracleModelList | null): OracleModelForm {
  const selected = list?.models.find(m => m.id === list.activeId)
  if (selected && selected.loopbackPort === undefined) return { label: '', host: '', address: '', model: selected.model }
  return BLANK
}

/** One model's editable form. `initial` decides add vs update; for an update the id rides along. */
function ModelForm({ initial, busy, onSave, onCancel }: {
  initial: OracleModelForm; busy: boolean; onSave: (form: OracleModelForm) => void; onCancel: () => void
}): JSX.Element {
  const [form, setForm] = useState(initial)
  return <Stack spacing={1} component={Paper} variant="outlined" sx={{ p: 1.5 }} data-testid="pref-assistant-form">
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1}>
      <TextField size="small" label="Name" value={form.label} disabled={busy} onChange={e => setForm({ ...form, label: e.target.value })} helperText="Shows in the picker"
        slotProps={{ htmlInput: { 'data-testid': 'pref-assistant-form-name' } }} />
      <TextField size="small" label="Model" value={form.model} disabled={busy} onChange={e => setForm({ ...form, model: e.target.value })} helperText="The model ID shown by your server"
        slotProps={{ htmlInput: { 'data-testid': 'pref-assistant-form-model' } }} />
    </Stack>
    <FormControlLabel label="Use a server on this computer (OpenAI-compatible, no key)" control={<Checkbox checked={form.loopbackPort !== undefined} disabled={busy}
      onChange={e => setForm(e.target.checked
        ? { ...form, host: BLANK.host, address: '', loopbackPort: initial.loopbackPort ?? BLANK.loopbackPort }
        : { ...form, host: initial.loopbackPort === undefined ? initial.host : '', address: initial.address, loopbackPort: undefined })} />} />
    {form.loopbackPort !== undefined ? <TextField label="Local port" size="small" type="number" disabled={busy} value={form.loopbackPort || ''}
      helperText="Only 127.0.0.1, ports 1024 to 65535" onChange={e => setForm({ ...form, loopbackPort: Number(e.target.value) })} />
      : <Stack direction={{ xs: 'column', md: 'row' }} spacing={1}>
      <TextField size="small" label="Computer alias" value={form.host} disabled={busy} onChange={e => setForm({ ...form, host: e.target.value })} helperText="An existing SSH alias"
        slotProps={{ htmlInput: { 'data-testid': 'pref-assistant-form-host' } }} />
      <TextField size="small" label="Address override (optional)" value={form.address} disabled={busy} onChange={e => setForm({ ...form, address: e.target.value })} helperText="For example, its Tailscale or LAN address"
        slotProps={{ htmlInput: { 'data-testid': 'pref-assistant-form-address' } }} />
    </Stack>}
    <Stack direction="row" spacing={1}>
      <Button size="small" variant="contained" disabled={busy || !form.label.trim() || !form.model.trim() || !form.host.trim()} onClick={() => onSave(form)} data-testid="pref-assistant-save">Save model</Button>
      <Button size="small" disabled={busy} onClick={onCancel}>Cancel</Button>
    </Stack>
  </Stack>
}

/** One saved model's row: name, active chip, where it lives, and its verbs. */
function ModelRow({ model, active, busy, test, onUse, onEdit, onRemove, onTest }: {
  model: OracleModelConfig; active: boolean; busy: boolean; test?: OracleModelTestResult
  onUse: () => void; onEdit: () => void; onRemove: () => void; onTest: () => void
}): JSX.Element {
  const [confirming, setConfirming] = useState(false)
  return <Paper variant="outlined" sx={{ p: 1 }} data-testid="pref-assistant-row">
    <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap' }} useFlexGap>
      <Stack sx={{ flex: 1, minWidth: 160 }}>
        <Stack direction="row" spacing={0.5} alignItems="center">
          <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>{model.label}</Typography>
          {active && <Chip size="small" color="primary" label="Active" data-testid="pref-assistant-active" />}
        </Stack>
        <Typography variant="caption" color="text.secondary" noWrap>{model.model} - {model.host}{model.loopbackPort ? `:${model.loopbackPort}` : ''}{model.address ? ` (${model.address})` : ''}</Typography>
      </Stack>
      {!active && <Button size="small" disabled={busy} onClick={onUse} data-testid="pref-assistant-use">Use</Button>}
      <Button size="small" disabled={busy} onClick={onTest} data-testid="pref-assistant-test">Test</Button>
      <Button size="small" disabled={busy} onClick={onEdit} data-testid="pref-assistant-edit">Edit</Button>
      {confirming
        ? <Button size="small" color="error" variant="contained" disabled={busy} onClick={onRemove} data-testid="pref-assistant-delete-confirm">Delete</Button>
        : <Button size="small" color="error" disabled={busy} onClick={() => setConfirming(true)} data-testid="pref-assistant-remove">Remove</Button>}
    </Stack>
    {test && <Typography variant="caption" color={test.available ? 'success.main' : 'error'} sx={{ display: 'block', mt: 0.5 }} data-testid="pref-assistant-test-result">{test.message}</Typography>}
  </Paper>
}

/**
 * The Assistant models card: the list, the add/edit form, and one line of standing status. Every
 * verb goes through main and every mutation returns the whole list, so this card never assembles
 * or re-sorts anything itself (Ruling 4) - it shows what main says.
 */
export function AssistantModelsSetting(): JSX.Element {
  const [list, setList] = useState<OracleModelList | null>(null)
  const [editing, setEditing] = useState<OracleModelForm | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState<{ bad: boolean; text: string }>({ bad: false, text: '' })
  const [tests, setTests] = useState<Record<string, OracleModelTestResult>>({})

  useEffect(() => {
    let alive = true
    void window.eq.listOracleModels()
      .then(l => { if (alive) setList(l) })
      .catch(() => { if (alive) setStatus({ bad: true, text: 'Models could not be read.' }) })
    return () => { alive = false }
  }, [])

  // One guard for every verb: busy while it runs, failures in the status line, and each success
  // says what happened - a list changing under a button press deserves a word of confirmation.
  const guard = async (work: () => Promise<string>): Promise<void> => {
    setBusy(true); setStatus({ bad: false, text: '' })
    try { setStatus({ bad: false, text: await work() }) }
    catch (e) { setStatus({ bad: true, text: e instanceof Error ? e.message : 'That did not work.' }) }
    finally { setBusy(false) }
  }
  const save = (form: OracleModelForm): Promise<void> => guard(async () => {
    setList(await window.eq.saveOracleModel(form)); setEditing(null); setAdding(false); return 'Model saved.'
  })
  const use = (id: string): Promise<void> => guard(async () => { setList(await window.eq.setActiveOracleModel(id)); return 'That model is now active.' })
  const remove = (id: string): Promise<void> => guard(async () => { setList(await window.eq.deleteOracleModel(id)); return 'Model removed.' })
  const test = (id: string): Promise<void> => guard(async () => {
    const result = await window.eq.testOracleModel(id)
    setTests(t => ({ ...t, [id]: result }))
    return result.message
  })
  const activeId = list?.activeId ?? null

  return <Stack spacing={1} data-testid="pref-assistant-models">
    <Typography variant="body2" color="text.secondary">Use only a server you trust. Each turn can send your question, attached image, relevant character facts, notes, references and - in a continuing conversation - a bounded amount of your recent chat text; naming a thread sends a short excerpt of your first question in a separate call. No paid AI service is used. The picker under the chat switches between them; this card is where they are set up.</Typography>
    {list?.models.length === 0 && <Typography variant="body2" color="text.secondary" data-testid="pref-assistant-empty">No models saved yet. Add the computer and the model name your assistant answers through.</Typography>}
    {(list?.models ?? []).map(m => <ModelRow key={m.id} model={m} active={m.id === activeId} busy={busy} test={tests[m.id]}
      onUse={() => void use(m.id)} onEdit={() => { setAdding(false); setEditing(m) }} onRemove={() => void remove(m.id)} onTest={() => void test(m.id)} />)}
    {adding
      ? <ModelForm key="new" initial={newModel(list)} busy={busy} onSave={form => void save(form)} onCancel={() => setAdding(false)} />
      : <Button size="small" variant="outlined" startIcon={<AddIcon />} disabled={busy} onClick={() => { setEditing(null); setAdding(true) }} sx={{ alignSelf: 'flex-start' }} data-testid="pref-assistant-add">Add model</Button>}
    {editing && <ModelForm key={editing.id ?? 'edit'} initial={editing} busy={busy} onSave={form => void save(form)} onCancel={() => setEditing(null)} />}
    {status.text && <Typography variant="body2" color={status.bad ? 'error' : 'success.main'} data-testid="pref-assistant-status">{status.text}</Typography>}
  </Stack>
}

/**
 * The Assistant section, named beside the card that renders it - the arrangement SharingSetting,
 * PerfSetting and the rest use, and for the same reason: PreferencesView.tsx sits at the factoring
 * ceiling, and the words somebody types to find this setting belong with the setting.
 */
export function assistantModelsSection(): PrefSection {
  return {
    id: 'assistant-models',
    label: 'Assistant',
    icon: <SmartToyIcon fontSize="small" />,
    items: [
      {
        id: 'assistant-models',
        label: 'Assistant models',
        keywords: 'ai model models picker oracle local qwen ssh host address connection manage add edit remove test active assistant',
        content: <AssistantModelsSetting />
      }, {
        id: 'oracle-data', label: 'Oracle data and research',
        keywords: 'eql character knowledge files oracle folder cache sqlite reports notebook research web wiki public',
        content: <OracleDataSetting />
      }
    ]
  }
}
