// ReferenceTab.tsx — the tabs that render with NO character and no game log, as one module
// function: the offline reference views (OWNER-ONLY triage among them — `OWNER_TOOLS` = DEV
// **and** `EQ_OWNER_TOOLS=1`, JOS-72, above the gate on purpose because the triage tab reads
// the cloud backlog, not the game log), the spell routes, and the EQL News hub (the developers'
// patch notes plus the Discord and YouTube feeds, owner 2026-12-17).
//
// Moved out of App.tsx at its 400-code-line ceiling — the same law that moved the content
// column out (JOS-503): split rather than ratchet. ViewContent calls this as ONE `if`.
//
// The Downtime and Guild tabs were retired into the EQL News hub (owner, 2026-12-17): they are
// filters inside PatchNotesView now, so among the feed tabs this routes only `patchnotes`.
//
// The Oracle tab is routed HERE rather than through OFFLINE_VIEWS (owner, 2026-12-17): its model
// picker's "Manage models" deep-links into the Assistant preferences section, and that map holds
// props-less elements, so the tab needs the prefs router handed to it.

import type { JSX } from 'react'
import { OFFLINE_VIEWS } from '../offlineViews'
import OracleView from '../features/oracle/OracleView'
import { SpellRoutes } from '../features/spells/SpellRoutes'
import PatchNotesView from '../features/patchnotes/PatchNotesView'
import type { AppRouting, PrefsRouting } from '../appRouting'
import type { View } from '../appViews'

export function renderReferenceTab(view: View, viewKey: string, routing: AppRouting, prefs: PrefsRouting): JSX.Element | null {
  const offline = OFFLINE_VIEWS[view]
  if (offline) return offline
  if (view === 'oracle') return <OracleView onManageModels={() => prefs.openSection('assistant-models')} />
  if (['spells', 'spell'].includes(view)) return <SpellRoutes view={view} viewKey={viewKey} routing={routing} />
  // The EQL News hub reads nothing from the game log, so a fresh machine sees it too: the website
  // cache, the bundled Discord harvest, and the YouTube feed main pulls in the background.
  if (view === 'patchnotes') return <PatchNotesView />
  return null
}
