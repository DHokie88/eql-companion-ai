import { useEffect, useState, type JSX } from 'react'
import { Alert, Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material'
import type { DataOptions, DataStatus } from '@shared/oracleData'

function Research({ options, busy, update }: { options: DataOptions; busy: boolean; update: (o: DataOptions) => void }): JSX.Element {
  return <>
    <TextField select label="Research" size="small" value={options.mode} disabled={busy} data-testid="oracle-data-mode"
      onChange={e => update({ mode: e.target.value as DataOptions['mode'], discovery: 'none' })}>
      <MenuItem value="off">Local evidence only</MenuItem>
      <MenuItem value="preferred">Preferred EQL sources</MenuItem>
      <MenuItem value="public">Preferred sources and public websites</MenuItem>
    </TextField>
    <Typography variant="body2" color="text.secondary">Research checks EQLWiki, EQ Legends Tools and official news first. Only public game terms go into searches. In public mode, paste a public page URL to read it. Never paste private or signed links. Your question and relevant character data are sent to the selected model. Use a model you trust; these settings do not change where it runs.</Typography>
    {options.mode === 'public' && <FormControlLabel label="Discover other sources with SearXNG on aw (requires your trusted aw SSH connection)"
      control={<Checkbox checked={options.discovery === 'aw'} disabled={busy} onChange={e => update({ ...options, discovery: e.target.checked ? 'aw' : 'none' })} />} />}
  </>
}

function NoteForm({ subject }: { subject: string }): JSX.Element {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const save = async (): Promise<void> => {
    setBusy(true)
    try {
      await window.eq.saveOracleData({ kind: 'note', subject, title, text })
      setTitle(''); setText(''); setStatus('Note saved. Ask about it in Saved notes and reports.')
    } catch { setStatus('Could not save the note. Check the folder and note length.') }
    finally { setBusy(false) }
  }
  return <Stack spacing={1}>
    <TextField label="Note title" value={title} onChange={e => setTitle(e.target.value)} size="small" disabled={busy} slotProps={{ htmlInput: { maxLength: 100 } }} />
    <TextField label="Note for Oracle" multiline minRows={2} maxRows={8} value={text} onChange={e => setText(e.target.value)} size="small" disabled={busy} slotProps={{ htmlInput: { maxLength: 16000 } }} />
    <Button disabled={busy || !title.trim() || !text.trim()} onClick={() => void save()} sx={{ alignSelf: 'flex-start' }}>Save note</Button>
    {status && <Typography role="status" variant="caption">{status}</Typography>}
  </Stack>
}

export function OracleDataSetting(): JSX.Element {
  const [data, setData] = useState<DataStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = async (operation: () => Promise<DataStatus> | Promise<void>): Promise<void> => {
    setBusy(true); setError('')
    try { const next = await operation(); if (typeof next === 'object') setData(next) }
    catch { setError('Could not access Oracle data. Check your installation and profile folder, then refresh.') }
    finally { setBusy(false) }
  }
  useEffect(() => { void load(window.eq.oracleDataStatus) }, [])
  return <Stack spacing={1.25} data-testid="oracle-data-settings">
    {data && <>
      <Typography variant="subtitle2">{data.subject}</Typography>
      {data.coverage.map((line, i) => <Typography variant="body2" key={i} sx={{ overflowWrap: 'anywhere' }}>{line}</Typography>)}
      <Typography variant="caption" color="text.secondary">{data.model} · {data.search}</Typography>
      {data.snapshot ? <Typography variant="body2">EQL MCP v1.13.6 - offline reference installed</Typography>
        : <Stack direction="column" alignItems="flex-start">
          <Typography variant="body2">Optional community reference for classes, skills, AA, commands and zones. Download verified JSON from GitHub once, then use it offline. No game files are sent.</Typography>
          <Button disabled={busy} onClick={() => void load(window.eq.installOracleSnapshot)}>Install EQL MCP reference</Button>
        </Stack>}
      <Research busy={busy} options={data.options} update={o => void load(() => window.eq.configureOracleData(o))} />
      <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>{data.workspace}</Typography>
    </>}
    {error && <Alert severity="warning">{error}</Alert>}
    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
      <Button disabled={busy} onClick={() => void load(window.eq.oracleDataStatus)}>{busy ? 'Checking…' : 'Refresh coverage'}</Button>
      <Button disabled={busy} onClick={() => void load(window.eq.openOracleFolder)}>Open Oracle folder</Button>
      <Button disabled={busy} onClick={() => void load(window.eq.rebuildOracleData)}>Rebuild cache</Button>
    </Stack>
    <Typography variant="caption" color="text.secondary">Save answers from chat or add a note here. Open the folder to read or delete your files. Rebuild after editing or deleting files to update the index. Rebuilding keeps your files.</Typography>
    {data && <NoteForm key={data.key} subject={data.key} />}
  </Stack>
}
