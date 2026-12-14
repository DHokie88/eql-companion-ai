// The two columns under the gauges (EQ Zera, 2026-09-06): YOUR SET (every cell, what is in it,
// what it is worth under the selected profile, and the swaps being tried) and UPGRADES (per cell,
// the rows that beat what is worn, with where they come from and a Swap in).

import type { JSX } from 'react'
import { Box, Button, Chip, IconButton, Paper, Stack, Typography } from '@mui/material'
import CloseIcon from '@mui/icons-material/Close'
import { canExchange } from '@shared/build/gearChoices'
import type { GearRow } from '@shared/planner/gear'
import { planSlotLabel, type PlanSlotId } from '@shared/planner/types'
import { coverExcept, type CellUpgrade } from '../../../../shared/build/optimizer'
import { FONTS } from '../../../../shared/palette'
import { itemIconUrl } from '../../lib/ItemWindow'
// The item hover card, in this tab's one safe mode - see BuildItemName.tsx's header.
import { BuildItemName } from './BuildItemName'
import { BuildEffectGain, BuildEffectNote, BuildRowScore } from './BuildEffects'
import { BUILD_CELLS, type BuildState, type WornUnknown } from './useBuild'

const SCORE_SX = { fontFamily: FONTS.mono, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' } as const

function fmt(n: number): string {
  return Math.round(n).toLocaleString()
}
function signed(n: number): string { return `${n >= 0 ? '+' : ''}${Math.round(n * 10) / 10}` }

/** Where a row comes from, in one short clause: its first stated drop, or the flag that says. */
export function sourceText(row: GearRow): string {
  const src = row.wikiSources?.[0]
  if (src) return src.zone ? `${src.mob} · ${src.zone}` : src.mob
  if (row.quest) return 'quest reward'
  if (row.playerCrafted) return 'player crafted'
  return 'source not stated'
}

function Icon({ row }: { row: GearRow | null }): JSX.Element {
  return <Box component="span" aria-hidden="true" data-testid="build-item-icon" data-missing={row?.iconId ? undefined : 'true'}
    sx={{ width: 20, height: 20, flexShrink: 0, display: 'inline-flex', borderRadius: '3px', '&[data-missing="true"]': { bgcolor: 'action.hover' } }}>
    {row?.iconId ? <img src={itemIconUrl(row.iconId)} alt="" width={20} height={20} style={{ borderRadius: 3 }}
      onLoad={(event) => { event.currentTarget.style.visibility = 'visible'; if (event.currentTarget.parentElement) delete event.currentTarget.parentElement.dataset.missing }}
      onError={(event) => { event.currentTarget.style.visibility = 'hidden'; if (event.currentTarget.parentElement) event.currentTarget.parentElement.dataset.missing = 'true' }} /> : null}
  </Box>
}

/**
 * The worn item's name: the Loot drill-down on click, the item window on hover.
 *
 * NO ROW, NO CARD. "empty" is not an item, and a dump line the index has no page for is a name we
 * could not resolve - a card behind either would be a lookup for something that is not there. Both
 * keep the plain line they have always had (law 1: silence, never an empty card).
 */
function SetRowName({
  row,
  unknown,
  swapped,
  tier,
  onOpenLoot
}: {
  row: GearRow | null
  unknown: WornUnknown | undefined
  swapped: boolean
  tier?: number
  onOpenLoot: (item: string) => void
}): JSX.Element {
  const line = (
    <Typography
      variant="body2"
      noWrap
      onClick={row ? () => onOpenLoot(row.name) : undefined}
      sx={{ minWidth: 0, flexGrow: 1, cursor: row ? 'pointer' : 'default', color: row ? (swapped ? 'primary.main' : 'text.primary') : 'text.disabled', '&:hover': row ? { textDecoration: 'underline' } : undefined }}
    >
      {row ? `${row.name}${tier ? ` +${String(tier)}` : ''}` : unknown ? `${unknown.name} (not in the item database)` : 'empty'}
    </Typography>
  )
  if (!row) return line
  return <BuildItemName name={row.name}>{line}</BuildItemName>
}

function Exchange({ build, cell }: { build: BuildState; cell: PlanSlotId }): JSX.Element | null {
  const options = BUILD_CELLS.filter((other) => canExchange(build.set, cell, other))
  if (!options.length) return null
  return <select value="" aria-label={'Exchange ' + planSlotLabel(cell)} style={{ fontSize: 11, maxWidth: 82 }}
    onChange={(event) => build.exchange(cell, event.target.value as PlanSlotId)}>
    <option value="">Swap with…</option>
    {options.map((other) => <option key={other} value={other}>{planSlotLabel(other)}</option>)}
  </select>
}

function SetRow({ cell, build, onOpenLoot }: { cell: PlanSlotId; build: BuildState; onOpenLoot: (item: string) => void }): JSX.Element {
  const row = build.set.get(cell) ?? null
  const swapped = build.swaps.has(cell)
  const unknown = swapped ? undefined : build.unknown.find((u) => u.cell === cell)
  return (
    <Stack direction="row" spacing={1} alignItems="center" sx={{ py: 0.35, minWidth: 0 }} data-testid={`build-cell-${cell}`}>
      <Typography variant="caption" className="eq-display-label" sx={{ width: 84, flexShrink: 0, color: 'text.disabled' }}>
        {planSlotLabel(cell)}
      </Typography>
      <Icon row={row} />
      <Exchange build={build} cell={cell} />
      <SetRowName row={row} unknown={unknown} swapped={swapped} tier={build.swaps.get(cell)?.planTier} onOpenLoot={onOpenLoot} />
      {swapped && <Chip size="small" label="trying" color="primary" variant="outlined" sx={{ height: 18, fontSize: 9 }} />}
      {row && <BuildRowScore score={build.rowScore(row)} row={row} weights={build.weights} cover={coverExcept(build.set, [cell])} />}
      {swapped && (
        <IconButton size="small" aria-label="Undo this swap" onClick={() => build.unswap(cell)} sx={{ p: 0.25 }}>
          <CloseIcon sx={{ fontSize: 14 }} />
        </IconButton>
      )}
    </Stack>
  )
}

export function BuildSetPanel({ build, onOpenLoot }: { build: BuildState; onOpenLoot: (item: string) => void }): JSX.Element {
  return (
    <Paper variant="outlined" sx={{ p: 1.25, display: 'flex', flexDirection: 'column', minHeight: 0 }} data-testid="build-set">
      <Stack direction="row" alignItems="baseline" spacing={1} className="eq-card-rule" sx={{ pb: 0.5, mb: 0.75 }}>
        <Typography variant="caption" className="eq-display-label" sx={{ color: 'text.secondary', flexGrow: 1 }}>
          Your set · {build.strategy.name} score
        </Typography>
        <Typography variant="caption" sx={{ ...SCORE_SX, color: 'primary.main' }} data-testid="build-score">
          {fmt(build.score.current)} / {fmt(build.score.best)} estimated best
        </Typography>
        {Math.round(build.score.effects) > 0 && (
          <Typography variant="caption" sx={{ ...SCORE_SX, color: 'secondary.main' }} title="What the set's procs, focus and worn effects add on top of its items" data-testid="build-score-effects">
            +~{fmt(build.score.effects)} effects
          </Typography>
        )}
        {build.swaps.size > 0 && (
          <Button size="small" onClick={build.reset} data-testid="build-reset">
            Reset swaps
          </Button>
        )}
      </Stack>
      <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ pb: 0.75 }}>
        <Button size="small" variant="outlined" onClick={build.loadOptimal} disabled={!build.ready}
          data-testid="build-load-optimal" title="Estimate a full set using +5 items and the current era filter">Load optimal (+5)</Button>
        <Button size="small" variant="outlined" onClick={build.loadBestOwned} disabled={!build.ready || !build.canLoadOwned}
          data-testid="build-load-owned" title="Estimate a full set from your current inventory, at +5 or its higher owned tier">Load best owned</Button>
      </Stack>
      <Box sx={{ overflow: 'auto', minHeight: 0 }}>
        {BUILD_CELLS.map((cell) => (
          <SetRow key={cell} cell={cell} build={build} onOpenLoot={onOpenLoot} />
        ))}
      </Box>
      <Typography variant="caption" color="text.disabled" sx={{ mt: 0.75 }}>
        Loaded sets are estimates for this strategy. Optimal uses +5; owned uses your inventory at +5 or its higher tier. Loading replaces the current plan. Only the strongest item haste counts. Item tooltips show base stats; manual swaps can ignore two-handed limits.
      </Typography>
    </Paper>
  )
}

function UpgradeCell({ up, build, onOpenLoot }: { up: CellUpgrade; build: BuildState; onOpenLoot: (item: string) => void }): JSX.Element {
  return (
    <Box sx={{ mb: 1 }} data-testid={`build-upgrade-${up.cell}`}>
      <Typography variant="caption" className="eq-display-label" sx={{ color: 'text.disabled' }}>
        {planSlotLabel(up.cell)} · {up.current ? up.current.name : 'empty'}
      </Typography>
      {up.options.map((o) => (
        <Stack key={o.row.key} direction="row" spacing={1} alignItems="center" sx={{ py: 0.3, minWidth: 0 }} data-testid="build-upgrade-option" data-upgrade-gain={o.delta}>
          <Icon row={o.row} />
          <Box sx={{ minWidth: 0, flexGrow: 1 }}>
            {/* OWNER 2026-09-08: the name brings up the item window on hover. The click is
                untouched - the card takes no pointer events and goes on pointerdown. */}
            <BuildItemName name={o.row.name}>
              <Typography
                variant="body2"
                noWrap
                onClick={() => onOpenLoot(o.row.name)}
                sx={{ cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
              >
                {o.row.name}
              </Typography>
            </BuildItemName>
            <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
              Scored at +{build.candidateTier(o.row)}{build.owned(o.row) ? ' · owned' : ''} · {sourceText(o.row)}
            </Typography>
            {o.mana && (o.mana.raw !== 0 || o.mana.derived !== 0) && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              Mana: raw {signed(o.mana.raw)} · INT/WIS estimate {signed(o.mana.derived)} · mana weight ×{o.mana.weight}
            </Typography>}
            <BuildEffectNote row={o.row} weights={build.weights} cover={coverExcept(build.set, [up.cell])} />
          </Box>
          <Typography variant="caption" sx={{ ...SCORE_SX, color: 'success.main' }} data-testid="build-upgrade-gain">
            +{fmt(o.delta)}
          </Typography>
          <BuildEffectGain row={o.row} weights={build.weights} cover={coverExcept(build.set, [up.cell])} />
          <Button size="small" variant="outlined" onClick={() => build.swap(up.cell, o.row, build.candidateTier(o.row))} sx={{ flexShrink: 0 }}>
            Try in plan
          </Button>
          <Button size="small" onClick={() => build.addWish(o.row)} disabled={build.owned(o.row) || build.wished.has(o.row.key)} data-testid={`build-wish-${o.row.key}`}>
            {build.owned(o.row) ? 'Owned' : build.wished.has(o.row.key) ? 'On wishlist' : 'Wishlist'}
          </Button>
        </Stack>
      ))}
    </Box>
  )
}

export function BuildUpgradesPanel({ build, onOpenLoot }: { build: BuildState; onOpenLoot: (item: string) => void }): JSX.Element {
  const withOptions: CellUpgrade[] = []
  for (const up of build.upgrades) if (up.options.length > 0) withOptions.push(up)
  return (
    <Paper variant="outlined" sx={{ p: 1.25, display: 'flex', flexDirection: 'column', minHeight: 0 }} data-testid="build-upgrades">
      <Typography variant="caption" className="eq-display-label eq-card-rule" sx={{ display: 'block', color: 'text.secondary', pb: 0.5, mb: 0.75 }}>
        Best upgrades for {build.strategy.name} · up to 3 per slot
      </Typography>
      <Box sx={{ overflow: 'auto', minHeight: 0 }}>
        {withOptions.length === 0 ? (
          <Typography variant="caption" color="text.disabled">
            Nothing in the index beats what you wear under these filters. Turn off in-era or owned-only to widen the search.
          </Typography>
        ) : (
          withOptions.map((up) => <UpgradeCell key={up.cell} up={up} build={build} onOpenLoot={onOpenLoot} />)
        )}
      </Box>
    </Paper>
  )
}
