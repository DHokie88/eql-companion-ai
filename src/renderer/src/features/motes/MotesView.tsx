// Planner adapted from JMFlin/everquest-companion fa39f3b2. Session inputs only.
import type { JSX, ReactNode } from 'react'
import { useState } from 'react'
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  TableHead,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from '@mui/material'
import type { CurrencyUse, UpgradeCurrencyName } from '@shared/planner/motes'
import { FRAGMENTS, MOTES, UPGRADE_CURRENCIES, stepGroups, type SectionPlan } from '@shared/planner/motes'
import { GearExtras, ProgressField } from './GearExtras'
import { CURRENCY_USES, RANKS, gradeName, groupTitle, inPick, outcomeText, pickLabel, remainingText, stepText, usePlanner, type Planner, type RankPick } from './usePlanner'

function RankPicker(props: { label: string; pick: RankPick; onPick: (n: number) => void; children?: ReactNode }): JSX.Element {
  return (
    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
      <Typography sx={{ width: 64 }}>{props.label}</Typography>
      <ToggleButtonGroup size="small" data-testid={`motes-pick-${props.label.toLowerCase()}`}>
        {RANKS.map((n) => (
          <ToggleButton key={n} value={n} selected={inPick(props.pick, n)} onClick={() => props.onPick(n)}>
            {n}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <Typography variant="body2" color="text.secondary">
        {pickLabel(props.pick)}
      </Typography>
      {props.children}
    </Stack>
  )
}

function UsePicker(props: { use: CurrencyUse; onUse: (use: CurrencyUse) => void; testId: string }): JSX.Element {
  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={props.use}
      onChange={(_, v: CurrencyUse | null) => v && props.onUse(v)}
      data-testid={props.testId}
    >
      {CURRENCY_USES.map((u) => (
        <ToggleButton key={u.value} value={u.value}>
          {u.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}

function PlanSteps({ plan }: { plan: SectionPlan }): JSX.Element {
  const outcome = outcomeText(plan)
  return (
    <Box sx={{ pl: 9 }}>
      {stepGroups(plan.steps).map((g, gi) => (
        <Box
          key={gi}
          data-testid="motes-step-group"
          sx={g.kind === 'all' ? undefined : { borderLeft: 2, borderColor: g.kind === 'main' ? 'primary.main' : 'divider', pl: 1, mb: 1 }}
        >
          {g.kind !== 'all' && (
            <Typography variant="subtitle2" color={g.kind === 'main' ? 'primary.main' : 'text.secondary'}>
              {groupTitle(g)}
            </Typography>
          )}
          {g.steps.map((s, i) => (
            <Typography key={i} variant="body2">
              {stepText(s)}
            </Typography>
          ))}
        </Box>
      ))}
      <Typography data-testid="motes-outcome" variant="body2" color={outcome.ok ? 'success.main' : 'warning.main'}>
        {outcome.text}
      </Typography>
    </Box>
  )
}

function PlannerPanel({ p }: { p: Planner }): JSX.Element {
  return (
    <Paper sx={{ p: 2 }}>
      <Typography variant="h6" sx={{ mb: 1 }}>
        Upgrade plan
      </Typography>
      <Stack spacing={2}>
        <RankPicker label="Spell" pick={p.spell} onPick={p.pickSpell}>
          <UsePicker use={p.spellUse} onUse={p.setSpellUse} testId="motes-spell-use" />
        </RankPicker>
        {p.spell.sel && (
          <Box sx={{ pl: 9 }}>
            <ProgressField
              from={p.spell.sel.from}
              fraction={p.spellFraction}
              onFraction={p.setSpellFraction}
              testId="motes-spell-fraction"
            />
          </Box>
        )}
        {p.plan.spell && <PlanSteps plan={p.plan.spell} />}
        <RankPicker label="Gear" pick={p.gear} onPick={p.pickGear}>
          <UsePicker use={p.gearUse} onUse={p.setGearUse} testId="motes-gear-use" />
        </RankPicker>
        {p.gear.sel && (
          <GearExtras
            from={p.gear.sel.from}
            fraction={p.fraction}
            onFraction={p.setFraction}
            spares={p.spares}
            onSpares={p.setSpares}
          />
        )}
        {p.plan.gear && <PlanSteps plan={p.plan.gear} />}
        {(p.plan.spell ?? p.plan.gear) && (
          <Typography variant="body2" color="text.secondary">
            Remaining currency · {remainingText(p.plan)}
          </Typography>
        )}
      </Stack>
    </Paper>
  )
}


type Counts = Partial<Record<UpgradeCurrencyName, number>>
// Keep manual balances across navigation, separately for each character and world rebuild.
const balances = new Map<string, Counts>()

export default function MotesView({ scope }: { scope: string }): JSX.Element {
  const [held, setHeld] = useState<Counts>(() => balances.get(scope) ?? {})
  const p = usePlanner(held)
  function update(next: Counts): void {
    setHeld(next)
    if (balances.size >= 32 && !balances.has(scope)) balances.delete(balances.keys().next().value ?? '')
    balances.set(scope, next)
  }
  function quantity(m: (typeof UPGRADE_CURRENCIES)[number]): JSX.Element {
    return (
      <TextField
        type="number" size="small" value={held[m.name] ?? ''} placeholder="0"
        sx={{ width: 105 }}
        slotProps={{ htmlInput: { min: 0, max: 99999, step: 1, 'aria-label': m.name } }}
        onChange={(e) => update({ ...held, [m.name]: e.target.value === '' ? undefined : Math.min(99999, Math.max(0, Math.floor(Number(e.target.value) || 0))) })}
      />
    )
  }
  return (
    <Stack spacing={1.5} sx={{ height: '100%', minHeight: 0, overflow: 'auto', pr: 1 }} data-testid="motes-view">
      <Alert severity="info">
        Enter your balances, then choose a current rank and a goal. Gear spends first. These estimates use the
        +0 to +10 rules from the community planner. The Kunark +11 raid upgrade is separate.
      </Alert>
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', xl: 'minmax(400px, 1fr) 2fr' }, gap: 2, alignItems: 'start' }}>
        <Paper sx={{ p: 2 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="h6">Available currency</Typography>
            <Button onClick={() => update({})}>Clear counts</Button>
          </Stack>
          <Typography variant="caption" color="text.secondary">Manual counts for this session. Update them after spending.</Typography>
          <Table size="small">
            <TableHead><TableRow><TableCell>Grade</TableCell><TableCell>Motes</TableCell><TableCell>Fragments</TableCell></TableRow></TableHead>
            <TableBody>
              {MOTES.map((m, i) => <TableRow key={m.name}>
                <TableCell>{gradeName(m.name)}</TableCell>
                <TableCell>{quantity(m)}</TableCell>
                <TableCell>{quantity(FRAGMENTS[i])}</TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </Paper>
        <Stack spacing={1.5}>
          <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap>
            <TextField select size="small" label="Use grades up to" value={p.maxMote} onChange={(e) => p.setMaxMote(Number(e.target.value))} sx={{ minWidth: 190 }}>
              {MOTES.map((m, i) => <MenuItem key={m.name} value={i}>{gradeName(m.name)}</MenuItem>)}
            </TextField>
            <FormControlLabel control={<Checkbox checked={p.condense} onChange={(e) => p.setCondense(e.target.checked)} />} label="Allow gear combines through Ascendant" />
          </Stack>
          <PlannerPanel p={p} />
        </Stack>
      </Box>
    </Stack>
  )
}
