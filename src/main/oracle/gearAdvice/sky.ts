// ============================================================================
// gearAdvice sky — the Plane of Sky read, through the two real shared modules:
// `orderSkyOverlayRows` (src/shared/skyQuestOverlay.ts) puts ready quests first
// and orders the rest the way the overlay draws them, and `correctSkyQuestReward`
// (src/shared/skyQuestRewards.ts) rewrites a reward the scrape got wrong onto the
// item the game actually hands out. The rows themselves are renderer-owned
// localStorage, so the default dep answers a gap and this step discloses it.
// ============================================================================

import { correctSkyQuestReward } from '../../../shared/skyQuestRewards'
import { orderSkyOverlayRows, type SkyOverlayRow } from '../../../shared/skyQuestOverlay'
import { recordOutcome } from './equipped'
import { joinCapped, makeRecord } from './records'
import type { GearRun } from './types'

const SKY_ATTRIBUTION =
  'EQ Oracle Plane of Sky: src/shared/skyQuestOverlay.ts orderSkyOverlayRows() + src/shared/skyQuestRewards.ts correctSkyQuestReward()'

export async function skyStep(run: GearRun): Promise<void> {
  const outcome = await run.facts.sky()
  recordOutcome(run, outcome)
  if (outcome.status !== 'ok') return
  const payload = outcome.value
  if (!payload.loaded) {
    run.gap('Plane of Sky rows', 'the Sky overlay payload is present but not loaded: the main window has not published the character progress the overlay draws from yet')
    return
  }
  if (payload.rows.length === 0) {
    run.gap('Plane of Sky rows', 'the loaded Sky overlay payload carries no rows for this character')
    return
  }
  const rows = orderSkyOverlayRows(payload.rows).map(correctSkyQuestReward)
  const ready = rows.filter((row) => row.ready)
  const lines = [`${String(rows.length)} Sky quests tracked; ${String(ready.length)} ready to turn in`]
  lines.push(...rows.slice(0, 10).map(skyLine))
  if (rows.length > 10) lines.push(`...and ${String(rows.length - 10)} more quests`)
  run.used(SKY_ATTRIBUTION)
  run.add(makeRecord({
    kind: 'character',
    title: 'Plane of Sky progress',
    text: joinCapped(lines, 14),
    attribution: SKY_ATTRIBUTION,
    date: null,
    url: null
  }))
}

function skyLine(row: SkyOverlayRow): string {
  const items = row.items.map((item) => `${item.name} ${String(item.have)}/${String(item.need)}`).join(', ')
  const reward = row.reward === undefined ? '' : `; reward ${row.reward}`
  return `${row.ready ? 'READY' : 'open'}: ${row.className} ${row.name}${reward}${items === '' ? '' : `; ${items}`}`
}