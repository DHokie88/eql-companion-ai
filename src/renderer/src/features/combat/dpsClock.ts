import { formatRate } from '../../lib/formatRate'

export type DpsMode = 'Fight' | 'Active' | 'Both'
export interface DpsClock { mode: DpsMode; activeSec: number }

export function dpsText(clock: DpsClock | null, row: { dps: number; total: number }): string {
  const fight = formatRate(row.dps)
  if (!clock || clock.mode === 'Fight' || clock.activeSec <= 0) return fight
  const active = formatRate(row.total / Math.max(1, clock.activeSec))
  return clock.mode === 'Both' ? fight + ' · act ' + active : 'act ' + active
}
