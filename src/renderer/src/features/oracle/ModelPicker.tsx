import { useEffect, useState, type JSX } from 'react'
import { MenuItem, Select, Stack, Typography } from '@mui/material'
import SmartToyIcon from '@mui/icons-material/SmartToy'
import { DEFAULT_ORACLE_CONNECTION } from '@shared/oracle'
import type { OracleModelConfig, OracleModelList } from '@shared/oracleModels'

/** The dropdown's action row: not a model, so the selection handler ignores it and the item's own
 *  onClick takes the user to the Settings section (owner, 2026-12-17 - manage lives IN the
 *  dropdown, the way the Hermes app's model menu does). */
const MANAGE_ACTION = '__manage-models__'

/**
 * The hint the picker owes the user when the list is empty or unreadable: the error, the loading
 * state or the empty state, in that priority. A module function so the picker's own branches (and
 * its complexity) stay small - the same split-instead-of-ratchet law the rest of the app follows.
 */
function PickerHint({ list, models, error }: { list: OracleModelList | null; models: OracleModelConfig[]; error: string }): JSX.Element | null {
  const hintSx = { maxWidth: 320, textAlign: 'right' } as const
  if (error) return <Typography variant="caption" color="error" sx={hintSx}>{error}</Typography>
  if (list === null) return <Typography variant="caption" color="text.secondary" sx={hintSx}>Loading models…</Typography>
  // The empty list is not a dead end: main falls back to the default connection, and the picker
  // says so explicitly instead of letting a question silently route somewhere unseen (critic).
  if (models.length === 0) return <Typography variant="caption" color="text.secondary" sx={hintSx}>
    Questions go through the default {DEFAULT_ORACLE_CONNECTION.host} / {DEFAULT_ORACLE_CONNECTION.model} connection until you add one.
  </Typography>
  return null
}

/** What the closed dropdown shows: the active model's label, or a state word while loading/empty. */
function modelDisplay(list: OracleModelList | null, models: OracleModelConfig[], selected: string): string {
  if (list === null) return 'Loading…'
  return models.find(m => m.id === selected)?.label ?? 'No models'
}

/**
 * The model cluster inside the composer box (owner, 2026-12-17 - "clean and combined in one box",
 * then "manage models should be IN the drop down - like ... hermes"): the active model's dropdown,
 * whose menu ends with a manage-models action after a divider, plus the hint line beneath when the
 * list is empty or unreadable. The dropdown always exists - with an empty list it reads "No models"
 * and still carries the manage action, so the Settings path is never unreachable. The list is
 * re-read on every mount and the tab remounts on every visit, so a model added or removed in
 * Settings is right here by the time the user comes back.
 */
export function ModelPicker({ onManageModels }: { onManageModels: () => void }): JSX.Element {
  const [list, setList] = useState<OracleModelList | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    void window.eq.listOracleModels()
      .then(l => { if (alive) setList(l) })
      .catch(() => { if (alive) setError('Models could not be read.') })
    return () => { alive = false }
  }, [])
  const choose = async (id: string): Promise<void> => {
    if (id === MANAGE_ACTION) return // the dropdown's action row, not a model
    try { setList(await window.eq.setActiveOracleModel(id)); setError('') }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not switch models.') }
  }
  // One derived shape for the whole cluster: every state reads off `models`, so no JSX branch
  // re-walks `list && list.models`. The fallback is main's own rule (the stored choice while it
  // exists, else the first), so the picker can never display a model the next answer would not use.
  const models = list?.models ?? []
  const activeModel = models.find(m => m.id === list?.activeId) ?? models[0]
  const selected = activeModel?.id ?? ''
  return <Stack direction="column" spacing={0.25} alignItems="flex-end" data-testid="oracle-model-picker">
      <Stack direction="row" spacing={0.5} alignItems="center">
        <SmartToyIcon fontSize="small" aria-hidden sx={{ color: 'text.secondary' }} />
        <Select size="small" value={selected} onChange={e => void choose(e.target.value)} data-testid="oracle-model-select"
          inputProps={{ 'aria-label': 'Assistant model' }} displayEmpty renderValue={() => modelDisplay(list, models, selected)} sx={{ minWidth: 130 }}>
          {models.map(m => <MenuItem key={m.id} value={m.id}>{m.label}</MenuItem>)}
          <MenuItem divider={models.length > 0} value={MANAGE_ACTION} onClick={() => onManageModels()}>Manage models…</MenuItem>
        </Select>
      </Stack>
      <PickerHint list={list} models={models} error={error} />
    </Stack>
}
