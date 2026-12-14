// useLevelUnlocks — the renderer's ONE pull of the level-unlock dataset, and the combo join
// every reader of it performs (docs/plans/levelup-whats-new.md).
//
// The committed wiki data is joined to the active captured client revision. One in-flight promise
// is shared within each installation/revision, and mounted consumers refresh when that identity
// changes. The same identity guard prevents an older pending response from replacing a newer view.
//
// A FAILED PULL IS EMPTY, NEVER A THROW. The panel then renders its "no unlock data" state and
// the toast falls back to celebrating the level alone — the same shapes a class with zero
// unlocks at that level produces, so there is no second failure path to reason about.

import { useEffect, useMemo, useState } from 'react'
import { EMPTY_UNLOCK_DATA, comboClassesOf, type ComboClasses, type LevelUnlockData } from '@shared/levelUnlocks'
import { localDay } from '@shared/kunarkLaunch'
import { useComboSnap } from '../profiles/ClassComboData'
import { spellRevisionKey, useSpellRevision } from '../spells/libraryState'

/** How often a mounted panel asks main whether the dataset moved. */
const REFRESH_MS = 10 * 60_000

let pending: Promise<LevelUnlockData> | null = null
let pendingRevision = ''

/** The shared pull. Exported for the detector, which needs the data outside React's render. */
export function levelUnlocks(): Promise<LevelUnlockData> {
  const revision = spellRevisionKey() + ':' + localDay(window.eq.e2eNowMs ?? Date.now())
  if (pendingRevision !== revision) { pending = null; pendingRevision = revision }
  pending ??= window.eq.getLevelUnlocks().catch(() => EMPTY_UNLOCK_DATA)
  return pending
}

/**
 * What would make a re-pulled dataset worth a re-render. The client rows arrive or leave as whole
 * spell rows, so the row count moves exactly when they do; main owns everything else about them.
 */
function signature(d: LevelUnlockData): string {
  return String(d.spells.length)
}

/** The dataset, or the empty one until it lands. Never null — an unloaded panel shows empty lists. */
export function useLevelUnlocks(): LevelUnlockData {
  const revision = useSpellRevision()
  const [data, setData] = useState<LevelUnlockData>(EMPTY_UNLOCK_DATA)
  useEffect(() => {
    let live = true
    let seen = ''
    const take = (d: LevelUnlockData): void => {
      if (!live || signature(d) === seen) return
      seen = signature(d)
      setData(d)
    }
    void levelUnlocks().then(take)
    const timer = setInterval(() => {
      // A fresh pull, not the shared promise: main is the one that knows whether anything moved.
      pending = null
      void levelUnlocks().then(take)
    }, REFRESH_MS)
    return () => {
      live = false
      clearInterval(timer)
    }
  }, [revision])
  return data
}

/**
 * The loadout the character is running NOW — the panel's chips ("which of these are mine").
 *
 * The CURRENT interval, not a `Date.now()` join: they answer the same question, and the module's
 * own `current` cannot drift a frame behind the clock. The toast takes the other form
 * (`comboClassesAt(intervals, ding.ts)`, law 10) because a ding is a timestamped record.
 */
export function useCurrentComboClasses(): ComboClasses {
  const snap = useComboSnap()
  return useMemo(() => comboClassesOf(snap.current), [snap])
}
