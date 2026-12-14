import { createContext, useContext } from 'react'
import { useRawPref } from './useCombatPrefs'
import { dpsText, type DpsClock, type DpsMode } from './dpsClock'

export const ClockContext = createContext<DpsClock | null>(null)

export function useRowRate(): (row: { dps: number; total: number }) => string {
  const clock = useContext(ClockContext)
  return (row) => dpsText(clock, row)
}

export function useDpsClock(activeSec: number): DpsClock {
  const [value] = useRawPref('eq.combat.dpsClock')
  return { mode: value === 'Active' || value === 'Both' ? value : 'Fight', activeSec }
}

export function DpsControl(): React.JSX.Element {
  const clock = useContext(ClockContext)
  const [, set] = useRawPref('eq.combat.dpsClock')
  const modes: DpsMode[] = ['Fight', 'Active', 'Both']
  return <select aria-label="Outgoing DPS clock" value={clock?.mode ?? 'Fight'} onChange={(e) => set(e.target.value)}
    style={{ font: 'inherit', color: 'inherit', background: 'transparent', border: '1px solid currentColor', borderRadius: 4 }}
    title="Fight uses elapsed time. Active uses the segment’s combat time, capping gaps between hits at three seconds. Applies to outgoing sources and damage overlays.">
    {modes.map((x) => <option style={{ color: '#111' }} key={x}>{x}</option>)}
  </select>
}
