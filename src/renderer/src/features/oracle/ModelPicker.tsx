import { useEffect, useState, type JSX } from 'react'
import { IconButton, MenuItem, Select, Stack, Typography } from '@mui/material'
import SettingsIcon from '@mui/icons-material/Settings'
import { DEFAULT_ORACLE_CONNECTION } from '@shared/oracle'
import type { OracleModelConfig, OracleModelList } from '@shared/oracleModels'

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
    No models saved - questions go through the default {DEFAULT_ORACLE_CONNECTION.host} / {DEFAULT_ORACLE_CONNECTION.model} connection until you add one.
  </Typography>
  return null
}

/**
 * The model cluster inside the composer box (owner, 2026-12-17 - "clean and combined in one box"):
 * the active model's dropdown, a quiet manage-models shortcut (a gear icon, not a loud orange link)
 * and the hint line beneath when the list is empty or unreadable. The list is re-read on every
 * mount and the tab remounts on every visit, so a model added or removed in Settings is right here
 * by the time the user comes back.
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
  // One derived shape for the whole cluster: every state reads off `models`, so no JSX branch
  // re-walks `list && list.models`. The fallback is main's own rule (the stored choice while it
  // exists, else the first), so the picker can never display a model the next answer would not use.
  const models = list?.models ?? []
  const activeModel = models.find(m => m.id === list?.activeId) ?? models[0]
  const selected = activeModel?.id ?? ''
  return <Stack direction="column" spacing={0.25} alignItems="flex-end" data-testid="oracle-model-picker">
    {models.length > 0 && <Stack direction="row" spacing={0.25} alignItems="center">
      <Select size="small" value={selected} onChange={e => void choose(e.target.value)} data-testid="oracle-model-select"
        inputProps={{ 'aria-label': 'Assistant model' }} sx={{ minWidth: 130 }}>
        {models.map(m => <MenuItem key={m.id} value={m.id}>{m.label}</MenuItem>)}
      </Select>
      <IconButton size="small" aria-label="Manage models" title="Manage models" onClick={onManageModels}
        data-testid="oracle-model-manage" sx={{ color: 'text.secondary' }}>
        <SettingsIcon fontSize="small" />
      </IconButton>
    </Stack>}
    <PickerHint list={list} models={models} error={error} />
  </Stack>
}
