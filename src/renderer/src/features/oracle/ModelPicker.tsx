import { useEffect, useState, type JSX } from 'react'
import { Button, MenuItem, Select, Stack, Typography } from '@mui/material'
import SmartToyIcon from '@mui/icons-material/SmartToy'
import { DEFAULT_ORACLE_CONNECTION } from '@shared/oracle'
import type { OracleModelConfig, OracleModelList } from '@shared/oracleModels'

/**
 * The hint line beside the dropdown: the error, the loading state or the empty state, in that
 * priority. Split out of ModelPicker to keep the picker's own branches (and its complexity) small -
 * the same split-instead-of-ratchet law the rest of the app factors by.
 */
function PickerHint({ list, models, error }: { list: OracleModelList | null; models: OracleModelConfig[]; error: string }): JSX.Element | null {
  if (error) return <Typography variant="caption" color="error">{error}</Typography>
  if (list === null) return <Typography variant="body2" color="text.secondary">Loading models…</Typography>
  // The empty list is not a dead end: main falls back to the default connection, and the picker
  // says so explicitly instead of letting a question silently route somewhere unseen (critic).
  if (models.length === 0) return <Typography variant="body2" color="text.secondary">
    No models saved - questions go through the default {DEFAULT_ORACLE_CONNECTION.host} / {DEFAULT_ORACLE_CONNECTION.model} connection until you add one.
  </Typography>
  return null
}

/**
 * The model picker that replaced the old connection accordion (owner, 2026-12-17): one line under
 * the chat - which model answers, a dropdown to switch, and the way to the Settings section that
 * manages the list. The list is re-read on every mount and the tab remounts on every visit, so a
 * model added or removed in Settings is right here by the time the user comes back.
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
    try { setList(await window.eq.setActiveOracleModel(id)); setError('') }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not switch models.') }
  }
  // One derived shape for the whole row: every state reads off `models`, so no JSX branch re-walks
  // `list && list.models`. The fallback is main's own rule (the stored choice while it exists, else
  // the first), so the picker can never display a model the next answer would not use.
  const models = list?.models ?? []
  const activeModel = models.find(m => m.id === list?.activeId) ?? models[0]
  const selected = activeModel?.id ?? ''
  return <Stack direction="row" spacing={1} alignItems="center" sx={{ flexWrap: 'wrap' }} useFlexGap data-testid="oracle-model-picker">
    <SmartToyIcon fontSize="small" sx={{ color: 'text.disabled' }} />
    {models.length > 0 && <Select size="small" value={selected} onChange={e => void choose(e.target.value)} data-testid="oracle-model-select" inputProps={{ 'aria-label': 'Assistant model' }} sx={{ minWidth: 180 }}>
      {models.map(m => <MenuItem key={m.id} value={m.id}>{m.label}</MenuItem>)}
    </Select>}
    <Button size="small" onClick={onManageModels} data-testid="oracle-model-manage">Manage models</Button>
    <PickerHint list={list} models={models} error={error} />
  </Stack>
}
